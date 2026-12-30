/**
 * FILE: plugin/src/client/assistant-settings.tsx
 * DESCRIPTION: Share the profile dialog and versioned Markdown editor between both entry points
 */
import { Button, IconCheckOutlineRegular, IconChevronDownOutlineRegular, Menu, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { AssistantVersion, AssistantModel } from '../dsh-integration/assistant-profile.ts'
import type { AssistantPorts } from './logic/assistant-entry.ts'
import { modelChoice } from './logic/model-catalog.ts'
import { MarkdownEditor, type EditorOwner } from './material-editor.tsx'
import { notice, type Notice } from './notice.ts'
import { noticeText, type Translator } from './messages.ts'
import { useModelCatalog } from './use-model-catalog.ts'
import { messageClass } from './shared-styles.ts'

export type AssistantSettingsPorts = Pick<AssistantPorts, 'profile' | 'modelCatalog' | 'defaults'>

type Props = { t: Translator; settings: AssistantSettingsPorts; close(): void }

/** Use the profile generation and revision as the document version. Never emit a project save.
 */
function InstructionEditor({ t, settings: { profile, defaults }, close }: Props) {
  const [confirm, setConfirm] = useState(false)
  const state = useRef({ dirty: false, saving: false })
  const entry: EditorOwner = {
    close, confirmClose: confirm, keep: () => setConfirm(false),
    status(dirty, saving) {
      state.current = { dirty, saving }
      if (!dirty) setConfirm(false)
    },
  }
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (state.current.dirty || state.current.saving) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  /** Retain the source revision of the instruction through editing and restoration.
   */
  const load = useMemo(() => async () => {
    const { values, generation, revision, writable } = await profile.readAssistant()
    return { text: values.assistantInstruction, version: { generation, revision }, readOnly: !writable, format: 'markdown' as const }
  }, [profile])
  return <Modal open className="aicraft-request-dialog aicraft-text-surface" title={t('assistantEditor')}
    closeLabel={t('close')} onClose={() => {
      if (state.current.saving) return
      if (state.current.dirty) setConfirm(true)
      else close()
    }}>
    <div className="aicraft-ui-request-body">
      <MarkdownEditor<AssistantVersion> entry={entry} title={t('assistantEditor')} t={t} markdown editable
        defaults={defaults} load={load} save={async (text, version) => {
          const result = await profile.writeAssistant(version, 'assistantInstruction', text)
          if (result.operationStatus !== 'confirmed') return {
            error: notice(result.reason, { key: result.operationStatus === 'unknown' ? 'assistantWriteUnknown' : 'assistantWriteFailed' }),
          }
          return { value: { text, version: result.version, format: 'markdown' } }
        }}/>
    </div>
  </Modal>
}

/** Apply each explicit selection once and wait for reconciliation before continuing the original entry.
 */
export function AssistantSettings({ settings, t, close }: Props) {
  const id = useId()
  const { profile } = settings
  const snapshot = useSyncExternalStore(profile.subscribe, profile.getAssistantSnapshot)
  const { catalog, error } = useModelCatalog(settings.modelCatalog)
  const [editor, setEditor] = useState(false)
  const [writing, setWriting] = useState(false)
  const [failure, setFailure] = useState<Notice | null>(null)
  const closing = useRef(false)
  const pending = useRef(false)
  useEffect(() => { void profile.readAssistant().catch(() => { /* The snapshot owns the read error. */ }) }, [profile])
  const { values, writable, revision, generation } = snapshot
  const route = values?.assistantModel.kind === 'selected' ? values.assistantModel : null
  const { selected, unavailableEffort } = modelChoice(catalog, route, writable)
  const providerError = catalog?.failures.find(item => item.id === route?.provider)
  const choices = catalog?.groups.flatMap(group => group.models.map(model => ({
    provider: group.id, model: model.id, reasoning: model.reasoning, label: group.name + ' / ' + model.name,
    key: JSON.stringify([group.id, model.id]),
  }))) ?? []
  /** Keep the initiating revision until the immediate write and its reconciliation finish.
   */
  const assign = async (choice: AssistantModel) => {
    if (pending.current || !writable || revision === undefined) return
    pending.current = true
    setWriting(true)
    setFailure(null)
    let confirmed = false
    try {
      const result = await profile.writeAssistant({ revision, generation }, 'assistantModel', choice)
      confirmed = result.operationStatus === 'confirmed'
      if (result.operationStatus !== 'confirmed') setFailure(notice(result.reason,
        { key: result.operationStatus === 'unknown' ? 'assistantWriteUnknown' : 'assistantWriteFailed' }))
    } finally {
      pending.current = false
      setWriting(false)
      // Keep reconciled fields and the failure visible if the pending close met a failed write.
      if (closing.current && confirmed) close()
      else closing.current = false
    }
  }
  /** Defer the single close notification until the current field write has settled.
   */
  const finish = () => {
    if (editor || closing.current) return
    closing.current = true
    if (!pending.current) close()
  }
  const value = route ? JSON.stringify([route.provider, route.model]) : ''
  const [choosing, choose] = useState(false)
  const effort = route?.reasoningEffort
  const levels = selected?.reasoning?.efforts ?? []
  const current = levels.find(item => item.id === (effort ?? selected?.reasoning?.defaultEffort))
  const disabled = !selected || !writable || writing
  const label = !selected ? effort : levels.length ? current?.name : t('reasoningDefault')
  return <Modal open className="aicraft-text-surface" title={t('assistantDialog')} closeLabel={t('close')}
    onClose={finish} footer={<Button variant="outline" onClick={finish}>{t('close')}</Button>}>
    <label htmlFor={id} className="aicraft-ui-step-model-label">{t('assistantModel')}</label>
    <select id={id} className="aicraft-ui-step-model-field" value={value}
      disabled={!catalog || !writable || writing} onChange={(event) => {
        const next = choices.find(item => item.key === event.target.value)
        if (next) void assign({ kind: 'selected', provider: next.provider, model: next.model,
          reasoningEffort: effort && next.reasoning?.efforts.some(item => item.id === effort) ? effort
            : next.reasoning?.defaultEffort ? null : next.reasoning?.efforts[0]?.id ?? null })
      }}>
      <option value="" disabled />
      {route && !selected && <option value={value} disabled>{route.provider} / {route.model}{catalog && !providerError && ' ' + t('uiUnavailable')}</option>}
      {choices.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
    </select>
    <label htmlFor={id + '-effort'} className="aicraft-ui-step-model-label aicraft-ui-step-model-effort">{t('uiReasoningEffort')}</label>
    <Menu open={choosing && !disabled} autoFocus selection="fill" selectedId={current?.id} listClassName="aicraft-text-surface"
      onClose={() => choose(false)} onSelect={(id) => {
        choose(false)
        if (route && levels.length) void assign({ ...route, reasoningEffort: id })
      }}
      items={levels.length ? levels.map(item => ({ id: item.id, label: item.name,
        icon: item === current ? <IconCheckOutlineRegular size={14} /> : <span /> }))
        : [{ id: '', label: t('reasoningDefault'), icon: <IconCheckOutlineRegular size={14} /> }]}
      anchor={<button id={id + '-effort'} type="button" className="aicraft-ui-picker-button aicraft-ui-bordered"
        aria-haspopup="menu" aria-expanded={choosing} aria-label={t('uiReasoningEffort')} disabled={disabled}
        onClick={() => choose(!choosing)}><span className="aicraft-ui-choice-text">{label}</span><IconChevronDownOutlineRegular size={16} /></button>} />
    {catalog && !providerError && unavailableEffort && <p role="alert">{effort} — {t('assistantEffortUnavailable')}</p>}
    {!effort && levels.length > 0 && !current && <p>{t('assistantNoEffort')}</p>}
    {providerError && <p role="alert" className={messageClass}>
      {t('assistantProviderUnavailable', { provider: providerError.id })} {providerError.message}
    </p>}
    {error && <p role="alert" className={messageClass}>{noticeText(t, error)}</p>}
    {snapshot.status === 'unavailable' && <p role="alert" className={messageClass}>{noticeText(t, notice(snapshot.readReason))}</p>}
    {failure && <p role="alert" className={messageClass}>{noticeText(t, failure)}</p>}
    <p><button type="button" className="aicraft-assistant-link" role="link" disabled={!values || writing}
      onClick={() => setEditor(true)}>{t(values?.missing.includes('assistantInstruction') ? 'assistantEmpty' : 'assistantInstruction')}</button></p>
    {editor && <InstructionEditor settings={settings} t={t} close={() => setEditor(false)}/>}
  </Modal>
}
