/**
 * FILE: plugin/src/client/task-view.tsx
 * DESCRIPTION: Render task steps and explicit stage actions
 */
import { compactClass, dialogActionsClass } from './shared-styles.ts'
import type { ModelCatalogPorts } from './logic/model-catalog.ts'
import { Button,IconCheckOutlineRegular,IconClockOutlineRegular,IconEllipsisOutlineRegular,IconQueueOutlineRegular,Menu,Modal,Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RunModel,StepView,TaskView } from 'dsh-aicraft/types'
import { useState,type ReactNode } from 'react'
import type { StepAvailability } from './logic/action-availability.ts'
import { messageText, type Translator } from './messages.ts'
import { StepModelDialog,modelLabel } from './step-model-dialog.tsx'

/** Open only the original conversation selected from one saved run.
 */
export function CallerConversation({ t, sessionId, open }: {
  t: Translator
  sessionId: string | null | undefined
  open(): void
}): ReactNode {
  return sessionId ? <Button variant="ghost" size="sm" title={t('uiOpenCallerChat')} aria-label={t('uiOpenCallerChat')}
    onClick={open} className={`${compactClass} aicraft-ui-caller`}><IconQueueOutlineRegular size={16} /></Button> : null
}

/** Distinct step status glyphs, keeping the existing semantic colours. */
function StepStatusIcon({ status }: { status: StepView['status'] }): ReactNode {
  if (status === 'cancelled') return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M5.5 8h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
  if (status === 'current') return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2 8h11M8 3l5 5-5 5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
  if (status === 'skipped') return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 3l4 4 4-4M4 8l4 4 4-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
  const Icon = { done: IconCheckOutlineRegular, pending: IconClockOutlineRegular }[status]
  return <Icon size={16} />
}
/**
 * Compact stage commands using the same menu and button primitives as DSH.
 */
