/**
 * FILE: plugin/src/client/panel.tsx
 * DESCRIPTION: Keep panel state and coordinate user actions
 */
import { taskActionClass } from './action-styles.ts'
import { notice, noticeText, messageText, type Notice } from './messages.ts'
import { messageOf } from '../ui-message.ts'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { WorkspaceSnapshot,WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button,IconListPenOutlineRegular,IconRefreshOutlineRegular,IconSettingsOutlineRegular,IconWarningTriangleOutlineRegular,Modal,SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace,PropsLocale,PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CreateTaskRequest,TaskCreationConfirmation,InitializeProjectRequest,MaterialDocument,MaterialGroup,McpPanelSnapshot,ProcessDefinition,ProcessDocument,ProcessTemplateLanguage,ProjectChange,ProjectPresence,ProjectSettings,ProjectView,RoleDocument,RunModel,RunView,SessionActivity,ExecutionStatistics as Statistics } from 'dsh-aicraft/types'
import { useCallback,useEffect,useLayoutEffect,useId,useRef,useState,useSyncExternalStore,type CSSProperties,type ReactNode } from 'react'
import { ProjectSelectionController } from './project-selection.ts'
import { executorLaunches, selectedLaunch, type LaunchSnapshot } from './executor-launch.ts'
import { awaitingCreation, creationHistory, isCreationRefusal, latestCreation, type TaskCreationAttempt } from './task-creation.ts'
import { CreateTaskForm } from './create-task.tsx'
import { TariffIndicator } from './tariff-indicator.tsx'
import type { TariffStatus } from '../types.ts'
import type { CostPreferenceSnapshot, ProjectSelectionSnapshot, ProjectSelection } from '../dsh-integration/appearance-settings.tsx'
import { ExecutionStatistics } from './execution-statistics.tsx'
import { InitializeProject } from './initialize-project.tsx'
import { TaskRequestDialog } from './material-editor.tsx'
import { MaterialsBrowser } from './materials-browser.tsx'
import { TaskFooter } from './mcp-connections-panel.tsx'
import { ProjectPicker,TaskPicker } from './pickers.tsx'
import { ProcessSettings } from './process-settings.tsx'
import { observeProject } from './project-observation.ts'
import { RunHistory } from './run-history.tsx'
import { StepActions,TaskStages } from './task-view.tsx'

/**
 * Operations supplied by DSH integration to the panel, with shared mutation outcomes.
 */
