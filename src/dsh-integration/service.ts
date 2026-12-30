/**
 * FILE: plugin/src/dsh-integration/service.ts
 * DESCRIPTION: Route shared panel and agent operations to domain owners
 */
import { ownMessage, withUiMessage, messageOf, externalMessage } from '../ui-message.ts'
import { diagnosticAccepted, diagnosticAdmission, diagnosticContext, diagnosticEvent, diagnosticOperation } from './diagnostics.ts'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { CallContext, CallerRef, LaunchKind, MessageRef, OperationResult, RunObservation } from '../step-execution/types.ts'
import type { StepData, TaskChangeConfirmation } from '../task-management/types.ts'
import { mutationResult, readResult } from './operation-result.ts'
import { OperationRefusal, operationProblem } from '../operation-problem.ts'
import { Service, type Context } from '@deepseek-ai/cordis'
import type { } from '@deepseek-ai/dsh-agent-preset-registry'
import type { } from '@deepseek-ai/dsh-api-session-controller/types'
import type { } from '@deepseek-ai/dsh-fs'
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { } from '@deepseek-ai/dsh-session-query'
import type { } from '@deepseek-ai/dsh-session-title'
import type { } from '@deepseek-ai/dsh-subprocess'
import { Remote,RemoteError,TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { } from '@deepseek-ai/dsh-workspace'
import { tariffStatus } from '../execution-accounting/pricing.ts'
import type { TariffStatus } from '../types.ts'
import { StatisticsController } from '../execution-accounting/statistics.ts'
import { saveProcess } from '../project-settings/processes.ts'
import { listProcessTemplates, readProcessTemplate } from '../project-settings/process-templates.ts'
import type { ProcessView } from '../project-settings/types.ts'
import { hasAicraftProject,prepareProject } from '../project-settings/project.ts'
import { deleteRole,saveRole } from '../project-settings/roles.ts'
import { openProjectRules } from '../project-settings/rules.ts'
import { aicraftIntroduction } from '../project-settings/introduction.ts'
import { agentResultNotes, readAgentHelp } from './agent-help.ts'
import type { ToolSchema } from '@deepseek-ai/dsh-llm'
import { readSettings } from '../project-settings/settings.ts'
import { setStepModel } from '../step-execution/models.ts'
import { defaultStepPrompt,openStepPrompt } from '../step-execution/prompts.ts'
import { RunController } from '../step-execution/runs.ts'
import { TaskCreationRefusal } from '../task-management/creation-result.ts'
import { createTask,updateTask } from '../task-management/commands.ts'
import type { CreateTaskRequest,TaskCreationConfirmation,ExecutionStatistics,InitializeProjectRequest,MaterialDocument,MaterialGroup,ProcessDefinition,ProcessDocument,ProcessTemplateLanguage,ProjectChange,ProjectPresence,ProjectSettings,ProjectView,RoleDocument,RunModel,TaskSnapshot } from '../types.ts'
import { deleteStepMaterials } from '../work-materials/cleanup.ts'
import { listMaterials,readMaterial,saveMaterial } from '../work-materials/materials.ts'
import type { Config } from './config.ts'
import { remoteDirectory, resolveProject, workspaceForAgent } from './project-context.ts'
import { readProject,readTaskView } from './project-view.ts'
import { lookupTask, readTaskSnapshot, taskSnapshotRefusal } from '../task-management/queries.ts'
import type { AgentHelp, DiagnosticContext } from './types.ts'
import { TaskAssistants } from './task-assistants.ts'
import type { AssistantChange, AssistantOpenResult } from './types.ts'
import { ProjectWatch } from './project-watch.ts'
import { presentationErrors } from './presentation-errors.ts'
import type { McpProfile } from '../mcp-access/mcp-profile.ts'
import { once } from 'node:events'
import { McpBinding } from './mcp-binding.ts'
import { readEdtMcpSkills } from './edt-mcp-skills.ts'
import { actionIdSchema, noPackagedSkills } from '../mcp-access/mcp-profile-data.ts'
import type { BundledEdtMcpSkill, McpPanelSnapshot, McpProfileAction, McpProfileView, PackagedSkillAvailability } from '../mcp-access/mcp-profile-data.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** AICraft operations shared by the panel and future agent tools. */
    aicraft: AicraftService
  }
}
/**
 * Server operations shared by the AICraft panel and actual agent callers.
 */
