/**
 * FILE: plugin/src/client/logic/panel-model.ts
 * DESCRIPTION: Own project and task context, observation, command execution and diagnostics for the panel
 */
import type { CreateTaskRequest, InitializeProjectRequest, ProjectChange, ProjectPresence, ProjectView, RunModel, SessionActivity, TaskView } from 'dsh-aicraft/types'
import type { ProjectSelectionSnapshot } from '../../dsh-integration/profile-snapshot.ts'
import { messageOf } from '../../ui-message.ts'
import { AssistantEntry, type AssistantPorts } from './assistant-entry.ts'
import { freeze } from './freeze.ts'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { changeProject, dispatch, panelActions, type PanelCommand, type PanelState } from './action-availability.ts'
import { observeProject, type ProjectObservationPorts } from './project-observation.ts'
import { ProjectSelectionController, type ProjectSelectionPorts } from './project-selection.ts'
import { awaitingCreation, creationHistory, creationRefusal, latestCreation, type TaskCreationAttempt, type TaskCreationPorts } from './task-creation.ts'
import { executorLaunches, type LaunchAttempt, type ExecutorStartPorts, type ExecutorCheckPorts } from './executor-launch.ts'

/** External operations consumed by the project context of the panel.
 */
export interface PanelProjectPorts extends ProjectSelectionPorts {
  /** Read connectivity of the AICraft service.*/
  checkConnection(): Promise<string>
  /** Read AICraft presence in the registered projects.*/
  loadProjects(signal: AbortSignal): Promise<ProjectPresence[]>
}

/** Commands consumed by the panel model.
 */
