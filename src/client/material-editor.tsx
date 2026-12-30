/**
 * FILE: plugin/src/client/material-editor.tsx
 * DESCRIPTION: Keep independent document drafts and floating editors
 */
import { confirmationClass } from './action-styles.ts'
import { noticeText } from './messages.ts'
import { notice, type Notice } from './notice.ts'
import { DockController,FloatLayer,type DockIntents,type DockLabels,type TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { Button,MarkdownText,Modal,SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { useEffect,useId,useMemo,useRef,useState,useSyncExternalStore,type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { LocaleSource } from '../dsh-integration/client-locale.tsx'
import type { MaterialDocument, OperationResult } from '../types.ts'

/**
 * Read and version-save editor documents and request a default prompt draft.
 */
export interface MaterialEditorApi {
  t: PropsLocale<'aicraft'>['t']
  load(workspaceId: string, path: string, signal: AbortSignal): Promise<MaterialDocument>
  /**
   * Editor save port supplied by PanelFace.saveMaterial.
   */
  save(workspaceId: string, path: string, text: string, version: string, signal: AbortSignal): Promise<OperationResult<MaterialDocument>>
  resetPrompt?(workspaceId: string, taskId: string, stepId: string, version: string, signal: AbortSignal): Promise<MaterialDocument>
  saved(workspaceId: string, path: string): void
}
interface Entry {
  workspaceId: string
  workspaceTitle: string
  path: string
  preview?: MaterialDocument
  dirty: boolean
  saving: boolean
  confirmClose: boolean
  status(dirty: boolean, saving: boolean): void
  close(): void
  keep(): void
}
/**
 * START_METHOD_mountMaterialEditors
 * DSH's own floating layout, independent of a chat or the selected project.
 */
export function mountMaterialEditors(api: MaterialEditorApi & { locale: LocaleSource }): {
  open(workspaceId: string, workspaceTitle: string, path:
  string, preview?: MaterialDocument): void
  dispose(): void } {
  const controller = new DockController()
  const entries = new Map<TabId, Entry>()
  const listeners = new Set<() => void>()
  let revision = 0
  const notify = () => { revision++; [...listeners].forEach(listener => listener()) }
  const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
  const getRevision = () => revision
  const close = (id: TabId) => { controller.closeTab(id); entries.delete(id); notify() }
  /**
   * Block closing while saving and request confirmation for an unsaved document.
   */
  const requestClose = (id: TabId) => {
    const entry = entries.get(id)
    if (!entry || entry.saving) return
    if (entry.dirty) { entry.confirmClose = true; notify() }
    else close(id)
  }
  const intents: DockIntents = {
    focusTab: id => controller.focusTab(id), focusPane: id => controller.focusPane(id),
    splitPane: (id) => { controller.splitPane(id) }, addTab: (id) => { controller.addTab(id) },
    closeTab: requestClose, duplicateTab: (id) => { controller.duplicateTab(id) },
    floatTab: (id, rect) => { controller.floatTab(id, rect) }, unfloatPane: (id) => { controller.unfloatPane(id) },
    placeTab: (id, pane, index) => { controller.placeTab(id, pane, index) }, dropTab: (id, pane, zone) => {
      controller.dropTab(id, pane, zone) },
    moveFloat: (id, x, y) => controller.moveFloat(id, x, y), resizeFloat: (id, rect) => controller.resizeFloat(id, rect),
    resizeSplit: (id, sizes) => controller.resizeSplit(id, sizes),
  }
  const element = document.createElement('div')
  element.className = 'aicraft-editor-windows aicraft-text-surface'
  Object.assign(element.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '1000', fontFamily: 'system-ui, sans-serif', fontSize: '14px' })
  document.body.appendChild(element)
  const root = createRoot(element)
  function Layer(): ReactNode {
    const { state } = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
    useSyncExternalStore(subscribe, getRevision)
    const { t } = useSyncExternalStore(api.locale.subscribe, api.locale.getSnapshot)
    const labels: DockLabels = { emptyPane: '', splitPane: '', splitPaneDisabled: '', splitPaneNarrow: '', addTab: '', dockFloat: '', closeTab: t('closeMaterial'), closeFloat: t('closeMaterial'), dropZone: { center: '', left: '', right: '', top: '', bottom: '' } }
    return <>
      <style>{'.aicraft-editor-windows [data-dockkit-float-dock] { display: none; }'}</style>
      <FloatLayer state={state} intents={intents} labels={labels} canCloseTab={id => !entries.get(id)?.saving}
        renderTabTitle={tab => <span>{tab.title}{entries.get(tab.id)?.dirty ? ' *' : ''}</span>}
        renderTab={(tab) => { const entry = entries.get(tab.id); return entry ? <MaterialEditor key={tab.id} entry={
          entry} api={{ ...api, t }} /> : null }} />
    </>
  }
  root.render(<Layer />)
  const unload = (event: BeforeUnloadEvent) => {
    if ([...entries.values()].some(entry => entry.dirty || entry.saving)) { event.preventDefault(); event.returnValue = '' }
  }
  window.addEventListener('beforeunload', unload)
  return {
    /**
     * Open or focus a floating editor bound to the original project and document.
     */
    open(workspaceId, workspaceTitle, path, preview) {
      const existing = [...entries].find(([, entry]) => entry.workspaceId === workspaceId && entry.path === path)
      if (existing && !preview) { controller.focusTab(existing[0]); return }
      if (existing) close(existing[0])
      const id = controller.openContent({ contentId: JSON.stringify([workspaceId, path]), title: `${path.split('/').at(-1)} — ${workspaceTitle}`, kind: 'aicraft-material' })
      const entry: Entry = { workspaceId, workspaceTitle, path, preview, dirty: false, saving: false, confirmClose: false,
        status(dirty, saving) {
          if (entry.dirty === dirty && entry.saving === saving) return
          entry.dirty = dirty; entry.saving = saving
          if (!dirty) entry.confirmClose = false
          notify()
        }, close: () => close(id), keep: () => { entry.confirmClose = false; notify() },
      }
      entries.set(id, entry)
      const width = Math.min(850, window.innerWidth - 40), height = Math.min(650, window.innerHeight - 80)
      controller.floatTab(id, { x: Math.max(20, (window.innerWidth - width) / 2), y: 40, width, height })
      notify()
    },
    dispose() { window.removeEventListener('beforeunload', unload); root.unmount(); element.remove(); entries.clear() },
  }
}
// END_METHOD_mountMaterialEditors

/**
 * The task request uses the same versioned Markdown editor in a modal.
 */
export function TaskRequestDialog({ workspaceId, workspaceTitle, taskId, taskTitle, t, load, save, close }: {
  workspaceId: string
  workspaceTitle: string
  taskId: string
  taskTitle: string
  t: MaterialEditorApi['t']
  load: MaterialEditorApi['load']
  save: MaterialEditorApi['save']
  close(): void
}): ReactNode {
  const [, setRevision] = useState(0)
  const [confirmClose, setConfirmClose] = useState(false)
  const [entry] = useState<Entry>(() => ({
    workspaceId, workspaceTitle, path: `.aicraft/tasks/${taskId}/request.md`,
    dirty: false, saving: false, confirmClose: false, close, keep: () => setConfirmClose(false),
    status(dirty, saving) {
      if (entry.dirty === dirty && entry.saving === saving) return
      entry.dirty = dirty; entry.saving = saving
      if (!dirty) setConfirmClose(false)
      setRevision(value => value + 1)
    },
  }))
  const api = useMemo<MaterialEditorApi>(() => ({ t, load, save,
    saved: (workspaceId, path) => window.dispatchEvent(new CustomEvent('aicraft:material-saved', { detail: { workspaceId, path } })),
  }), [t, load, save])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (entry.dirty || entry.saving) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [entry])
  return <>
    <Modal open title={t('taskRequestTitle', { title: taskTitle })} closeLabel={t('closeMaterial')} className="aicraft-request-dialog aicraft-text-surface"
      onClose={() => { if (!entry.saving) { if (entry.dirty) setConfirmClose(true); else close() } }}>
      <div className="aicraft-ui-request-body"><MaterialEditor entry={entry} api={{ ...api, t }} /></div>
      {confirmClose && <div role="alert">
        <p>{t('discardClosePrompt')}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button type="button" variant="outline" disabled={entry.saving} onClick={close}>{t('discardChanges')}</Button>
          <Button type="button" variant="outline" disabled={entry.saving} onClick={() => setConfirmClose(false)}>{t('keepEditing')}</Button>
        </div>
      </div>}
    </Modal>
  </>
}

/**
 * Markdown source/preview with guarded saving; other documents remain read-only.
 */
function MaterialEditor({ entry, api }: { entry: Entry; api: MaterialEditorApi }): ReactNode {
  const [projectReadOnly, setProjectReadOnly] = useState<boolean | undefined>()
  useEffect(() => {
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ workspaceId: string; readOnly: boolean }>).detail
      if (detail?.workspaceId === entry.workspaceId) setProjectReadOnly(detail.readOnly)
    }
    window.addEventListener('aicraft:project-readonly', changed)
    return () => window.removeEventListener('aicraft:project-readonly', changed)
  }, [entry.workspaceId])
  const promptPath = /^\.aicraft\/tasks\/([a-zA-Z0-9][a-zA-Z0-9_-]*)\/([a-z][a-z0-9-]*)\/input-prompt\.md$/.exec(entry.path)
  const load = useMemo(() => (signal: AbortSignal) =>
    entry.preview ? Promise.resolve(entry.preview) : api.load(entry.workspaceId, entry.path, signal), [entry, api.load])
  return <MarkdownEditor entry={entry} t={api.t} title={entry.workspaceTitle + ' — ' + entry.path} path={entry.path}
    editable={!entry.preview && !projectReadOnly && /\.md$/i.test(entry.path)} previewOnly={Boolean(entry.preview)}
    markdown={/\.md$/i.test(entry.path) || entry.preview?.format === 'markdown'} load={load}
    save={async (draft, version, signal) => {
      const result = await api.save(entry.workspaceId, entry.path, draft, version, signal)
      if (result.operationStatus !== 'confirmed') return { error: notice(result) }
      let warning = result.refreshIssue && notice(result.refreshIssue, { key: 'savedRefreshFailed' })
      if (!signal.aborted) {
        try { api.saved(entry.workspaceId, entry.path) }
        catch (error) { warning = notice(error, { key: 'savedRefreshFailed' }) }
      }
      return { value: result.value, warning }
    }}
    reset={promptPath && api.resetPrompt ? (version, signal) =>
      api.resetPrompt!(entry.workspaceId, promptPath[1]!, promptPath[2]!, version, signal).then(value => value.text) : undefined}
    readOnly={projectReadOnly} />
}

