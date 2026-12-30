/**
 * FILE: plugin/src/client/panel-messages.tsx
 * DESCRIPTION: Show connection, selection, reading and creation outcomes
 */
import { messageClass } from './shared-styles.ts'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { PanelSnapshot } from './logic/panel-model.ts'
import type { ProjectSelectionSnapshot } from '../dsh-integration/profile-snapshot.ts'
import { noticeText, messageText, type Translator } from './messages.ts'
import { notice } from './notice.ts'
import { messageOf } from '../ui-message.ts'

interface ConnectionProps extends Pick<PanelSnapshot, 'watchError' | 'connectionError'> {
  t: Translator
  workspaceSnapshot: Pick<WorkspaceSnapshot, 'state' | 'error'>
  preference: ProjectSelectionSnapshot
  readingState: boolean
  reload(): void
  refreshSelection(): void
}

/** Show independent errors and their own recovery actions above project content.
 */
export function ConnectionMessages({ t, workspaceSnapshot, preference, watchError, connectionError,
  readingState, reload, refreshSelection }: ConnectionProps) {
  return <>
    {workspaceSnapshot.state === 'error' && <p role="alert" data-testid="project-list-error">
      {noticeText(t, notice(workspaceSnapshot.error, { key: 'projectListUnavailable' }))}{' '}
      <Button variant="outline" onClick={reload}>{t('projectListReload')}</Button>
    </p>}
    {(preference.status === 'unavailable' || preference.writeOutcome === 'unknown' || preference.writeOutcome === 'rejected') &&
      <div role="alert" data-testid="project-selection-error" className={messageClass}>
        {preference.writeOutcome === 'unknown' || preference.writeOutcome === 'rejected'
          ? <p>{noticeText(t, notice(preference.reason, { key: preference.writeOutcome === 'unknown' ? 'projectSelectionUnknown' : 'projectSelectionRejected' }))}</p>
          : <p>{noticeText(t, notice(preference.readReason, messageOf(preference.readReason)?.key === 'projectSelectionUnavailable'
            ? undefined : { key: 'projectSelectionUnavailable' }))}</p>}
        {preference.status === 'unavailable' && ['unknown', 'rejected'].includes(preference.writeOutcome) && preference.readReason !== preference.reason &&
          <p>{noticeText(t, notice(preference.readReason, { key: 'projectSelectionUnavailable' }))}</p>}
        {preference.writeOutcome === 'rejected' && <p>{t('projectSelectionRetry')}</p>}
        <Button variant="outline" onClick={refreshSelection}>{t('projectSelectionRefresh')}</Button>
      </div>}
    {watchError && <p role="alert" className={messageClass}>{noticeText(t, watchError)}</p>}
    {connectionError !== null && <p role="alert" className={`${messageClass} aicraft-ui-connection-error`}>{noticeText(t, connectionError)}</p>}
    {readingState && <p role="status" className="aicraft-ui-loading">{t('loadingTask')}</p>}
  </>
}

interface ProjectProps extends Pick<PanelSnapshot, 'projectsError' | 'readError' | 'creation' | 'operationError'> {
  t: Translator
  pendingCreation: boolean
  showCommandError: boolean
  canCheckCreation: boolean
  checkCreation(): void
}

/** Keep the original creation result visible while the project read is unresolved.
 */
export function ProjectMessages({ t, projectsError, pendingCreation, creation, readError, operationError,
  showCommandError, canCheckCreation, checkCreation }: ProjectProps) {
  return <>
    {projectsError !== null && <p role="alert" className={messageClass}>{noticeText(t, projectsError)}</p>}
    {pendingCreation && creation?.confirmation && <div role="status" data-testid="task-creation-confirmation">
      <p>{t('taskCreated')}: {creation.confirmation.taskIdentifier} — {creation.confirmation.title}</p>
      <p>{t('creationInitialState')}</p>
      <ul>{creation.confirmation.initialState.stepStates.map(step => <li key={step.id}>{step.id}: {t(step.status === 'current' ? 'currentStage' : 'pending')}</li>)}</ul>
      {pendingCreation && <p>{t('creationAwaitingRead')}</p>}
    </div>}
    {pendingCreation && creation?.outcome === 'unknown' && <div role="status" data-testid="task-creation-unknown">
      <p>{t('creationUnknown')}: {creation.taskIdentifier}</p>
      {creation.reason && <p className={messageClass}>{noticeText(t, creation.reason)}</p>}
      {creation.check?.outcome === 'not-found' && <p>{t('creationNotFound')}</p>}
      {creation.check?.outcome === 'unavailable' && <p className={messageClass}>{t('creationCheckFailed')}: {messageText(t, creation.check.reasonMessage, creation.check.reason)}</p>}
      <Button variant="outline" disabled={!canCheckCreation} onClick={checkCreation}>{t('checkCreation')}</Button>
    </div>}
    {readError && <p role="alert" className={messageClass}>{pendingCreation && creation?.confirmation ? t('creationReadFailed') : t('loadFailed')}: {noticeText(t, readError)}</p>}
    {showCommandError && <p role="alert" className={messageClass}>{noticeText(t, operationError?.message ?? null)}</p>}
  </>
}