export interface PanelCommandPorts {
  prepareProject(workspaceId: string, request: InitializeProjectRequest): Promise<ProjectView>
  goToStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>
  returnStep(workspaceId: string, taskId: string, fromStepId: string, stepId: string): Promise<ProjectView>
  skipStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>
  completeStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>
  reopenTask(workspaceId: string, taskId: string): Promise<ProjectView>
  closeTask(workspaceId: string, taskId: string): Promise<ProjectView>
  setStepModel(workspaceId: string, taskId: string, stepId: string, model: RunModel): Promise<ProjectView>
  deleteStepMaterials(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>
  showStepPrompt(workspaceId: string, workspaceTitle: string, taskId: string, stepId: string): Promise<void>
  openProjectRules(workspaceId: string, workspaceTitle: string): Promise<void>
}

type ModelPorts = PanelProjectPorts & ProjectObservationPorts & PanelCommandPorts & TaskCreationPorts
  & ExecutorStartPorts & ExecutorCheckPorts & { assistant: AssistantPorts }
type Mutation =
  | { kind: 'prepare'; request: InitializeProjectRequest }
  | { kind: 'close' | 'reopen'; taskId: string }
  | { kind: 'goto' | 'skip' | 'complete' | 'delete-materials'; taskId: string; stepId: string }
  | { kind: 'return'; taskId: string; stepId: string; targetId: string }
  | { kind: 'set-model'; taskId: string; stepId: string; model: RunModel }
  | { kind: 'prompt'; taskId: string; stepId: string; workspaceTitle: string }
type CommandResult = { project?: ProjectView; error?: Notice }
type CreationOutcome = Exclude<TaskCreationAttempt['outcome'], 'sending'>
type Activity = Record<string, SessionActivity & { completed: string }>
type Phase = 'idle' | 'loading' | 'ready' | 'failed'

/** One committed update from the React bridge.*/
export interface PanelProjectFacts {
  readonly workspaces: readonly { workspaceId: string; contextId: string }[]
  readonly registryReady: boolean
  readonly preference: ProjectSelectionSnapshot
  readonly conversationProjectId: string | null
  readonly connectionGeneration: number | null
  readonly visible: boolean
  readonly launchBlockVisible: boolean
}

/** Retained project context, original creation outcome and independent diagnostics.
 */
export interface PanelSnapshot {
  readonly projectId: string | null
  readonly workspaceId: string | null
  readonly projectLocation: 'unknown' | 'local' | 'remote'
  readonly projectPresence: readonly Readonly<ProjectPresence>[]
  readonly projectsError: Readonly<Notice> | null
  readonly connectionError: Readonly<Notice> | null
  readonly project: ProjectView | null
  readonly viewedTask: TaskView | undefined
  readonly assistantSelection: number
  readonly reading: boolean
  readonly readError: Readonly<Notice> | null
  readonly watchError: Readonly<Notice> | null
  readonly watchReady: boolean
  readonly sessionActivity: Readonly<Activity>
  readonly refresh: number
  readonly artifactRevision: number
  readonly settingsRevision: number
  readonly manualRefreshing: boolean
  readonly operation: 'idle' | PanelCommand['kind']
  readonly operationError: Readonly<{ projectId: string; message: Readonly<Notice> }> | null
  readonly creation: Readonly<TaskCreationAttempt> | undefined
  readonly launch: Readonly<LaunchAttempt> | undefined
  readonly canCheckLaunch: boolean
  readonly settingsDirty: boolean
}

interface ProjectObservation {
  workspaceId: string
  taskId: string | null
  generation: number | null
  loadProject: ModelPorts['loadProject']
  followProject: ModelPorts['followProject']
  handle?: ReturnType<typeof observeProject>
}

/** Project and task context for the lifetime of the persistent panel.*/
export class PanelModel {
  readonly assistant: AssistantEntry
  private ports: ModelPorts
  private readonly selection = new ProjectSelectionController()
  private readonly listeners = new Set<() => void>()
  private snapshot: PanelSnapshot = Object.freeze({
    projectId: null, workspaceId: null, projectLocation: 'unknown', projectPresence: Object.freeze([]), projectsError: null, connectionError: null,
    project: null, viewedTask: undefined, assistantSelection: 0, reading: false, readError: null, watchError: null, watchReady: false,
    sessionActivity: Object.freeze({}), refresh: 0, artifactRevision: 0, settingsRevision: 0, manualRefreshing: false,
    operation: 'idle', operationError: null, creation: undefined, launch: undefined, canCheckLaunch: false, settingsDirty: false,
  })
  private creationAttempts: Record<string, TaskCreationAttempt> = {}
  private readonly attempts = creationHistory((value) => { this.creationAttempts = value })
  private readonly launches = executorLaunches()
  private facts: PanelProjectFacts | undefined
  private projectsRequest: AbortController | undefined
  private connectionRequest: AbortController | undefined
  private observation: ProjectObservation | undefined
  private retainedProject: { workspaceId: string; value: ProjectView } | null = null
  private phase: Phase = 'idle'
  private readError: { workspaceId: string; message: Readonly<Notice> } | null = null
  private readonly contexts = new Map<string, string>()
  private readonly taskSelections = new Map<string, string>()
  private refreshRequest: { workspaceId: string } | null = null

  /** Keep selection publication synchronous with the selection controller.
   */
  constructor(ports: ModelPorts) {
    this.assistant = new AssistantEntry(ports.assistant, () => { this.synchronize(); this.readProject() })
    this.ports = ports
    this.selection.subscribe(() => this.synchronize())
  }

  /** Return the same immutable snapshot until a transition is published.*/
  getSnapshot = (): PanelSnapshot => this.snapshot

