/**
 * FILE: plugin/src/dsh-integration/task-assistants.ts
 * DESCRIPTION: Create independent assistants and route confirmed actions to their originating clients
 */
import type { Context } from '@deepseek-ai/cordis'
import { installModelSelection, type Agent, type AgentHandle } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import { randomUUID } from 'node:crypto'
import { withUiMessage, ownMessage } from '../ui-message.ts'
import { OperationRefusal, operationProblem } from '../operation-problem.ts'
import { unavailableEdtPresetPermission, unavailableEdtPresetProfile } from '../mcp-access/mcp-profile.ts'
import { sameModel } from '../step-execution/domain/run-state.ts'
import type { CallContext, RunModel, RunView, TaskPreparation } from '../step-execution/types.ts'
import { assistantValues } from './assistant-profile.ts'
import type { Config } from './config.ts'
import { diagnosticAccepted, diagnosticEvent } from './diagnostics.ts'
import { nativeIdentity, type LaunchProfile } from './execution/runtime.ts'
import { resolveProject, attachSession } from './project-context.ts'
import type { AssistantChange, AssistantCreated, AssistantOpenResult } from './types.ts'

interface Assistant {
  agent: Agent
  workspaceId: string
  clientId: string
  preparation: TaskPreparation
  creating: boolean
  created?: AssistantCreated
}

type Update = Exclude<AssistantChange, { kind: 'ready' }>

/** Hold authority only for the lifetime of the actual DSH agent.
 */
export class TaskAssistants {
  private readonly live = new Map<string, Assistant>()
  private readonly subscribers = new Set<(client: string, event: Update) => void>()

  /** Bind by instance, session and project even across Cordis tracing boundaries.
   */
  caller(ctx: Context, context: CallContext, agent: Agent | undefined): Assistant | undefined {
    const assistant = context.callerSessionId && this.live.get(context.callerSessionId)
    if (!assistant) return
    if (!agent || nativeIdentity(agent) !== nativeIdentity(assistant.agent)
      || nativeIdentity(ctx.agents.get(agent.session.id)) !== nativeIdentity(agent)
      || agent.session.id !== context.callerSessionId || assistant.workspaceId !== context.workspaceId
      || agent.session.header.cwd !== context.projectRoot || resolveProject(ctx, context.workspaceId,
      context.projectRoot) !== context.projectRoot) {
      throw new OperationRefusal('access-denied', 'The original task assistant or its project is no longer available')
    }
    return assistant
  }