export class AicraftService extends TypertRemoteService {
  /** Project identity and filesystem operations are provided by DSH. */
  static inject: string[] = ['workspaceRegistry', 'fs', 'subprocess', 'agents', 'agentPresets', 'sessionQuery', 'sessionTitle', 'llm', 'sessionProjections']
  private readonly mcp = new McpBinding()
  /** Route settings and launch admission to the same group.*/
  private get mcpProfile(): McpProfile | undefined { return this.mcp.current?.profile }
  private readonly runs: RunController
  private readonly statisticsController: StatisticsController
  private readonly projectWatch: ProjectWatch
  private readonly assistants = new TaskAssistants()
  private readonly callers = new WeakMap<CallerRef, Agent>()
  /**
   * @param ctx - Owning Cordis plugin context.
   * @param config - Validated operation limits.
   */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'aicraft')
    this.statisticsController = new StatisticsController(ctx,config.lockWaitMs)
    this.applyCostPreference(config.calculateDeepSeekCost.get())
    this.runs = new RunController(ctx, config, agent => this.statisticsController.track(agent), (model, signal) =>
      resolveModel(ctx, model, signal), ref => this.callers.get(ref), () => this.mcpProfile)
    this.projectWatch = new ProjectWatch(ctx, config)
    this.mcp.install(ctx)
  }

  /** Publish operations only after the owned accounting registration is ready.
   */
  protected async [Service.init](): Promise<void> { await this.statisticsController.ready }

  /** Wait for the bound group before preparing a chat.*/
  async waitForSkillProfile(): Promise<void> { await this.mcp.wait() }

  /** Read the confirmed selection synchronously at a native turn boundary.*/
  packagedSkillAvailability(): PackagedSkillAvailability { return this.mcpProfile?.skillAvailability() ?? noPackagedSkills }

  /** Invalidate cached skill discovery after the confirmed selection changes.*/
  observeSkillAvailability(notify: () => void): () => void {
    return this.mcp.observe(notify)
  }

  /**
   * START_METHOD_readMcpProfile
   * Read the active DSH profile and optionally reconcile one of its actions.
   */
  @Remote
  async readMcpProfile(actionId?: string): Promise<McpProfileView> {
    const id = actionIdSchema.safeParse(actionId).data
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'readMcpProfile' }, {}, async () => {
      diagnosticAccepted({ actionId: id })
      const result: McpProfileView = await (this.mcpProfile?.read(id) ?? {
        revision: '', mode: false, presetEnabled: false, edtPresetAllowed: null, connections: [], disableNames: [], outcome: 'unavailable', reason: 'profile',
      })
      const actionResult = id ? result.actionResult ?? { id, outcome: 'unknown' as const } : undefined
      diagnosticEvent('operation.result', {
        outcome: result.outcome, reason: result.reason, actionId: id, actionOutcome: actionResult?.outcome,
      })
      return { ...result, actionResult }
    }, result => result.outcome === 'unavailable' ? 'operation.failed' : 'operation.completed')
  }

  // END_METHOD_readMcpProfile

  /**
   * START_METHOD_readEdtMcpSkills
   * Report the packaged skill catalog regardless of the current permission.
   */
  @Remote
  async readEdtMcpSkills(): Promise<BundledEdtMcpSkill[]> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'readEdtMcpSkills' }, {}, () => readEdtMcpSkills(this.ctx))
  }
  // END_METHOD_readEdtMcpSkills

  /**
   * START_METHOD_changeMcpProfile
   * Apply one revision-fenced profile setting.
   */
  @Remote
  async changeMcpProfile(action: McpProfileAction): Promise<McpProfileView> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'changeMcpProfile' }, {}, async () => {
      const id = actionIdSchema.safeParse(action.id).data
      const result: McpProfileView = await (this.mcpProfile?.change(action) ?? {
        revision: '', mode: false, presetEnabled: false, edtPresetAllowed: null, connections: [], disableNames: [], outcome: 'unavailable', reason: 'profile',
        delivery: id ? { id, status: 'refused', reason: 'profile' } : undefined,
        actionResult: id ? { id, outcome: 'unknown' } : undefined,
      })
      const { actionResult, delivery } = result
      diagnosticEvent('operation.result', {
        actionId: actionResult?.id, outcome: actionResult?.outcome, reason: actionResult?.reason,
        deliveryStatus: delivery?.status, deliveryReason: delivery?.status === 'refused' ? delivery.reason : undefined,
      })
      return result
    }, (result) => {
      if (result.delivery?.status === 'refused') return 'operation.rejected'
      const actionResult = result.actionResult
      if (actionResult?.outcome === 'confirmed') return 'operation.completed'
      if (actionResult?.outcome === 'rejected' && actionResult.reason !== 'operation' && actionResult.reason !== 'credentials') {
        return 'operation.rejected'
      }
      return 'operation.failed'
    })
  }

  // END_METHOD_changeMcpProfile

  /** Stream the current profile's display snapshot without accepting a project or profile path.
   */
  @Remote({ mode: 'stream' })
  async *mcpPanelChanges(signal: AbortSignal): AsyncIterable<McpPanelSnapshot> {
    if (signal.aborted) return
    const profile = this.mcpProfile
    if (profile) yield* profile.follow(signal)
    else {
      yield { state: 'unavailable' }
      if (!signal.aborted) await once(signal, 'abort')
    }
  }

  /** Create one named assistant chat for this panel.*/
  @Remote
  openTaskAssistant(workspaceId: string, mainDirectory: string, clientId: string, title: string,
    signal: AbortSignal): Promise<AssistantOpenResult> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts' }, { workspaceId }, () =>
      this.assistants.open(this.ctx, this.config, workspaceId, mainDirectory, clientId, title, signal, () => this.mcpProfile,
        model => resolveModel(this.ctx, model, signal), (id, owner, create) => this.runs.createAssistant(id, owner, create)),
    result => result.operationStatus === 'confirmed' ? 'operation.completed'
      : result.operationStatus === 'rejected' ? 'operation.rejected' : 'operation.failed')
  }

  /** Observe confirmations independently of the visible project.*/
  @Remote({ mode: 'stream' })
  taskAssistantChanges(clientId: string, signal: AbortSignal): AsyncIterable<AssistantChange> {
    return this.assistants.follow(clientId, signal)
  }

  /**
   * START_METHOD_AicraftService.changes
   * One event-driven project subscription, independent of the selected chat.
   */
  @Remote({ mode: 'stream' })
  @presentationErrors
  changes(workspaceId: string, mainDirectory: string, taskId: string | null, signal: AbortSignal): AsyncIterable<ProjectChange> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.changes' },
      { workspaceId, taskId }, () => this.projectPath(workspaceId, mainDirectory))
    return this.projectWatch.follow(cwd, taskId, signal)
  }
  // END_METHOD_AicraftService.changes

  /**
   * START_METHOD_AicraftService.status
   * Confirm that the AICraft server service is reachable.
   * @returns The stable connection status.
   */
  @Remote
  @presentationErrors
  status(): string {
    return 'connected'
  }
  // END_METHOD_AicraftService.status

  /**
   * START_METHOD_AicraftService.projects
   * Inspect project directories for icons in the workspace picker.
   * @param signal - Caller cancellation.
   * @returns Presence information for every registered workspace.
   */
  @Remote
  @presentationErrors
  projects(signal: AbortSignal): Promise<(ProjectPresence & { mainDirectory: string })[]> {
    return Promise.all(this.ctx.workspaceRegistry.list().map(async (workspace) => {
      const mainDirectory = this.ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)
      try {
        if (remoteDirectory(this.ctx, mainDirectory)) return { workspaceId: workspace.id, mainDirectory, remote: true, hasAicraft: false }
        const hasAicraft = await hasAicraftProject(this.ctx.fs, this.projectPath(workspace.id, mainDirectory), signal)
        return { workspaceId: workspace.id, mainDirectory, hasAicraft }
      } catch (error) {
        signal.throwIfAborted()
        if (error instanceof Error && (error.name === 'AbortError' || 'code' in error && error.code === 'FS_ABORTED')) throw error
        const reason = messageOf(error) ?? externalMessage('projectReadFailed', error)
        const source = resolve(mainDirectory, '.aicraft')
        throw withUiMessage(new Error(`${source}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }),
          { ...reason, details: [source, ...reason.details ?? []] })
      }
    }))
  }
  // END_METHOD_AicraftService.projects

  /**
   * START_METHOD_AicraftService.task
   * Read task state for an explicitly selected DSH project.
   * @param workspaceId - Registered DSH Workspace identity, never an arbitrary path.
   * @param signal - Caller cancellation injected by Remote API.
   * @returns The project's current task snapshot.
   */
  @Remote
  @presentationErrors
  async task(workspaceId: string, mainDirectory: string, signal: AbortSignal): Promise<TaskSnapshot> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.task' }, { workspaceId: workspaceId }, async () => {
      return readTaskView(this.ctx.fs, this.projectPath(workspaceId, mainDirectory), signal)

    })
  }
  // END_METHOD_AicraftService.task

  /**
   * START_METHOD_AicraftService.statistics
   * Fetch derived task or executor-tree statistics separately from project/UI loading.
   */
  @Remote
  @presentationErrors
  statistics(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    sessionId: string | null,
    includeCost: boolean | undefined,
    signal: AbortSignal,
  ): Promise<ExecutionStatistics> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.statistics' },
      { workspaceId, taskId, sessionId }, () => this.projectPath(workspaceId, mainDirectory))
    return this.statisticsController.read(cwd, taskId, sessionId, signal, includeCost)
  }
  // END_METHOD_AicraftService.statistics

  /** Apply the confirmed choice published by the configuration owner.*/
  applyCostPreference(enabled: boolean): void {
    void this.statisticsController.setCostEnabled(enabled).catch(error =>
      this.ctx.get('logger')?.warn(`AICraft cost projection could not be updated: ${String(error)}`))
  }

  /**
   * START_METHOD_AicraftService.costStatus
   * Read the current tariff for this profile using the server clock.
   */
  @Remote
  @presentationErrors
  costStatus(signal: AbortSignal): Promise<TariffStatus> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.costStatus' }, {}, async () => {
      signal.throwIfAborted()
      return tariffStatus(Date.now(), this.statisticsController.costChoice)
    })
  }
  // END_METHOD_AicraftService.costStatus

  private projectPath(workspaceId: string, mainDirectory: string): string { return resolveProject(this.ctx, workspaceId, mainDirectory) }

  /**
   * Keep actual caller identity and the common outcome in the existing diagnostic channel.
   */
  private forCall<T>(context: CallContext, execute: () => Promise<T>, subject: Partial<DiagnosticContext> = {}): Promise<T> {
    return diagnosticContext({ workspaceId: context.workspaceId, projectPath: context.projectRoot,
      callId: context.callId, callerSessionId: context.callerSessionId, taskId: undefined, stepId: undefined,
      runId: undefined, sessionId: undefined, ...subject }, () => diagnosticOperation(
      { path: 'src/dsh-integration/service.ts' }, {}, async () => {
        const result = await execute()
        if (typeof result === 'object' && result !== null && 'operationStatus' in result) {
          const value = result as { operationStatus: unknown; problem?: unknown; refreshIssue?: unknown }
          diagnosticEvent('operation.result', { outcome: value.operationStatus, ...(value.problem ? { problem: value.problem } : {}),
            ...(value.refreshIssue ? { refreshIssue: value.refreshIssue } : {}) })
        }
        return result
      }))
  }

  /** Build trusted references from the actual tool execution, never model parameters.
   */
  contextForAgent(workspaceId: string, agent: Agent, callId: string, standing: SandboxExecutionPolicy): CallContext {
    const policy = this.ctx.get('execHostPolicy') as { currentHost(session: Agent['session']): { kind: string } } | undefined
    const owner = this.ctx.workspaceRegistry.resolveBySession(agent.session.id)
    if (owner && owner.id !== workspaceId || policy && policy.currentHost(agent.session).kind !== 'local') {
      throw new OperationRefusal('access-denied', 'The caller must belong to the original local project')
    }
    const projectRoot = this.projectPath(workspaceId, agent.session.header.cwd!)
    if (!agent.session.header.cwd || resolve(agent.session.header.cwd) !== resolve(projectRoot)
      || resolve(standing.workspaceRoot) !== resolve(projectRoot)) throw withUiMessage(new OperationRefusal('access-denied', 'The actual caller and standing policy must belong to the registered project'), ownMessage({ key: 'reasonTheActualCallerAndStandingPolicyMustBelongToTheRegisteredProje' }))
    const callerRef = {} as CallerRef
    this.callers.set(callerRef, agent)
    return { workspaceId, projectRoot, source: 'agent', callId, callerSessionId: agent.session.id, callerRef,
      permissions: { mode: standing.mode, workspaceRoot: standing.workspaceRoot } }
  }

  /**
   * Build trusted panel context for the registered project without inventing a caller session.
   */
  private panelContext(workspaceId: string, mainDirectory: string): CallContext {
    const projectRoot = this.projectPath(workspaceId, mainDirectory)
    return { workspaceId, projectRoot, source: 'panel', callId: randomUUID(), callerSessionId: null, callerRef: null,
      permissions: { mode: 'workspace-write', workspaceRoot: projectRoot } }
  }

  /** Return an established address refusal before invoking the owner of the mutation.
   */
  private panelOperation<T>(workspaceId: string, mainDirectory: string,
    execute: (context: CallContext) => Promise<OperationResult<T>>): Promise<OperationResult<T>> {
    let context: CallContext
    try { context = this.panelContext(workspaceId, mainDirectory) }
    catch (error) {
      if (!(error instanceof OperationRefusal)) throw error
      const callId = randomUUID()
      return diagnosticOperation({ path: 'src/dsh-integration/service.ts' }, { workspaceId, callId }, async () => {
        const problem = operationProblem({ callId }, error)
        diagnosticEvent('operation.result', { outcome: 'rejected', problem })
        return { operationStatus: 'rejected' as const, problem }
      }, () => 'operation.rejected')
    }
    return execute(context)
  }

  /**
   * Select only a fully read, unambiguous open task without history or material projections.
   */
  private async openTaskForAgent(context: CallContext, signal: AbortSignal,
    { allowEmpty = false, legacyTitles = 'always' }: { allowEmpty?: boolean; legacyTitles?: 'always' | 'on-conflict' } = {}) {
    const snapshot = await readTaskSnapshot(this.ctx.fs, context.projectRoot, signal, false, legacyTitles)
    const refusal = taskSnapshotRefusal(snapshot)
    if (refusal) throw refusal
    const task = snapshot.tasks[0]
    if (!task && !allowEmpty) throw withUiMessage(new OperationRefusal('not-found', 'No task is open in the calling project'), ownMessage({ key: 'reasonNoTaskIsOpenInTheCallingProject' }))
    return task
  }

  /** Expose only established query outcomes. DSH retains cancellation and delivery failures.
   */
  private agentReadResult<T>(context: CallContext, read: () => Promise<T>): Promise<OperationResult<T>> {
    return this.forCall<OperationResult<T>>(context, async () => {
      try { return { operationStatus: 'confirmed', value: await read() } }
      catch (error) {
        if (!(error instanceof OperationRefusal)) throw error
        return { operationStatus: 'rejected', problem: operationProblem(context, error) }
      }
    })
  }

  /** Request a complete catalog in the caller's registered project.
   */
  listTemplatesForAgent(context: CallContext, signal: AbortSignal): Promise<OperationResult<ProcessView[]>> {
    return this.agentReadResult(context, () => listProcessTemplates(this.ctx.fs, context.projectRoot, signal))
  }

  /** Project only the agreed definition fields, preserving stage order and optional description.
   */
  readTemplateForAgent(context: CallContext, processId: string, signal: AbortSignal): Promise<OperationResult<{
    id: string
    name: string
    language: ProcessTemplateLanguage
    steps: { id: string; title: string; description?: string; role: string; model: RunModel }[]
  }>> {
    return this.agentReadResult(context, async () => {
      const { id, definition } = await readProcessTemplate(this.ctx.fs, context.projectRoot, processId, signal)
      return { id, name: definition.name, language: definition.language,
        steps: definition.steps.map(({ id, title, description, role, model }) => ({
          id, title, ...(description === undefined ? {} : { description }), role,
          model: { provider: model.provider, model: model.model, reasoningEffort: model.reasoningEffort },
        })) }
    })
  }

  /** Return the shared publication outcome before any independent project refresh.
   */
  createTaskForAgent(context: CallContext, request: CreateTaskRequest, signal: AbortSignal):
  Promise<OperationResult<TaskCreationConfirmation>> {
    return this.forCall<OperationResult<TaskCreationConfirmation>>(context, async () => {
      try {
        const assistant = this.assistants.caller(this.ctx, context, this.callers.get(context.callerRef!))
        if (assistant?.created || assistant?.creating) throw new OperationRefusal('state-conflict',
          'This task assistant is already associated with a creation request')
        if (assistant) assistant.creating = true
        try {
          const value = await createTask(this.ctx.fs, this.ctx.subprocess, context.projectRoot, request, this.config, signal,
            readProject, assistant?.preparation)
          if (assistant) this.assistants.created(assistant, value.taskIdentifier)
          return { operationStatus: 'confirmed', value }
        } finally { if (assistant) assistant.creating = false }
      } catch (error) {
        signal.throwIfAborted()
        if (error instanceof TaskCreationRefusal || error instanceof OperationRefusal) {
          const problem = operationProblem(context, error)
          return { operationStatus: 'rejected', problem: { ...problem, message: `This request did not create a task. ${problem.message}` } }
        }
        if (error instanceof Error && (error.name === 'AbortError' || 'code' in error && error.code === 'FS_ABORTED')) throw error
        const problem = operationProblem(context, new Error('Could not confirm task creation after a file system error.', { cause: error }))
        return { operationStatus: 'unknown', problem, verification: { operation: 'task', workspaceId: context.workspaceId, taskId: request.taskIdentifier } }
      }
    }, { taskId: request.taskIdentifier })
  }

  /** Select only the requested task's public fields without reconciling runs.
   */
  getTaskForAgent(context: CallContext, taskId: string, signal: AbortSignal): Promise<OperationResult<{
    taskId: string
    title: string
    status: 'open' | 'completed' | 'cancelled'
    stepStates: { id: string; status: StepData['status'] }[]
  }>> {
    return this.agentReadResult(context, async () => {
      const task = await lookupTask(this.ctx.fs, context.projectRoot, taskId, signal)
      return { taskId: task.taskId, title: task.title, status: task.status,
        stepStates: task.stepStates.map(({ id, status }) => ({ id, status })) }
    })
  }

  /**
   * Read the actual current stage; the panel's last-done selection is irrelevant.
   */
  stepForAgent(context: CallContext, signal: AbortSignal): Promise<OperationResult<string | null>> {
    return this.forCall(context, () => readResult(context, async () =>
      (await this.openTaskForAgent(context, signal, { legacyTitles: 'on-conflict' }))!.steps.find(step => step.status === 'current')?.id ?? null))
  }

  /**
   * Read the unchanged framework description from its settings owner.
   */
  private readHelpDescription(): string { return aicraftIntroduction }

  /**
   * Read the mandatory explanation independently of task or execution state.
   */
  private readHelpResultNotes(): string { return agentResultNotes }

  /**
   * Return fresh help for the trusted actual caller without reading or admitting task work.
   */
  helpForAgent(context: CallContext, catalog: (agent: Agent) => ToolSchema[], signal: AbortSignal): Promise<OperationResult<AgentHelp>> {
    return this.forCall(context, () => readResult(context, async () => {
      signal.throwIfAborted()
      const agent = context.callerRef && this.callers.get(context.callerRef)
      if (!agent || agent.session.id !== context.callerSessionId) throw withUiMessage(new OperationRefusal('access-denied', 'AICraft help requires the actual calling agent'), ownMessage({ key: 'reasonAICraftHelpRequiresTheActualCallingAgent' }))
      const result = readAgentHelp(() => this.readHelpDescription(), () => catalog(agent), () => this.readHelpResultNotes())
      signal.throwIfAborted()
      return result
    }))
  }

  /** The same task-state owner serves panel and actual agent callers.
   */
  changeTask(context: CallContext, taskId: string, operation: TaskChangeConfirmation['operation'], stepId: string | null,
    signal: AbortSignal, fromStepId?: string,
    expected?: { expectedStep: string | null }): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.forCall(context, async () => {
      return mutationResult(context, { workspaceId: context.workspaceId, taskId, operation: 'task' }, progress =>
        updateTask(this.ctx.fs, this.ctx.subprocess, context.projectRoot, taskId, operation, stepId, this.config, signal,
          fromStepId, run => this.runs.isActive(run, context), readProject, progress,
          () => this.runs.hasCallerActivity(context, signal), expected))

    }, { taskId, stepId: stepId ?? undefined })
  }

  /**
   * START_METHOD_AicraftService.project
   * Read project readiness, process choices, current branch and task state.
   * @param workspaceId - Registered DSH project identity.
   * @param signal - Caller cancellation.
   * @returns Project state suitable for creation controls.
   */
  @Remote
  @presentationErrors
  async project(workspaceId: string, mainDirectory: string, signal: AbortSignal): Promise<ProjectView> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.project' }, { workspaceId: workspaceId }, async () => {
      const cwd = this.projectPath(workspaceId, mainDirectory)
      await this.runs.reconcile(cwd)
      return readProject(this.ctx.fs, this.ctx.subprocess, cwd, this.config, signal)

    })
  }
  // END_METHOD_AicraftService.project

  /**
   * Read the open task ID and all saved stages with their actual states.
   */
  projectForAgent(context: CallContext, signal: AbortSignal): Promise<OperationResult<{
    openTaskId: string | null
    steps: { id: string; description: string; status: StepData['status'] }[]
  }>> {
    return this.forCall(context, () => readResult(context, async () => {
      const task = await this.openTaskForAgent(context, signal, { allowEmpty: true })
      return { openTaskId: task?.id ?? null, steps: task?.steps.map(step => ({
        id: step.id, description: step.description ?? `Execute the assignment for stage '${step.id}' using role '${step.role}'.`,
        status: step.status,
      })) ?? [] }
    }))
  }

  /**
   * Apply a guarded agent transition through the common task owner and original selected task.
   */
  async moveStepForAgent(context: CallContext, action: 'complete' | 'skip' | 'goto' | 'return',
    expectedStep: string | null, targetStep: string | undefined, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.forCall<OperationResult<TaskChangeConfirmation>>(context, async () => {
      const selected = await readResult(context, async () => {
        if (!['complete', 'skip', 'goto', 'return'].includes(action)
          || (action !== 'goto' && expectedStep === null)
          || (['goto', 'return'].includes(action) ? !targetStep : targetStep !== undefined)) throw withUiMessage(new OperationRefusal('invalid-input', 'expectedStep and targetStep do not match the selected action'), ownMessage({ key: 'reasonExpectedStepAndTargetStepDoNotMatchTheSelectedAction' }))
        return (await this.openTaskForAgent(context, signal))!
      })
      if (selected.operationStatus !== 'confirmed') return selected
      return this.changeTask(context, selected.value.id, action, action === 'complete' || action === 'skip' ? expectedStep : targetStep!,
        signal, action === 'return' ? expectedStep! : undefined, { expectedStep })
    })
  }

  /**
   * Resolve the open task once before the shared owner rechecks its identity under lock.
   */
  async closeTaskForAgent(context: CallContext, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.forCall<OperationResult<TaskChangeConfirmation>>(context, async () => {
      const selected = await readResult(context, async () => (await this.openTaskForAgent(context, signal))!)
      if (selected.operationStatus !== 'confirmed') return selected
      return this.changeTask(context, selected.value.id, 'close', null, signal)
    })
  }


  /**
   * START_METHOD_AicraftService.materials
   * List documents in the selected project, independently of the chat session.
   */
  @Remote
  @presentationErrors
  materials(workspaceId: string, mainDirectory: string, taskId: string | null, signal: AbortSignal): Promise<MaterialGroup[]> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.materials' },
      { workspaceId, taskId }, () => this.projectPath(workspaceId, mainDirectory))
    return listMaterials(this.ctx.fs, cwd, taskId, signal)
  }
  // END_METHOD_AicraftService.materials

  /**
   * START_METHOD_AicraftService.material
   * Read one project material without modifying it.
   */
  @Remote
  @presentationErrors
  async material(workspaceId: string, mainDirectory: string, path: string, signal: AbortSignal): Promise<MaterialDocument> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.material' }, { workspaceId: workspaceId }, async () => {
      const cwd = this.projectPath(workspaceId, mainDirectory)
      const document = await readMaterial(this.ctx.fs, cwd, path, signal)
      const snapshot = await readTaskSnapshot(this.ctx.fs, cwd, signal, false)
      return { ...document, readOnly: snapshot.openTasks.length > 1 }

    })
  }
  // END_METHOD_AicraftService.material

  /**
   * START_METHOD_AicraftService.projectRules
   * Open shared project rules, adopting the current filename on explicit request.
   */
  @Remote
  @presentationErrors
  projectRules(workspaceId: string, mainDirectory: string, signal: AbortSignal): Promise<MaterialDocument> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.projectRules' },
      { workspaceId }, () => this.projectPath(workspaceId, mainDirectory))
    return openProjectRules(this.ctx.fs, cwd, this.config.lockWaitMs, signal)
  }
  // END_METHOD_AicraftService.projectRules

  /**
   * START_METHOD_AicraftService.saveMaterial
   * Save existing Markdown with an optimistic file version guard.
   */
  @Remote
  @presentationErrors
  saveMaterial(
    workspaceId: string, mainDirectory: string,
    path: string,
    text: string,
    version: string,
    signal: AbortSignal,
  ): Promise<OperationResult<MaterialDocument>> {
    return this.panelOperation(workspaceId, mainDirectory, context =>
      this.saveMaterialForCall(context, path, text, version, signal))
  }
  // END_METHOD_AicraftService.saveMaterial

  /** Connect versioned material saving to the common mutation result.
   */
  saveMaterialForCall(context: CallContext, path: string, text: string, version: string,
    signal: AbortSignal): Promise<OperationResult<MaterialDocument>> {
    return this.forCall(context, async () => {
      return mutationResult(context, { workspaceId: context.workspaceId, taskId: '', operation: 'material', path }, progress =>
        saveMaterial(this.ctx.fs, context.projectRoot, path, text, version, this.config.lockWaitMs, signal, progress))

    }, {})
  }

  /**
   * START_METHOD_AicraftService.setStepModel
   * Save the model used by subsequent runs of this task step.
   */
  @Remote
  @presentationErrors
  async setStepModel(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    stepId: string,
    model: RunModel,
    signal: AbortSignal,
  ): Promise<ProjectView> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.setStepModel' }, { workspaceId: workspaceId, taskId: taskId, stepId: stepId }, async () => {
      const cwd = this.projectPath(workspaceId, mainDirectory)
      await setStepModel(this.ctx.fs, this.config.lockWaitMs, this.runs.isActive, cwd, taskId, stepId, model, signal, (model,
        signal) => resolveModel(this.ctx, model, signal))
      return readProject(this.ctx.fs, this.ctx.subprocess, cwd, this.config, signal)

    })
  }
  // END_METHOD_AicraftService.setStepModel

  /**
   * START_METHOD_AicraftService.deleteStepMaterials
   * Delete step outputs only after the panel's explicit confirmation.
   */
  @Remote
  @presentationErrors
  async deleteStepMaterials(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    stepId: string,
    signal: AbortSignal,
  ): Promise<ProjectView> {
    return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.deleteStepMaterials' }, { workspaceId: workspaceId, taskId: taskId, stepId: stepId }, async () => {
      const cwd = this.projectPath(workspaceId, mainDirectory)
      await deleteStepMaterials(this.ctx.fs, this.config.lockWaitMs, this.runs.isActive, cwd, taskId, stepId, signal)
      return readProject(this.ctx.fs, this.ctx.subprocess, cwd, this.config, signal)

    })
  }
  // END_METHOD_AicraftService.deleteStepMaterials

  /**
   * START_METHOD_AicraftService.settings
   * Read editable project process templates and available roles.
   */
  @Remote
  @presentationErrors
  settings(workspaceId: string, mainDirectory: string, signal: AbortSignal): Promise<ProjectSettings> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.settings' },
      { workspaceId }, () => this.projectPath(workspaceId, mainDirectory))
    return readSettings(this.ctx.fs, cwd, signal)
  }
  // END_METHOD_AicraftService.settings

  /**
   * START_METHOD_AicraftService.saveProcess
   * Persist a project process template without changing existing tasks.
   */
  @Remote
  @presentationErrors
  saveProcess(
    workspaceId: string, mainDirectory: string,
    id: string,
    definition: ProcessDefinition,
    version: string | null,
    templateLanguage: ProcessTemplateLanguage | null,
    signal: AbortSignal,
  ): Promise<ProcessDocument> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.saveProcess' },
      { workspaceId }, () => this.projectPath(workspaceId, mainDirectory))
    return saveProcess(this.ctx.fs, cwd, id, definition, version, this.config.lockWaitMs, signal,
      templateLanguage)
  }
  // END_METHOD_AicraftService.saveProcess

  /**
   * START_METHOD_AicraftService.saveRole
   * Save project role instructions without replacing stale edits.
   */
  @Remote
  @presentationErrors
  saveRole(
    workspaceId: string, mainDirectory: string,
    id: string,
    text: string,
    version: string | null,
    signal: AbortSignal,
  ): Promise<RoleDocument> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.saveRole' },
      { workspaceId }, () => this.projectPath(workspaceId, mainDirectory))
    return saveRole(this.ctx.fs, cwd, id, text, version, this.config.lockWaitMs, signal)
  }
  // END_METHOD_AicraftService.saveRole

  /**
   * START_METHOD_AicraftService.deleteRole
   * Remove the selected role instruction after version and access checks.
   */
  @Remote
  @presentationErrors
  deleteRole(
    workspaceId: string, mainDirectory: string,
    id: string,
    version: string,
    signal: AbortSignal,
  ): Promise<void> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.deleteRole' },
      { workspaceId }, () => this.projectPath(workspaceId, mainDirectory))
    return deleteRole(this.ctx.fs, cwd, id, version, this.config.lockWaitMs, signal)
  }
  // END_METHOD_AicraftService.deleteRole

  /**
   * START_METHOD_AicraftService.stepPrompt
   * Read or create the editable step prompt, preserving the owner's publication outcome at the Remote boundary.
   */
  @Remote
  @presentationErrors
  async stepPrompt(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    stepId: string,
    signal: AbortSignal,
  ): Promise<string> {
    const context = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.stepPrompt' },
      { workspaceId, taskId, stepId }, () => this.panelContext(workspaceId, mainDirectory))
    const path = `.aicraft/tasks/${taskId}/${stepId}/input-prompt.md`
    const result = await mutationResult<string>(context, { workspaceId, taskId, operation: 'material', path }, async (progress) => {
      const text = await openStepPrompt(this.ctx.fs, this.config.lockWaitMs, context.projectRoot, taskId, stepId, signal,
        undefined, { submitting: () => progress.submitting(), confirmed: document => progress.confirmed(document.text),
          lastConfirmed: state => progress.lastConfirmed?.(state) })
      progress.confirmed(text)
    })
    if (result.operationStatus === 'confirmed') return result.value
    const message = result.operationStatus === 'unknown'
      ? `${result.problem.message} Outcome unknown. Check the original assignment at ${path}; do not repeat the change.`
      : result.problem.message
    throw new RemoteError('aicraft/prompt-not-confirmed', message, result)
  }
  // END_METHOD_AicraftService.stepPrompt

  /**
   * START_METHOD_AicraftService.defaultStepPrompt
   * Generate default editor text without saving; preserve the loaded file version.
   */
  @Remote
  @presentationErrors
  defaultStepPrompt(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    stepId: string,
    version: string,
    signal: AbortSignal,
  ): Promise<MaterialDocument> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.defaultStepPrompt' },
      { workspaceId, taskId, stepId }, () => this.projectPath(workspaceId, mainDirectory))
    return defaultStepPrompt(this.ctx.fs, this.config.lockWaitMs, cwd,
      taskId, stepId, version, signal)
  }
  // END_METHOD_AicraftService.defaultStepPrompt

  /**
   * START_METHOD_AicraftService.startStep
   * Launch the current stage in a new independent session.
   * @param workspaceId - Registered project identity.
   * @param taskId - Current task identity.
   * @param stepId - Current running stage.
   * @param model - Optional per-run model override.
   * @param signal - Creation cancellation.
   * @returns Durable executor link, without accepting the stage.
   */
  @Remote
  @presentationErrors
  startStep(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    stepId: string,
    model: RunModel | null,
    attemptId: string,
    signal: AbortSignal,
  ): Promise<OperationResult<RunObservation>> {
    return this.panelOperation(workspaceId, mainDirectory, context =>
      this.runs.start(context, taskId, stepId, attemptId, model, signal, 'standalone'))
  }
  // END_METHOD_AicraftService.startStep

  /**
   * START_METHOD_AicraftService.startStepForAgent
   * Authorized agent entry using the selected native launch kind.
   */
  async startStepForAgent(context: CallContext, expectedStep: string, attemptId: string,
    signal: AbortSignal, kind: LaunchKind = 'spawn-in-process'): Promise<OperationResult<RunObservation>> {
    return this.forCall<OperationResult<RunObservation>>(context, async () => {
      const selected = await readResult(context, async () => (await this.openTaskForAgent(context, signal))!)
      if (selected.operationStatus !== 'confirmed') return selected
      let assistant
      try { assistant = this.assistants.caller(this.ctx, context, this.callers.get(context.callerRef!)) }
      catch (error) {
        if (!(error instanceof OperationRefusal)) throw error
        return { operationStatus: 'rejected', problem: operationProblem(context, error) }
      }
      if (assistant && (kind !== 'standalone' || assistant.created?.taskId !== selected.value.id)) {
        const reason = !assistant.created ? 'The task assistant has no confirmed task'
          : kind !== 'standalone' ? 'The task assistant requires standalone=true'
            : 'The open task differs from the task created by this assistant'
        return { operationStatus: 'rejected', problem: operationProblem(context, new OperationRefusal('state-conflict', reason)) }
      }
      const original = assistant ? { ...context, assistantTaskId: assistant.created!.taskId } : context
      return this.forCall(original, () => this.runs.start(original, selected.value.id, expectedStep, attemptId, null, signal, kind,
        assistant ? run => this.assistants.launched(assistant, run) : undefined), { taskId: selected.value.id, stepId: expectedStep })
    })
  }
  // END_METHOD_AicraftService.startStepForAgent

  /** START_METHOD_AicraftService.run
   * Read one attempt without reconciliation or execution.
   */
  @Remote
  @presentationErrors
  run(workspaceId: string, mainDirectory: string, taskId: string, runId: string | null, attemptId: string | null,
    expectedWorkspaceId: string | null, messageRef: MessageRef | null, signal: AbortSignal): Promise<OperationResult<RunObservation>> {
    const context = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.run' },
      { workspaceId, taskId, runId: runId ?? undefined }, () => this.panelContext(workspaceId, mainDirectory))
    return this.observeRunForCall(context, taskId, runId, attemptId,
      expectedWorkspaceId, messageRef, signal)
  }

  // END_METHOD_AicraftService.run

  /** Route either transport to the shared saved-attempt observation.
   */
  observeRunForCall(context: CallContext, taskId: string, runId: string | null, attemptId: string | null,
    expectedWorkspaceId: string | null, messageRef: MessageRef | null, signal: AbortSignal): Promise<OperationResult<RunObservation>> {
    return this.forCall(context, async () => {
      return this.runs.observe(context, taskId, { ...(runId === null ? {} : { runId }),
        ...(attemptId === null ? {} : { attemptId }) }, signal, expectedWorkspaceId ?? undefined, messageRef ?? undefined)

    }, { taskId, runId: runId ?? undefined })
  }

  /**
   * Read one original attempt of the selected open task without choosing a later run.
   */
  async checkRunForAgent(context: CallContext, runId: string | undefined, attemptId: string | undefined,
    signal: AbortSignal): Promise<OperationResult<RunObservation>> {
    return this.forCall<OperationResult<RunObservation>>(context, async () => {
      const selected = await readResult(context, async () => {
        if ((runId === undefined) === (attemptId === undefined)) throw withUiMessage(new OperationRefusal('invalid-input', 'Specify exactly one runId or attemptId'), ownMessage({ key: 'reasonSpecifyExactlyOneRunIdOrAttemptId' }))
        return (await this.openTaskForAgent(context, signal))!
      })
      if (selected.operationStatus !== 'confirmed') return selected
      const result = await this.observeRunForCall(context, selected.value.id, runId ?? null, attemptId ?? null, null, null, signal)
      if (result.operationStatus !== 'confirmed') return result
      const observed = result.value
      if (observed.availability.executor.state === 'unavailable' || !observed.activity.selected.complete) {
        const reason = observed.availability.executor.reason ?? (observed.activity.selected.reasons.join('; ') || 'The executor source could not be completely observed')
        return { operationStatus: 'unknown', problem: operationProblem(context, new Error(reason)),
          verification: { workspaceId: context.workspaceId, taskId: selected.value.id, operation: 'run', ...(runId === undefined ? { attemptId } : { runId }) },
          lastConfirmedState: { runId: observed.link.id, stepId: observed.link.stepId,
            ...(observed.link.dispatch === undefined || observed.link.dispatch.phase === 'accepted' || observed.availability.executor.state === 'available'
              ? { sessionId: observed.link.sessionId } : {}),
            initialAssignmentStatus: observed.initialOutcome.state, conversationActivity: observed.activity.selected.state } }
      }
      return result
    })
  }

  /**
   * START_METHOD_AicraftService.prepare
   * Prepare missing project files without overwriting existing materials.
   * @param workspaceId - Registered DSH project identity.
   * @param signal - Caller cancellation.
   * @returns Updated project state.
   */
  @Remote
  @presentationErrors
  prepare(workspaceId: string, mainDirectory: string, request: InitializeProjectRequest, signal: AbortSignal): Promise<ProjectView> {
    const cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.prepare' },
      { workspaceId }, () => this.projectPath(workspaceId, mainDirectory))
    return prepareProject(this.ctx.fs, this.ctx.subprocess, cwd,
      this.config, signal, request, readProject)
  }
  // END_METHOD_AicraftService.prepare

  /**
   * START_METHOD_AicraftService.createTask
   * Create one open task in the selected project.
   * @param workspaceId - Registered DSH project identity.
   * @param request - Task title, selected process and requirements.
   * @param signal - Caller cancellation.
   * @returns Publication confirmation; full project state is read separately.
   */
  @Remote
  @presentationErrors
  async createTask(workspaceId: string, mainDirectory: string, request: CreateTaskRequest,
    signal: AbortSignal): Promise<TaskCreationConfirmation> {
    try {
      let cwd: string
      try { cwd = diagnosticAdmission({ path: 'src/dsh-integration/service.ts', method: 'AicraftService.createTask' },
        { workspaceId, taskId: request.taskIdentifier }, () => this.projectPath(workspaceId, mainDirectory)) }
      catch (error) {
        if (!(error instanceof OperationRefusal)) throw error
        throw new TaskCreationRefusal(request.taskIdentifier, error, false)
      }
      return await createTask(this.ctx.fs, this.ctx.subprocess, cwd, request, this.config, signal, readProject)
    } catch (error) { throw creationFailure(error) }
  }
  // END_METHOD_AicraftService.createTask

  /**
   * START_METHOD_AicraftService.workspaceForAgent
   * Resolve the registered project matching the calling agent's working directory.
   */
  workspaceForAgent(agent: Agent): Promise<string> { return workspaceForAgent(this.ctx, agent) }
  // END_METHOD_AicraftService.workspaceForAgent

  /**
   * START_METHOD_AicraftService.completeStep
   * Complete the current step and select the next pending stage without closing the task.
   * @param workspaceId - Registered project.
   * @param taskId - Current task identity.
   * @param stepId - Current running stage.
   * @param signal - Caller cancellation.
   * @returns Updated project state.
   */
  @Remote
  @presentationErrors
  completeStep(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    stepId: string,
    signal: AbortSignal,
  ): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.panelOperation(workspaceId, mainDirectory, context =>
      this.changeTask(context, taskId, 'complete', stepId, signal))
  }
  // END_METHOD_AicraftService.completeStep

  /**
   * START_METHOD_AicraftService.goToStep
   * Select a step without resetting the other stages; the previous current stage becomes pending.
   */
  @Remote
  @presentationErrors
  goToStep(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    stepId: string,
    signal: AbortSignal,
  ): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.panelOperation(workspaceId, mainDirectory, context =>
      this.changeTask(context, taskId, 'goto', stepId, signal))
  }
  // END_METHOD_AicraftService.goToStep

  /**
   * START_METHOD_AicraftService.returnStep
   * Return from a row to an eligible earlier step, preserving excluded stages and materials.
   */
  @Remote
  @presentationErrors
  returnStep(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    fromStepId: string,
    stepId: string,
    signal: AbortSignal,
  ): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.panelOperation(workspaceId, mainDirectory, context =>
      this.changeTask(context, taskId, 'return', stepId, signal, fromStepId))
  }
  // END_METHOD_AicraftService.returnStep

  /**
   * START_METHOD_AicraftService.skipStep
   * Skip the current step and select the next pending stage, keeping all materials.
   */
  @Remote
  @presentationErrors
  skipStep(
    workspaceId: string, mainDirectory: string,
    taskId: string,
    stepId: string,
    signal: AbortSignal,
  ): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.panelOperation(workspaceId, mainDirectory, context =>
      this.changeTask(context, taskId, 'skip', stepId, signal))
  }
  // END_METHOD_AicraftService.skipStep

  /**
   * START_METHOD_AicraftService.closeTask
   * Close a task without deleting materials or performing Git mutations.
   * @param workspaceId - Registered project.
   * @param taskId - Current task identity.
   * @param signal - Caller cancellation.
   * @returns Updated project state.
   */
  @Remote
  @presentationErrors
  closeTask(workspaceId: string, mainDirectory: string, taskId: string,
    signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.panelOperation(workspaceId, mainDirectory, context =>
      this.changeTask(context, taskId, 'close', null, signal))
  }
  // END_METHOD_AicraftService.closeTask

  /**
   * START_METHOD_AicraftService.reopenTask
   * Reopen a closed task without resetting stages, artifacts or executor history.
   */
  @Remote
  @presentationErrors
  reopenTask(workspaceId: string, mainDirectory: string, taskId: string,
    signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>> {
    return this.panelOperation(workspaceId, mainDirectory, context =>
      this.changeTask(context, taskId, 'reopen', null, signal))
  }
  // END_METHOD_AicraftService.reopenTask

}
/**
 * START_METHOD_resolveModel
 * Resolve the explicit model assignment with DSH without substituting a default route.
 */
export async function resolveModel(ctx: Context, assignment: RunModel, signal: AbortSignal): Promise<RunModel> {
  return diagnosticOperation({ path: 'src/dsh-integration/service.ts', method: 'resolveModel' }, {  }, async () => {
    const selection = { provider: assignment.provider, model: assignment.model, ...(assignment.reasoningEffort === null ? {} :
      { reasoningEffort: ReasoningEffortId(assignment.reasoningEffort) }) }
    const resolved = await ctx.llm.resolveCallConfig(selection, signal)
    return { provider: resolved.provider, model: resolved.model, reasoningEffort: resolved.reasoningEffort ?? null }

  })
}
// END_METHOD_resolveModel

/** Translate only a refusal proven by the task publication owner.
 */
function creationFailure(error: unknown): unknown {
  if (error instanceof TaskCreationRefusal) return new RemoteError('aicraft/task-not-created', error.message,
    { taskIdentifier: error.taskIdentifier, outcome: 'not-created',
      ...(error.blockedByOpenTasks ? { blockedByOpenTasks: true } : {}),
      ...(messageOf(error) ? { uiMessage: messageOf(error) } : {}) }, { cause: error })
  return error
}