  /** Subscribe for the lifetime of a reader.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Apply external facts and an explicit resume request together before restarting reads.
   */
  update(facts: PanelProjectFacts, ports: ModelPorts, resumeObservation = false): void {
    const previous = this.facts
    const connectionChanged = !previous || previous.connectionGeneration !== facts.connectionGeneration
    const projectsChanged = connectionChanged || previous?.workspaces !== facts.workspaces
      || this.ports.loadProjects !== ports.loadProjects
    const checkChanged = connectionChanged || this.ports.checkConnection !== ports.checkConnection
    if (connectionChanged) this.launches.cancel()
    this.facts = facts
    this.ports = ports
    const previousProjectId = this.selection.getSnapshot()
    this.selection.restore(facts.preference, facts.registryReady && facts.connectionGeneration !== null,
      facts.workspaces.map(project => project.workspaceId), facts.conversationProjectId)
    if (previousProjectId === this.selection.getSnapshot()) this.synchronize({}, resumeObservation)
    if (projectsChanged) this.readProjects()
    if (checkChanged) this.checkConnection()
  }

  /** Apply the same selection admission rule used by the panel controls.
   */
  selectProject(id: string | null): void {
    if (!this.facts) return
    changeProject(this.currentState(), id, (workspaceId) => {
      this.assistant.changedChoice()
      void this.selection.select(workspaceId, this.ports.saveProjectSelection)
    })
  }

  /** Preserve the previously displayed task through a refresh without a creation receipt.
   */
  beginAssistant(workspaceId: string): void {
    if (this.snapshot.workspaceId !== workspaceId || this.assistant.getSnapshot().phase !== 'idle') return
    if (this.snapshot.viewedTask) this.taskSelections.set(workspaceId, this.snapshot.viewedTask.id)
    this.assistant.begin(workspaceId, this.snapshot.projectId!)
  }

  /** Keep each project's task selection and use the same admission rule as the picker.
   */
  selectTask(workspaceId: string, id: string): void {
    if (!this.facts || this.snapshot.workspaceId !== workspaceId || !panelActions(this.currentState()).selectTask) return
    this.assistant.changedChoice()
    this.taskSelections.set(workspaceId, id)
    this.synchronize()
  }

  /** Refresh from the toolbar without allowing a disabled action to start reads.
   */
  refresh(workspaceId: string): void {
    if (!this.facts || this.snapshot.workspaceId !== workspaceId || !panelActions(this.currentState()).refresh) return
    this.refreshRequest = { workspaceId }
    this.refreshAll()
  }

  /** Check the original creation through a full refresh, even if its project is absent from the registry.
   */
  checkCreation(): void {
    if (this.facts && panelActions(this.currentState()).checkCreation) this.refreshAll()
  }

  /** Refresh all the existing independently owned reads and material revisions.
   */
  refreshAll(): void {
    if (!this.facts) return
    this.synchronize({ refresh: this.snapshot.refresh + 1 }, true)
    this.readProjects()
    this.checkConnection()
  }

  /** Request a read within the current observation, if one is active.
   */
  readProject = (): void => { this.observation?.handle?.read() }

  /** Reread profile preference without another write.*/
  refreshProjectSelection(): Promise<void> {
    return this.ports.refreshProjectSelection()
  }

  /** Retain the form's dirty fact independently of the React bridge.*/
  setSettingsDirty = (dirty: boolean): void => { this.publish({ settingsDirty: dirty }) }

  /** Admit the exact start once and retain its independent outcome before restarting observation.
   */
  startExecutor(workspaceId: string, taskId: string, stepId: string, modelOverride: RunModel | null): Promise<void> {
    let waiting: ReturnType<typeof this.launches.begin>
    return this.executeCommand(workspaceId, { kind: 'start', taskId, stepId }, async () => {
      await this.launches.start(waiting, modelOverride, this.ports.startStep)
      return {}
    }, undefined, (id) => { waiting = this.launches.begin(id, taskId, stepId) })
  }

  /** Check only the attempt displayed in the current, continuously visible launch block.
   */
  checkLaunch(attempt: Readonly<LaunchAttempt>, workspaceTitle: string): Promise<void> {
    if (!this.facts || !this.snapshot.canCheckLaunch || this.snapshot.launch !== attempt) return Promise.resolve()
    return this.launches.check(attempt, workspaceTitle, this.ports, () => this.synchronize(), this.readProject)
  }

