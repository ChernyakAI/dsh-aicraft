/**
 * FILE: plugin/src/dsh-integration/execution/runtime.ts
 * DESCRIPTION: Own native execution admission, exact spawn dispatch and standalone agent lifetime
 */
import { resolveProject, attachSession } from '../project-context.ts'
import { ownMessage, withUiMessage } from '../../ui-message.ts'
import { symbols, type Context } from '@deepseek-ai/cordis'
import { installModelSelection, type Agent, type AgentHandle } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-session-persistence'
import { normalizeSessionTitle } from '@deepseek-ai/dsh-session-title'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createUserMessage, ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { setSandboxMode } from '@deepseek-ai/dsh-sandbox-policy'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-subagent'
import { workspaceDomainState } from '@deepseek-ai/dsh-workspace'
import { randomUUID } from 'node:crypto'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { ExecutionAdmission, ExecutionRuntime, PreparedRun } from '../../step-execution/ports.ts'
import type { CallContext, CallerRef, LaunchKind, OperationResult, RunModel, RunView } from '../../step-execution/types.ts'
import { OperationRefusal, operationProblem } from '../../operation-problem.ts'
import { verification } from '../../step-execution/application/observe-run.ts'
import type { NativeWorkObservation } from './activity.ts'
import { diagnosticAccepted, diagnosticEvent, diagnosticFailure, diagnosticRunSettlement } from '../diagnostics.ts'
import { sameModel } from '../../step-execution/domain/run-state.ts'
import { unavailableEdtPresetPermission, unavailableEdtPresetProfile, type McpProfile } from '../../mcp-access/mcp-profile.ts'
export type LaunchProfile = Pick<McpProfile, 'launchPermission' | 'fenceLaunch'>
type ExecutorPreset = 'standard' | 'aicraft-edt-mcp'

/** Compare original Cordis targets across traced service and event contexts.
 */
export const nativeIdentity = (value: unknown): unknown => value && (typeof value === 'object' || typeof value === 'function')
  ? Reflect.get(value, symbols.original) ?? value : value
/**
 * The installed host can load another SDK module instance; use the seam's typed code vocabulary to recognize refusals.
 */
const nativeRefusal = (error: unknown, codes: string[]): boolean => error !== null && typeof error === 'object'
  && 'code' in error && typeof error.code === 'string' && codes.includes(error.code)

interface NativeAdmission {
  context: CallContext
  kind: LaunchKind
  message?: ReturnType<typeof createUserMessage>
  profile?: LaunchProfile
  services: unknown[]
  sessionId: string
  preset: ExecutorPreset | null
  unlisten?: () => void
  prepared?: PreparedRun
  accountingFailed: boolean
}

/**
 * Own native executor handles and lifecycle subscriptions, releasing archived idle chats safely.
 */
export class NativeExecutionRuntime implements ExecutionRuntime {
  private readonly admissions = new WeakMap<object, NativeAdmission>()
  private readonly handles = new Map<string, AgentHandle>()
  private readonly creating = new Map<string, { cancel: AbortController; ready: Promise<AgentHandle> }>()
  private readonly disposals = new Map<string, Promise<void>>()
  private readonly active = new Set<string>()
  private readonly releasing = new Set<string>()
  private archivedSessions = new Set<SessionId>()
  private releaseRevision = 0
  private stopping = false

