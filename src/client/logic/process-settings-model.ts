/**
 * FILE: plugin/src/client/logic/process-settings-model.ts
 * DESCRIPTION: Own one project's process drafts, settings reads and versioned saves
 */
import type { ProcessDefinition, ProcessDocument, ProcessTemplateLanguage, ProjectSettings, RoleDocument } from '../../types.ts'
import { settingsIdPattern } from '../../project-settings/identifier.ts'
import { defaultStepModel, processTemplate } from '../../project-settings/templates.ts'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { RoleSettingsModel, roleActions, type RoleInputs } from './role-settings-model.ts'
import { freeze } from './freeze.ts'

/** Operations supplied by the panel for editable settings.*/
export interface ProcessSettingsPorts {
  loadSettings(workspaceId: string, signal: AbortSignal): Promise<ProjectSettings>
  saveProcess(workspaceId: string, id: string, definition: ProcessDefinition, version: string | null,
    templateLanguage: ProcessTemplateLanguage | null): Promise<ProcessDocument>
}

export interface ProcessInputs {
  load: ProcessSettingsPorts['loadSettings']
  save: ProcessSettingsPorts['saveProcess']
  dirtyChanged(dirty: boolean): void
  saved(): void
  projectRules(): void
}

type Step = ProcessDefinition['steps'][number]
type Template = ProcessTemplateLanguage | 'manual'
interface ProcessSnapshot {
  readonly settings: ProjectSettings | null
  readonly document: ProcessDocument | null
  readonly draft: ProcessDefinition | null
  readonly id: string
  readonly creating: boolean
  readonly choosingTemplate: boolean
  readonly templateLanguage: Template
  readonly busy: boolean
  readonly error: Notice | null
  readonly editing: { index: number | null; step: Step } | null
  readonly roleActive: boolean
}

const initial: ProcessSnapshot = Object.freeze({
  settings: null, document: null, draft: null, id: '', creating: false, choosingTemplate: false, templateLanguage: 'manual',
  busy: false, error: null, editing: null, roleActive: false,
})

/** Share admission between the form and direct actions. Only a changed process needs saving.
 */
export function processActions(state: ProcessSnapshot) {
  const { settings, document, draft, creating, id, editing, roleActive, choosingTemplate, busy } = state
  const dirty = draft !== null && (creating || JSON.stringify(draft) !== JSON.stringify(document?.definition))
  const unsaved = dirty || Boolean(editing) || roleActive || choosingTemplate
  const editable = Boolean(draft) && !busy
  const validId = settingsIdPattern.test(id)
  const rules = Boolean(settings) && !busy && !editing && !roleActive
  const count = draft?.steps.length ?? 0
  return {
    dirty, unsaved, editable, rules, invalidId: id !== '' && !validId,
    create: rules && !dirty, choose: !dirty && !busy, changeId: creating && editable,
    reload: !unsaved && !busy, reloadSteps: !unsaved && !busy && Boolean(document),
    apply: editable && Boolean(editing?.step.title.trim() && editing.step.role),
    cancel: dirty && !busy, save: dirty && !busy && Boolean(draft?.name.trim()) && count > 0 && (!creating || validId),
    move: (index: number, offset: -1 | 1) => editable && index + offset >= 0 && index + offset < count,
    remove: editable && count > 1,
  }
}

const selected = (document: ProcessDocument) => ({
  document, id: document.id, draft: document.definition, creating: false, error: null,
})
/** Keep the form and its reads scoped to one open project section.
 */
export class ProcessSettingsModel {
  private readonly workspaceId: string
  private inputs: ProcessInputs
  private snapshot = initial
  private readonly listeners = new Set<() => void>()
  private readonly reads = new Set<AbortController>()
  private general?: AbortController
  private revision?: number
  private disposed = false
  private detached = false
  private roles?: RoleSettingsModel

  constructor(workspaceId: string, inputs: ProcessInputs) {
    this.workspaceId = workspaceId
    this.inputs = inputs
  }

  /** Return a stable immutable snapshot.*/
  getSnapshot = (): ProcessSnapshot => this.snapshot

  /** Observe whole transitions.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Keep the role editor and its original file version with the process section across remounts.
   */
  roleEditor(inputs: RoleInputs): RoleSettingsModel {
    if (!this.roles) {
      const roles = new RoleSettingsModel(this.workspaceId, inputs)
      roles.subscribe(() => this.roleStatus(roleActions(roles.getSnapshot()).active))
      this.roles = roles
    }
    return this.roles
  }

  /** Start on attachment and refresh only on a new external revision while clean.
   */
  update(inputs: ProcessInputs, revision: number): void {
    if (this.disposed) return
    this.inputs = inputs
    this.detached = false
    if (this.revision === revision) return
    const first = this.revision === undefined
    this.revision = revision
    if (first) inputs.dirtyChanged(this.actions.unsaved)
    if (!this.actions.unsaved) void this.readAll()
  }