  /** Retain the submitted request and its original outcome before resuming the shared observation.
   * Report only this admitted submission's outcome to the composition while the queue is occupied.
   */
  createTask(workspaceId: string, request: CreateTaskRequest, completed: (outcome: CreationOutcome) => void): Promise<void> {
    const submitted = freeze({ ...request })
    let key: ReturnType<typeof this.attempts.start>
    return this.executeCommand(workspaceId, { kind: 'create' }, async (id) => {
      let result: Parameters<typeof this.attempts.finish>[1]
      try {
        result = { outcome: 'created', confirmation: await this.ports.createTask(id, submitted) }
      } catch (error) {
        const refusal = creationRefusal(error, submitted.taskIdentifier)
        const reason = snapshotNotice(error)
        result = refusal ? { outcome: 'not-created', blockedByOpenTasks: refusal.blockedByOpenTasks === true, reason }
          : { outcome: 'unknown', reason }
      }
      if (!this.attempts.finish(key, result)) return {}
      completed(result.outcome)
      return result.outcome === 'not-created' ? { error: notice(result.reason, { key: 'creationRefused' }) } : {}
    }, undefined, (id) => { key = this.attempts.start(id, submitted) })
  }

  /** Admit one command synchronously, close observation, and publish its result before reopening observation.
   */
  private executeCommand<Command extends PanelCommand>(workspaceId: string, command: Command,
    call: (workspaceId: string, command: Command) => Promise<CommandResult>, prepared?: (current: boolean) => void,
    started?: (workspaceId: string) => void): Promise<void> {
    if (!this.facts || workspaceId !== this.snapshot.workspaceId) return Promise.resolve()
    return dispatch(this.currentState(), command, async (id, admitted) => {
      started?.(id)
      this.synchronize({ operation: admitted.kind, operationError: null })
      let result: CommandResult = {}, refreshAll = false
      try {
        result = await call(id, admitted)
        if (result.project && admitted.kind === 'prepare') prepared?.(this.snapshot.workspaceId === id)
      } catch (error) {
        result.error = notice(error)
        refreshAll = admitted.kind !== 'create' && admitted.kind !== 'start'
      } finally {
        const change: Partial<PanelSnapshot> = {
          operation: 'idle',
          ...(result.error ? { operationError: Object.freeze({ projectId: id, message: snapshotNotice(result.error) }) } : {}),
          ...(refreshAll ? { refresh: this.snapshot.refresh + 1 } : {}),
        }
        if (result.project) Object.assign(change, this.commandProject(id, result.project, admitted))
        this.synchronize(change)
        if (refreshAll && this.facts) { this.readProjects(); this.checkConnection() }
      }
    })
  }

  /** Execute the existing project and task operations through their owned ports.
   */
  executeMutation(workspaceId: string, command: Mutation, prepared?: (current: boolean) => void): Promise<void> {
    return this.executeCommand(workspaceId, command, async (id, admitted) => ({ project: await this.callMutation(id, admitted) }), prepared)
  }

  /** Rules open independently of the task command queue and retain their original project's diagnostic.
   */
  async openProjectRules(workspaceId: string, workspaceTitle: string): Promise<void> {
    this.publish({ operationError: null })
    try { await this.ports.openProjectRules(workspaceId, workspaceTitle) }
    catch (error) { this.publish({ operationError: Object.freeze({ projectId: workspaceId, message: snapshotNotice(error) }) }) }
  }

  /** Apply confirmed data for the source context and presence list without an intermediate publication.
   */
  private commandProject(workspaceId: string, value: ProjectView, command: PanelCommand): Partial<PanelSnapshot> {
    if (workspaceId === this.snapshot.workspaceId) this.retainedProject = { workspaceId, value: freeze(value) }
    if (command.kind === 'close' || command.kind === 'reopen') this.taskSelections.set(workspaceId, command.taskId)
    return this.updatePresence({ workspaceId, hasAicraft: value.prepared })
  }