export function StepActions({ available, step, returnTo, busy, setModel,
  prompt, run, runWithModel, modelCatalog, t, select }: {
  available: StepAvailability
  step: StepView
  returnTo(stepId: string): Promise<void>
  busy: boolean
  setModel(model: RunModel): Promise<void>
  prompt(): void
  run(): void
  modelCatalog: ModelCatalogPorts['modelCatalog']
  runWithModel(model: RunModel): void
  t: PropsLocale<'aicraft'>['t']
  select(kind: 'goto' | 'skip' | 'complete'): void
}): ReactNode {
  const [open, setOpen] = useState(false)
  const [choosingModel, setChoosingModel] = useState(false)
  const [choosingAssignment, setChoosingAssignment] = useState(false)
  const [returnTarget, setReturnTarget] = useState<string | null>(null)
  return <><Menu listClassName="aicraft-step-menu aicraft-text-surface" open={open && available.menu} portal align="end" autoFocus onClose={() => setOpen(false)}
    items={[
      { id: 'prompt', label: t('showStepPrompt'), disabled: !available.prompt },
      { type: 'separator', id: 'materials-separator' },
      { id: 'set-model', label: t('setStepModel'), disabled: !available['set-model'] },
      { id: 'run', label: t('runStep'), disabled: !available.start },
      { id: 'run-model', label: t('runStepWithModel'), disabled: !available.start },
      { type: 'separator', id: 'execution-separator' },
      { id: 'complete', label: t('completeStep'), disabled: !available.complete },
      { id: 'skip', label: t('skipStep'), disabled: !available.skip },
      { id: 'goto', label: t('goToStep'), disabled: !available.goto },
      { id: 'return', label: t('returnTo'), disabled: !available.return },
    ]}
    onSelect={(id) => {
      setOpen(false)
      if (id === 'prompt') prompt()
      else if (id === 'set-model' && available['set-model']) setChoosingAssignment(true)
      else if (id === 'run') run()
      else if (id === 'run-model' && available.start) setChoosingModel(true)
      else if (id === 'return' && available.return) setReturnTarget(available.returnTargets.at(-1)!.id)
      else if (id === 'goto' || id === 'skip' || id === 'complete') select(id)
    }}
    anchor={<Button variant="ghost" size="sm" disabled={!available.menu} title={t('actions')}
      aria-label={t('stepActions', { step: step.title })} aria-haspopup="menu" aria-expanded={open && !busy}
      onClick={() => setOpen(value => !value)} className={compactClass}>
      <IconEllipsisOutlineRegular size={16} />
    </Button>} />
  {returnTarget !== null && available.current && <Modal className="aicraft-text-surface" open title={t('returnTo')} description={step.title} closeLabel={t('close')}
    onClose={() => { if (!busy) setReturnTarget(null) }}>
    <label className="aicraft-ui-return-target">{t('returnTarget')}
      <select aria-label={t('returnTarget')} value={returnTarget} disabled={!available.return} onChange={event => setReturnTarget(event.target.value)}>
        {available.returnTargets.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>
    <p>{t('returnStepHint')}</p>
    <div className={dialogActionsClass}>
      <Button variant="outline" disabled={busy} onClick={() => setReturnTarget(null)}>{t('cancel')}</Button>
      <Button variant="outline" disabled={!available.return || !available.returnTargets.some(item => item.id === returnTarget)}
        onClick={() => { void returnTo(returnTarget).then(() => setReturnTarget(null)) }}>{t('returnStep')}</Button>
    </div>
  </Modal>}
  {choosingAssignment && <StepModelDialog stepTitle={step.title} assignment initialModel={step.model} disabled={!available['set-model']} t={t} modelCatalog={modelCatalog}
    close={() => { if (!busy) setChoosingAssignment(false) }} confirm={(model) => { void setModel(model).then(() =>
      setChoosingAssignment(false)) }} />}
  {choosingModel && <StepModelDialog stepTitle={step.title} initialModel={step.model}
    disabled={!available.start} t={t} modelCatalog={modelCatalog}
    close={() => setChoosingModel(false)} confirm={(model) => { if (model) { setChoosingModel(false); runWithModel(model) } }} />}
  </>
}
/**
 * Render task steps independently of project loading and panel state.
 */
export function TaskStages({ task, busy, t, showStageMaterials, actions }: {
  task: TaskView
  busy: boolean
  t: PropsLocale<'aicraft'>['t']
  showStageMaterials(stepId: string): void
  actions(step: StepView): ReactNode
}): ReactNode {
  return (
    <div className="aicraft-ui-stage-frame">
      <table className="aicraft-ui-stage-table">
        <thead className="aicraft-ui-stage-head"><tr>
          <th aria-label={t('stepStatus')} className="aicraft-ui-status-heading" />
          {(['step', 'role', 'modelColumn', 'materials', 'actions'] as const).map(key =>
            <th key={key} className={key === 'actions' ? 'aicraft-ui-heading aicraft-ui-actions-heading' : 'aicraft-ui-heading'}>{t(key)}</th>)}
        </tr></thead>
        <tbody>{task.steps.map(step => <tr key={step.id} className="aicraft-ui-stage-row"
          style={{ background: step.status === 'current' ? 'var(--aicraft-selected, #3b82f60a)' : 'transparent' }}>
          <td className="aicraft-ui-cell aicraft-ui-status-cell">
            <Tooltip label={t(step.status === 'current' ? 'currentStage' : step.status === 'done' ? 'completed' : step.status)} portal>
              <span role="img" tabIndex={0} aria-label={`${step.title}: ${t(step.status === 'current' ? 'currentStage' : step.status === 'done' ? 'completed' : step.status)}`} data-step-status={step.status}
                className="aicraft-ui-status" style={{ color: { done: 'var(--aicraft-success, #22a06b)', pending: 'var(--aicraft-pending, var(--aicraft-warning, #e8b45d))', current: 'var(--aicraft-accent, #3b82f6)', skipped: 'var(--aicraft-muted, #8b9098)', cancelled: 'var(--aicraft-error, #e9a0a0)' }[step.status] }}>
                <StepStatusIcon status={step.status} />
              </span>
            </Tooltip>
          </td>
          <td className="aicraft-ui-cell aicraft-ui-stage-title">{step.title}</td>
          <td className="aicraft-ui-cell aicraft-ui-assignment">{step.role}</td>
          <td className="aicraft-ui-cell aicraft-ui-assignment aicraft-ui-model">
            {modelLabel(step.model, t)}
          </td>
          <td className="aicraft-ui-cell aicraft-ui-count">
            {step.artifactCount !== 0 && <Button type="button" variant="ghost" size="sm" disabled={busy}
              aria-label={`${t('stageMaterials')}: ${step.title}`} title={step.artifactIssue ? messageText(t, step.artifactIssueMessage, step.artifactIssue) : `${t('stageMaterials')}: ${step.title}`}
              onClick={() => showStageMaterials(step.id)} className="aicraft-ui-artifacts">
              {step.artifactCount ?? '?'}
            </Button>}
          </td>
          <td className="aicraft-ui-cell aicraft-ui-actions-cell">
            {actions(step)}
          </td>
        </tr>)}</tbody>
      </table>
    </div>
  )
}