  /** Release the current navigation guard without dropping edits or redirecting a pending save.
   */
  detach(): void {
    if (this.disposed) return
    this.detached = true
    this.revision = undefined
    for (const controller of this.reads) controller.abort()
    this.inputs.dirtyChanged(false)
  }

  /** Retire pending reads and release navigation even if a draft was open.*/
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.listeners.clear()
    this.roles?.dispose()
    if (!this.detached) this.inputs.dirtyChanged(false)
    for (const controller of this.reads) controller.abort()
    this.reads.clear()
  }

  private actions = processActions(initial)

  /** Publish once and reconcile the aggregate guard. A confirmed save starts its own read before automatic refresh.
   */
  private publish(change: Partial<ProcessSnapshot>, beforeRefresh?: () => Promise<void>): void | Promise<void> {
    if (this.disposed || Object.entries(change).every(([key, value]) => this.snapshot[key as keyof ProcessSnapshot] === value)) return
    const previous = this.actions.unsaved
    this.snapshot = freeze({ ...this.snapshot, ...change })
    this.actions = processActions(this.snapshot)
    const { unsaved } = this.actions
    if (unsaved && !previous) this.general?.abort()
    for (const listener of this.listeners) listener()
    if (this.disposed) return
    if (!this.detached && previous !== unsaved) this.inputs.dirtyChanged(unsaved)
    const pending = beforeRefresh?.()
    if (!this.detached && previous && !this.actions.unsaved) void this.readAll()
    return pending
  }

  /** Cancel reads on detachment. Ignore late replies even when the transport ignored cancellation.
   */
  private async read(controller = new AbortController()): Promise<ProjectSettings | null> {
    this.reads.add(controller)
    try {
      const result = await this.inputs.load(this.workspaceId, controller.signal)
      return controller.signal.aborted ? null : result
    } catch (error) {
      if (controller.signal.aborted) return null
      throw error
    } finally {
      this.reads.delete(controller)
    }
  }

  /** Use the selection captured when the read started. An empty list retains the prior ID.
   */
  private async readAll(): Promise<void> {
    if (this.disposed) return
    this.general?.abort()
    const controller = new AbortController()
    this.general = controller
    const { id } = this.snapshot
    try {
      const settings = await this.read(controller)
      if (!settings || controller.signal.aborted) return
      const current = settings.processes.find(item => item.id === id) ?? settings.processes[0]
      this.publish({ settings, ...(current ? selected(current) : { document: null, draft: null }) })
    } catch (error) {
      if (!controller.signal.aborted) this.publish({ error: snapshotNotice(notice(error, { key: 'settingsLoadFailed' })) })
    } finally {
      if (this.general === controller) this.general = undefined
    }
  }

  /** Retry or explicitly refresh the complete form.*/
  reload(): void {
    if (this.actions.reload) void this.readAll()
  }

  /** Replace only the process list and the requested document.*/
  async reloadSteps(): Promise<void> {
    const { document } = this.snapshot
    if (this.disposed || !document || !this.actions.reloadSteps) return
    this.publish({ busy: true, error: null })
    try {
      const settings = await this.read()
      if (!settings) { this.publish({ busy: false }); return }
      const { processes } = settings
      const current = processes.find(item => item.id === document.id)
      if (!current) throw { key: 'processMissing' }
      this.publish({ busy: false, settings: { ...this.snapshot.settings!, processes }, ...selected(current) })
    } catch (error) {
      this.publish({ busy: false, error: snapshotNotice(notice(error, { key: 'settingsLoadFailed' })) })
    }
  }

  /** Forward explicit reload to the role owner without replacing the process draft.*/
  reloadRoles = async (): Promise<RoleDocument[] | null> => {
    if (this.disposed) throw new Error('Process settings have closed')
    const settings = await this.read()
    return settings && settings.roleDocuments
  }

  /** Include role dialogs and requests in the shared navigation guard.*/
  roleStatus = (roleActive: boolean): void => { this.publish({ roleActive }) }

  /** Accept confirmed role rows before the role owner releases its guard.*/
  rolesUpdated = (rows: RoleDocument[]): void => {
    const { settings } = this.snapshot
    if (this.disposed || !settings) return
    const roleDocuments = rows.map(row => ({ ...row }))
    this.publish({ settings: { ...settings, roleDocuments, roles: rows.map(row => row.id) } })
    if (!this.detached) this.inputs.saved()
  }

  /** Delegate to the existing document editor.*/
  openRules(): void {
    if (!this.disposed && this.actions.rules) this.inputs.projectRules()
  }

  /** Choose a loaded process without restarting a pending read.*/
  choose(id: string): void {
    const current = this.snapshot.settings?.processes.find(item => item.id === id)
    if (current && this.actions.choose) this.publish(selected(current))
  }

  /** Keep the template preference for the lifetime of the section.*/
  chooseTemplate(open: boolean): void {
    if (!open || this.actions.create) this.publish({ choosingTemplate: open })
  }

  /** The template language is independent of the UI locale.*/
  setTemplate(templateLanguage: Template): void {
    if (this.snapshot.choosingTemplate) this.publish({ templateLanguage })
  }

  /** Replace the chooser with a new dirty draft in one transition.*/
  create(): void {
    const { choosingTemplate, templateLanguage } = this.snapshot
    if (!choosingTemplate || !this.actions.create) return
    const draft = templateLanguage === 'manual' ? { name: '', steps: [] } : processTemplate(templateLanguage)
    this.publish({ choosingTemplate: false, document: null, id: '', creating: true, draft, error: null })
  }

  /** Only a new process has an editable identifier.*/
  changeId(id: string): void {
    if (this.actions.changeId) this.publish({ id })
  }

  /** Retain the exact entered text and route metadata.*/
  rename(name: string): void {
    if (this.actions.editable) this.publish({ draft: { ...this.snapshot.draft!, name } })
  }

  /** Restore the selected document or drop the new draft without writing.*/
  cancel(): void {
    const { document } = this.snapshot
    if (this.actions.cancel) this.publish(document ? selected(document) : { draft: null, creating: false })
  }

  /** Allocate the first available stage identifier with the bundled initial model.
   */
  newStep(): void {
    const { draft, settings } = this.snapshot
    if (!draft || !settings || !this.actions.editable) return
    let n = 1
    while (draft.steps.some(step => step.id === `step-${n}`)) n++
    const step = { id: `step-${n}`, title: '', role: settings.roles[0] ?? '', model: defaultStepModel() }
    this.publish({ editing: { index: null, step } })
  }

  /** Share the immutable original until the first local edit.*/
  editStep(index: number): void {
    const step = this.snapshot.draft?.steps[index]
    if (step && this.actions.editable) this.publish({ editing: { index, step } })
  }

  /** Update a single stage field without touching the process draft.*/
  changeStep(changes: Partial<Pick<Step, 'title' | 'role' | 'model'>>): void {
    const { editing } = this.snapshot
    if (editing && this.actions.editable) this.publish({ editing: { ...editing, step: { ...editing.step, ...changes } } })
  }

  /** A different model starts with its default effort.*/
  selectModel(provider: string, model: string): void {
    this.changeStep({ model: { provider, model, reasoningEffort: null } })
  }

  /** Keep the assigned model when changing only its effort.*/
  setEffort(effort: string): void {
    const model = this.snapshot.editing?.step.model
    if (model) this.changeStep({ model: { ...model, reasoningEffort: effort || null } })
  }

  /** Drop just the unconfirmed stage.*/
  cancelStep(): void {
    this.publish({ editing: null })
  }

  /** Apply the complete stage locally, preserving other fields.*/
  applyStep(): void {
    const { draft, editing } = this.snapshot
    if (!draft || !editing || !this.actions.apply) return
    const { index, step } = editing
    const steps = index === null ? [...draft.steps, step] : draft.steps.map((old, i) => i === index ? step : old)
    this.publish({ draft: { ...draft, steps }, editing: null })
  }

  /** Move one stage within the draft.*/
  move(index: number, offset: -1 | 1): void {
    const { draft } = this.snapshot
    if (!draft?.steps[index] || !this.actions.move(index, offset)) return
    const steps = [...draft.steps]
    const [stage] = steps.splice(index, 1)
    steps.splice(index + offset, 0, stage!)
    this.publish({ draft: { ...draft, steps } })
  }

  /** Keep the last remaining stage.*/
  remove(index: number): void {
    const { draft } = this.snapshot
    if (draft?.steps[index] && this.actions.remove) this.publish({ draft: { ...draft, steps: draft.steps.filter((_, i) => i !== index) } })
  }

  /** Submit the original version once. Publish the returned document before either settings refresh.
   */
  async save(): Promise<void> {
    const { draft, id, document, creating, templateLanguage } = this.snapshot
    if (this.disposed || !draft || !this.actions.save) return
    this.publish({ busy: true, error: null })
    let value: ProcessDocument
    try {
      value = await this.inputs.save(this.workspaceId, id, draft, creating ? null : document!.version,
        creating && templateLanguage !== 'manual' ? templateLanguage : null)
    } catch (error) {
      this.publish({ busy: false, error: snapshotNotice(notice(error, { key: 'processSaveFailed' })) })
      return
    }
    if (this.disposed) return
    const settings = this.snapshot.settings!
    const processes = [...settings.processes.filter(item => item.id !== value.id), value].sort((a, b) => a.id.localeCompare(b.id))
    await this.publish({ settings: { ...settings, processes }, ...selected(value) }, () => this.refreshSaved())
  }

  /** Refresh lists independently of document selection and retain a confirmed write on read failure.
   */
  private async refreshSaved(): Promise<void> {
    if (this.detached) {
      this.publish({ busy: false })
      return
    }
    this.inputs.saved()
    if (this.disposed) return
    try {
      const settings = await this.read()
      this.publish(settings ? { busy: false, settings } : { busy: false })
    } catch (error) {
      this.publish({ busy: false, error: snapshotNotice(notice(error, { key: 'savedRefreshFailed' })) })
    }
  }
}