  /** Merge a confirmed result for one registration and main directory into the picker snapshot.
   */
  private updatePresence(presence: ProjectPresence): Partial<PanelSnapshot> {
    return { projectPresence: Object.freeze([...this.snapshot.projectPresence.filter(item => item.workspaceId !== presence.workspaceId),
      Object.freeze(presence)]) }
  }

  /** Preserve the original operation and exact address of each admitted mutation.
   */
  private async callMutation(id: string, command: Mutation): Promise<ProjectView> {
    const ports = this.ports
    switch (command.kind) {
      case 'prepare': return ports.prepareProject(id, command.request)
      case 'close': return ports.closeTask(id, command.taskId)
      case 'reopen': return ports.reopenTask(id, command.taskId)
      case 'goto': return ports.goToStep(id, command.taskId, command.stepId)
      case 'skip': return ports.skipStep(id, command.taskId, command.stepId)
      case 'complete': return ports.completeStep(id, command.taskId, command.stepId)
      case 'return': return ports.returnStep(id, command.taskId, command.stepId, command.targetId)
      case 'set-model': return ports.setStepModel(id, command.taskId, command.stepId, command.model)
      case 'delete-materials': return ports.deleteStepMaterials(id, command.taskId, command.stepId)
      case 'prompt':
        await ports.showStepPrompt(id, command.workspaceTitle, command.taskId, command.stepId)
        return ports.loadProject(id, new AbortController().signal)
    }
  }

  /** End in-flight reads at unmount; a subsequent bridge update starts a new cycle.
   */
  dispose(): void {
    this.assistant.dispose()
    this.launches.cancel()
    this.projectsRequest?.abort()
    this.connectionRequest?.abort()
    this.observation?.handle?.close()
    this.observation = undefined
    this.facts = undefined
  }

  /** Apply the latest owned facts and read the current selection preference.
   */
  private currentState(): PanelState {
    const { workspaceId, project, reading, viewedTask, sessionActivity, operation, settingsDirty, creation } = this.snapshot
    const { preference } = this.facts!
    return { workspaceId, project, reading, viewedTask, sessionActivity, commandRunning: operation !== 'idle', settingsDirty,
      pendingCreation: workspaceId !== null && awaitingCreation(creation),
      blockedByOpenTasks: creation?.blockedByOpenTasks === true,
      selectionWrite: { outcome: preference.writeOutcome, reconciled: preference.reconciled } }
  }

