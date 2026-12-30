/**
 * FILE: plugin/src/client/mcp-settings.tsx
 * DESCRIPTION: Manage profile MCP connections from the global AICraft settings page
 */
import { Button, IconCloseOutlineRegular, IconPlusOutlineRegular, Menu, Modal, Switch, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { LocaleSource } from '../dsh-integration/client-locale.tsx'
import type { McpActionResult, McpConnectionType, McpProfileAction, McpProfileActionInput, McpProfileRow, McpProfileView } from '../mcp-access/mcp-profile-data.ts'
import { exchangeChoice, type Authorization, type TokenMode } from '../mcp-access/mcp-policy.ts'
import type { Translator } from './messages.ts'
import type { BundledEdtMcpSkill } from '../mcp-access/mcp-profile-data.ts'

interface ProfilePort {
  read(actionId?: string): Promise<McpProfileView>
  change(action: McpProfileAction): Promise<McpProfileView>
  skills(): Promise<BundledEdtMcpSkill[]>
}
type DraftFields = {
  revision: string
  name: string
  url: string
  tokenMode: TokenMode | ''
  tokenInput: 'empty' | 'entered' | 'cleared'
  consent: boolean
  retainOnClear: boolean
}
type Draft = DraftFields & ({ previous: McpProfileRow; connectionType?: never } | { previous?: never; connectionType: McpConnectionType })
const connectionOptions = {
  'edt-mcp': { label: 'EDT-MCP', name: 'edt-mcp', url: 'http://localhost:8765/mcp' },
  v8std: { label: 'v8std', name: 'v8std', url: 'https://ai.v8std.ru/mcp' },
  'vanessa-automation': { label: 'Vanessa Automation', name: 'vanessa-automation', url: 'http://localhost:9874/mcp' },
  custom: { label: undefined, name: undefined, url: undefined },
} satisfies Record<McpConnectionType, { label?: string; name?: string; url?: string }>
const connectionTypes = Object.keys(connectionOptions) as McpConnectionType[]
type ActionContext = Pick<McpProfileActionInput, 'kind' | 'name' | 'enabled'>
type Feedback = Omit<McpActionResult, 'id'> & { deliveryRefused?: boolean; action?: ActionContext }
const profileUnavailable: McpProfileView = {
  revision: '', mode: false, presetEnabled: false, edtPresetAllowed: null, connections: [], disableNames: [], outcome: 'unavailable', reason: 'profile',
}
const rowStatus = {
  inactive: 'mcpInactive',
  connected: 'mcpConnected',
  connecting: 'mcpConnecting',
  unavailable: 'mcpServerUnavailable',
  unknown: 'mcpUnknown',
} as const
const exchangeReasons = { redirect: 'mcpRedirect', tlsTrust: 'mcpTrust', tlsName: 'mcpTlsName' } as const
const consentLabels = { none: 'mcpAllowNone', new: 'mcpAllowNew', saved: 'mcpAllowSaved' } as const
/** Share the profile's own diagnostic keys with the assistant entry.*/
export const mcpReasons = {
  recipientRequired: 'mcpRecipient', httpDataRequired: 'mcpRequireData', httpTokenRequired: 'mcpRequireToken',
  profile: 'mcpProfileUnavailable', invalidDocument: 'mcpInvalidDocument', stale: 'mcpStale', external: 'mcpStale', mode: 'mcpEnableFirst',
  name: 'mcpInvalidName', url: 'mcpInvalidUrl', occupied: 'mcpOccupied', token: 'mcpInvalidToken',
  credentials: 'mcpCredentialsUnavailable', registration: 'mcpRegistration', cleanup: 'mcpCleanup', removalUnknown: 'mcpCleanup',
  restore: 'mcpRestore', pending: 'mcpPending', pendingConflict: 'mcpPendingConflict', operation: 'mcpOperationFailed',
} as const satisfies Record<string, Parameters<Translator>[0]>

/**
 * Render confirmed choices, live statuses, and actions fenced by the revision the user saw.
 */
export function McpSettings({ port, locale }: { port: ProfilePort; locale: LocaleSource }) {
  const { t } = useSyncExternalStore(locale.subscribe, locale.getSnapshot)
  const fieldErrorId = useId()
  const [view, setView] = useState<McpProfileView>()
  const [draft, setDraft] = useState<Draft>()
  const [formFeedback, setFormFeedback] = useState<Feedback>()
  const [confirmation, setConfirmation] = useState<McpProfileActionInput>()
  const [choosing, setChoosing] = useState(false)
  const [pending, setPending] = useState<Pick<McpProfileAction, 'kind' | 'name'>>()
  const [reconciling, setReconciling] = useState<{ result: McpActionResult & { action?: ActionContext }; savingForm: boolean }>()
  const [pageFeedback, setPageFeedback] = useState<Feedback>()
  const [skillsOpen, setSkillsOpen] = useState(false)
  const [skills, setSkills] = useState<BundledEdtMcpSkill[] | 'unavailable'>()
  const formRef = useRef<HTMLFormElement>(null)
  const tokenField = useRef<HTMLInputElement>(null)
  const lock = useRef(false)
  const generation = useRef(0)
  const failedReads = useRef(0)

  const busy = pending !== undefined
  const rowApplying = pending?.kind === 'toggle'
  const snapshot = view?.revision && view.outcome !== 'unavailable' ? view : undefined
  const needsRead = !snapshot || !!reconciling
  const [presetDescriptionBefore, presetDescriptionAfter] = t('mcpPresetDescription').split('{skills}')

  useEffect(() => {
    if (!skillsOpen) return
    let current = true
    void port.skills().then((rows) => { if (current) setSkills(rows) },
      () => { if (current) setSkills('unavailable') })
    return () => { current = false }
  }, [port, skillsOpen])

  /** Display only the matching action result and use the current snapshot for the next action.
   */
  const settle = useCallback((next: McpProfileView, result: McpActionResult & { action?: ActionContext }, savingForm: boolean) => {
    setView(next)
    if (!savingForm || result.outcome !== 'rejected' || !formRef.current) setPageFeedback(result)
    if (savingForm) {
      setFormFeedback(result.outcome === 'confirmed' ? undefined : result)
      if (result.outcome === 'confirmed') setDraft(undefined)
    }
  }, [])

  // Reconcile startup and uncertain writes with reads only. Keep genuine file errors visible.
  useEffect(() => {
    if (!needsRead || busy) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    /** Retain the matching outcome and its known reason while the profile snapshot is unavailable.*/
    const read = async () => {
      const request = generation.current
      const next = await port.read(reconciling?.result.id).catch(() => profileUnavailable)
      if (!live || request !== generation.current) return
      if (reconciling) {
        const initial = reconciling.result
        const current = next.actionResult?.id === initial.id ? next.actionResult : undefined
        const result = !current || (current.outcome === 'unknown' && (initial.outcome === 'partial' || !current.reason))
          ? initial : current
        if (next.revision || result.outcome === 'confirmed' || result.outcome === 'rejected') {
          failedReads.current = 0
          settle(next, { ...result, action: initial.action }, reconciling.savingForm)
          setReconciling(undefined)
          return
        }
        if (initial.outcome === 'unknown' && (result.outcome === 'partial' || result.reason !== initial.reason)) {
          setReconciling({ ...reconciling, result: { ...result, action: initial.action } })
        }
      }
      if (next.outcome === 'unavailable' && next.reason !== 'invalidDocument') {
        if (reconciling || ++failedReads.current >= 3) setView(next)
        timer = setTimeout(() => { void read() }, 1000)
        return
      }
      failedReads.current = 0
      setView(next)
      if (!next.revision) timer = setTimeout(() => { void read() }, 1000)
    }
    void read()
    return () => { live = false; clearTimeout(timer) }
  }, [busy, reconciling, needsRead, port, settle])

  // Observe read failures and asynchronous connection changes without replacing the user's revision.
  useEffect(() => {
    if (busy || needsRead || !view) return
    let alive = true
    let reading = false
    const timer = setInterval(async () => {
      if (lock.current || reading) return
      const request = generation.current
      reading = true
      try {
        const next = await port.read().catch(() => profileUnavailable)
        if (!alive || request !== generation.current) return
        if (next.outcome === 'unavailable') {
          setView(next)
        } else if (next.revision === view.revision) {
          setView(current => current && ({ ...current, connections: next.connections, disableNames: next.disableNames,
            presetToolConflicts: next.presetToolConflicts }))
        }
      } finally { reading = false }
    }, 1000)
    return () => { alive = false; clearInterval(timer) }
  }, [busy, needsRead, port, view?.revision])

  /** Bind consent to one action and reconcile its outcome by ID.*/
  async function submit(action: McpProfileActionInput, consent?: Authorization) {
    if (lock.current || reconciling || !snapshot) return
    const id = crypto.randomUUID()
    lock.current = true
    const request = ++generation.current
    setPending({ kind: action.kind, name: action.name })
    setConfirmation(undefined)
    setPageFeedback(undefined)
    const savingForm = action.kind === 'save'
    if (savingForm) setFormFeedback(undefined)
    const context: ActionContext = { kind: action.kind, name: action.name, enabled: action.enabled }
    let unresolved: McpActionResult & { action?: ActionContext } = { id, outcome: 'unknown', action: context }
    try {
      const httpConsent = consent && { actionId: id, name: action.name!, url: action.url!, authorization: consent }
      const next = await port.change({ ...action, id, httpConsent })
      if (request !== generation.current) return
      const result = next.actionResult?.id === id ? next.actionResult : undefined
      if (result?.outcome === 'confirmed' || result?.outcome === 'rejected') {
        settle(next, { ...result, action: context }, savingForm)
        return
      }
      if (result?.outcome !== 'partial' && next.delivery?.id === id && next.delivery.status === 'refused') {
        const feedback: Feedback = { outcome: 'rejected', reason: next.delivery.reason, deliveryRefused: true, action: context }
        setView(next)
        if (savingForm) setFormFeedback(feedback)
        else setPageFeedback(feedback)
        return
      }
      if (result) {
        unresolved = { ...result, action: context }
        setView(next)
      }
    } catch {
      // The write may have reached DSH. Resolve it through the read path below.
    } finally {
      lock.current = false
      if (request === generation.current) setPending(undefined)
    }
    if (request !== generation.current) return
    if (savingForm) {
      setFormFeedback(unresolved)
      if (action.tokenMode === 'replace') {
        // Forget the submitted secret and its grant together. Keep the user's choice to authenticate.
        if (tokenField.current) tokenField.current.value = ''
        setDraft(current => current && { ...current, tokenInput: 'cleared', consent: false })
      }
    } else setPageFeedback(unresolved)
    setReconciling({ result: unresolved, savingForm })
  }

  /** Open a typed addition or an edit tied to the currently displayed revision.*/
  function openForm(connection: McpConnectionType | McpProfileRow) {
    if (!snapshot) return
    setChoosing(false)
    setFormFeedback(undefined)
    const fields = { revision: snapshot.revision, tokenMode: 'keep', consent: false, tokenInput: 'empty', retainOnClear: false } as const
    setDraft(typeof connection === 'string'
      ? { ...fields, name: '', url: '', connectionType: connection }
      : { ...fields, name: connection.name, url: connection.url, previous: connection,
        tokenMode: connection.accessIssue === 'recipientRequired' ? '' : 'keep',
        consent: connection.httpAllowed, retainOnClear: connection.httpAllowed })
  }

  /** Keep the product name unchanged across interface languages.*/
  function typeLabel(type: McpConnectionType): string {
    return connectionOptions[type].label ?? t('mcpCustom')
  }

  /** A saved recipient choice cannot follow another edit. Preserve a replacement in the password field.
   */
  function changeAddress(draft: Draft, url: string) {
    const { changed } = exchangeChoice(draft.previous, url, draft.tokenMode)
    const tokenMode = draft.tokenMode === 'replace' ? 'replace' : changed ? '' : 'keep'
    setDraft({ ...draft, url, tokenMode, consent: false, retainOnClear: false })
  }

  /** A replacement resets its own grant without withdrawing the saved permission to clear the token.
   */
  function changeAuthorization(draft: Draft, tokenMode: TokenMode) {
    const consent = tokenMode === 'clear' && (draft.consent || draft.retainOnClear)
    setDraft({ ...draft, tokenMode, tokenInput: 'empty', consent })
  }

  const choice = draft && exchangeChoice(draft.previous, draft.url, draft.tokenMode)
  const incomplete = !!draft && (!draft.tokenMode || (choice?.http && !draft.consent)
    || (draft.tokenMode === 'replace' && draft.tokenInput !== 'entered'))

  /** Send a new grant only for an explicit choice in this draft and this action.
   */
  function save(event: FormEvent<HTMLFormElement>, draft: Draft) {
    event.preventDefault()
    if (!choice || !draft.tokenMode || incomplete || requiresNewDraft || retryWithFreshForm) return
    const token = tokenField.current?.value
    if ((draft.tokenMode === 'replace') !== !!token) return
    void submit({ kind: 'save', revision: draft.revision, previousName: draft.previous?.name, name: draft.name,
      connectionType: draft.connectionType, url: draft.url, tokenMode: draft.tokenMode, token: token || undefined },
    choice.http && !choice.inherited && draft.consent ? choice.authorization : undefined)
  }

  const writable = !!snapshot && !busy && !reconciling
  const placeholders = draft?.connectionType && connectionOptions[draft.connectionType]
  const canAdd = writable && !confirmation && !draft
  const profileFailure = view?.outcome === 'unavailable' ? view : undefined
  const actionFeedback: Feedback | undefined = reconciling?.result ?? (draft ? formFeedback : pageFeedback)
  const feedback = actionFeedback ?? profileFailure ?? (draft ? undefined : view)
  const reasonCode = feedback?.reason
  const requiresNewDraft = !!draft && (reasonCode === 'stale' || reasonCode === 'external' || reasonCode === 'pendingConflict')
  const retryWithFreshForm = !!draft && !reconciling && (formFeedback?.outcome === 'unknown'
    || formFeedback?.outcome === 'partial' || (formFeedback?.outcome === 'rejected' && !!snapshot && draft.revision !== snapshot.revision))
  const actionReason = reasonCode === 'operation' && feedback?.outcome === 'unknown' ? 'mcpConfirmationFailed'
    : reasonCode && Object.hasOwn(mcpReasons, reasonCode) ? mcpReasons[reasonCode as keyof typeof mcpReasons] : undefined
  const reason = requiresNewDraft ? 'mcpStaleForm'
    : reasonCode === 'pending' && actionFeedback?.outcome === 'rejected' && actionFeedback.subject ? 'mcpRepairFirst'
      : reasonCode === 'pending' && snapshot?.connections.some(row => row.repairEnable) ? undefined : actionReason
  const field = !draft ? undefined : reasonCode === 'name' || reasonCode === 'occupied' ? 'name'
    : reasonCode === 'url' || reasonCode === 'token' ? reasonCode : undefined
  const diagnostic = reason && t(reason, { name: feedback?.subject ?? '' })
  const readError = profileFailure?.reason
  const readDiagnostic = readError && readError !== reasonCode && t(mcpReasons[readError])
  const action = actionFeedback?.action
  const actionLabel = action && t(action.kind === 'save' ? 'mcpActionSave' : action.kind === 'remove' ? 'mcpActionRemove'
    : action.kind === 'mode' ? action.enabled ? 'mcpActionModeOn' : 'mcpActionModeOff'
      : action.enabled ? 'mcpActionToggleOn' : 'mcpActionToggleOff',
  { name: action.kind === 'preset' ? `“${t('mcpPreset')}”` : action.name ?? '' })
  const status = feedback?.outcome === 'confirmed' && profileFailure ? 'mcpConfirmed'
    : actionFeedback?.deliveryRefused ? 'mcpDeliveryRefused'
      : feedback?.outcome === 'partial' ? 'mcpPartial'
        : feedback?.outcome === 'unknown' ? 'mcpUnknown'
          : feedback?.outcome === 'rejected' && (reasonCode === 'profile' || reasonCode === 'invalidDocument') ? 'mcpOperationFailed'
            : undefined
  const details = <>
    {actionLabel && actionLabel + ' '}{status && t(status)} {(!field || !draft) && diagnostic}
    {readDiagnostic && ' ' + readDiagnostic}
    {retryWithFreshForm && !requiresNewDraft && ' ' + t('mcpRetryForm')}
    {!!feedback?.affected?.length && ' ' + feedback.affected.join(', ')}
  </>

  useEffect(() => {
    if (!formFeedback || busy) return
    const form = formRef.current
    const alert = form?.querySelector<HTMLElement>('[role=alert]')
    const target = form?.querySelector<HTMLElement>('[aria-invalid=true]') ?? alert
    target?.focus({ preventScroll: true })
    alert?.scrollIntoView({ block: 'nearest' })
  }, [busy, formFeedback])

  return <section className="aicraft-text-surface aicraft-mcp" aria-label={t('mcpMode')} data-row-applying={rowApplying || undefined}>
    <style>{`
      .aicraft-mcp { font-size: 14px; }
      .aicraft-mcp-mode { margin-top: 16px; }
      .aicraft-mcp-mode h3 { margin: 0; font-size: 14px; line-height: 22px; font-weight: 600; }
      .aicraft-mcp-list-head { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 16px; }
      .aicraft-mcp-add-menu { margin-inline-start: auto; max-width: 100%; }
      .aicraft-mcp-list-head h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }
      .aicraft-mcp button:not([role=switch], [role=menuitem], .aicraft-mcp-row-action, .aicraft-mcp-add), .aicraft-mcp input, .aicraft-mcp select {
        font: inherit; color: inherit;
        background: var(--dsw-alias-bg-module-platform); border: 1px solid var(--dsw-alias-border-l4);
        border-radius: 6px; padding: 6px 10px; }
      .aicraft-mcp button:not(:disabled) { cursor: pointer; }
      .aicraft-mcp button:disabled, .aicraft-mcp fieldset:disabled { opacity: .65; }
      .aicraft-mcp legend, .aicraft-mcp label { padding: 0 4px; }
      .aicraft-mcp form label { display: grid; gap: 4px; }
      .aicraft-mcp fieldset { display: grid; gap: 8px; max-width: 460px; margin: 12px 0; padding: 12px; }
      .aicraft-mcp form .aicraft-mcp-consent { grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 8px; }
      .aicraft-mcp .aicraft-mcp-consent input { margin-top: 3px; padding: 0; }
      .aicraft-mcp .aicraft-mcp-warning { padding: 8px 10px; overflow-wrap: anywhere;
        border-inline-start: 3px solid var(--dsw-alias-state-warn-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); }
      .aicraft-mcp-list { display: flex; flex-direction: column; gap: 8px; list-style: none; margin: 12px 0 0; padding: 0; }
      .aicraft-mcp-row { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 24px; }
      .aicraft-mcp-row-card { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 10px;
        padding: 12px 14px; border: 0.5px solid var(--dsw-alias-settings-card-stroke);
        background: var(--dsw-alias-settings-card-fill); border-radius: var(--dsw-radius-xl); }
      .aicraft-mcp-row-main { display: grid; gap: 2px; min-width: 0; }
      .aicraft-mcp-row-identity { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .aicraft-mcp-row-name, .aicraft-mcp-row-address { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .aicraft-mcp-row-name { font-size: 14px; line-height: 22px; font-weight: 500; }
      .aicraft-mcp-row .aicraft-mcp-row-address { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
      .aicraft-mcp-row-type { color: var(--dsw-alias-label-secondary); }
      .aicraft-mcp input::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 0.7; }
      .aicraft-mcp-row-type { font-size: 12px; line-height: 18px; }
      .aicraft-mcp-row-actions { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; align-items: center;
        gap: 4px; }
      .aicraft-mcp-row-status { box-sizing: border-box; display: inline-block; flex: none;
        width: 8px; height: 8px; border-radius: 50%; corner-shape: round; background: var(--dsw-alias-label-secondary); }
      .aicraft-mcp-row-status[data-state=connected] { background: var(--dsw-alias-state-success-primary); }
      .aicraft-mcp-row-status[data-state=unavailable] { background: var(--dsw-alias-state-error-primary); }
      .aicraft-mcp-row-status[data-state=connecting],
      .aicraft-mcp-row-status[data-state=applying],
      .aicraft-mcp-row-status[data-state=unknown] {
        background: var(--dsw-alias-state-warn-primary); }
      .aicraft-mcp .aicraft-mcp-row-action { box-sizing: border-box; display: inline-flex; align-items: center;
        justify-content: center; height: 28px; padding: 0 10px; border-radius: var(--dsw-radius-sm);
        border: 0.5px solid var(--dsw-alias-border-l3); background: transparent;
        color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 18px; }
      .aicraft-mcp .aicraft-mcp-row-action:disabled { opacity: .4; }
      .aicraft-mcp .aicraft-mcp-remove { border: 0; color: var(--dsw-alias-state-error-primary); }
      @media (hover: hover) {
        .aicraft-mcp .aicraft-mcp-row-action:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid); }
        .aicraft-mcp .aicraft-mcp-remove:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger); }
      }
      .aicraft-mcp-row-status:focus-visible, .aicraft-mcp-row-action:focus-visible {
        outline: none; box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); }
      .aicraft-mcp p { margin: 8px 0; }
      .aicraft-mcp .aicraft-mcp-error { margin: 0; padding: 8px 10px; border-radius: 6px;
        border-inline-start: 3px solid var(--dsw-alias-state-error-primary);
        background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
      .aicraft-mcp input[aria-invalid=true] { border-color: var(--dsw-alias-state-error-primary); }
      .aicraft-mcp .aicraft-mcp-add { box-sizing: border-box; display: inline-flex; align-items: center;
        justify-content: center; gap: 6px; min-width: min(180px, 100%); height: 44px; padding: 0 14px;
        border: 1px dashed var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-xl); background: transparent;
        color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; }
      .aicraft-mcp .aicraft-mcp-add:disabled { opacity: .4; }
      .aicraft-mcp .aicraft-mcp-add:hover:not(:disabled),
      .aicraft-mcp .aicraft-mcp-add[aria-expanded=true] { background: var(--dsw-alias-interactive-bg-hover); }
      .aicraft-mcp .aicraft-mcp-add:focus-visible {
        outline: none; box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); }
      /* Keep profile writes serialized without dimming the list during a row toggle. */
      .aicraft-mcp[data-row-applying] > :is(.aicraft-mcp-mode, .aicraft-mcp-list-head, .aicraft-mcp-list) button:disabled {
        opacity: 1; }
      .aicraft-mcp-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    `}</style>
    <h2>{t('settingsIntegrations')}</h2>
    <div className="aicraft-mcp-mode">
      <div className="aicraft-settings-row">
        <h3>{t('mcpMode')}</h3>
        {snapshot && <Switch label={t('mcpMode')} checked={snapshot.mode}
          disabled={!writable || !!draft || !!confirmation}
          onChange={(enabled) => {
            const confirmed = enabled ? [] : snapshot.disableNames
            const action = { kind: 'mode' as const, revision: snapshot.revision, enabled, confirmed }
            if (confirmed.length) setConfirmation(action)
            else void submit(action)
          }} />}
      </div>
      <p className="aicraft-settings-hint">{t('mcpModeDescription')}</p>
    </div>
    {snapshot?.mode && <div className="aicraft-mcp-mode">
      <div className="aicraft-settings-row">
        <h3>{t('mcpPreset')}</h3>
        <Switch label={t('mcpPreset')} checked={snapshot.presetEnabled}
          disabled={!writable || !!draft || !!confirmation}
          onChange={enabled => void submit({ kind: 'preset', revision: snapshot.revision, enabled })} />
      </div>
      <p className="aicraft-settings-hint">{presetDescriptionBefore}
        <a href="#aicraft-edt-mcp-skills" onClick={(event) => {
          event.preventDefault()
          setSkills(undefined)
          setSkillsOpen(true)
        }}>{t('edtSkillsLink')}</a>{presetDescriptionAfter}
      </p>
    </div>}
    {skillsOpen && <Modal open headless className="aicraft-text-surface aicraft-skills-dialog" title={t('edtSkillsTitle')}
      onClose={() => setSkillsOpen(false)}>
      <style>{`
        .aicraft-skills-dialog { width: min(960px, 100%); max-height: 100%; gap: 0; padding: 0; }
        .aicraft-skills-header { flex: none; display: flex; align-items: center; justify-content: space-between;
          gap: 12px; padding: 16px 24px; }
        .aicraft-skills-header h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }
        .aicraft-skills-close { flex: none; }
        .aicraft-skills-content { min-height: 0; overflow: auto; padding: 0 24px 24px; }
        .aicraft-skills-content table { width: 100%; table-layout: fixed; border-collapse: collapse; }
        .aicraft-skills-content th, .aicraft-skills-content td { text-align: start; vertical-align: top;
          padding: 8px; overflow-wrap: anywhere; white-space: normal; border-bottom: .5px solid var(--dsw-alias-border-l2); }
        .aicraft-skills-content code { white-space: normal; }
      `}</style>
      <div className="aicraft-skills-header">
        <h2>{t('edtSkillsTitle')}</h2>
        <Button className="aicraft-skills-close" variant="ghost" aria-label={t('close')}
          onClick={() => setSkillsOpen(false)}><IconCloseOutlineRegular size={14} /></Button>
      </div>
      <div id="aicraft-edt-mcp-skills" className="aicraft-skills-content">
        {skills === 'unavailable' ? <p role="alert">{t('edtSkillsUnavailable')}</p>
          : skills === undefined ? <p role="status">{t('mcpLoading')}</p>
            : skills.length === 0 ? <p>{t('edtSkillsEmpty')}</p>
              : <table>
                <colgroup><col style={{ width: '30%' }} /><col style={{ width: '50%' }} /><col style={{ width: '20%' }} /></colgroup>
                <thead><tr><th>{t('mcpName')}</th><th>{t('edtSkillPurpose')}</th><th>{t('edtSkillRepository')}</th></tr></thead>
                <tbody>{skills.map(skill => <tr key={skill.name}>
                  <td><code>{skill.name}</code></td><td>{skill.description}</td>
                  <td>{skill.repository && <a href={skill.repository} target="_blank" rel="noreferrer">{t('edtSkillRepository')}</a>}</td>
                </tr>)}</tbody>
              </table>}
      </div>
    </Modal>}
    {!view && <p role="status">{t('mcpLoading')}</p>}
    {!draft && (status || reason || readDiagnostic) && <p role="alert">{details}</p>}
    {snapshot?.presetToolConflicts?.map(name =>
      <p key={name}>{t('mcpPresetToolConflict', { name })}</p>)}
    {snapshot?.mode && <div className="aicraft-mcp-list-head">
      <h2>{t('mcpConnections')}</h2>
      <Menu open={choosing && canAdd} className="aicraft-mcp-add-menu" align="end" autoFocus
        items={connectionTypes.map(id => ({ id, label: typeLabel(id) }))}
        onSelect={(id) => {
          const type = connectionTypes.find(value => value === id)
          if (type) openForm(type)
        }}
        onClose={() => setChoosing(false)}
        anchor={<button type="button" className="aicraft-mcp-add" disabled={!canAdd}
          aria-haspopup="menu" aria-expanded={choosing && canAdd}
          onClick={() => setChoosing(value => !value)}>
          <IconPlusOutlineRegular size={14} aria-hidden="true" />
          {t('mcpAdd')}
        </button>} />
    </div>}
    {draft && <form ref={formRef} onSubmit={event => save(event, draft)}>
      <fieldset disabled={!writable}>
        <legend>{draft.previous ? t('mcpEdit') : typeLabel(draft.connectionType)}</legend>
        {(status || reason && !field || readDiagnostic) && <p tabIndex={-1} role="alert" className="aicraft-mcp-error">{details}</p>}
        <label>{t('mcpName')}<input value={draft.name} required autoFocus
          placeholder={placeholders?.name}
          aria-invalid={field === 'name'} aria-describedby={field === 'name' ? fieldErrorId : undefined}
          onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} /></label>
        {field === 'name' && <p id={fieldErrorId} role="alert" className="aicraft-mcp-error">{diagnostic}</p>}
        <label>{t('mcpUrl')}<input value={draft.url} required aria-invalid={field === 'url'}
          placeholder={placeholders?.url}
          aria-describedby={field === 'url' ? fieldErrorId : undefined}
          onChange={event => changeAddress(draft, event.currentTarget.value)} /></label>
        {field === 'url' && <p id={fieldErrorId} role="alert" className="aicraft-mcp-error">{diagnostic}</p>}
        {draft.previous && <label>{t(draft.previous.hasToken ? 'mcpHasToken' : 'mcpNoToken')}
          <select value={draft.tokenMode} required
            onChange={event => changeAuthorization(draft, event.currentTarget.value as TokenMode)}>
            {choice?.changed ? <>
              <option value="" disabled>{t('mcpChoose')}</option>
              <option value="useSaved">{t('mcpUseSaved')}</option>
            </> : <option value="keep">{t(draft.previous.hasToken ? 'mcpKeepToken' : 'mcpNoToken')}</option>}
            <option value="replace">{t(choice?.changed ? 'mcpNewToken' : 'mcpReplaceToken')}</option>
            <option value="clear">{t(choice?.changed ? 'mcpWithout' : 'mcpClearToken')}</option>
          </select>
        </label>}
        {(!draft.previous || draft.tokenMode === 'replace') && <label>{t('mcpToken')}
          <input type="password" ref={tokenField} autoComplete="new-password"
            onChange={(event) => {
              const entered = !!event.currentTarget.value
              setDraft({ ...draft, tokenInput: entered ? 'entered' : 'empty', tokenMode: draft.previous || entered ? 'replace' : 'keep',
                consent: !entered && draft.consent })
            }}
            required={draft.tokenMode === 'replace'} aria-invalid={field === 'token'}
            aria-describedby={field === 'token' ? fieldErrorId : undefined} />
        </label>}
        {field === 'token' && <p id={fieldErrorId} role="alert" className="aicraft-mcp-error">{diagnostic}</p>}
        {draft.tokenInput === 'cleared' && writable && !requiresNewDraft && !retryWithFreshForm && <div>
          <p>{t('mcpReenterToken')}</p>
          {!draft.previous && <button type="button" onClick={() => changeAuthorization(draft, 'keep')}>{t('mcpWithout')}</button>}
        </div>}
        {choice?.http && draft.tokenMode && draft.tokenInput !== 'cleared' && <div className="aicraft-mcp-warning">
          <p>{t('mcpHttpRisk')} {choice.authorization !== 'none' && t('mcpTokenRisk')}</p>
          <p>{draft.url}</p>
          <label className="aicraft-mcp-consent">
            <input type="checkbox" checked={draft.consent}
              onChange={(event) => {
                const consent = event.currentTarget.checked
                // Checking a replacement leaves the saved grant intact. Explicitly unchecking withdraws it for this draft.
                setDraft({ ...draft, consent, retainOnClear: consent && (draft.retainOnClear || choice.inherited) })
              }} />
            {t(consentLabels[choice.authorization])}
          </label>
        </div>}
      </fieldset>
      <div className="aicraft-mcp-actions">
        <button type="submit" disabled={!writable || incomplete || requiresNewDraft || retryWithFreshForm}>{t('save')}</button>
        <button type="button" disabled={busy} onClick={() => { setFormFeedback(undefined); setDraft(undefined) }}>{t('cancel')}</button>
      </div>
    </form>}
    {snapshot?.mode && snapshot.connections.length > 0 &&
      <ul className="aicraft-mcp-list">
        {snapshot.connections.map((row) => {
          const applying = pending?.kind === 'toggle' && pending.name === row.name
          const blocked = row.status === 'unavailable' && row.accessIssue
          const statusText = t(applying ? 'mcpSaving' : blocked ? 'mcpBlocked' : rowStatus[row.status])
          const editing = draft?.previous?.name === row.name
          const explained = !draft && action?.name === row.name && reasonCode === row.accessIssue
          return <li className="aicraft-mcp-row" key={row.name} aria-busy={applying || undefined}>
            <Switch checked={row.enabled} disabled={!canAdd} label={t('mcpEnabled', { name: row.name })}
              onChange={(enabled) => { void submit({ kind: 'toggle', revision: snapshot.revision, name: row.name, enabled }) }} />
            <div className="aicraft-mcp-row-card">
              <div className="aicraft-mcp-row-main">
                <div className="aicraft-mcp-row-identity">
                  <span className="aicraft-mcp-row-name" title={row.name}>{row.name}</span>
                  <Tooltip label={statusText} disabled={applying} portal openOnClick>
                    <span className="aicraft-mcp-row-status" data-state={applying ? 'applying' : row.status}
                      role="img" aria-label={statusText} tabIndex={0} />
                  </Tooltip>
                </div>
                <Tooltip label={row.url} onlyWhenClipped portal>
                  <span className="aicraft-mcp-row-address">{row.url}</span>
                </Tooltip>
                <span className="aicraft-mcp-row-type">{t('mcpConnectionType', { type: typeLabel(row.connectionType) })}</span>
                {row.repairEnable && !editing && <p className="aicraft-mcp-warning">{t('mcpRepair')}</p>}
                {row.accessIssue && !editing && !explained && <p className="aicraft-mcp-warning">{t(mcpReasons[row.accessIssue])}</p>}
                {row.exchangeIssue && <p className="aicraft-mcp-error">{t(exchangeReasons[row.exchangeIssue])}</p>}
                {row.presetNameConflict && <p>{t('mcpPresetNameConflict')}</p>}
              </div>
              <div className="aicraft-mcp-row-actions">
                <button type="button" className="aicraft-mcp-row-action" disabled={!canAdd}
                  aria-label={t('mcpEditName', { name: row.name })} onClick={() => openForm(row)}>
                  {t('mcpEdit')}
                </button>
                <button type="button" className="aicraft-mcp-row-action aicraft-mcp-remove" disabled={!canAdd}
                  aria-label={t('mcpRemoveName', { name: row.name })} onClick={() => setConfirmation({
                    kind: 'remove', revision: snapshot.revision, name: row.name, confirmed: [row.name],
                  })}>
                  {t('mcpRemove')}
                </button>
              </div>
            </div>
          </li>
        })}
      </ul>
    }
    {confirmation?.kind === 'mode' && <Modal open className="aicraft-text-surface"
      title={t('mcpConfirmOff')} description={confirmation.confirmed?.join(', ')} closeLabel={t('close')}
      onClose={() => setConfirmation(undefined)}
      footer={<>
        <Button variant="ghost" data-modal-autofocus onClick={() => setConfirmation(undefined)}>{t('cancel')}</Button>
        <Button variant="primary" disabled={!writable} onClick={() => void submit(confirmation)}>{t('mcpTurnOff')}</Button>
      </>}>
      <p style={{ margin: 0 }}>{t('mcpTurnOffNote')}</p>
    </Modal>}
    {confirmation?.kind === 'remove' && <div role="alertdialog" aria-label={t('mcpRemove')}>
      <p>{t('mcpConfirmRemove', { name: confirmation.name ?? '' })}</p>
      <div className="aicraft-mcp-actions">
        <button type="button" disabled={!writable} onClick={() => void submit(confirmation)}>{t('mcpRemove')}</button>
        <button type="button" onClick={() => setConfirmation(undefined)}>{t('cancel')}</button>
      </div>
    </div>}
  </section>
}