export interface PanelFace {
  /** Observe platform recovery independently of an AICraft snapshot. */
  useConnectionGeneration(): number | null
  /** Read the connection status from the AICraft server service. */
  checkConnection(): Promise<string>
  /** Identify workspaces containing the AICraft directory. */
  loadProjects(signal: AbortSignal): Promise<ProjectPresence[]>
  /** Read the current task for a registered project. */
  statistics(workspaceId: string, taskId: string, sessionId: string | null, signal: AbortSignal, includeCost: boolean): Promise<Statistics>
  /** Observe saved selection without changing the open panel.*/
  useProjectSelection(): ProjectSelectionSnapshot
  /** Save only an explicit project choice or clearing.*/
  saveProjectSelection(value: Exclude<ProjectSelection, { kind: 'unset' }>): Promise<boolean>
  /** Reread profile facts without retrying a write.*/
  refreshProjectSelection(): Promise<void>
  useCostPreference(): CostPreferenceSnapshot
  readCostStatus(signal: AbortSignal): Promise<TariffStatus>
  followProject(workspaceId: string, taskId: string | null, signal: AbortSignal): AsyncIterable<ProjectChange>
  /** Follow the current profile while the selected task is displayed.*/
  followMcpPanel(signal: AbortSignal): AsyncIterable<McpPanelSnapshot>
  loadProject(workspaceId: string, signal: AbortSignal): Promise<ProjectView>
  /** Prepare missing project files. */
  prepareProject(workspaceId: string, request: InitializeProjectRequest): Promise<ProjectView>
  /** Create a task through the shared server operation. */
  createTask(workspaceId: string, request: CreateTaskRequest): Promise<TaskCreationConfirmation>
  goToStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>
  returnStep(workspaceId: string, taskId: string, fromStepId: string, stepId: string): Promise<ProjectView>
  skipStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>
  setStepModel(workspaceId: string, taskId: string, stepId: string, model: RunModel): Promise<ProjectView>
  deleteStepMaterials(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>
  completeStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>
  reopenTask(workspaceId: string, taskId: string): Promise<ProjectView>
  closeTask(workspaceId: string, taskId: string): Promise<ProjectView>
  startStep(workspaceId: string, taskId: string, stepId: string, model: RunModel | null, attemptId: string): Promise<RunView>
  /** Cancel explicit verification independently of history navigation.*/
  observeRun(workspaceId: string, taskId: string, runId: string | null, attemptId: string | null, signal?: AbortSignal): Promise<import('../types.ts').RunObservation>
  loadMaterials(workspaceId: string, taskId: string | null, signal: AbortSignal): Promise<MaterialGroup[]>
  loadMaterial(workspaceId: string, path: string, signal: AbortSignal): Promise<MaterialDocument>
  /**
   * Client save port passed to TaskRequestDialog's document editor.
   */
  saveMaterial(workspaceId: string, path: string, text: string, version: string, signal: AbortSignal): Promise<import('../types.ts').OperationResult<MaterialDocument>>
  showStepPrompt(workspaceId: string, workspaceTitle: string, taskId: string, stepId: string): Promise<void>
  openProjectRules(workspaceId: string, workspaceTitle: string): Promise<void>
  openMaterial(workspaceId: string, workspaceTitle: string, path: string, preview?: MaterialDocument): void
  loadSettings(workspaceId: string, signal: AbortSignal): Promise<ProjectSettings>
  saveProcess(workspaceId: string, id: string, definition: ProcessDefinition, version: string | null, templateLanguage:
     ProcessTemplateLanguage | null): Promise<ProcessDocument>
  saveRole(workspaceId: string, id: string, text: string, version: string | null): Promise<RoleDocument>
  deleteRole(workspaceId: string, id: string, version: string): Promise<void>
  modelCatalog(): Promise<ModelCatalog>
  stopGenerating(sessionId: string): Promise<void>
  archiveChat(sessionId: string): Promise<void>
  openExecutor(sessionId: string): void
}

export type PanelProps = PropsRuntime<'main'> & PropsLocale<'aicraft'> & InjectFace<PanelFace> & { sessionId?: SessionId; visible: boolean }

type Operation = 'prepare' | 'create' | 'goto' | 'return' | 'skip' | 'complete' | 'close' | 'reopen' | 'start' | 'prompt' | 'delete-materials' | 'set-model'
/** Limit project preparation feedback to the panel.
 */
export const initProjectStyles = `
section[aria-label="AICraft"] .aicraft-init-project {
  background: var(--dsw-alias-interactive-bg-hover);
  border: 1px solid var(--dsw-alias-border-l3);
  transition: background-color 100ms, filter 100ms;
}
section[aria-label="AICraft"] .aicraft-init-project:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
}
section[aria-label="AICraft"] .aicraft-init-project:active:not(:disabled) {
  filter: brightness(0.95);
}
`

/** Use the stage header surface for the view switch.
 */
export const viewTabStyles = `
.aicraft-view-tabs[role="tablist"] {
  background: var(--aicraft-stage-header, var(--dsw-alias-interactive-bg-hover));
}
`

/**
 * Animate only the manual refresh indicator. Busy state belongs to the button.
 */
export const refreshStyles = `
@keyframes aicraft-refresh {
  to { transform: rotate(360deg); }
}
.aicraft-refreshing {
  animation: aicraft-refresh 1s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .aicraft-refreshing { animation: none; }
}
`

/**
 * START_METHOD_AicraftPanel
 * Render persistent selection rows, action content and one shared context footer.
 * @param props - Slot-owned translations and server operation.
 * @returns The AICraft panel.
 */
export function AicraftPanel({ t, checkConnection, loadProjects, loadProject, followProject, followMcpPanel, statistics,
  useCostPreference, useProjectSelection, saveProjectSelection, refreshProjectSelection, readCostStatus, prepareProject,
  createTask, goToStep, returnStep, skipStep, completeStep, closeTask, reopenTask, startStep, observeRun, loadMaterials, loadMaterial,
  saveMaterial, setStepModel, deleteStepMaterials,
  openMaterial, openProjectRules, showStepPrompt, modelCatalog, loadSettings,
  saveProcess, saveRole, deleteRole, openExecutor, stopGenerating, archiveChat, useWorkspaces, useConnectionGeneration,
  sessionId, visible }:
PanelProps): ReactNode {
  const connectionGeneration = useConnectionGeneration()
  const preference = useProjectSelection()
  const [projectSelection] = useState(() => new ProjectSelectionController())
  const costPreference = useCostPreference()
  const costEnabled = costPreference.status === 'ready' && costPreference.enabled === true
  const tariff = <TariffIndicator t={t} load={readCostStatus} active={visible && connectionGeneration !== null && costEnabled}
    epoch={costPreference.epoch} />

  const workspaceSnapshot = useWorkspaces((snapshot: WorkspaceSnapshot) => snapshot)
  const workspaces: readonly WorkspaceView[] = workspaceSnapshot.items
  const archivedSessionIds = useWorkspaces((snapshot: WorkspaceSnapshot) => snapshot.archivedSessionIds)
  const [requestDialog, setRequestDialog] = useState<{
    workspaceId: string
    workspaceTitle: string
    taskId: string
    taskTitle: string } | null>(null)
  const [initializingProjectId, setInitializingProjectId] = useState<string | null>(null)
  const projectId = useSyncExternalStore(projectSelection.subscribe, projectSelection.getSnapshot)
  /** Restore once from confirmed profile and registry facts; manual choice wins late reads.
   */
  useEffect(() => {
    projectSelection.restore(preference,
      workspaceSnapshot.phase === 'ready' && workspaceSnapshot.state === 'idle' && connectionGeneration !== null,
      workspaces.map(project => project.workspaceId),
      workspaces.find(project => sessionId !== undefined && project.sessionIds.includes(sessionId))?.workspaceId ?? null)
  }, [projectSelection, preference, workspaceSnapshot, connectionGeneration, sessionId, workspaces])
  /** Change local context immediately and send exactly one explicit preference write.
   */
  const selectProject = (id: string) => {
    void projectSelection.select(id || null, saveProjectSelection)
  }
  const [creationAttempts, setCreationAttempts] = useState<Record<string, TaskCreationAttempt>>({})
  const [attempts] = useState(() => creationHistory(setCreationAttempts))
  const creation = projectId ? latestCreation(creationAttempts, projectId) : undefined
  const pendingCreation = awaitingCreation(creation)
  // Only the exact diagnostic borrowed from this snapshot is already visible in the check.
  const checkIssue = creation?.outcome === 'unknown' && creation.check?.outcome === 'unavailable'
    ? creation.check.reasonMessage : undefined
  const [readError, setReadError] = useState<{ workspaceId: string; message: Notice } | null>(null)
  const [creatingTaskProjectId, setCreatingTaskProjectId] = useState<string | null>(null)
  const [finishingTask, setFinishingTask] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const refreshSequence = useRef(0)
  const [refreshRequest, setRefreshRequest] = useState<{ id: number; workspaceId: string } | null>(null)
  const [artifactRevision, setArtifactRevision] = useState(0)
  const [settingsRevision, setSettingsRevision] = useState(0)
  const [sessionActivity, setSessionActivity] = useState<Record<string, SessionActivity & { completed: string }>>({})
  const [projectPresence, setProjectPresence] = useState<ProjectPresence[]>([])
  const [projectsError, setProjectsError] = useState<Notice | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void loadProjects(controller.signal).then(
      (value) => { if (!controller.signal.aborted) { setProjectPresence(value); setProjectsError(null) } },
      (error) => { if (!controller.signal.aborted) setProjectsError(notice(error)) },
    )
    return () => controller.abort()
  }, [loadProjects, workspaces, refresh, connectionGeneration])

  const [projectSnapshot, setSnapshot] = useState<ProjectView | null>(null)
  const [snapshotProjectId, setSnapshotProjectId] = useState('')
  const [taskPhase, setTaskPhase] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
  const selected = workspaces.find(project => project.workspaceId === projectId)
  const project = selected?.workspaceId === snapshotProjectId ? projectSnapshot : null
  const readingState = Boolean(selected && (taskPhase === 'loading' || (!project && taskPhase !== 'failed')))
  const snapshot = project?.task
  const [taskSelections, setTaskSelections] = useState<ReadonlyMap<string, string>>(() => new Map())
  const selectedTaskId = selected && taskSelections.get(selected.workspaceId)
  /** Keep each project's task selection when another project is opened.*/
  const selectTask = useCallback((workspaceId: string, taskId: string) => {
    setTaskSelections(previous => new Map(previous).set(workspaceId, taskId))
  }, [])
  const allTasks = snapshot?.allTasks ?? []
  const viewedTask = allTasks.find(task => task.id === selectedTaskId) ?? snapshot?.tasks[0] ?? allTasks[0]
  const isRunRunning = (run: RunView) => sessionActivity[run.sessionId]?.running ?? ['starting', 'running'].includes(run.status)
  const taskRunning = viewedTask?.runs?.some(isRunRunning) ?? false
  const canManageTask = snapshot?.kind === 'task' && viewedTask?.id === snapshot.tasks[0]?.id
  const openTasks = allTasks.filter(task => task.status === 'open')
  const readOnlyProject = snapshot?.ambiguous ?? false
  const blockedStepActions = readOnlyProject || snapshot?.kind === 'invalid' || Boolean(pendingCreation)
  useEffect(() => {
    if (selected && project) window.dispatchEvent(new CustomEvent('aicraft:project-readonly', { detail: { workspaceId: selected.workspaceId, readOnly: readOnlyProject } }))
  }, [selected?.workspaceId, Boolean(project), readOnlyProject])
  const scrollRef = useRef<HTMLDivElement>(null)
  const [taskMinimum, setTaskMinimum] = useState(80)
  /** Keep the last task control and its surrounding padding reachable in a short panel.
   */
  useLayoutEffect(() => {
    const node = scrollRef.current
    const last = node?.querySelector<HTMLElement>(`.${taskActionClass}:last-child`)
    if (!last) return
    const measure = () => {
      const height = last.getBoundingClientRect().height
      if (height > 0) setTaskMinimum(Math.ceil(height + 40))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(last)
    return () => observer.disconnect()
  })
  const resetScroll = useCallback(() => { scrollRef.current?.scrollTo({ top: 0 }) }, [])
  const sectionId = useId()
  const [section, setSection] = useState<'task' | 'settings'>('task')
  const requestProjectRead = useRef<(() => void) | null>(null)
  useEffect(() => {
    const saved = (event: Event) => {
      if ((event as CustomEvent<{ workspaceId: string }>).detail?.workspaceId !== projectId || !projectId) return
      if (section !== 'settings') { setRefresh(value => value + 1); return }
      requestProjectRead.current?.()
    }
    window.addEventListener('aicraft:material-saved', saved)
    return () => window.removeEventListener('aicraft:material-saved', saved)
  }, [projectId, section])

  const modeId = useId()
  const viewKey = `${selected?.workspaceId ?? ''}:${viewedTask?.id ?? ''}`
  const [view, setView] = useState<{ key: string; mode: 'stages' | 'materials'; group: string | null }>({ key: '', mode: 'stages', group: null })
  const [settingsDirty, setSettingsDirty] = useState(false)
  const mode = view.mode
  useEffect(resetScroll, [section, mode, selected?.workspaceId, viewedTask?.id, resetScroll])
  const showStageMaterials = (stepId: string) => setView({ key: viewKey, mode: 'materials', group: `step:${stepId}` })
  const [operation, setOperation] = useState<'idle' | Operation>('idle')
  const [operationError, setOperationError] = useState<{ projectId: string; message: Notice } | null>(null)
  const [launchSnapshot, setLaunchSnapshot] = useState<LaunchSnapshot>(() => new Map())
  const [launches] = useState(() => executorLaunches(setLaunchSnapshot))
  const [launchRevision, setLaunchRevision] = useState(0)
  const attempt = selected && viewedTask && selectedLaunch(launchSnapshot, selected.workspaceId, viewedTask.id)
  const pendingStart = attempt?.outcome === 'unknown' ? attempt : null
  const initializing = selected?.workspaceId === initializingProjectId
  const checkingEnabled = visible && section === 'task' && mode === 'stages' && !initializing && !pendingCreation
    && connectionGeneration !== null
  /** Invalidate checks at view commit, even if the same selection immediately returns.
   */
  useLayoutEffect(() => launches.cancel, [launches, checkingEnabled, selected?.workspaceId, viewedTask?.id, connectionGeneration])
  const [connectionError, setConnectionError] = useState<Notice | null>(null)
  useEffect(() => {
    let active = true
    void checkConnection().then(
      () => { if (active) setConnectionError(null) },
      (error) => { if (active) setConnectionError(notice(error)) },
    )
    return () => { active = false }
  }, [checkConnection, refresh, connectionGeneration])
  const hasActiveRun = allTasks.some(task => task.runs?.some(isRunRunning))
  const [watchError, setWatchError] = useState<Notice | null>(null)
  const [watchReady, setWatchReady] = useState(false)
  useEffect(() => { setSessionActivity({}) }, [selected?.workspaceId, viewedTask?.id])
  useEffect(() => {
    setWatchReady(false)
    setWatchError(null)
    if (!visible || operation !== 'idle') return
    if (!selected) { setSnapshot(null); setTaskPhase('idle'); return }
    const workspaceId = selected.workspaceId, taskId = viewedTask?.id ?? null
    const requestedRefresh = refreshSequence.current
    const finishRefresh = () => setRefreshRequest(current =>
      current?.id === requestedRefresh && current.workspaceId === workspaceId ? null : current)
    if (!project) setTaskPhase('loading')
    const observation = observeProject({
      workspaceId, taskId, loadProject, followProject, connected: connectionGeneration !== null,
      capture: () => ({ creationKey: attempts.capture(workspaceId), updateLaunch: launches.capture(workspaceId) }),
      publish(value, { creationKey, updateLaunch }) {
        const result = attempts.reconcile(workspaceId, creationKey, value)
        if (!result) return false
        updateLaunch(value)
        if (result.select) selectTask(workspaceId, result.select)
        setReadError(null)
        setSnapshotProjectId(workspaceId); setSnapshot(value); setTaskPhase('ready')
        return true
      },
      failed(error, { creationKey, updateLaunch }) {
        const result = attempts.reconcile(workspaceId, creationKey, null, error)
        if (!result) return false
        updateLaunch(null)
        setTaskPhase('failed')
        setReadError(result.explainInCheck ? null : { workspaceId, message: notice(error) })
        return true
      },
      setSnapshot, setSessionActivity, setWatchReady, finishRefresh,
      artifactsChanged: () => setArtifactRevision(value => value + 1),
      settingsChanged: () => setSettingsRevision(value => value + 1),
      watchFailed: error => setWatchError(notice(error, { key: 'automaticUpdatesEnded' })),
    })
    requestProjectRead.current = observation.read
    return () => { requestProjectRead.current = null; observation.close() }
  }, [selected?.workspaceId, viewedTask?.id, visible, section, operation,
    followProject, loadProject, refresh, connectionGeneration, selectTask, attempts, launches, launchRevision])
  /**
   * Serialize panel mutations and display their result or the confirmation and refresh failure.
   */
  const executeMutation = async (kind: Operation, call: (workspaceId: string) => Promise<ProjectView>, succeeded?: () =>
  void): Promise<void> => {
    if (!selected || operation !== 'idle') return
    const workspaceId = selected.workspaceId
    setOperation(kind)
    setOperationError(null)
    try {
      const value = await call(workspaceId)
      setSnapshotProjectId(workspaceId)
      setSnapshot(value)
      if (kind === 'close' || kind === 'reopen') selectTask(workspaceId, viewedTask!.id)
      setProjectPresence(items => [...items.filter(item => item.workspaceId !== workspaceId), { workspaceId, hasAicraft: value.prepared }])
      succeeded?.()
    } catch (error) {
      setOperationError({ projectId: workspaceId, message: notice(error) })
      if (kind !== 'create') setRefresh(value => value + 1)
    } finally {
      setOperation('idle')
    }
  }
  /**
   * Retain the original creation attempt separately from project refresh and unknown outcomes.
   */
  const submitCreation = async (request: CreateTaskRequest): Promise<void> => {
    if (!selected || operation !== 'idle' || pendingCreation) return
    const workspaceId = selected.workspaceId
    const key = attempts.start(workspaceId, request)
    setOperation('create'); setOperationError(null)
    try {
      const confirmation = await createTask(workspaceId, request)
      if (attempts.finish(key, { outcome: 'created', confirmation })) setCreatingTaskProjectId(null)
    } catch (error) {
      const refused = isCreationRefusal(error, request.taskIdentifier)
      const message = notice(error)
      if (!attempts.finish(key, { outcome: refused ? 'not-created' : 'unknown', reason: message })) return
      if (refused) setOperationError({ projectId: workspaceId, message: notice(message, { key: 'creationRefused' }) })
      else setCreatingTaskProjectId(null)
    } finally { setOperation('idle') }
  }
  /**
   * Select the explicit task-state command for the user's confirmed action.
   */
  const mutateTask = (kind: 'goto' | 'skip' | 'complete' | 'close', taskId: string, stepId?: string): Promise<void> =>
    executeMutation(kind, workspaceId => kind === 'close' ? closeTask(workspaceId, taskId)
      : kind === 'goto' ? goToStep(workspaceId, taskId, stepId!) : kind === 'skip' ? skipStep(workspaceId, taskId, stepId!) : completeStep(workspaceId, taskId, stepId!))
  /** Both model choices resume the shared project observation after dispatch.
   */
  const launch = async (taskId: string, stepId: string, model: RunModel | null) => {
    if (!selected || operation !== 'idle') return
    setOperation('start')
    setOperationError(null)
    try {
      await launches.start(selected.workspaceId, taskId, stepId, model, startStep)
    } finally {
      // A fast response can batch both operation changes into one render.
      setLaunchRevision(value => value + 1)
      setOperation('idle')
    }
  }
  const needsInitialization = project && (!project.prepared || project.processes.length === 0)
  const taskPath = viewedTask ? `.aicraft/tasks/${viewedTask.id}` : null
  const taskBranch = viewedTask?.createdBranch
  const branchMismatch = Boolean(project?.branch && taskBranch && taskBranch !== project.branch)
  const showTaskFooter = Boolean(visible && section === 'task' && !initializing && viewedTask)
  const projectPathCaption = `${t('projectPath')}:`
  const branchCaption = `${t('branch')}:`
  const projectPathLabel = selected ? `${projectPathCaption} ${selected.path}` : null
  const taskPathLabel = taskPath ? t('taskPathLabel', { path: taskPath }) : null
  const footerCaptionStyle: CSSProperties = { fontWeight: 600 }
  const footerPathStyle: CSSProperties = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
  const mainBranchColor = project?.branch === 'main' || project?.branch === 'master'
    ? 'var(--aicraft-branch, #ad6262)' : undefined
  const branchWarningColor = 'var(--aicraft-error, var(--dsw-alias-state-error-primary, #dc2626))'
  /** Keep the caption visible and use the same full name for the clipped value and its tooltip.
   */
  const footerBranchRow = (caption: string, name: string, color?: string) => <div title={name} style={{ color, display: 'flex', minWidth: 0 }}>
    <strong style={{ ...footerCaptionStyle, flexShrink: 0, whiteSpace: 'pre' }}>{caption}{' '}</strong>
    <span style={{ ...footerPathStyle, minWidth: 0 }}>{name}</span>
  </div>
  const manualRefreshing = Boolean(selected && refreshRequest?.workspaceId === selected.workspaceId)
  const creationModalOpen = Boolean(project?.prepared && viewedTask && creatingTaskProjectId === selected?.workspaceId
    && section === 'task' && !initializing)
  const refreshControl = <Button type="button" variant="ghost" title={operation !== 'idle'
    ? t('refreshBusyOperation') : settingsDirty ? t('refreshUnsavedChanges') : manualRefreshing ? t('loadingTask') : t('refresh')}
  aria-label={t('refresh')} aria-busy={manualRefreshing} disabled={!selected || operation !== 'idle' || settingsDirty}
  onClick={() => {
    if (!selected || operation !== 'idle' || settingsDirty) return
    setRefreshRequest({ id: ++refreshSequence.current, workspaceId: selected.workspaceId })
    setRefresh(value => value + 1)
  }} style={{ flex: '0 0 40px', width: 40, height: 40, padding: 0, border: '1px solid var(--aicraft-border, #8090a060)', borderRadius: 7 }}>
    <span aria-hidden="true" className={manualRefreshing ? 'aicraft-refreshing' : undefined} style={{ display: 'inline-flex' }}>
      <IconRefreshOutlineRegular size={18} />
    </span>
  </Button>
  const panelContent = <div ref={scrollRef} className="aicraft-panel-scroll" style={{ flex: '1 0 0', minHeight: taskMinimum, overflowY: 'auto', scrollbarGutter: 'stable' }}>
    <div style={{ padding: 20, width: '100%', boxSizing: 'border-box' }}>
      {requestDialog && <TaskRequestDialog key={JSON.stringify([requestDialog.workspaceId, requestDialog.taskId])} {
        ...requestDialog} t={t} load={loadMaterial} save={saveMaterial} close={() => setRequestDialog(null)} />}
      <div className="aicraft-selection-rows" style={{ display: 'grid', gridTemplateColumns: 'max-content minmax(0, 300px) 40px 40px', alignItems: 'center', gap: 8 }}>
        <label htmlFor="aicraft-project" style={{ minWidth: 56, whiteSpace: 'nowrap' }}>{t('project')}:</label>
        <ProjectPicker projects={workspaces} presence={projectPresence} selectedId={projectId ?? ''} busy={operation !== 'idle' || settingsDirty || preference.writeOutcome === 'pending'
          || preference.writeOutcome === 'unknown' && !preference.reconciled} t={t} select={selectProject} />
        <Button variant="ghost" title={t('settings')} aria-label={t('settings')}
          disabled={!selected || !project?.prepared || Boolean(needsInitialization) || readingState || readOnlyProject || operation !== 'idle'}
          onClick={() => setSection('settings')} style={{ width: 40, height: 40, border: '1px solid var(--aicraft-border, #8090a060)', borderRadius: 7, padding: 0 }}>
          <IconSettingsOutlineRegular size={18} />
        </Button>
        <span aria-hidden="true" />
        <hr style={{ gridColumn: '1 / -1', width: '100%', border: 0, borderTop: '1px solid var(--aicraft-border-subtle, #8090a040)', margin: '6px 0' }} />
        <span style={{ minWidth: 56, whiteSpace: 'nowrap' }}>{t('taskPicker')}:</span>
        <TaskPicker tasks={allTasks} selectedId={viewedTask?.id ?? ''}
          busy={!selected || !project?.prepared || readingState || section !== 'task' || initializing || operation !== 'idle' || settingsDirty} t={t}
          create={() => { if (selected) setCreatingTaskProjectId(selected.workspaceId) }} canCreate={snapshot?.kind === 'empty' && !project?.creationIssue && !pendingCreation}
          select={(taskId) => { if (selected) selectTask(selected.workspaceId, taskId) }} />
        <Button type="button" variant="outline" title={t('uiTaskRequest')} aria-label={t('uiTaskRequest')}
          disabled={!selected || !viewedTask || section !== 'task' || initializing || readingState || readOnlyProject || operation !== 'idle' || settingsDirty}
          onClick={() => { if (selected && viewedTask) setRequestDialog({ workspaceId: selected.workspaceId, workspaceTitle: selected.title,
            taskId: viewedTask.id, taskTitle: viewedTask.title }) }} style={{ width: 40, height: 40, padding: 0, borderRadius: 7 }}>
          <IconListPenOutlineRegular size={18} />
        </Button>
        {refreshControl}
      </div>
      {workspaceSnapshot.state === 'error' && <p role="alert" data-testid="project-list-error">
        {noticeText(t, notice(workspaceSnapshot.error, { key: 'projectListUnavailable' }))}{' '}
        <Button variant="outline" onClick={() => window.location.reload()}>{t('projectListReload')}</Button>
      </p>}
      {(preference.status === 'unavailable' || preference.writeOutcome === 'unknown' || preference.writeOutcome === 'rejected') &&
        <div role="alert" data-testid="project-selection-error" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {preference.writeOutcome === 'unknown' || preference.writeOutcome === 'rejected'
            ? <p>{noticeText(t, notice(preference.reason, { key: preference.writeOutcome === 'unknown' ? 'projectSelectionUnknown' : 'projectSelectionRejected' }))}</p>
            : <p>{noticeText(t, notice(preference.readReason, messageOf(preference.readReason)?.key === 'projectSelectionUnavailable'
              ? undefined : { key: 'projectSelectionUnavailable' }))}</p>}
          {preference.status === 'unavailable' && ['unknown', 'rejected'].includes(preference.writeOutcome) && preference.readReason !== preference.reason &&
            <p>{noticeText(t, notice(preference.readReason, { key: 'projectSelectionUnavailable' }))}</p>}
          {preference.writeOutcome === 'rejected' && <p>{t('projectSelectionRetry')}</p>}
          <Button variant="outline" onClick={() => { void refreshProjectSelection() }}>{t('projectSelectionRefresh')}</Button>
        </div>}
      {watchError && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, watchError)}</p>}
      {connectionError !== null && <p role="alert" style={{ color: 'var(--aicraft-error, #dc4545)', margin: '16px 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, connectionError)}</p>}
      {readingState && <p role="status" style={{ fontSize: 12, opacity: 0.65 }}>{t('loadingTask')}</p>}
      <div>
        {selected && project && !readingState && needsInitialization && !initializing && <Button variant="ghost" className="aicraft-init-project" disabled={operation !== 'idle'} onClick={() => setInitializingProjectId(selected.workspaceId)}
          style={{ marginTop: 14, height: 40, borderRadius: 7, whiteSpace: 'nowrap' }}>{t(operation === 'prepare' ? 'preparing' : 'initProject')}</Button>}
        {projectsError !== null && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, projectsError)}</p>}
        {pendingCreation && creation?.confirmation && <div role="status" data-testid="task-creation-confirmation">
          <p>{t('taskCreated')}: {creation.confirmation.taskIdentifier} — {creation.confirmation.title}</p>
          <p>{t('creationInitialState')}</p>
          <ul>{creation.confirmation.initialState.stepStates.map(step => <li key={step.id}>{step.id}: {t(step.status === 'current' ? 'currentStage' : 'pending')}</li>)}</ul>
          {pendingCreation && <p>{t('creationAwaitingRead')}</p>}
        </div>}
        {pendingCreation && creation?.outcome === 'unknown' && <div role="status" data-testid="task-creation-unknown">
          <p>{t('creationUnknown')}: {creation.taskIdentifier}</p>
          {creation.reason && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, creation.reason)}</p>}
          {creation.check?.outcome === 'not-found' && <p>{t('creationNotFound')}</p>}
          {creation.check?.outcome === 'unavailable' && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t('creationCheckFailed')}: {messageText(t, creation.check.reasonMessage, creation.check.reason)}</p>}
          <Button variant="outline" disabled={operation !== 'idle'} onClick={() => setRefresh(value => value + 1)}>{t('checkCreation')}</Button>
        </div>}
        {selected && readError?.workspaceId === selected.workspaceId && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{pendingCreation && creation?.confirmation ? t('creationReadFailed') : t('loadFailed')}: {noticeText(t, readError?.message ?? null)}</p>}
        {!creationModalOpen && operationError?.projectId === selected?.workspaceId && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, operationError?.message ?? null)}</p>}
        {selected && initializing && <InitializeProject t={t} key={selected.workspaceId} busy={operation === 'prepare'} dirtyChanged={setSettingsDirty}
          cancel={() => setInitializingProjectId(null)} submit={request => executeMutation('prepare', workspaceId => prepareProject(workspaceId, request), () => { setInitializingProjectId(null); setSection('settings'); setView({ key: `${selected.workspaceId}:`, mode: 'stages', group: null }) })} />}
        <div id={`${sectionId}-task-panel`} role="region" aria-label={t('currentTaskSection')} hidden={section !== 'task' || initializing}>
          {project?.prepared && !readingState && <div style={{ maxWidth: 300, margin: '14px 0' }}>
            <SegmentedControl className="aicraft-view-tabs" id={modeId} value={mode} label={t('views')} disabled={settingsDirty || operation !== 'idle'}
              options={[{ value: 'stages', label: t('stages') }, { value: 'materials', label: t('materials') }]}
              onChange={next => setView({ key: viewKey, mode: next, group: null })} />
          </div>}
          <div id={`${modeId}-stages-panel`} role="tabpanel" aria-labelledby={`${modeId}-stages`} hidden={mode !== 'stages'}>
            {project?.prepared && snapshot?.kind === 'empty' && !viewedTask && !pendingCreation && <p>{t('noTask')}</p>}
            {project?.prepared && snapshot?.kind === 'empty' && !viewedTask && !pendingCreation && <>
              {project.creationIssue && creation?.outcome !== 'not-created' ? <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t('creationBlocked')}: {messageText(t, project.creationIssueMessage, project.creationIssue)}</p>
                : <CreateTaskForm key={projectId} project={project} initial={creation?.outcome === 'not-created' ? creation.request : undefined} busy={operation === 'create'} t={t} submit={submitCreation} />}
            </>}
            {creationModalOpen && project && <Modal className="aicraft-text-surface" open title={t('create')} closeLabel={t('close')} onClose={() => { if (operation === 'idle') setCreatingTaskProjectId(null) }}>
              {operationError && operationError.projectId === selected?.workspaceId && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, operationError.message)}</p>}
              {creation?.outcome === 'not-created' || snapshot?.kind === 'empty' && !project.creationIssue
                ? <CreateTaskForm key={projectId} project={project} initial={creation?.outcome === 'not-created' ? creation.request : undefined} busy={operation !== 'idle'} t={t} submit={submitCreation} />
                : <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{project.creationIssue ? messageText(t, project.creationIssueMessage, project.creationIssue) : t('creationBlocked')}</p>}
            </Modal>}
            {project && snapshot?.kind !== 'empty' && creation?.outcome === 'not-created' && creatingTaskProjectId !== selected?.workspaceId &&
              <CreateTaskForm key={`${projectId}:refused`} project={project} initial={creation.request} busy={operation !== 'idle'} t={t} submit={submitCreation} />}
            {(snapshot?.kind === 'invalid' || snapshot?.kind === 'ambiguous') && <div role="alert">
              <p>{t(snapshot.kind)}</p>
              {snapshot.kind === 'invalid' && readOnlyProject && <p>{t('ambiguous')}</p>}
              <ul>{snapshot.issues.map((issue, index) => checkIssue && snapshot.issueMessages?.[index] === checkIssue ? null : <li key={issue} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{messageText(t, snapshot.issueMessages?.[index],
                issue)}</li>)}{readOnlyProject && openTasks.map(task => <li key={task.id}>{
                task.title}</li>)}</ul>
            </div>}
            {viewedTask && !pendingCreation && [viewedTask].map(task => <div key={task.id} style={{ marginTop: 24 }}>
              <TaskStages task={task} busy={operation !== 'idle'} t={t} showStageMaterials={showStageMaterials}
                actions={step => <StepActions step={step} previousSteps={task.steps.slice(0, task.steps.findIndex(item => item.id === step.id)).filter(item => item.status !== 'cancelled')}
                  returnTo={stepId => executeMutation('return', workspaceId => returnStep(workspaceId, task.id, step.id, stepId))} current={task.currentStep === step.id && step.status === 'current'} blocked={blockedStepActions}
                  disabled={!canManageTask || operation !== 'idle' || taskRunning}
                  busy={operation !== 'idle'} t={t}
                  prompt={() => { void executeMutation('prompt', async (workspaceId) => { await showStepPrompt(workspaceId, selected!.title, task.id, step.id); return loadProject(workspaceId, new AbortController().signal) }) }}
                  run={() => launch(task.id, step.id, null)}
                  modelCatalog={modelCatalog}
                  setModel={model => executeMutation('set-model', workspaceId => setStepModel(workspaceId, task.id, step.id, model))}
                  runWithModel={model => launch(task.id, step.id, model)}
                  select={(kind) => { void mutateTask(kind, task.id, step.id) }} />} />
              {finishingTask === task.id && <Modal className="aicraft-text-surface" open title={t('closeTask')} description={task.title} closeLabel={t('close')}
                onClose={() => { if (operation === 'idle') setFinishingTask(null) }}>
                <p>{t('finishPrompt')}</p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <Button variant="outline" disabled={operation !== 'idle'} onClick={() => setFinishingTask(null)}>{t('cancel')}</Button>
                  <Button variant="outline" disabled={!canManageTask || operation !== 'idle' || taskRunning}
                    onClick={() => { void mutateTask('close', task.id).then(() => setFinishingTask(null)) }}>{t('closeTask')}</Button>
                </div>
              </Modal>}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
                {task.runs !== null && <ExecutionStatistics t={t} key={`${selected!.workspaceId}:${task.id}`} title={t('uiTaskTotals')} workspaceId={selected!.workspaceId} taskId={task.id} steps={task.steps} archivedSessionIds={archivedSessionIds}
                  active={visible && watchReady && section === 'task' && mode === 'stages'} revision={JSON.stringify([task.runs.filter(run => !['starting', 'running'].includes(run.status)).map(run => [run.id, run.finishedAt]), Object.values(sessionActivity).filter(item => item.completed).map(item => [item.id, item.completed])])} load={statistics} includeCost={costEnabled} costEpoch={costPreference.epoch} />}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto', flexShrink: 0 }}>
                  {operation !== 'idle' && <span role="status">{t('saving')}</span>}
                  <Button type="button" variant="outline" className={taskActionClass} disabled={!canManageTask || operation !== 'idle' || taskRunning} onClick={() => setFinishingTask(task.id)}>{t('closeTask')}</Button>
                  {task.status !== 'open' && <Button type="button" variant="outline" className={taskActionClass} disabled={snapshot?.kind !== 'empty' || operation !== 'idle' || hasActiveRun}
                    onClick={() => { void executeMutation('reopen', workspaceId => reopenTask(workspaceId, task.id)) }}>{t('reopenTask')}</Button>}
                </div>
              </div>
              {attempt?.outcome === 'rejected' && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, attempt.reason)}</p>}
              {attempt?.outcome === 'confirmed' && attempt.refresh === 'failed' && <p role="alert">{t('executorStarted', { sessionId: attempt.run.sessionId })}</p>}
              {pendingStart && selected && <div role="alert">
                <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, pendingStart.result ?? pendingStart.reason)} {t('uiCheckThisOriginalLaunchBeforeStartingAnotherOne')}</p>
                {pendingStart.checkError && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, pendingStart.checkError)}</p>}
                <Button variant="outline" disabled={!checkingEnabled} onClick={() => {
                  void launches.check(pendingStart, selected.title, { loadMaterial, openMaterial, observeRun },
                    () => requestProjectRead.current?.())
                }}>{t('uiCheckOriginalLaunch')}</Button>
              </div>}
            </div>)}
          </div>
          {project?.prepared && !readingState && mode === 'materials' && selected && <div id={`${modeId}-materials-panel`} role="tabpanel" aria-labelledby={`${modeId}-materials`}>
            <MaterialsBrowser active={visible && section === 'task'} key={viewKey} workspaceId={selected.workspaceId} task={viewedTask ?? null}
              canDelete={Boolean(canManageTask && !taskRunning)} busy={operation !== 'idle'}
              deleteArtifacts={stepId => executeMutation('delete-materials', workspaceId => deleteStepMaterials(workspaceId, viewedTask!.id, stepId))} initialGroup={view.key === viewKey ? view.group : null}
              refresh={refresh + artifactRevision} workspaceTitle={selected.title} resetScroll={resetScroll} t={
                t} loadMaterials={loadMaterials} openMaterial={openMaterial} />
          </div>}
        </div>
        {/* Keep the editor mounted while refreshing the retained project snapshot. */}
        {project?.prepared && section === 'settings' && selected && <div id={`${sectionId}-settings-panel`} role="region" aria-label={t('settings')}>
          {allTasks.length === 0 && project.creationIssue && <p role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{messageText(t, project.creationIssueMessage, project.creationIssue)}</p>}
          <ProcessSettings t={t} key={selected.workspaceId} workspaceId={selected.workspaceId} externalRevision={settingsRevision} back={<Button variant="outline" disabled={settingsDirty || operation !== 'idle' || (allTasks.length === 0 && Boolean(project.creationIssue))} onClick={() => setSection('task')}
            icon={<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3m5-5L3 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}>
            {t(snapshot?.kind === 'empty' && allTasks.length === 0 ? 'createFirstTask' : 'backToCurrentTask')}
          </Button>} projectRules={() => { const workspaceId = selected.workspaceId; setOperationError(null)
            void openProjectRules(workspaceId, selected.title).catch(error => setOperationError({ projectId: workspaceId, message:
             notice(error) })) }} load={loadSettings} save={saveProcess} saveRole={
            saveRole} deleteRole={deleteRole} modelCatalog={modelCatalog} dirtyChanged={setSettingsDirty}
          saved={() => requestProjectRead.current?.()} />
        </div>}
      </div>
    </div>
  </div>
  const panelContext = <div className="aicraft-task-footer-context" style={{ fontSize: 12, lineHeight: 1.5, textAlign: 'left' }}>
    <>
      {projectPathLabel && <span title={projectPathLabel} style={footerPathStyle}>
        <strong style={footerCaptionStyle}>{projectPathCaption}</strong>{' '}{selected?.path}
      </span>}
      {taskPathLabel && <span title={taskPathLabel} style={footerPathStyle}>
        <strong style={footerCaptionStyle}>{t('taskPathLabel', { path: '' })}</strong>{taskPath}
      </span>}
      {project?.branch && (branchMismatch && taskBranch
        ? <div role="status" style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', alignItems: 'center', columnGap: 6, color: branchWarningColor }}>
          <span aria-hidden="true" style={{ display: 'inline-flex' }}><IconWarningTriangleOutlineRegular size={14} /></span>
          <div>
            {footerBranchRow(branchCaption, project.branch)}
            {footerBranchRow(`${t('createdBranch')}:`, taskBranch)}
          </div>
        </div>
        : footerBranchRow(branchCaption, project.branch, mainBranchColor))}
    </>
    {tariff}
  </div>
  return <div className="aicraft-text-surface" data-aicraft-context={JSON.stringify([selected?.workspaceId, viewedTask?.id])} style={{ display: 'flex', flexDirection: 'column', flex: '1 1 0', minHeight: 0, width: '100%' }}>
    <section aria-label="AICraft" className="aicraft-panel-shell"
      style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', scrollbarGutter: 'stable' }}>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 'min-content' }}>
        {panelContent}
        {viewedTask && !pendingCreation && <RunHistory key={JSON.stringify([selected!.workspaceId, viewedTask.id])} observeRun={observeRun}
          task={viewedTask} workspaceId={selected!.workspaceId}
          hidden={section !== 'task' || initializing || mode !== 'stages'}
          readOnly={readOnlyProject || viewedTask.runs === null} sessionActivity={sessionActivity} archivedSessionIds={archivedSessionIds}
          t={t} openExecutor={openExecutor} stopGenerating={stopGenerating} archiveChat={archiveChat} />}
        <TaskFooter t={t} follow={followMcpPanel} active={showTaskFooter}>{panelContext}</TaskFooter>
      </div>
    </section>
  </div>
}
// END_METHOD_AicraftPanel