  /** Publish the selected context and observation transition atomically.
   */
  private synchronize(change: Partial<PanelSnapshot> = {}, restart = false): void {
    const facts = this.facts
    const projectId = this.selection.getSnapshot()
    const workspaceId = facts?.workspaces.find(item => item.workspaceId === projectId)?.contextId ?? null
    if (projectId && workspaceId) this.contexts.set(projectId, workspaceId)
    const original = projectId && this.contexts.get(projectId)
    const creation = original ? freeze(latestCreation(this.creationAttempts, original)) : undefined
    if (!facts) { this.publish({ ...change, creation }); return }
    const presence = (change.projectPresence ?? this.snapshot.projectPresence).find(item => item.workspaceId === workspaceId)
    const remote = presence?.remote
    const commandRunning = (change.operation ?? this.snapshot.operation) !== 'idle'
    const active = Boolean(workspaceId && !remote && facts.visible && !commandRunning)
    if ((!workspaceId || remote) && facts.visible && !commandRunning) {
      this.retainedProject = null
      this.phase = 'idle'
    }
    const project = !remote && workspaceId && this.retainedProject?.workspaceId === workspaceId ? this.retainedProject.value : null
    // DSH alone supplies a path even for a remote placeholder.
    const projectLocation = remote ? 'remote' : presence || project ? 'local' : 'unknown'
    const preparedId = project && this.assistant.selection(workspaceId!, project)
    if (preparedId) this.taskSelections.set(workspaceId!, preparedId)
    const viewedTask = project?.task.allTasks.find(task => task.id === this.taskSelections.get(workspaceId!))
      ?? project?.task.tasks[0] ?? project?.task.allTasks[0]
    const taskId = viewedTask?.id ?? null
    const previous = this.observation
    const changed = restart || (active ? !previous || previous.workspaceId !== workspaceId || previous.taskId !== taskId
      || previous.generation !== facts.connectionGeneration || previous.loadProject !== this.ports.loadProject
      || previous.followProject !== this.ports.followProject : Boolean(previous))
    if (changed) {
      previous?.handle?.close()
      this.observation = active && workspaceId ? { workspaceId, taskId, generation: facts.connectionGeneration,
        loadProject: this.ports.loadProject, followProject: this.ports.followProject } : undefined
      if (active && !project) this.phase = 'loading'
    }
    const observation = this.observation
    const taskChanged = workspaceId !== this.snapshot.workspaceId || taskId !== (this.snapshot.viewedTask?.id ?? null)
    const launch = workspaceId && taskId ? freeze(this.launches.selected(workspaceId, taskId)) : undefined
    const canCheckLaunch = launch?.outcome === 'unknown' && facts.visible && facts.launchBlockVisible
      && facts.connectionGeneration !== null && !awaitingCreation(creation)
    if (taskChanged || !canCheckLaunch) this.launches.cancel()
    this.publish({ ...change, projectId, workspaceId, projectLocation, project, viewedTask, creation, launch, canCheckLaunch,
      ...(preparedId ? { assistantSelection: this.snapshot.assistantSelection + 1 } : {}),
      ...(taskChanged ? { sessionActivity: Object.freeze({}) } : {}),
      ...(changed || !active ? { watchReady: false, watchError: null } : {}),
      reading: Boolean(!remote && workspaceId && (this.phase === 'loading' || (!project && this.phase !== 'failed'))),
      readError: !remote && this.readError?.workspaceId === workspaceId ? this.readError.message : null,
      manualRefreshing: Boolean(!remote && workspaceId && this.refreshRequest?.workspaceId === workspaceId) })
    if (observation && this.observation === observation && !observation.handle) this.startObservation(observation)
  }

  /** Capture the command attempts and refresh owner for a continuous observation.
   */
  private startObservation(observation: ProjectObservation): void {
    const { workspaceId, taskId, generation, loadProject, followProject } = observation
    const refreshRequest = this.refreshRequest
    const current = () => this.observation === observation
    const completeRefresh = () => {
      if (this.refreshRequest === refreshRequest && refreshRequest?.workspaceId === workspaceId) this.refreshRequest = null
    }
    // Either operation may identify the remote registration before the list arrives.
    const remoteRefusal = (error: unknown) => {
      if (messageOf(error)?.key !== 'remoteProject') return false
      completeRefresh()
      this.synchronize(this.updatePresence({ workspaceId, remote: true, hasAicraft: false }))
      return true
    }
    observation.handle = observeProject({
      workspaceId, taskId, loadProject, followProject, connected: generation !== null,
      capture: () => {
        const key = this.attempts.capture(workspaceId), reconcileLaunch = this.launches.capture(workspaceId)
        return (value: ProjectView | null, error?: unknown) => {
          const result = this.attempts.reconcile(workspaceId, key, value, error)
          if (result) reconcileLaunch(value)
          return result
        }
      },
      publish: (value, reconcile, ready) => {
        if (!current()) return false
        const result = reconcile(value)
        completeRefresh()
        if (!result) { this.synchronize(); return false }
        if (result.select) this.taskSelections.set(workspaceId, result.select)
        this.readError = null
        this.retainedProject = { workspaceId, value: freeze(value) }
        this.phase = 'ready'
        this.synchronize({ watchReady: ready })
        return true
      },
      failed: (error, reconcile, last) => {
        if (!current() || remoteRefusal(error)) return false
        const result = reconcile(null, error)
        if (last) completeRefresh()
        if (!result) { this.synchronize(); return false }
        this.phase = 'failed'
        this.readError = result.explainInCheck ? null : { workspaceId, message: snapshotNotice(error) }
        this.synchronize({ watchReady: false })
        return true
      },
      frame: (frame, artifactsChanged, settingsChanged, ready) => {
        if (current()) this.applyFrame(workspaceId, frame, artifactsChanged, settingsChanged, ready)
      },
      watchFailed: (error) => {
        if (!current() || remoteRefusal(error)) return
        this.synchronize({ watchReady: false, watchError: snapshotNotice(notice(error, { key: 'automaticUpdatesEnded' })) })
      },
    })
    observation.handle.start()
  }