  /** Create and attach one named chat, with the instruction confined to its unpublished scope.
   */
  async open(ctx: Context, config: Config, workspaceId: string, mainDirectory: string, clientId: string, title: string, signal: AbortSignal,
    profileOwner: () => LaunchProfile | undefined, resolveModel: (selection: RunModel) => Promise<RunModel>,
    own: (id: string, signal: AbortSignal,
      create: (owner: AbortSignal) => Promise<AgentHandle>) => Promise<AgentHandle>): Promise<AssistantOpenResult> {
    const callId = randomUUID()
    const sessionId = brandString<SessionId>('session-' + randomUUID())
    let submitted = false, initializationFailed = false, attached = false
    let instance: Agent | undefined
    let off: (() => void) | undefined
    try {
      if (![workspaceId, clientId, title].every(value => typeof value === 'string' && value.trim())) {
        throw new OperationRefusal('invalid-input', 'Workspace, client ID and assistant title are required')
      }
      const cwd = resolveProject(ctx, workspaceId, mainDirectory)
      const settings = () => assistantValues({ assistantModel: config.assistantModel.get(),
        assistantInstruction: config.assistantInstruction.get() })
      const initial = settings()
      if (!initial || initial.assistantModel.kind !== 'selected' || initial.missing.length) {
        throw withUiMessage(new OperationRefusal('dependency-unavailable', 'Task assistant settings are unavailable or incomplete'),
          ownMessage({ key: 'assistantReadFailed' }))
      }
      const route = initial.assistantModel
      const services = () => [ctx.agents, ctx.agentPresets, ctx.llm, ctx.workspaceRegistry, ctx.get('profileContext'),
        ctx.get('agentLoop'), ctx.get('sessionPersistence'), ctx.get('sessionTitle')].map(nativeIdentity)
      const owners = services()
      const profile = profileOwner()
      if (!profile) throw unavailableEdtPresetProfile()
      if (owners.some(owner => !owner)) throw withUiMessage(new OperationRefusal('dependency-unavailable', 'Required DSH services are unavailable'),
        ownMessage({ key: 'assistantServices' }))
      const project = await ctx.fs.lstat('.', { cwd }, signal)
      if (project?.type !== 'directory') throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The project directory is unavailable'),
        ownMessage({ key: 'reasonTheFilesystemProviderCannotReadThisProject' }))
      const enabled = await profile.launchPermission()
      if (enabled == null) throw unavailableEdtPresetPermission()
      const preset = enabled ? 'aicraft-edt-mcp' : 'standard'
      const { broken } = await ctx.agentPresets.resolve(preset)
      if (broken !== undefined) throw withUiMessage(new OperationRefusal('dependency-unavailable', 'Assistant preset unavailable: ' + broken),
        ownMessage({ key: 'assistantPreset', details: [preset, String(broken)] }))
      const model = await resolveModel(route)
      const selected = { provider: model.provider, model: model.model,
        ...(model.reasoningEffort === null ? {} : { reasoningEffort: ReasoningEffortId(model.reasoningEffort) }) }
      const workspace = () => {
        if (resolveProject(ctx, workspaceId, mainDirectory) !== cwd) throw withUiMessage(new OperationRefusal('state-conflict', 'The project directory changed'),
          ownMessage({ key: 'assistantWrongProject' }))
        return ctx.workspaceRegistry.get(brandString<WorkspaceId>(workspaceId))!
      }
      off = ctx.on('agent/created', async ({ agent, signal: creation }) => {
        if (agent.session.id !== sessionId) return
        try {
          if (nativeIdentity(agent) !== nativeIdentity(instance)) throw withUiMessage(new Error('The task assistant identity changed'),
            ownMessage({ key: 'assistantUnverified' }))
          await attachSession(workspace(), sessionId, creation)
          attached = true
        } catch (error) { initializationFailed = true; throw error }
      })
      const { pending } = await profile.fenceLaunch(signal, enabled, async (verify) => {
        await verify()
        signal.throwIfAborted()
        if (profile !== profileOwner()) throw unavailableEdtPresetProfile()
        if (services().some((service, i) => service !== owners[i])) throw withUiMessage(
          new OperationRefusal('dependency-unavailable', 'Required DSH services changed'), ownMessage({ key: 'assistantServices' }))
        workspace()
        const current = settings()
        if (!current || current.assistantModel.kind !== 'selected' || !sameModel(route, current.assistantModel)
          || current.assistantInstruction !== initial.assistantInstruction) {
          throw withUiMessage(new OperationRefusal('version-conflict', 'The task assistant settings changed before creation'),
            ownMessage({ key: 'assistantConflict' }))
        }
        diagnosticAccepted({ workspaceId, sessionId })
        submitted = true
        const pending = own(sessionId, signal, signal => ctx.agents.create({ sessionId, meta: { cwd,
          agentPreset: preset }, agentOptions: selected, signal,
        setup: async (agentCtx, agent) => {
          instance = agent
          try {
            const pinned = ctx.sessionTitle.rename(agent.session, title)
            if (pinned.title !== title || pinned.source.kind !== 'user') {
              throw withUiMessage(new Error('Assistant title was not pinned'), ownMessage({ key: 'assistantUnverified' }))
            }
            await ctx.agentPresets.mount(agentCtx, preset)
            installModelSelection(agentCtx)
            agent.session.append('model/selection', selected)
            agentCtx.systemPrompt.section({ name: 'aicraft-task-assistant', interpolate: false,
              order: agentCtx.systemPrompt.getSectionOrder('MCP_SERVERS'),
              text: '<task-creation-assistant>\n' + initial.assistantInstruction + '\n</task-creation-assistant>' })
            agentCtx.effect(() => () => { this.live.delete(sessionId) }, 'aicraft: task assistant authority')
          } catch (error) { initializationFailed = true; throw error }
        } }))
        void pending.catch(() => undefined)
        return { pending }
      })
      const handle = await pending
      const agent = handle.agent
      if (!attached || agent.session.id !== sessionId || agent.session.header.cwd !== cwd
        || nativeIdentity(instance) !== nativeIdentity(agent) || nativeIdentity(ctx.agents.get(sessionId)) !== nativeIdentity(agent)
        || !workspace().sessionIds.includes(sessionId)) throw withUiMessage(
        new Error('Could not confirm the published assistant and its project'), ownMessage({ key: 'assistantUnverified' }))
      this.live.set(sessionId, { agent, workspaceId, clientId, creating: false,
        preparation: { sessionId, startedAt: new Date(agent.session.header.createdAt).toISOString(), model } })
      diagnosticEvent('assistant.opened', { workspaceId, sessionId })
      return { operationStatus: 'confirmed', value: { workspaceId, assistantSessionId: sessionId } }
    } catch (error) {
      const problem = operationProblem({ callId }, error)
      // A refused DSH factory rolls back publication. A live or attached session rules out such a refusal.
      if (submitted && !initializationFailed && (attached || !ctx.agents || ctx.agents.get(sessionId))) {
        return { operationStatus: 'unknown', problem: { ...problem, code: 'outcome-unknown' } }
      }
      return { operationStatus: 'rejected', problem: { ...problem, code: error instanceof OperationRefusal ? error.code : 'dependency-unavailable' } }
    } finally { off?.() }
  }

  /** Retain only the confirmed task address for replay.*/
  created(assistant: Assistant, taskId: string) {
    const event: AssistantCreated = { kind: 'created', workspaceId: assistant.workspaceId,
      assistantSessionId: assistant.preparation.sessionId, taskId }
    assistant.created = event
    for (const subscriber of this.subscribers) subscriber(assistant.clientId, event)
  }

  /** Notify the originating client of a fresh accepted launch only.*/
  launched(assistant: Assistant, run: RunView) {
    const event: Update = { ...assistant.created!, kind: 'launched', runId: run.id, sessionId: run.sessionId }
    for (const subscriber of this.subscribers) subscriber(assistant.clientId, event)
  }

  /** Subscribe before the initial snapshot and release the pending wait on cancellation.
   */
  async *follow(clientId: string, signal: AbortSignal): AsyncIterable<AssistantChange> {
    if (!clientId.trim()) throw new OperationRefusal('invalid-input', 'A client ID is required')
    if (signal.aborted) return
    const queue: Update[] = []
    let wake: (() => void) | undefined
    const receive = (client: string, event: Update) => {
      if (client !== clientId) return
      queue.push(event)
      wake?.()
    }
    const stop = () => { this.subscribers.delete(receive); wake?.() }
    this.subscribers.add(receive)
    signal.addEventListener('abort', stop, { once: true })
    try {
      yield { kind: 'ready', created: [...this.live.values()].flatMap(item =>
        item.clientId === clientId && item.created ? [item.created] : []) }
      while (!signal.aborted) {
        if (queue.length) yield queue.shift()!
        else await new Promise<void>((resolve) => { wake = resolve })
      }
    } finally { signal.removeEventListener('abort', stop); stop() }
  }
}
