/**
 * FILE: plugin/src/client/panel.tsx
 * DESCRIPTION: Compose the persistent panel and bridge external facts to its model
 */
import { dialogActionsClass, messageClass } from './shared-styles.ts'
import { additionalMessage, noticeText } from './messages.ts'
import { messageOf } from '../ui-message.ts'
import type { WorkspaceSnapshot,WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { AicraftIcon } from './pickers.tsx'
import { projectKey } from './logic/project-key.ts'
import type { AssistantEntry } from './logic/assistant-entry.ts'
import { Button, IconCloseOutlineRegular, IconSendOutlineMedium, Modal, SegmentedControl, Toast } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace,PropsLocale,PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CreateTaskRequest } from 'dsh-aicraft/types'
import { useCallback,useEffect,useLayoutEffect,useId,useMemo,useRef,useState,useSyncExternalStore,type ReactNode } from 'react'
import { taskMenuActions, admits, hasProjectProcess, panelActions, stepActions, type PanelState } from './logic/action-availability.ts'
import { flushSync } from 'react-dom'
import { PanelModel } from './logic/panel-model.ts'
import { awaitingCreation } from './logic/task-creation.ts'
import { CreateTaskForm } from './create-task.tsx'
import type { PanelFace } from './panel-ports.ts'
import { processActions, type ProcessSettingsModel } from './logic/process-settings-model.ts'
import { InitializeProject, type InitializationDraft } from './initialize-project.tsx'
import { AssistantSettings } from './assistant-settings.tsx'
import { TaskRequestDialog } from './material-editor.tsx'
import { MaterialsBrowser } from './materials-browser.tsx'
import { ProcessSettings } from './process-settings.tsx'
import { RunHistory } from './run-history.tsx'
import { PanelSelection } from './panel-selection.tsx'
import { ConnectionMessages, ProjectMessages } from './panel-messages.tsx'
import { PanelStages } from './panel-stages.tsx'
import { PanelFooter } from './panel-footer.tsx'

export type PanelProps = PropsRuntime<'main'> & PropsLocale<'aicraft'> & InjectFace<PanelFace> & { sessionId?: SessionId; visible: boolean }

/** Local forms outlive their DOM only within this panel and original project address.
 */
interface ProjectForms {
  section?: 'task' | 'settings'
  initialization?: InitializationDraft
  inline?: CreateTaskRequest
  modal?: CreateTaskRequest | null
}

/**
 * START_METHOD_AicraftPanel
 * Place the blocks, own navigation and dialogs, and synchronize the persistent model.
 * @param props - Slot-owned translations and server operation.
 * @returns The AICraft panel.
 */