  /**
   * @param ctx - Service context with DSH execution and persistence dependencies.
   */
  constructor(
    private readonly ctx: Context,
    private readonly trackStatistics: ((agent: Agent) => Promise<void>) | undefined,
    private readonly resolveCaller: (ref: CallerRef) => Agent | undefined,
    private readonly work: NativeWorkObservation,
    private readonly onSettled: (context: CallContext, run: RunView) => Promise<void>,
    private readonly readCurrentStage: (context: CallContext, run: RunView,
      signal: AbortSignal) => Promise<{ model: RunModel }>,
    private readonly resolveModel: (model: RunModel, signal: AbortSignal) => Promise<RunModel>,
    private readonly profileOwner?: () => LaunchProfile | undefined,
  ) {
    this.archivedSessions = new Set(ctx.workspaceRegistry?.archivedSessionIds ?? [])
    ctx.on('domain/changed', (change) => {
      if (change.domain !== 'workspace' || change.table !== '' || change.operation !== 'put') return
      // Read the committed event: the registry's cached state updates after this notification.
      this.archivedSessions = new Set(workspaceDomainState.parse(change.value).archivedSessionIds)
      this.releaseIdleHandles()
    })
    ctx.on('workspace/session-stop', ({ sessionIds }) => this.stopSessions(sessionIds))
    ctx.on('agent/disposed', ({ agent }) => {
      for (const [id, handle] of this.handles) if (nativeIdentity(handle.agent) === nativeIdentity(agent)) {
        this.handles.delete(id)
        this.active.delete(id)
        this.work.initial.delete(agent.session.id)
      }
    })
    ctx.on('agent/status', ({ status }) => { if (status === 'idle') this.releaseIdleHandles() })
    ctx.on('agent/inbox/discarded', () => this.releaseIdleHandles())
    const jobs = ctx.get('jobs')
    if (jobs) ctx.effect(() => jobs.events.subscribe({ owners: 'all' }, (event: { type: string }) => {
      if (event.type === 'removed') this.releaseIdleHandles()
    }), 'aicraft: executor job ownership')
    ctx.effect(() => async () => {
      this.stopping = true
      await this.stopSessions([...this.creating.keys(), ...this.disposals.keys(),
        ...Array.from(this.handles.values(), handle => handle.agent.session.id)])
    }, 'aicraft: executor lifetime')
  }

  /** Share native lifetime ownership without tracking preparation as a stage execution.
   */
  createOwned(id: string, sessionId: string, signal: AbortSignal,
    create: (signal: AbortSignal) => Promise<AgentHandle>): Promise<AgentHandle> {
    if (this.stopping) throw new Error('AICraft is unloading')
    const cancel = new AbortController()
    const { promise: ready, resolve, reject } = Promise.withResolvers<AgentHandle>()
    this.creating.set(sessionId, { cancel, ready })
    const lifetime = AbortSignal.any([signal, cancel.signal])
    try { resolve(create(lifetime)) } catch (error) { reject(error) }
    return ready.then(async (handle) => {
      this.handles.set(id, handle)
      if (cancel.signal.aborted) {
        await this.disposeHandle(handle)
        cancel.signal.throwIfAborted()
      }
      if (id === sessionId) this.releaseIdleHandles()
      return handle
    }).finally(() => this.creating.delete(sessionId))
  }

  /** Join writer closure even after agent/disposed has removed the live handle.
   */
  private disposeHandle(handle: AgentHandle): Promise<void> {
    const sessionId = handle.agent.session.id
    const existing = this.disposals.get(sessionId)
    if (existing) return existing
    const completion = Promise.withResolvers<void>()
    const closing = completion.promise.finally(() => {
      this.disposals.delete(sessionId)
      for (const [id, owned] of this.handles) if (owned === handle) this.handles.delete(id)
    })
    this.disposals.set(sessionId, closing)
    try { completion.resolve(handle.dispose()) } catch (error) { completion.reject(error) }
    return closing
  }

  /** Revoke pending creation and wait for every requested owner, independent of archive state.
   */
  private async stopSessions(sessionIds: readonly string[]): Promise<void> {
    const ids = new Set(sessionIds)
    const pending = new Set<Promise<void>>()
    for (const id of ids) {
      const closing = this.disposals.get(id)
      if (closing) pending.add(closing)
      const creation = this.creating.get(id)
      if (creation) {
        creation.cancel.abort()
        // DSH closes a failed factory's writer before rejecting creation.
        pending.add(creation.ready.then(handle => this.disposeHandle(handle), () => undefined))
      }
    }
    for (const handle of this.handles.values()) {
      if (ids.has(handle.agent.session.id)) pending.add(this.disposeHandle(handle))
    }
    const results = await Promise.allSettled(pending)
    const failures = results.filter(result => result.status === 'rejected')
    if (failures.length) throw new AggregateError(failures.map(result => result.reason), 'AICraft session release failed')
  }

