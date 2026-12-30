/**
 * FILE: plugin/src/client/run-history.tsx
 * DESCRIPTION: Render executor history and user confirmations
 */
import { conversations } from '../step-execution/domain/conversations.ts'
import { compactClass, messageClass } from './shared-styles.ts'
import { noticeText, messageText } from './messages.ts'
import { JournalModel, journalActions, type JournalPorts } from './logic/journal-model.ts'
import { isRunning } from './logic/action-availability.ts'
import { Button,IconArchiveOutlineRegular,IconQueueOutlineRegular,IconStopFillRegular,Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionActivity,TaskView } from 'dsh-aicraft/types'
import { useId,useLayoutEffect,useRef,useState,useSyncExternalStore,type ReactNode } from 'react'
import { modelLabel } from './step-model-dialog.tsx'
import { CallerConversation } from './task-view.tsx'

const journalActionClass = `${compactClass} aicraft-ui-journal-action`

/** Render a collapsible task journal with retained capacity and native conversation actions.
 */
export function RunHistory({ readOnly, hidden, task, workspaceId, sessionActivity, archivedSessionIds, t,
  openExecutor, openPreparation, stopGenerating, archiveChat, observeRun }: {
    readOnly: boolean
    hidden: boolean
    task: TaskView
    workspaceId: string
    sessionActivity: Record<string, SessionActivity & { completed: string }>
    archivedSessionIds: readonly SessionId[]
    t: PropsLocale<'aicraft'>['t']
  } & JournalPorts): ReactNode {
  const [visibleCount, setVisibleCount] = useState(3)
  const [expanded, setExpanded] = useState(false)
  const [height, setHeight] = useState<number>()
  const viewport = useRef<HTMLDivElement>(null)
  const measureLink = useRef<HTMLButtonElement>(null)
  const position = useRef(0)
  const regionId = useId()
  const facts = { readOnly, sessionActivity }
  const ports = { observeRun, openExecutor, openPreparation, stopGenerating, archiveChat }
  const [model] = useState(() => new JournalModel(workspaceId, task.id, facts, ports))
  const { confirmation, busy, error, conversationIssue } = useSyncExternalStore(model.subscribe, model.getSnapshot)
  useLayoutEffect(() => model.update(facts, ports))
  const dialogActions = journalActions(readOnly, false, busy)
  const runs = conversations(task.runs ?? [], task.preparation)
    .filter(item => !archivedSessionIds.includes(item.sessionId as SessionId))
  /** Measure only the initial real rows and link; extra pages never contribute to capacity.
   */
  useLayoutEffect(() => {
    const node = viewport.current
    if (!node || !expanded || hidden) return
    const rows = [...node.querySelectorAll<HTMLElement>('[data-run-id], [data-preparation-id]')].slice(0, 3)
    const measure = () => {
      if (!node.isConnected || node.getBoundingClientRect().width === 0 || !rows.length) return
      const size = rows.reduce((sum, row) => sum + row.getBoundingClientRect().height, 0)
        + (measureLink.current?.getBoundingClientRect().height ?? 0)
      if (size > 0) setHeight(Math.ceil(size))
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const row of rows) observer.observe(row)
    if (measureLink.current) observer.observe(measureLink.current)
    return () => observer.disconnect()
  })
  useLayoutEffect(() => {
    if (expanded && !hidden) viewport.current?.scrollTo({ top: position.current })
  }, [expanded, hidden])
  const issue = !hidden && task.preparationIssue && <p role="alert" className={messageClass}>
    {t('preparationIssue')} {messageText(t, task.preparationIssue)}</p>
  if (!runs.length && !confirmation) return issue ?? null
  return <>{issue}<section hidden={hidden || !runs.length} className="aicraft-journal-group" role="group" aria-label={t('runHistory')}>
    <button type="button" aria-expanded={expanded} aria-controls={regionId}
      onClick={() => {
        if (expanded) position.current = viewport.current?.scrollTop ?? position.current
        setExpanded(value => !value)
      }} className="aicraft-ui-journal-toggle">
      <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>{t('runHistory')}
    </button>
    <div id={regionId} ref={viewport} hidden={!expanded} className="aicraft-run-history" data-aicraft-scrollport="history" role="region"
      aria-label={t('runHistory')} onScroll={(event) => {
        if (expanded && !hidden && event.currentTarget.getBoundingClientRect().height > 0) position.current = event.currentTarget.scrollTop
      }} style={{ height }}>
      {runs.slice(0, visibleCount).map((item) => {
        if ('preparation' in item) {
          const { preparation, sessionId } = item
          return <div key={'preparation:' + sessionId} data-preparation-id={sessionId} className="aicraft-ui-journal-record">
            <div className="aicraft-ui-journal-actions">
              <strong>{t('taskPreparation')}</strong>
              <Button variant="ghost" size="sm" title={t('openPreparation')} aria-label={t('openPreparation')}
                onClick={() => { void model.openPreparation(sessionId) }} className={journalActionClass}>
                <IconQueueOutlineRegular size={16} />
              </Button>
              <Button variant="ghost" size="sm" title={t('archiveChat')} aria-label={t('archiveChat')} disabled={!dialogActions.archive}
                onClick={() => model.archivePreparation(preparation)} className={journalActionClass}>
                <IconArchiveOutlineRegular size={16} />
              </Button>
            </div>
            <p className="aicraft-ui-journal-meta">{new Date(item.startedAt).toLocaleString()} · {modelLabel(preparation.model, t)}</p>
            {conversationIssue?.preparationId === sessionId && <p role="alert" className={messageClass}>{noticeText(t, conversationIssue.message)}</p>}
          </div>
        }
        const { run, number } = item
        const running = isRunning(sessionActivity, run)
        const status = running ? (run.status === 'starting' ? 'starting' : 'running') : run.status
        const actions = journalActions(readOnly, running, busy)
        return <div key={run.id} data-run-id={run.id} className="aicraft-ui-journal-record">
          <div className="aicraft-ui-journal-actions">
            <strong><span className={running ? 'aicraft-run-wave' : undefined}>{`#${number} · ${task.steps.find(step => step.id === run.stepId)?.title ?? run.stepId} · ${t(status === 'failed' ? 'runFailed' : status)}`}</span></strong>
            <Button variant="ghost" size="sm" title={t('openRun')} aria-label={t('openRun')}
              onClick={() => { void model.openConversation(run) }} className={journalActionClass}>
              <IconQueueOutlineRegular size={16} />
            </Button>
            <CallerConversation t={t} sessionId={run.callerSessionId} open={() => { void model.openConversation(run, true) }} />
            <Button variant="ghost" size="sm" title={t('stopGenerating')} aria-label={t('stopGenerating')} disabled={!actions.stop}
              onClick={() => model.requestConfirmation('stop', run)} className={journalActionClass}>
              <IconStopFillRegular size={16} />
            </Button>
            <Button variant="ghost" size="sm" title={t('archiveChat')} aria-label={t('archiveChat')} disabled={!actions.archive}
              onClick={() => model.requestConfirmation('archive', run)} className={journalActionClass}>
              <IconArchiveOutlineRegular size={16} />
            </Button>
          </div>
          <p className="aicraft-ui-journal-meta">{new Date(run.startedAt).toLocaleString()} · {modelLabel(run.model, t)}</p>
          {conversationIssue?.runId === run.id && <p role="alert" className={messageClass}>{noticeText(t, conversationIssue.message)}</p>}
          {run.error && <p role="alert" className={messageClass}>{messageText(t, run.errorMessage, run.error)}</p>}
          {run.dispatch?.phase === 'submitting' && <p role="status">{t('launchUnconfirmed')}</p>}
        </div>
      })}
      {runs.length > visibleCount && <button type="button" onClick={() => setVisibleCount(count => count + 3)}
        className="aicraft-ui-journal-more">{t('showMoreChats')}</button>}
      {runs.length > 3 && <button ref={measureLink} type="button" tabIndex={-1} aria-hidden="true"
        className="aicraft-ui-journal-measure">{t('showMoreChats')}</button>}
    </div>
    {confirmation && <Modal className="aicraft-text-surface" open onClose={() => model.cancelConfirmation()} title={t(confirmation.kind === 'stop' ? 'stopGenerating' : 'archiveChat')} closeLabel={t('close')}
      description={t(confirmation.kind === 'stop' ? 'stopPrompt' : 'archivePrompt')}
      footer={<><Button variant="ghost" disabled={!dialogActions.cancel} onClick={() => model.cancelConfirmation()}>{t('cancel')}</Button>
        <Button variant="outline" disabled={!dialogActions.confirm} onClick={() => { void model.confirm() }}>{t(busy ? 'saving' : confirmation.kind === 'stop' ? 'stopGenerating' : 'archiveChat')}</Button></>}>
      <p>{'run' in confirmation ? task.steps.find(step => step.id === confirmation.run.stepId)?.title ?? confirmation.run.stepId
        : t('taskPreparation')} · {
        new Date(('run' in confirmation ? confirmation.run : confirmation.preparation).startedAt).toLocaleString()}</p>
      {error && <p role="alert" className={messageClass}>{noticeText(t, error)}</p>}
    </Modal>}
  </section></>
}