export function AicraftPanel({ t, assistant, checkConnection, loadProjects, loadProject, followProject, followMcpPanel, statistics,
  useCostPreference, useProjectSelection, saveProjectSelection, refreshProjectSelection, readCostStatus, prepareProject,
  createTask, goToStep, returnStep, skipStep, completeStep, closeTask, reopenTask, startStep, observeRun, loadMaterials, loadMaterial,
  saveMaterial, setStepModel, deleteStepMaterials,
  openMaterial, openProjectRules, showStepPrompt, modelCatalog, loadSettings,
  saveProcess, saveRole, deleteRole, openExecutor, openPreparation, stopGenerating, archiveChat, useWorkspaces, useConnectionGeneration,
  sessionId, visible }:
PanelProps): ReactNode {
  const connectionGeneration = useConnectionGeneration()
  const preference = useProjectSelection()
  const ports = useMemo(() => ({
    assistant, loadProjects, checkConnection, saveProjectSelection, refreshProjectSelection, loadProject, followProject,
    prepareProject, createTask, goToStep, returnStep, skipStep, completeStep, closeTask, reopenTask, setStepModel, deleteStepMaterials,
    showStepPrompt, openProjectRules, startStep, observeRun, loadMaterial, openMaterial }),
  [assistant, loadProjects, checkConnection, saveProjectSelection, refreshProjectSelection, loadProject, followProject,
    prepareProject, createTask, goToStep, returnStep, skipStep, completeStep, closeTask, reopenTask, setStepModel, deleteStepMaterials,
    showStepPrompt, openProjectRules, startStep, observeRun, loadMaterial, openMaterial])
  const [model] = useState(() => new PanelModel(ports))
  const entry = useSyncExternalStore(model.assistant.subscribe, model.assistant.getSnapshot)
  const costPreference = useCostPreference()
  const costEnabled = costPreference.status === 'ready' && costPreference.enabled === true

  const workspaceSnapshot = useWorkspaces((snapshot: WorkspaceSnapshot) => snapshot)
  const workspaces: readonly WorkspaceView[] = workspaceSnapshot.items
  const contexts = useMemo(() => workspaces.map(item => ({
    workspaceId: item.workspaceId, contextId: projectKey(item.workspaceId, item.path),
  })), [workspaces])
  const archivedSessionIds = useWorkspaces((snapshot: WorkspaceSnapshot) => snapshot.archivedSessionIds)
  const [requestDialog, setRequestDialog] = useState<{
    workspaceId: string
    workspaceTitle: string
    taskId: string
    taskTitle: string } | null>(null)
  const [forms, setForms] = useState(() => new Map<string, ProjectForms>())
  const [editors] = useState(() => new Map<string, ProcessSettingsModel>())
  useLayoutEffect(() => () => {
    for (const editor of editors.values()) editor.dispose()
    editors.clear()
  }, [editors])
  // Hidden drafts retain their unload warning, but only the mounted form guards navigation.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (![...forms.values()].some(item => item.initialization)
        && ![...editors.values()].some(editor => processActions(editor.getSnapshot()).unsaved)) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [forms, editors])
  const modelSnapshot = useSyncExternalStore(model.subscribe, model.getSnapshot)
  const { projectId, projectPresence, projectsError, connectionError, refresh, artifactRevision, settingsRevision,
    operation, operationError, settingsDirty, creation } = modelSnapshot
  const pendingCreation = awaitingCreation(creation)
  // Only the exact diagnostic borrowed from this snapshot is already visible in the check.
  const checkIssue = creation?.outcome === 'unknown' && creation.check?.outcome === 'unavailable'
    ? creation.check.reasonMessage : undefined
  const [finishingTask, setFinishingTask] = useState<string | null>(null)
  /** Release model reads with the persistent representation.*/
  useLayoutEffect(() => () => model.dispose(), [model])

  const registration = workspaces.find(project => project.workspaceId === projectId)
  const selected = registration && { ...registration, workspaceId: projectKey(registration.workspaceId, registration.path) }
  const pickerPresence = workspaces.flatMap((item) => {
    const presence = projectPresence.find(row => row.workspaceId === projectKey(item.workspaceId, item.path))
    return presence ? [{ ...presence, workspaceId: item.workspaceId }] : []
  })
  // The registry can remove a project before the bridge commits the new facts.
  const contextCurrent = Boolean(selected && selected.workspaceId === modelSnapshot.workspaceId)
  const projectLocation = contextCurrent ? modelSnapshot.projectLocation : 'unknown'
  const project = contextCurrent ? modelSnapshot.project : null
  const readingState = Boolean(selected && (!contextCurrent || modelSnapshot.reading))
  const snapshot = project?.task
  const viewedTask = contextCurrent ? modelSnapshot.viewedTask : undefined
  const sessionActivity = contextCurrent ? modelSnapshot.sessionActivity : {}
  const readError = contextCurrent ? modelSnapshot.readError : null
  const watchReady = contextCurrent && modelSnapshot.watchReady
  const watchError = contextCurrent ? modelSnapshot.watchError : null
  const allTasks = snapshot?.allTasks ?? []
  const readOnlyProject = snapshot?.ambiguous ?? false
  useEffect(() => {
    if (selected && project) window.dispatchEvent(new CustomEvent('aicraft:project-readonly', { detail: { workspaceId: selected.workspaceId, readOnly: readOnlyProject } }))
  }, [selected?.workspaceId, Boolean(project), readOnlyProject])
  const scrollRef = useRef<HTMLDivElement>(null)
  const [taskMinimum, setTaskMinimum] = useState(80)
  /** Keep the last task control and its surrounding padding reachable in a short panel.
   */
  useLayoutEffect(() => {
    const node = scrollRef.current
    const last = node?.querySelector<HTMLElement>('[data-aicraft-minimum-control]')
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
  const [lastSection, setLastSection] = useState<'task' | 'settings'>('task')
  const form = selected && forms.get(selected.workspaceId)
  const section = form?.section ?? lastSection
  const changeForm = (change: Partial<ProjectForms>) => {
    const key = selected!.workspaceId
    setForms(previous => new Map(previous).set(key, { ...previous.get(key), ...change }))
  }
  const setSection = (next: 'task' | 'settings') => {
    setLastSection(next)
    changeForm({ section: next })
  }
  useEffect(() => {
    const saved = (event: Event) => {
      if ((event as CustomEvent<{ workspaceId: string }>).detail?.workspaceId !== selected?.workspaceId || !selected) return
      if (section !== 'settings') { model.refreshAll(); return }
      model.readProject()
    }
    window.addEventListener('aicraft:material-saved', saved)
    return () => window.removeEventListener('aicraft:material-saved', saved)
  }, [selected?.workspaceId, section, model])

  const modeId = useId()
  const viewKey = `${selected?.workspaceId ?? ''}:${viewedTask?.id ?? ''}`
  const [view, setView] = useState<{ key: string; mode: 'stages' | 'materials'; group: string | null; sequence: number }>({ key: '', mode: 'stages', group: null, sequence: 0 })
  const mode = view.mode
  const previousSelection = useRef(modelSnapshot.assistantSelection)
  useLayoutEffect(() => {
    if (!contextCurrent || previousSelection.current === modelSnapshot.assistantSelection) return
    previousSelection.current = modelSnapshot.assistantSelection
    setView(previous => ({ ...previous, key: viewKey, mode: 'stages', group: null }))
  }, [contextCurrent, modelSnapshot.assistantSelection, viewKey])
  useEffect(resetScroll, [section, mode, selected?.workspaceId, viewedTask?.id, resetScroll])
  /** Each counter activation is a new intent within the displayed context.*/
  const showStageMaterials = (stepId: string) => setView(previous => ({ key: viewKey, mode: 'materials', group: `step:${stepId}`, sequence: previous.sequence + 1 }))
  const materialIntent = view.key === viewKey && view.group !== null ? { group: view.group, sequence: view.sequence } : null
  const attempt = contextCurrent ? modelSnapshot.launch : undefined
  const initializing = form?.initialization
  const taskOpen = section === 'task' && !initializing
  const stagesOpen = mode === 'stages'
  const materialsSelected = mode === 'materials'
  const showTabs = project?.prepared && !readingState
  const materialsOpen = section === 'task' && materialsSelected
  const launchBlockVisible = taskOpen && stagesOpen
  const statisticsVisible = taskOpen && stagesOpen
  const task = pendingCreation ? undefined : viewedTask
  const previousSection = useRef(section)
  /** Commit external facts and the explicit resume action in one bridge update.
   */
  useLayoutEffect(() => {
    const resumeObservation = previousSection.current !== section
    previousSection.current = section
    model.update({ workspaces: contexts, preference, connectionGeneration, visible, launchBlockVisible,
      registryReady: workspaceSnapshot.phase === 'ready' && workspaceSnapshot.state === 'idle',
      conversationProjectId: workspaces.find(project => sessionId !== undefined && project.sessionIds.includes(sessionId))
        ?.workspaceId ?? null,
    }, ports, resumeObservation)
  }, [model, contexts, workspaces, workspaceSnapshot, preference, connectionGeneration, visible,
    launchBlockVisible, sessionId, section, ports])
  const state: PanelState = {
    workspaceId: selected?.workspaceId ?? null, project, reading: readingState, viewedTask, sessionActivity, commandRunning: operation !== 'idle',
    settingsDirty, pendingCreation, blockedByOpenTasks: creation?.blockedByOpenTasks === true,
    selectionWrite: { outcome: preference.writeOutcome, reconciled: preference.reconciled },
  }
  const actions = panelActions(state)
  const menu = taskMenuActions(state)
  /** Restore the menu anchor when the outer dialog closes.
   */
  const closeAssistant = () => model.assistant.close()
  const previousPhase = useRef(entry.phase)
  useEffect(() => {
    const before = previousPhase.current
    previousPhase.current = entry.phase
    if (entry.phase !== 'idle' || !['warning', 'checking', 'compose'].includes(before)) return
    const frame = requestAnimationFrame(() => { scrollRef.current?.querySelector<HTMLButtonElement>('.aicraft-ui-task-button')?.focus() })
    return () => cancelAnimationFrame(frame)
  }, [entry.phase])
  // Report only a newly arrived issue when the panel is hidden.
  const previousIssues = useRef(entry)
  const [banner, setBanner] = useState<typeof entry.issue>()
  useEffect(() => {
    const previous = previousIssues.current
    previousIssues.current = entry
    if (visible) setBanner(undefined)
    else if (entry.launchIssue && previous.launchIssue !== entry.launchIssue) setBanner(entry.launchIssue)
    else if (entry.issue && previous.issue !== entry.issue) setBanner(entry.issue)
  }, [entry, visible])
  /** Change local context immediately and send exactly one explicit preference write.
   */
  const selectProject = (id: string) => {
    model.selectProject(id || null)
  }
  /**
   * Close the dialog only for the current submission's creation or unknown outcome.
   */
  const submitCreation = (request: CreateTaskRequest): Promise<void> => model.createTask(selected!.workspaceId, request, (outcome) => {
    if (outcome !== 'not-created') flushSync(() => changeForm(creationModalOpen ? { modal: undefined } : { inline: undefined }))
  })
  const showInitialization = selected && project && !readingState && !hasProjectProcess(project) && !initializing
  const manualRefreshing = contextCurrent && modelSnapshot.manualRefreshing
  const creationModalOpen = Boolean(project && form?.modal !== undefined && taskOpen)
  const commandErrorHere = operationError?.projectId === selected?.workspaceId
  const refusal = commandErrorHere && operationError?.message.context?.key === 'creationRefused'
    ? messageOf(creation?.reason?.value) : undefined
  const creationIssue = project?.creationIssue &&
    additionalMessage(t, refusal, project.creationIssueMessage, project.creationIssue)
  const panelContent = <div ref={scrollRef} className="aicraft-panel-scroll" data-aicraft-scrollport="task" style={{ minHeight: taskMinimum }}>
    <div className="aicraft-ui-task-body">
      {requestDialog && <TaskRequestDialog key={JSON.stringify([requestDialog.workspaceId, requestDialog.taskId])} {
        ...requestDialog} t={t} load={loadMaterial} save={saveMaterial} close={() => setRequestDialog(null)} />}
      <PanelSelection t={t} workspaces={workspaces} projectPresence={pickerPresence} projectId={projectId}
        allTasks={allTasks} taskId={viewedTask?.id ?? ''} operation={operation} settingsDirty={settingsDirty}
        manualRefreshing={manualRefreshing} canSelectProject={actions.selectProject} canSelectTask={menu.menu && taskOpen}
        canAssist={menu.assistant && entry.phase === 'idle'} assist={() => {
          if (selected && menu.assistant) model.beginAssistant(selected.workspaceId)
        }}
        canOpenRequest={actions.openRequest && taskOpen} canOpenSettings={actions.openSettings} canCreate={actions.openCreation}
        canRefresh={actions.refresh} selectProject={selectProject} openSettings={() => setSection('settings')}
        refresh={() => { if (selected && actions.refresh) model.refresh(selected.workspaceId) }}
        create={() => {
          if (!selected) return
          flushSync(() => setView(previous => ({ ...previous, key: viewKey, mode: 'stages', group: null })))
          const inline = scrollRef.current?.querySelector<HTMLInputElement>('#aicraft-task-id')
          if (inline) inline.focus()
          else changeForm({ section: 'task', modal: null })
        }}
        selectTask={(taskId) => { if (selected) model.selectTask(selected.workspaceId, taskId) }}
        openRequest={() => {
          if (selected && viewedTask) setRequestDialog({ workspaceId: selected.workspaceId, workspaceTitle: selected.title,
            taskId: viewedTask.id, taskTitle: viewedTask.title })
        }} />
      {[entry.issue, entry.observationIssue, entry.launchIssue].map((issue, index) =>
        issue && <p key={index} role="alert" className={messageClass}>{noticeText(t, issue)}</p>)}
      <ConnectionMessages t={t} workspaceSnapshot={workspaceSnapshot} preference={preference} watchError={watchError}
        connectionError={connectionError} readingState={readingState} reload={() => window.location.reload()}
        refreshSelection={() => { void model.refreshProjectSelection() }} />
      <div>
        {projectLocation === 'remote' && <p role="alert" className={messageClass}>{t('remoteProject')}</p>}
        {showInitialization && <Button variant="ghost" className="aicraft-init-project" disabled={!actions.prepare}
          onClick={() => changeForm({ section: 'task', initialization: { template: 'manual', id: 'custom', name: '' } })}>{t(operation === 'prepare' ? 'preparing' : 'initProject')}</Button>}
        <ProjectMessages t={t} projectsError={projectsError} readError={readError} pendingCreation={pendingCreation}
          creation={creation} operationError={operationError} showCommandError={!creationModalOpen && commandErrorHere}
          canCheckCreation={actions.checkCreation} checkCreation={() => model.checkCreation()} />
        {selected && initializing && <InitializeProject t={t} draft={initializing} change={initialization => changeForm({ initialization })} key={selected.workspaceId} busy={operation === 'prepare'} dirtyChanged={model.setSettingsDirty}
          cancel={() => changeForm({ initialization: undefined })} submit={request => model.executeMutation(selected.workspaceId, { kind: 'prepare', request }, (current) => {
            // Retire only the submitted form. Navigate only while its folder is still selected.
            flushSync(() => {
              changeForm({ initialization: undefined, section: 'settings' })
              if (!current) return
              setLastSection('settings')
              setView(previous => ({ ...previous, key: `${selected.workspaceId}:`, mode: 'stages', group: null }))
            })
          })} />}
        <div id={`${sectionId}-task-panel`} role="region" aria-label={t('currentTaskSection')} hidden={!taskOpen}>
          {showTabs && <div className="aicraft-ui-tabs">
            <SegmentedControl className="aicraft-view-tabs" id={modeId} value={mode} label={t('views')} disabled={!actions.switchView}
              options={[{ value: 'stages', label: t('stages') }, { value: 'materials', label: t('materials') }]}
              onChange={next => setView(previous => ({ ...previous, key: viewKey, mode: next, group: null }))} />
          </div>}
          <div id={`${modeId}-stages-panel`} role="tabpanel" aria-labelledby={`${modeId}-stages`} hidden={!stagesOpen}>
            <PanelStages key={selected?.workspaceId} t={t} task={task} project={project}
              projectId={selected?.workspaceId ?? null} workspaceId={selected?.workspaceId}
              creation={creation} pendingCreation={pendingCreation} checkIssue={checkIssue} refusal={refusal}
              inlineDraft={form?.inline} editInline={inline => changeForm({ inline, section: 'task' })}
              canCreate={actions.create} creationModalOpen={creationModalOpen}
              operation={operation} submitCreation={submitCreation} showStageMaterials={showStageMaterials}
              statistics={statistics} visible={visible} statisticsVisible={statisticsVisible} watchReady={watchReady}
              sessionActivity={sessionActivity} archivedSessionIds={archivedSessionIds}
              costEnabled={costEnabled} costEpoch={costPreference.epoch}
              attempt={attempt} canCheckLaunch={modelSnapshot.canCheckLaunch}
              checkLaunch={() => { if (attempt && selected) void model.checkLaunch(attempt, selected.title) }}
              canClose={actions.close} canReopen={actions.reopen} finish={() => setFinishingTask(viewKey)}
              reopen={() => { void model.executeMutation(selected!.workspaceId, { kind: 'reopen', taskId: task!.id }) }}
              controls={(step) => {
                const workspaceId = selected!.workspaceId, taskId = task!.id, stepId = step.id
                return {
                  available: stepActions(state, step), modelCatalog,
                  returnTo: targetId => model.executeMutation(workspaceId, { kind: 'return', taskId, stepId, targetId }),
                  prompt: () => { void model.executeMutation(workspaceId, { kind: 'prompt', taskId, stepId, workspaceTitle: selected!.title }) },
                  run: () => model.startExecutor(workspaceId, taskId, stepId, null),
                  setModel: assignment => model.executeMutation(workspaceId, { kind: 'set-model', taskId, stepId, model: assignment }),
                  runWithModel: assignment => model.startExecutor(workspaceId, taskId, stepId, assignment),
                  select: (kind) => { void model.executeMutation(workspaceId, { kind, taskId, stepId }) },
                }
              }} />
          </div>
          {showTabs && materialsSelected && selected &&
          <div id={`${modeId}-materials-panel`} role="tabpanel" aria-labelledby={`${modeId}-materials`}>
            <MaterialsBrowser visible={visible} materialsOpen={materialsOpen} key={viewKey} workspaceId={selected.workspaceId}
              task={viewedTask ?? null} busy={operation !== 'idle'} intent={materialIntent}
              canDelete={stepId => viewedTask !== undefined && admits(state, { kind: 'delete-materials', taskId: viewedTask.id, stepId })}
              deleteArtifacts={(workspaceId, taskId, stepId) =>
                model.executeMutation(workspaceId, { kind: 'delete-materials', taskId, stepId })}
              refresh={refresh + artifactRevision} workspaceTitle={selected.title} resetScroll={resetScroll}
              t={t} loadMaterials={loadMaterials} openMaterial={openMaterial} />
          </div>}
        </div>
        {/* Keep the editor mounted while refreshing the retained project snapshot. */}
        {project?.prepared && section === 'settings' && selected && <div id={`${sectionId}-settings-panel`} role="region" aria-label={t('settings')}>
          {allTasks.length === 0 && creationIssue && <p role="status" className={messageClass}>{creationIssue}</p>}
          <ProcessSettings editors={editors} t={t} key={selected.workspaceId} workspaceId={selected.workspaceId} externalRevision={settingsRevision} back={<Button variant="outline" disabled={!actions.leaveSettings} onClick={() => setSection('task')}
            icon={<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3m5-5L3 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}>
            {t(snapshot?.kind === 'empty' && allTasks.length === 0 ? 'createFirstTask' : 'backToCurrentTask')}
          </Button>} projectRules={() => { void model.openProjectRules(selected.workspaceId, selected.title) }}
          load={loadSettings} save={saveProcess} saveRole={saveRole} deleteRole={deleteRole} modelCatalog={modelCatalog}
          dirtyChanged={(dirty) => {
            if (dirty && !form?.section) changeForm({ section: 'settings' })
            model.setSettingsDirty(dirty)
          }}
          saved={model.readProject} />
        </div>}
      </div>
    </div>
  </div>
  return <div className="aicraft-text-surface aicraft-ui-panel" data-aicraft-context={JSON.stringify([registration?.workspaceId, viewedTask?.id])} data-aicraft-owner={viewKey}>
    <section aria-label="AICraft" className="aicraft-panel-shell" data-aicraft-scrollport="shell">
      <div data-aicraft-scroll-content="" className="aicraft-ui-content">
        {panelContent}
        {task && <RunHistory key={JSON.stringify([selected!.workspaceId, task.id])} observeRun={observeRun}
          task={task} workspaceId={selected!.workspaceId} hidden={!taskOpen || !stagesOpen}
          readOnly={readOnlyProject || task.runs === null} sessionActivity={sessionActivity} archivedSessionIds={archivedSessionIds}
          t={t} openExecutor={openExecutor} openPreparation={openPreparation} stopGenerating={stopGenerating} archiveChat={archiveChat} />}
        <PanelFooter key="footer" t={t} projectPath={projectLocation === 'local' ? selected?.path : undefined}
          branch={project?.branch} taskId={viewedTask?.id}
          taskBranch={viewedTask?.createdBranch} visible={visible} taskOpen={taskOpen} followMcpPanel={followMcpPanel}
          connected={connectionGeneration !== null} costEnabled={costEnabled} costEpoch={costPreference.epoch}
          readCostStatus={readCostStatus} />
      </div>
    </section>
    {entry.phase === 'warning' && <Modal className="aicraft-text-surface" open title={t('assistantMissing')}
      closeLabel={t('close')} onClose={closeAssistant}>
      {entry.missing.map(key => <p key={key}>{t(key === 'assistantModel' ? 'assistantMissingModel' : 'assistantMissingText')}</p>)}
      <button role="link" type="button" className="aicraft-assistant-link" data-modal-autofocus
        onClick={() => model.assistant.configure()}>{t('assistantConfigure')}</button>
    </Modal>}
    {!visible && banner && <Toast text={noticeText(t, banner)} holdMs={9000} onDone={() => setBanner(undefined)} />}
    {entry.phase === 'compose' && <AssistantPrompt t={t} assistant={model.assistant} />}
    {entry.phase === 'settings' && <AssistantSettings t={t} settings={assistant} close={closeAssistant}/>}
    {creationModalOpen && project && <Modal className="aicraft-text-surface" open title={t('create')} closeLabel={t('close')} onClose={() => { if (operation === 'idle') changeForm({ modal: undefined }) }}>
      {operationError && commandErrorHere && <p role="alert" className={messageClass}>{noticeText(t, operationError.message)}</p>}
      {creationIssue && <p role="status" className={messageClass}>{creationIssue}</p>}
      <CreateTaskForm key={selected?.workspaceId} project={project} refusal={refusal} editing={modal => changeForm({ modal })}
        initial={form?.modal ?? (creation?.outcome === 'not-created' ? creation.request : undefined)}
        allowed={actions.create} busy={operation !== 'idle'} t={t} submit={submitCreation} />
    </Modal>}
    {task && finishingTask === viewKey && <Modal className="aicraft-text-surface" open title={t('closeTask')} description={task.title} closeLabel={t('close')}
      onClose={() => { if (operation === 'idle') setFinishingTask(null) }}>
      <p>{t('finishPrompt')}</p>
      <div className={dialogActionsClass}>
        <Button variant="outline" disabled={operation !== 'idle'} onClick={() => setFinishingTask(null)}>{t('cancel')}</Button>
        <Button variant="outline" disabled={!actions.close}
          onClick={() => { void model.executeMutation(selected!.workspaceId, { kind: 'close', taskId: task.id }).then(() => setFinishingTask(null)) }}>{t('closeTask')}</Button>
      </div>
    </Modal>}
  </div>
}
// END_METHOD_AicraftPanel

/** Keep the draft in the dialog while the entry owns submission and cancellation.
 */
function AssistantPrompt({ t, assistant }: { t: PanelProps['t']; assistant: AssistantEntry }) {
  const [text, setText] = useState('')
  return <Modal open headless title={t('assistantName')} className="aicraft-assignment aicraft-text-surface"
    onClose={() => assistant.close()}>
    <header><AicraftIcon size={22} />{t('assistantName')}
      <Button type="button" variant="ghost" aria-label={t('close')} onClick={() => assistant.close()}>
        <IconCloseOutlineRegular size={18} />
      </Button>
    </header>
    <div className="aicraft-assignment-body">
      <textarea data-modal-autofocus aria-label={t('assistantName')} placeholder={t('assistantPrompt')}
        value={text} onChange={event => setText(event.target.value)} />
      <button type="button" title={t('assistantSend')} aria-label={t('assistantSend')}
        disabled={!assistant.canSubmit(text)} onClick={() => { void assistant.submit(text) }}>
        <IconSendOutlineMedium size={20} />
      </button>
    </div>
  </Modal>
}