  /**
   * Ordinary idle chats stay live; archived owners release on lifecycle events, without polling.
   */
  private releaseIdleHandles(): void {
    this.releaseRevision++
    for (const [id, handle] of this.handles) {
      if (this.stopping || !this.archivedSessions.has(handle.agent.session.id) || this.active.has(id) || this.releasing.has(id) || handle.agent.status !== 'idle') continue
      this.releasing.add(id)
      void this.release(id, handle).catch((error) => {
        this.ctx.get('logger')?.warn(`AICraft executor release failed: ${String(error)}`)
      }).finally(() => this.releasing.delete(id))
    }
  }

  /**
   * Release only an archived owner after checking idle state, queued input and owned work.
   */
  private async release(id: string, handle: AgentHandle): Promise<void> {
    const agent = handle.agent
    while (!this.stopping && this.handles.get(id) === handle) {
      await agent.whenIdle()
      if (this.stopping || !this.archivedSessions.has(agent.session.id) || this.active.has(id) || this.handles.get(id) !== handle) return
      const revision = agent.session.seq, generation = this.releaseRevision
      const activity = await this.ctx.waterfall('workspace/session-activity', { sessionId: agent.session.id }, () => Promise.resolve([]))
      if (this.stopping || !this.archivedSessions.has(agent.session.id) || this.handles.get(id) !== handle) return
      if (agent.status !== 'idle' || agent.session.seq !== revision || this.releaseRevision !== generation) continue
      // Disposal clears the inbox and owned jobs: preserve queued input and job output.
      if (agent.inbox.nextTurn.length || agent.inbox.nextStep.length
        || agent.ctx.get('jobs')?.list(agent.session.id).some((job: { owner?: SessionId }) => job.owner === agent.session.id)
        || activity.length) return
      // No await between the final activity check and starting native teardown.
      await this.disposeHandle(handle)
      return
    }
  }

  /**
   * Reconsider archived idle handles after an explicit project reconciliation.
   */
  reconcileResources(): void { this.releaseIdleHandles() }

  /**
   * Observe the already-owned continuation through result persistence and standalone bookkeeping.
   */
  private observeSettlement(context: CallContext, run: RunView, completion: Promise<unknown>,
    messageId: string | null, standalone: boolean, uncertain = false): void {
    void diagnosticRunSettlement({ path: 'src/dsh-integration/execution/runtime.ts' },
      { workspaceId: context.workspaceId, projectPath: context.projectRoot, taskId: run.taskId,
        stepId: run.stepId, runId: run.id, sessionId: run.sessionId }, messageId, async () => {
        try {
          await completion
          if (this.stopping) return 'cancelled'
          await this.onSettled(context, run)
          return 'completed'
        } finally {
          if (standalone) {
            this.active.delete(run.id)
            this.work.initial.delete(run.sessionId)
            this.releaseIdleHandles()
          }
        }
      }).catch(error => this.ctx.get('logger')?.warn(
      `AICraft ${uncertain ? 'uncertain run' : 'run'} observation failed: ${String(error)}`))
  }


