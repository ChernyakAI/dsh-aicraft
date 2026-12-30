/**
 * FILE: plugin/src/client/panel-stages.tsx
 * DESCRIPTION: Render task forms, diagnostics, stage controls and launch results
 */
import { messageClass } from './shared-styles.ts'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ComponentProps } from 'react'
import type { CreateTaskRequest, StepView } from 'dsh-aicraft/types'
import type { UiMessage } from '../ui-message.ts'
import { additionalMessage, noticeText, type Translator } from './messages.ts'
import type { PanelSnapshot } from './logic/panel-model.ts'
import { taskActionClass } from './action-styles.ts'
import { CreateTaskForm } from './create-task.tsx'
import { ExecutionStatistics } from './execution-statistics.tsx'
import { StepActions,TaskStages } from './task-view.tsx'

interface StageProps extends Pick<PanelSnapshot, 'project' | 'projectId' | 'operation' | 'creation' | 'canCheckLaunch' | 'sessionActivity' | 'watchReady'> {
  t: Translator
  task: PanelSnapshot['viewedTask']
  attempt: PanelSnapshot['launch']
  workspaceId?: string
  pendingCreation: boolean
  refusal?: UiMessage
  canCreate: boolean
  inlineDraft?: CreateTaskRequest
  editInline(request: CreateTaskRequest): void
  creationModalOpen: boolean
  checkIssue?: UiMessage
  submitCreation(request: CreateTaskRequest): Promise<void>
  showStageMaterials(stepId: string): void
  controls(step: StepView): Omit<ComponentProps<typeof StepActions>, 't' | 'step' | 'busy'>
  statistics: ComponentProps<typeof ExecutionStatistics>['load']
  archivedSessionIds: ComponentProps<typeof ExecutionStatistics>['archivedSessionIds']
  visible: boolean
  statisticsVisible: boolean
  costEnabled: boolean
  costEpoch: number
  canClose: boolean
  canReopen: boolean
  finish(): void
  reopen(): void
  checkLaunch(): void
}

/** Retain an edited first-task form even when a refresh finds an intervening task.
 */
function InlineCreation({ project, creation, task, operation, canCreate, t, submitCreation, refusal,
  creationModalOpen, inlineDraft, editInline }:
  Pick<StageProps, 'creation' | 'task' | 'operation' | 'canCreate' | 't' | 'submitCreation' | 'refusal'
    | 'creationModalOpen' | 'inlineDraft' | 'editInline'> & { project: NonNullable<StageProps['project']> }) {
  const editing = Boolean(inlineDraft)
  const refused = creation?.outcome === 'not-created'
  const hidden = !project.prepared || creationModalOpen
  if (!editing && (hidden || task || project.task.kind !== 'empty')) return null
  const reason = project.creationIssue && additionalMessage(t, refusal, project.creationIssueMessage, project.creationIssue)
  return <>
    {!hidden && reason && project.task.kind !== 'ambiguous' && project.task.kind !== 'invalid' &&
      <p className={messageClass}>{project.creationIssueMessage?.key !== 'creationBlocked' && `${t('creationBlocked')}: `}{reason}</p>}
    {(editing || refused || !project.creationIssue) && <CreateTaskForm project={project} hidden={hidden} refusal={refusal}
      initial={inlineDraft ?? (refused ? creation.request : undefined)}
      busy={operation === 'create'} allowed={canCreate} editing={editInline} t={t} submit={submitCreation} />}
  </>
}

/** Scope stage dialogs to the task while keeping creation drafts under their project keys.
 */
