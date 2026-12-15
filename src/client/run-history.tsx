/**
 * FILE: plugin/src/client/run-history.tsx
 * DESCRIPTION: Render executor history and user confirmations
 */
import { notice, noticeText, messageText, type Notice } from './messages.ts'
import type { PanelFace } from './panel.tsx'
import { Button,IconArchiveOutlineRegular,IconQueueOutlineRegular,IconStopFillRegular,Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RunView,SessionActivity,TaskView } from 'dsh-aicraft/types'
import { useId,useLayoutEffect,useRef,useState,type ReactNode } from 'react'
import { modelLabel } from './step-model-dialog.tsx'
import { CallerConversation } from './task-view.tsx'

/** Render a collapsible task journal with retained capacity and native conversation actions.
 */
export function RunHistory({ readOnly, hidden, task, workspaceId, sessionActivity, archivedSessionIds, t,
  openExecutor, stopGenerating, archiveChat, observeRun }: {
  readOnly: boolean
  hidden: boolean
  task: TaskView
  workspaceId: string
  sessionActivity: Record<string, SessionActivity & { completed: string }>
  archivedSessionIds: readonly SessionId[]
  stopGenerating(sessionId: string): Promise<void>
  archiveChat(sessionId: string): Promise<void>
  t: PropsLocale<'aicraft'>['t']
  openExecutor(sessionId: string): void
  observeRun: PanelFace['observeRun']
}): ReactNode {
  const [visibleCount, setVisibleCount] = useState(3)
  const [expanded, setExpanded] = useState(false)
  const [height, setHeight] = useState<number>()
  const viewport = useRef<HTMLDivElement>(null)
  const measureLink = useRef<HTMLButtonElement>(null)
  const position = useRef(0)
  const regionId = useId()
  const [confirmation, setConfirmation] = useState<{ kind: 'stop' | 'archive'; run: RunView } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Notice | null>(null)
  const [conversationIssue, setConversationIssue] = useState<{ runId: string; message: Notice } | null>(null)
  /** Check availability before opening the exact executor or caller saved in this run.
   */
  const openConversation = async (run: RunView, caller = false) => {
    setConversationIssue(null)
    try {
      const observed = await observeRun(workspaceId, task.id, run.id, null)
      const availability = caller ? observed.availability.caller : observed.availability.executor
      const id = caller ? run.callerSessionId : run.sessionId
      if (!id || availability?.state !== 'available') throw { uiMessage: availability?.reasonMessage, message: availability?.reason ?? '', cause: { key: 'sourceUnavailable' } }
      openExecutor(id)
    } catch (error) {
      const id = caller ? run.callerSessionId : run.sessionId
      setConversationIssue({ runId: run.id, message: notice(error, { key: 'conversationUnavailable', params: { id: id ?? '' } }) })
    }
  }
  /**
   * Submit the selected native Stop or archive command and retain the dialog on failure.
   */
  const confirm = async () => {
    if (!confirmation || busy || readOnly) return
    setBusy(true); setError(null)
    try {
      await (confirmation.kind === 'stop' ? stopGenerating(confirmation.run.sessionId) : archiveChat(confirmation.run.sessionId))
      setConfirmation(null)
    } catch (error) { setError(notice(error)) }
    finally { setBusy(false) }
  }
  const runs = (task.runs ?? []).map((run, index) => {
    const running = sessionActivity[run.sessionId]?.running ?? ['starting', 'running'].includes(run.status)
    const status = running ? (run.status === 'starting' ? 'starting' : 'running') : run.status
    return { run, number: index + 1, running, status }
  })
    .filter(({ run }) => !archivedSessionIds.includes(run.sessionId as SessionId))
    .sort((a, b) => Date.parse(b.run.startedAt) - Date.parse(a.run.startedAt) || b.number - a.number)
  /** Measure only the initial real rows and link; extra pages never contribute to capacity.
   */
  useLayoutEffect(() => {
    const node = viewport.current
    if (!node || !expanded || hidden) return
    const rows = [...node.querySelectorAll<HTMLElement>('[data-run-id]')].slice(0, 3)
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
  if (!runs.length && !confirmation) return null
  return <section hidden={hidden || !runs.length} className="aicraft-journal-group" role="group" aria-label={t('runHistory')} style={{ flex: '0 0 auto', minWidth: 0 }}>
    <button type="button" aria-expanded={expanded} aria-controls={regionId}
      onClick={() => {
        if (expanded) position.current = viewport.current?.scrollTop ?? position.current
        setExpanded(value => !value)
      }} style={{ display: 'flex', alignItems: 'center', gap: 6, border: 0, padding: '6px 20px',
        background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer' }}>
      <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>{t('runHistory')}
    </button>
    <div id={regionId} ref={viewport} hidden={!expanded} className="aicraft-run-history" role="region"
      aria-label={t('runHistory')} onScroll={(event) => {
        if (expanded && !hidden && event.currentTarget.getBoundingClientRect().height > 0) position.current = event.currentTarget.scrollTop
      }} style={{ height, overflowY: 'auto', overscrollBehaviorY: 'contain', scrollbarGutter: 'stable',
        padding: '0 20px', boxSizing: 'border-box', position: 'relative' }}>
      <style>{`
      @keyframes aicraft-run-wave {
        from { background-position: 100% 0; }
        to { background-position: 0% 0; }
      }
      /* Animate only the text colour, without a duplicate layer or glyph motion. */
      .aicraft-run-wave {
        background-image: linear-gradient(110deg, var(--dsw-alias-label-primary) 40%, var(--dsw-alias-label-secondary) 50%, var(--dsw-alias-label-primary) 60%);
        background-size: 250% 100%;
        background-clip: text;
        -webkit-background-clip: text;
        color: transparent;
        animation: aicraft-run-wave 2.8s linear infinite;
      }
    `}</style>
      {runs.slice(0, visibleCount).map(({ run, number, running, status }) => <div key={run.id} data-run-id={run.id} style={{ padding: '6px 0', overflowWrap: 'anywhere' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong><span className={running ? 'aicraft-run-wave' : undefined}>{`#${number} · ${task.steps.find(step => step.id === run.stepId)?.title ?? run.stepId} · ${t(status === 'failed' ? 'runFailed' : status)}`}</span></strong>
          <Button variant="ghost" size="sm" title={t('openRun')} aria-label={t('openRun')} onClick={() => { void openConversation(run) }} style={{ width: 28, padding: 0, flexShrink: 0 }}>
            <IconQueueOutlineRegular size={16} />
          </Button>
          <CallerConversation t={t} sessionId={run.callerSessionId} open={() => { void openConversation(run, true) }} />
          <Button variant="ghost" size="sm" title={t('stopGenerating')} aria-label={t('stopGenerating')} disabled={readOnly || busy || !running}
            onClick={() => { setError(null); setConfirmation({ kind: 'stop', run }) }} style={{ width: 28, padding: 0, flexShrink: 0 }}>
            <IconStopFillRegular size={16} />
          </Button>
          <Button variant="ghost" size="sm" title={t('archiveChat')} aria-label={t('archiveChat')} disabled={readOnly || busy}
            onClick={() => { setError(null); setConfirmation({ kind: 'archive', run }) }} style={{ width: 28, padding: 0, flexShrink: 0 }}>
            <IconArchiveOutlineRegular size={16} />
          </Button>
        </div>
        <p style={{ fontSize: 12, margin: '4px 0 0' }}>{new Date(run.startedAt).toLocaleString()} · {modelLabel(run.model, t)}</p>
        {conversationIssue?.runId === run.id && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, conversationIssue.message)}</p>}
        {run.error && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{messageText(t, run.errorMessage, run.error)}</p>}
        {run.dispatch?.phase === 'submitting' && <p role="status">{t('launchUnconfirmed')}</p>}
      </div>)}
      {runs.length > visibleCount && <button type="button" onClick={() => setVisibleCount(count => count + 3)}
        style={{ width: '100%', textAlign: 'left', border: 0, padding: '8px 0', background: 'transparent', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>{t('showMoreChats')}</button>}
      {runs.length > 3 && <button ref={measureLink} type="button" tabIndex={-1} aria-hidden="true"
        style={{ position: 'absolute', top: 0, left: 20, width: 'calc(100% - 40px)', visibility: 'hidden', pointerEvents: 'none', border: 0, padding: '8px 0',
          font: 'inherit', textAlign: 'left' }}>{t('showMoreChats')}</button>}
    </div>
    {confirmation && <Modal className="aicraft-text-surface" open onClose={() => { if (!busy) setConfirmation(null) }} title={t(confirmation.kind === 'stop' ? 'stopGenerating' : 'archiveChat')} closeLabel={t('close')}
      description={t(confirmation.kind === 'stop' ? 'stopPrompt' : 'archivePrompt')}
      footer={<><Button variant="ghost" disabled={busy} onClick={() => setConfirmation(null)}>{t('cancel')}</Button>
        <Button variant="outline" disabled={readOnly || busy} onClick={() => { void confirm() }}>{t(busy ? 'saving' : confirmation.kind === 'stop' ? 'stopGenerating' : 'archiveChat')}</Button></>}>
      <p>{task.steps.find(step => step.id === confirmation.run.stepId)?.title ?? confirmation.run.stepId} · {
        new Date(confirmation.run.startedAt).toLocaleString()}</p>
      {error && <p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t, error)}</p>}
    </Modal>}
  </section>
}