  /** Apply all fields of one change frame without mutating retained snapshots.
   */
  private applyFrame(workspaceId: string, frame: ProjectChange, artifactsChanged: boolean, settingsChanged: boolean, ready: boolean): void {
    if (this.retainedProject?.workspaceId === workspaceId && (frame.branch !== undefined || frame.counts.length > 0)) {
      let value = this.retainedProject.value
      if (frame.branch !== undefined) value = { ...value, branch: frame.branch }
      if (frame.counts.length > 0) {
        const update = (task: TaskView) => ({ ...task, steps: task.steps.map((step) => {
          const count = frame.counts.find(item => item.taskId === task.id && item.stepId === step.id)
          return count ? { ...step, artifactCount: count.count, artifactIssue: count.issue,
            artifactIssueMessage: count.issueMessage } : step
        }) })
        value = { ...value, task: { ...value.task, tasks: value.task.tasks.map(update), allTasks: value.task.allTasks.map(update) } }
      }
      this.retainedProject = { workspaceId, value: freeze(value) }
    }
    let activity = this.snapshot.sessionActivity
    if (frame.sessions.length > 0) {
      const next = { ...activity }
      for (const item of frame.sessions) next[item.id] = { ...item, completed: item.running ? next[item.id]?.completed ?? '' : item.revision }
      if (JSON.stringify(activity) !== JSON.stringify(next)) activity = freeze(next)
    }
    this.synchronize({ sessionActivity: activity, watchReady: ready,
      artifactRevision: this.snapshot.artifactRevision + Number(artifactsChanged),
      settingsRevision: this.snapshot.settingsRevision + Number(settingsChanged) })
  }

  /** Replace the presence list and clear its diagnostic in one publication.*/
  private readProjects(): void {
    this.projectsRequest?.abort()
    const controller = new AbortController()
    this.projectsRequest = controller
    void this.ports.loadProjects(controller.signal).then(
      (value) => {
        if (controller.signal.aborted) return
        this.synchronize({ projectPresence: Object.freeze(value.map(item => Object.freeze({ ...item }))), projectsError: null })
      },
      (error) => {
        if (!controller.signal.aborted) this.publish({ projectsError: snapshotNotice(error) })
      },
    )
  }

  /** Ignore checks invalidated by a newer connection, refresh or unmount.*/
  private checkConnection(): void {
    this.connectionRequest?.abort()
    const controller = new AbortController()
    this.connectionRequest = controller
    void this.ports.checkConnection().then(
      () => { if (!controller.signal.aborted) this.publish({ connectionError: null }) },
      (error) => { if (!controller.signal.aborted) this.publish({ connectionError: snapshotNotice(error) }) },
    )
  }

  /** Publish one complete snapshot per transition.*/
  private publish(change: Partial<PanelSnapshot>): void {
    if (Object.entries(change).every(([key, value]) => this.snapshot[key as keyof PanelSnapshot] === value)) return
    this.snapshot = Object.freeze({ ...this.snapshot, ...change })
    for (const listener of this.listeners) listener()
  }
}