  /**
   * Validate the installed host composition and actual caller before native admission.
   */
  private services(context: CallContext, kind: LaunchKind): unknown[] {
    const required = ['agents', 'agentPresets', 'sessionData', 'sessionProjections', 'sessionPersistence', 'sessionQuery', 'agentLoop']
    const services = required.map(name => this.ctx.get(name))
    const missing = required.filter((_name, index) => !services[index])
    if (missing.length) throw withUiMessage(new OperationRefusal('dependency-unavailable', `The host is missing required native execution services: ${missing.join(', ')}`), ownMessage({ key: 'reasonTheHostIsMissingRequiredNativeExecutionServicesValue0', params: { value0: missing.join(', ') } }))
    if (typeof this.trackStatistics !== 'function') throw withUiMessage(new OperationRefusal('dependency-unavailable', 'Early executor accounting is unavailable'), ownMessage({ key: 'reasonEarlyExecutorAccountingIsUnavailable' }))
    services.push(this.trackStatistics, this.ctx.get('profileContext'), this.ctx.get('llm'), this.ctx.get('sessionTitle'))
    if (context.source === 'agent') {
      const caller = context.callerRef && this.resolveCaller(context.callerRef)
      if (!caller || this.ctx.agents.get(caller.session.id) !== caller || caller.session.id !== context.callerSessionId) throw withUiMessage(new OperationRefusal('access-denied', 'The actual calling agent is no longer live'), ownMessage({ key: 'reasonTheActualCallingAgentIsNoLongerLive' }))
      services.push(caller)
    }
    if (kind === 'spawn-in-process') {
      const runtime = this.ctx.get('subagents'), provider = runtime?.getProvider('spawn')
      if (!provider || provider.name !== 'spawn') throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The host must provide the exact spawn backend'), ownMessage({ key: 'reasonTheHostMustProvideTheExactSpawnBackend' }))
      if (provider.continuable !== true) throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The spawn backend cannot prepare a continuable executor'), ownMessage({ key: 'reasonTheSpawnBackendCannotPrepareAContinuableExecutor' }))
      if (provider.inheritsParentContext !== false) throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The spawn backend does not guarantee a fresh conversation'), ownMessage({ key: 'reasonTheSpawnBackendDoesNotGuaranteeAFreshConversation' }))
      if (provider.capabilities?.agentOptions !== true) throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The spawn backend cannot select explicit executor model options'), ownMessage({ key: 'reasonTheSpawnBackendCannotSelectExplicitExecutorModelOptions' }))
      if (provider.capabilities?.agentPreset !== true) throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The spawn backend cannot select an explicit executor preset'),
        ownMessage({ key: 'reasonCannotSelectExecutorPreset' }))
      services.push(runtime, provider)
    }
    return services.map(nativeIdentity)
  }

  /** Check native launch readiness and install accounting for the reserved executor.
   */
  async admit(context: CallContext, signal: AbortSignal, kind: LaunchKind): Promise<ExecutionAdmission> {
    signal.throwIfAborted()
    const identity = {}, services = this.services(context, kind)
    const sessionId = `session-${randomUUID()}`
    const profile = this.profileOwner?.()
    const preset = await this.resolvePreset(profile)
    if (preset !== null) await this.requireAvailablePreset(preset)
    const token: NativeAdmission = { context, kind, services, sessionId, preset, profile, accountingFailed: false }
    token.unlisten = this.ctx.on('agent/created', async ({ agent, signal: creation }) => {
      if (agent.session.id !== sessionId || !token.prepared) return undefined
      try {
        // Standalone execution preserves the profile default.
        if (kind === 'spawn-in-process') setSandboxMode(agent.session, context.permissions.mode)
        await this.trackStatistics!(agent)
        resolveProject(this.ctx, context.workspaceId, context.projectRoot)
        const workspace = this.ctx.workspaceRegistry.get(brandString<WorkspaceId>(context.workspaceId))
        if (!workspace) throw withUiMessage(new Error('The original workspace disappeared before dispatch'), ownMessage({ key: 'reasonTheOriginalWorkspaceDisappearedBeforeDispatch' }))
        await attachSession(workspace, agent.session.id, creation)
        resolveProject(this.ctx, context.workspaceId, context.projectRoot)
        this.ctx.sessionTitle.rename(agent.session, token.prepared.sessionTitle)
      } catch (error) { token.accountingFailed = true; throw error }
      return undefined
    })
    if (typeof token.unlisten !== 'function') throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The awaited executor creation listener is unavailable'), ownMessage({ key: 'reasonTheAwaitedExecutorCreationListenerIsUnavailable' }))
    this.admissions.set(identity, token)
    return { identity, sessionId }
  }

  /** Prepare the immutable standalone assignment before registering its native message ID.
   */
  prepareMessage(admission: ExecutionAdmission, content: PreparedRun['content']): string | null {
    const token = this.admissions.get(admission.identity)!
    if (token.kind === 'spawn-in-process') return null
    token.message = createUserMessage({ content, source: { kind: 'user' } })
    return token.message.id
  }

  /** Apply the profile permission to a new executor only.*/
  private async resolvePreset(profile?: LaunchProfile): Promise<ExecutorPreset | null> {
    const allowed = await profile?.launchPermission()
    if (allowed == null) return null
    return allowed ? 'aicraft-edt-mcp' : 'standard'
  }

  /** Refuse a preset whose native composition has a known failure.
   */
  private async requireAvailablePreset(preset: ExecutorPreset): Promise<void> {
    const { broken } = await this.ctx.agentPresets.resolve(preset)
    if (broken !== undefined) {
      throw withUiMessage(new OperationRefusal('dependency-unavailable', `Executor preset "${preset}" is unavailable: ${broken}`),
        ownMessage({ key: 'reasonExecutorPresetUnavailable', params: { preset }, details: [broken] }))
    }
  }

  /** Release the reserved admission and its addressed creation listener.
   */
  releaseAdmission(admission: ExecutionAdmission): void {
    const token = this.admissions.get(admission.identity)
    if (!token) return
    token.prepared = undefined
    this.admissions.delete(admission.identity)
    try { token.unlisten?.() }
    catch (error) { this.ctx.get('logger')?.warn(`AICraft creation listener release failed: ${String(error)}`) }
  }

  /** Dispatch the prepared launch through its admitted native execution path.
   */
  async start(context: CallContext, prepared: PreparedRun, signal: AbortSignal): Promise<OperationResult<{ messageId: string }>> {
    const run = prepared.run
    let invoked = false, handle: AgentHandle | undefined
    const token = this.admissions.get(prepared.admission.identity)
    try {
      signal.throwIfAborted()
      const kind = run.executionBackend!.kind
      const services = this.services(context, kind)
      if (!token || token.context !== context || token.kind !== kind || token.services.some((service, index) => service !== services[index])) throw withUiMessage(new OperationRefusal('dependency-unavailable', 'Native execution services changed after admission'), ownMessage({ key: 'reasonNativeExecutionServicesChangedAfterAdmission' }))
      if (run.sessionId !== token.sessionId || (token.message?.id ?? null) !== run.initialTurn?.messageId) throw withUiMessage(new OperationRefusal('state-conflict', 'The reserved executor identity changed before dispatch'), ownMessage({ key: 'reasonTheReservedExecutorIdentityChangedBeforeDispatch' }))
      // Persist the refusal for the original attempt through the normal dispatch result.
      if (token.preset === null) throw unavailableEdtPresetPermission()
      if (!token.profile) throw unavailableEdtPresetProfile()
      const preset = token.preset
      await this.requireAvailablePreset(preset)
      if (!sameModel(await this.resolveModel(prepared.originalModel, signal), run.model)) {
        throw withUiMessage(new OperationRefusal('version-conflict', 'The resolved model changed during launch preparation'),
          ownMessage({ key: 'reasonResolvedModelChangedDuringLaunch' }))
      }
      const selected = { provider: run.model.provider, model: run.model.model,
        ...(run.model.reasoningEffort === null ? kind === 'spawn-in-process' ? { reasoningEffort: undefined } : {}
          : { reasoningEffort: ReasoningEffortId(run.model.reasoningEffort) }) }
      const sessionId = brandString<SessionId>(run.sessionId)
      /** Recheck the saved route and profile before handing the prepared executor to DSH.*/
      const dispatch = async (verifyProfile: () => Promise<void>) => {
        const stage = await this.readCurrentStage(context, run, signal)
        if (run.request?.modelOverride === null && !sameModel(stage.model, prepared.originalModel)) {
          throw withUiMessage(new OperationRefusal('version-conflict', 'The stage model assignment changed during launch preparation'),
            ownMessage({ key: 'reasonTheStageModelAssignmentChangedDuringLaunchPreparation' }))
        }
        await verifyProfile()
        if (token.profile !== this.profileOwner?.()) {
          throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The active EDT-MCP profile changed during launch preparation'),
            ownMessage({ key: 'reasonEdtPresetProfileChangedDuringLaunch' }))
        }
        signal.throwIfAborted()
        const currentServices = this.services(context, kind)
        if (token.services.some((service, index) => service !== currentServices[index])) {
          throw withUiMessage(new OperationRefusal('dependency-unavailable', 'Native execution services changed after admission'),
            ownMessage({ key: 'reasonNativeExecutionServicesChangedAfterAdmission' }))
        }
        resolveProject(this.ctx, context.workspaceId, context.projectRoot)
        token.prepared = prepared
        diagnosticAccepted({ workspaceId: context.workspaceId, taskId: run.taskId, stepId: run.stepId, runId: run.id,
          sessionId: run.sessionId })
        this.work.pending.add(run.sessionId)
        if (kind === 'spawn-in-process') {
          // DSH keeps the live title configuration private in TypeScript.
          const titleConfig = Reflect.get(this.ctx.sessionTitle, 'config') as { maxTitleBytes: number }
          const label = normalizeSessionTitle(prepared.sessionTitle, titleConfig.maxTitleBytes)
          const parent = this.resolveCaller(context.callerRef!)!
          const subagents = this.ctx.get('subagents')!
          invoked = true
          const pending = subagents.startActivation({ provider: 'spawn', childId: sessionId, label, delivery: 'parent', signal,
            parent, cwd: context.projectRoot, prompt: prepared.content, agentOptions: selected, agentPreset: preset })
          void pending.catch(() => undefined)
          return { kind: 'spawn-in-process' as const, pending }
        }
        const pending = this.createOwned(run.id, sessionId, signal, signal => this.ctx.agents.create({ sessionId,
          meta: { cwd: context.projectRoot, agentPreset: preset },
          agentOptions: selected, signal, setup: async (agentCtx, agent) => {
            await this.ctx.agentPresets.mount(agentCtx, preset)
            installModelSelection(agentCtx)
            agent.session.append('model/selection', selected)
          } }))
        void pending.catch(() => undefined)
        return { kind: 'standalone' as const, pending }
      }
      const native = await token.profile.fenceLaunch(signal, preset === 'aicraft-edt-mcp', dispatch)
      if (native.kind === 'spawn-in-process') {
        const activation = await native.pending
        diagnosticEvent('native.execution-accepted', { messageId: activation.messageId, callId: context.callId,
          callerSessionId: context.callerSessionId }, { path: 'src/dsh-integration/execution/runtime.ts' })
        this.observeSettlement(context, run, activation.result, activation.messageId, false)
        return { operationStatus: 'confirmed', value: { messageId: activation.messageId } }
      }
      handle = await native.pending
      signal.throwIfAborted()
      if (this.handles.get(run.id) !== handle || this.disposals.has(run.sessionId)) throw new Error('Executor was stopped')
      resolveProject(this.ctx, context.workspaceId, context.projectRoot)
      this.active.add(run.id)
      this.work.initial.add(run.sessionId)
      const message = token.message!
      invoked = true
      handle.agent.followup(message)
      diagnosticEvent('native.execution-accepted', { messageId: message.id, callId: context.callId,
        callerSessionId: context.callerSessionId }, { path: 'src/dsh-integration/execution/runtime.ts' })
      this.observeSettlement(context, run, handle.agent.whenIdle(), message.id, true)
      return { operationStatus: 'confirmed', value: { messageId: message.id } }
    } catch (error) {
      diagnosticEvent('native.execution-failure', { callId: context.callId, callerSessionId: context.callerSessionId,
        sessionId: run.sessionId, acceptanceMayHaveStarted: invoked && !token?.accountingFailed, error: diagnosticFailure(error) }, { path: 'src/dsh-integration/execution/runtime.ts' })
      if (!invoked || token?.accountingFailed || nativeRefusal(error, ['UNAUTHORIZED', 'DUPLICATE_CHILD', 'ACTIVATION_LIMIT_REACHED', 'UNSUPPORTED_CAPABILITY', 'DRAINING', 'ACTIVATION_CLOSING', 'PRESET_UNAVAILABLE', 'PROVIDER_CHANGED'])) {
        if (handle) {
          try { if (this.handles.has(run.id)) await this.disposeHandle(handle) }
          catch (failure) { this.ctx.get('logger')?.warn(`AICraft refused executor release failed: ${String(failure)}`) }
        }
        this.work.initial.delete(run.sessionId)
        return { operationStatus: 'rejected', problem: { ...operationProblem(context, error), code: error instanceof OperationRefusal ? error.code : 'dependency-unavailable' } }
      }
      if (handle) {
        this.observeSettlement(context, run, handle.agent.whenIdle(), run.initialTurn?.messageId ?? null, true, true)
      }
      return { operationStatus: 'unknown', problem: operationProblem(context, error), verification: verification(context, run.taskId!, { attemptId: run.attemptId }) }
    } finally {
      this.work.pending.delete(run.sessionId)
      this.releaseAdmission(prepared.admission)
    }
  }

}