export function PanelStages({ t, task, project, projectId, workspaceId, operation, creation, pendingCreation,
  canCreate, inlineDraft, editInline, creationModalOpen, checkIssue, refusal, submitCreation, showStageMaterials, controls, statistics,
  archivedSessionIds, visible, statisticsVisible, watchReady, sessionActivity, costEnabled, costEpoch, canClose, canReopen, finish,
  reopen, attempt, canCheckLaunch, checkLaunch }: StageProps) {
  const snapshot = project?.task
  const readOnlyProject = snapshot?.ambiguous ?? false
  const shown = creationModalOpen ? project?.creationIssueMessage : refusal
  const openTasks = snapshot?.allTasks.filter(item => item.status === 'open')
  const pendingStart = attempt?.outcome === 'unknown' ? attempt : null
  return <>
    {project?.prepared && snapshot?.kind === 'empty' && !task && !pendingCreation && !refusal && <p>{t('noTask')}</p>}
    {project && !pendingCreation && <InlineCreation key={projectId} inlineDraft={inlineDraft} editInline={editInline}
      project={project} creationModalOpen={creationModalOpen}
      creation={creation} refusal={refusal} task={task} operation={operation}
      canCreate={canCreate} t={t} submitCreation={submitCreation} />}
    {(snapshot?.kind === 'invalid' || snapshot?.kind === 'ambiguous') && <div role="alert">
      {snapshot.kind === 'invalid' && <p>{t('invalid')}</p>}
      {readOnlyProject && additionalMessage(t, shown, { key: 'ambiguousTasks' }) && <p>{t('ambiguous')}</p>}
      <ul>{snapshot.issues.map((issue, index) => {
        const descriptor = snapshot.issueMessages?.[index]
        const text = additionalMessage(t, shown, descriptor, issue)
        if ((checkIssue && descriptor === checkIssue) || !text) return null
        return <li key={issue} className={messageClass}>{text}</li>
      })}
      {readOnlyProject && openTasks?.map(item => <li key={item.id}>{item.title}</li>)}</ul>
    </div>}
    {task && <div key={task.id} className="aicraft-ui-stages">
      <TaskStages task={task} busy={operation !== 'idle'} t={t} showStageMaterials={showStageMaterials}
        actions={step => <StepActions step={step} busy={operation !== 'idle'} t={t} {...controls(step)} />} />
      <div className="aicraft-ui-stage-summary">
        {task.runs !== null && <ExecutionStatistics t={t} key={`${workspaceId}:${task.id}`} title={t('uiTaskTotals')} workspaceId={workspaceId!} taskId={task.id} steps={task.steps} archivedSessionIds={archivedSessionIds}
          preparationIssue={task.preparationIssue}
          facts={{ visible, statisticsVisible, watchReady, runs: task.runs, sessionActivity,
            preparation: task.preparationIssue ? false : task.preparation?.sessionId ?? null,
            includeCost: costEnabled, costEpoch }} load={statistics} />}
        <div className="aicraft-ui-task-actions">
          {operation !== 'idle' && <span role="status">{t('saving')}</span>}
          <Button type="button" variant="outline" className={taskActionClass} data-aicraft-minimum-control={task.status === 'open' ? '' : undefined} disabled={!canClose} onClick={finish}>{t('closeTask')}</Button>
          {task.status !== 'open' && <Button type="button" variant="outline" className={taskActionClass} data-aicraft-minimum-control="" disabled={!canReopen}
            onClick={reopen}>{t('reopenTask')}</Button>}
        </div>
      </div>
      {attempt?.outcome === 'rejected' && <p role="alert" className={messageClass}>{noticeText(t, attempt.reason)}</p>}
      {attempt?.outcome === 'confirmed' && attempt.refresh === 'failed' && <p role="alert">{t('executorStarted', { sessionId: attempt.run.sessionId })}</p>}
      {pendingStart && workspaceId !== undefined && <div role="alert">
        <p className={messageClass}>{noticeText(t, pendingStart.result ?? pendingStart.reason)} {t('uiCheckThisOriginalLaunchBeforeStartingAnotherOne')}</p>
        {pendingStart.checkError && <p role="alert" className={messageClass}>{noticeText(t, pendingStart.checkError)}</p>}
        <Button variant="outline" disabled={!canCheckLaunch}
          onClick={checkLaunch}>{t('uiCheckOriginalLaunch')}</Button>
      </div>}
    </div>}
  </>
}