type Draft<V> = { text: string; version: V; readOnly?: boolean; format: 'text' | 'markdown' }
export type EditorOwner = Pick<Entry, 'status' | 'confirmClose' | 'close' | 'keep'>

/** Share the editor surface and draft protections without coupling profile revisions to file versions.
 */
export function MarkdownEditor<V>({ entry, t, title, path, editable: writable, previewOnly, markdown,
  load, save: persist, reset: restore, readOnly, defaults }: {
  entry: EditorOwner
  t: MaterialEditorApi['t']
  title: string
  path?: string
  editable: boolean
  previewOnly?: boolean
  markdown: boolean
  readOnly?: boolean
  load(signal: AbortSignal): Promise<Draft<V>>
  save(draft: string, version: V, signal: AbortSignal): Promise<{ error: Notice } | { value: Draft<V>; warning?: Notice }>
  reset?(version: V, signal: AbortSignal): Promise<string>
  defaults?(): string
}): ReactNode {
  const modeId = useId()
  const [document, setDocument] = useState<Draft<V> | null>(null)
  const [draft, setDraft] = useState('')
  const [proposed, setProposed] = useState(false)
  const editable = writable && !(readOnly ?? document?.readOnly)
  const [loading, setLoading] = useState(true)
  const owner = useRef(entry)
  owner.current = entry
  const defaultText = useRef(defaults)
  defaultText.current = defaults
  const [mode, setMode] = useState<'edit' | 'preview'>(defaults ? 'edit' : 'preview')
  const [error, setError] = useState<Notice | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [revision, setRevision] = useState(0)
  const [confirmReload, setConfirmReload] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const abort = useRef<AbortController | null>(null)
  // The original document distinguishes a first instruction from a restored saved one.
  const firstSave = defaults && !document?.text.trim() && draft.trim() && editable
  const dirty = document !== null && (proposed || draft !== document.text)
  const labels = useMemo(() => ({ code: { copyLabel: t('copy'), copiedLabel: t('copied') }, footnotes: t('footnotes') }), [t])
  useEffect(() => {
    const controller = new AbortController()
    abort.current = controller
    setLoading(true)
    setError(null)
    setSaved(false)
    void load(controller.signal).then((value) => {
      if (controller.signal.aborted) return
      const suggest = Boolean(defaultText.current && !value.text.trim())
      setProposed(suggest)
      setDocument(value)
      setDraft(suggest ? defaultText.current!() : value.text)
      owner.current.status(suggest, false)
    }, (error) => {
      if (!controller.signal.aborted) setError(notice(error, { key: defaultText.current ? 'assistantReadFailed' : 'documentReadFailed' }))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [load, revision])
  /** Replace the draft only after a successful read of the source version.
   */
  const reload = () => { setConfirmReload(false); setRevision(value => value + 1) }
  /** Save exactly the submitted revision and preserve the original draft on refusal.
   */
  const save = async (): Promise<boolean> => {
    if (!document || loading || !dirty || confirmReset || saving || !editable) return false
    const signal = abort.current!.signal
    setSaving(true); setError(null); setSaved(false); entry.status(dirty, true)
    try {
      const result = await persist(draft, document.version, signal)
      if (signal.aborted) return false
      if ('error' in result) {
        setError(result.error)
        entry.status(dirty, false)
        return false
      }
      setProposed(false)
      setDocument(result.value)
      setDraft(result.value.text)
      setSaved(true)
      entry.status(false, false)
      if (result.warning) setError(result.warning)
      return true
    } catch (error) {
      if (!signal.aborted) { setError(notice(error, { key: 'documentSaveFailed' })); entry.status(dirty, false) }
      return false
    } finally { if (!signal.aborted) setSaving(false) }
  }
  /** Restore only a local draft. The original source version remains the write precondition.
   */
  const reset = async () => {
    if (!document || saving || loading || !editable) return
    setConfirmReset(false)
    if (defaults) {
      setDraft(defaults())
      setProposed(true)
      setMode('edit')
      setSaved(false)
      setError(null)
      entry.status(true, false)
      return
    }
    if (!restore) return
    const signal = abort.current!.signal
    setSaving(true); setError(null); setSaved(false); entry.status(dirty, true)
    try {
      const text = await restore(document.version, signal)
      if (signal.aborted) return
      setDraft(text); setMode('edit'); entry.status(text !== document.text, false)
    } catch (error) {
      if (!signal.aborted) { setError(notice(error, { key: 'promptResetFailed' })); entry.status(dirty, false) }
    } finally { if (!signal.aborted) setSaving(false) }
  }
  return <section aria-label={`${t('materialWindow')}: ${title}`} onKeyDown={(event) => { if (editable && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); event.stopPropagation(); void save() } }} style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, padding: 16, boxSizing: 'border-box' }}>
    {path && <p title={path} style={{ margin: '0 0 12px', fontSize: 12, opacity: 0.65, overflowWrap: 'anywhere' }}>{path}</p>}
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
      {markdown ? <>
        <div style={{ width: 220 }}><SegmentedControl id={modeId} value={mode} label={t('editorMode')} disabled={saving}
          options={[{ value: 'edit', label: t('editor') }, { value: 'preview', label: t('preview') }]} onChange={setMode} /></div>
        {editable ? <Button variant="outline" disabled={!dirty || saving || loading || !document} onClick={() => { void save() }}>{t(saving ? 'saving' : 'save')}</Button> : <span style={{ fontSize: 12, opacity: 0.65 }}>{t('readOnly')}</span>}
      </> : <span style={{ fontSize: 12, opacity: 0.65 }}>{t('readOnly')}</span>}
      {!previewOnly && <Button variant="ghost" disabled={saving || loading} onClick={() => { if (dirty) setConfirmReload(true); else reload() }}>{t('reload')}</Button>}
      {editable && (defaults || restore) && <Button type="button" variant="outline" disabled={saving || loading || !document} onClick={() => setConfirmReset(true)}>{t(defaults ? 'assistantRestore' : 'uiResetToDefault')}</Button>}
      {dirty && !saving && <span role="status" style={{ fontSize: 12, opacity: 0.65 }}>{t('uiUnsavedChanges')}</span>}
      {saved && <span role="status" style={{ fontSize: 12, color: 'var(--aicraft-success, #22a06b)' }}>{t('saved')}</span>}
    </div>
    {confirmReset && <Modal className="aicraft-text-surface" open title={t(defaults ? 'assistantRestore' : 'uiResetInputPrompt')} closeLabel={t('close')} onClose={() => setConfirmReset(false)}
      footer={<><Button type="button" variant="ghost" onClick={() => setConfirmReset(false)}>{t('cancel')}</Button>
        <Button type="button" variant="outline" className={confirmationClass} onClick={() => { void reset() }}>{t(defaults ? 'assistantRestore' : 'uiResetToDefault')}</Button></>}>
      {defaults ? <p>{t('assistantRestoreWarning')}</p> : <><p>{t('resetPromptHint')}</p>
        <p>{t('resetPromptWarning')}</p></>}
    </Modal>}
    {defaults && entry.confirmClose && <Modal open className="aicraft-text-surface" closeLabel={t('close')}
      title={t(firstSave ? 'assistantFirstSave' : 'discardClosePrompt')}
      onClose={entry.keep} footer={firstSave ? <>
        <Button type="button" variant="outline" onClick={entry.close}>{t('assistantDiscard')}</Button>
        <Button type="button" disabled={saving || loading} onClick={() => {
          entry.keep()
          void save().then((ok) => { if (ok) entry.close() })
        }}>{t('uiSaveAndClose')}</Button>
      </> : <>
        <Button variant="outline" onClick={entry.close}>{t('discardChanges')}</Button>
        <Button variant="ghost" onClick={entry.keep}>{t('keepEditing')}</Button>
      </>}>
      {firstSave && <p>{t('assistantFirstHint')}</p>}
    </Modal>}
    {((!defaults && entry.confirmClose) || confirmReload) && <div role="alert" style={{ padding: 10, marginBottom: 12, border: '1px solid var(--aicraft-border, #8090a050)', borderRadius: 7 }}>
      <p style={{ margin: '0 0 8px' }}>{entry.confirmClose ? t('saveBeforeClosing') : t(defaults ? 'assistantReloadPrompt' : 'discardReloadPrompt')}</p>
      {entry.confirmClose && editable && <Button variant="outline" disabled={saving || !dirty} onClick={() => { void save().then((ok) => { if (ok) entry.close() }) }}>{t('uiSaveAndClose')}</Button>}
      <Button variant="outline" disabled={saving} onClick={() => { if (entry.confirmClose) entry.close(); else reload() }}>{t('discardChanges')}</Button>
      <Button variant="ghost" disabled={saving} onClick={() => { entry.keep(); setConfirmReload(false) }}>{t('keepEditing')}</Button>
    </div>}
    {error && <p role="alert" style={{ color: 'var(--aicraft-error, #dc4545)', margin: '0 0 12px' , overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{noticeText(t, error)}</p>}
    <div id={markdown ? `${modeId}-${mode}-panel` : undefined} role={markdown ? 'tabpanel' : undefined} aria-labelledby={markdown ? `${modeId}-${mode}` : undefined} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {document === null ? !error && <p role="status">{t('loadingDocument')}</p>
        : markdown && mode === 'edit' ? <textarea autoFocus aria-label={t('markdownSource')} value={draft} readOnly={!editable} disabled={saving || loading} spellCheck={false}
          onChange={(event) => { if (!editable) return; const text = event.target.value; setDraft(text); setSaved(false)
            entry.status(proposed || text !== document.text, saving) }}
          style={{ flex: 1, minHeight: 80, width: '100%', boxSizing: 'border-box', resize: 'none', padding: 12, border: '1px solid var(--aicraft-border-subtle, #8090a040)', borderRadius: 7, background: 'transparent', color: 'inherit', fontFamily: 'monospace', fontSize: 13, lineHeight: 1.6 }} />
          : <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {document.format === 'markdown' ? <MarkdownText text={editable ? draft : document.text} labels={labels} />
              : <pre style={{ margin: 0, padding: 12, fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{document.text}</pre>}
          </div>}
    </div>
  </section>
}
