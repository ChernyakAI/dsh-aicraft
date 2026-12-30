/**
 * FILE: plugin/src/client/step-model-dialog.tsx
 * DESCRIPTION: Select a catalog model without changing global settings
 */
import { messageClass } from './shared-styles.ts'
import { noticeText } from './messages.ts'
import { modelChoice, type ModelCatalogPorts } from './logic/model-catalog.ts'
import { useModelCatalog } from './use-model-catalog.ts'
import { Button,Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RunModel } from 'dsh-aicraft/types'
import { useId,useState,type ReactNode } from 'react'

/**
 * Show the stored route and effort without resolving historical defaults again.
 */
export function modelLabel(model: RunModel | null | undefined, t: PropsLocale<'aicraft'>['t']): string {
  if (!model) return t('notAssigned')
  return `${model.provider} / ${model.model} / ${model.reasoningEffort ?? t('reasoningDefault')}`
}
/**
 * Keep a local model and effort draft for assignment or one-shot execution.
 */
export function StepModelDialog({ stepTitle, disabled, t, modelCatalog, close, confirm, assignment = false, initialModel = null }: {
  stepTitle: string
  disabled: boolean
  t: PropsLocale<'aicraft'>['t']
  modelCatalog: ModelCatalogPorts['modelCatalog']
  close(): void
  confirm(model: RunModel): void
  assignment?: boolean
  initialModel?: RunModel | null
}): ReactNode {
  const id = useId()
  const { catalog, error } = useModelCatalog(modelCatalog)
  const [draft, setDraft] = useState<RunModel | null>(() => initialModel
    ? { ...initialModel, reasoningEffort: initialModel.reasoningEffort ?? null } : null)
  const route = draft ? JSON.stringify([draft.provider, draft.model]) : ''
  const effort = draft?.reasoningEffort ?? null
  const routes = catalog?.groups.flatMap(group => group.models.map(model => ({ provider: group.id, model: model.id, reasoning: model.reasoning, key: JSON.stringify([group.id, model.id]), label: `${group.name} / ${model.name}` }))) ?? []
  const { selected, unavailableEffort, canConfirm } = modelChoice(catalog, draft, !disabled)
  const efforts = selected?.reasoning?.efforts ?? []
  return <Modal className="aicraft-text-surface" open onClose={close} title={t(assignment ? 'setStepModel' : 'runStepWithModel')} description={stepTitle} closeLabel={t('close')}
    footer={<><Button variant="ghost" onClick={close}>{t('cancel')}</Button>
      <Button variant="outline" disabled={!canConfirm} onClick={() => { if (draft && canConfirm) confirm({ ...draft, reasoningEffort: effort }) }}>{t(assignment ? 'save' : 'runStep')}</Button></>}>
    <p className="aicraft-ui-step-model-hint">{t(assignment ? 'savedModelHint' : 'runModelHint')}</p>
    <label htmlFor={id} className="aicraft-ui-step-model-label">{t('model')}</label>
    <select id={id} data-modal-autofocus value={route} disabled={disabled || !catalog} onChange={(event) => {
      const next = routes.find(item => item.key === event.target.value)
      if (next) setDraft(current => ({ provider: next.provider, model: next.model,
        reasoningEffort: current?.reasoningEffort && next.reasoning?.efforts.some(item => item.id === current.reasoningEffort)
          ? current.reasoningEffort : null }))
    }}
    className="aicraft-ui-step-model-field">
      <option value="" disabled>{t('chooseModel')}</option>
      {draft && !selected && <option value={route}>{modelLabel(draft, t)} {t('uiUnavailable')}</option>}
      {routes.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
    </select>
    <label htmlFor={`${id}-effort`} className="aicraft-ui-step-model-label aicraft-ui-step-model-effort">{t('uiReasoningEffort')}</label>
    <select id={`${id}-effort`} value={effort ?? ''} disabled={disabled || !selected}
      aria-invalid={unavailableEffort || undefined} aria-describedby={unavailableEffort ? `${id}-warning` : undefined}
      onChange={(event) => {
        const reasoningEffort = event.target.value || null
        setDraft(current => current ? { ...current, reasoningEffort } : null)
      }}
      className="aicraft-ui-step-model-field">
      <option value="">{t('reasoningDefault')}</option>
      {unavailableEffort && <option value={effort!} disabled>{effort} {t('uiUnavailable')}</option>}
      {efforts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
    {catalog && selected && unavailableEffort && <p id={`${id}-warning`} role="alert"
      className="aicraft-ui-step-model-warning">{t('reasoningUnavailable')}</p>}
    {!catalog && !error && <p role="status">{t('loadingModels')}</p>}
    {error && <p role="alert" className={messageClass}>{noticeText(t, error)}</p>}
  </Modal>
}
