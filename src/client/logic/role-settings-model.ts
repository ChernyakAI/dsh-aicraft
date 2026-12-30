/**
 * FILE: plugin/src/client/logic/role-settings-model.ts
 * DESCRIPTION: Own one project's role draft, versioned commands and explicit reload
 */
import type { RoleDocument } from '../../types.ts'
import { settingsIdPattern } from '../../project-settings/identifier.ts'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { freeze } from './freeze.ts'

/** Versioned writes supplied by the panel.*/
export interface RoleSettingsPorts {
  saveRole(workspaceId: string, id: string, text: string, version: string | null): Promise<RoleDocument>
  deleteRole(workspaceId: string, id: string, version: string): Promise<void>
}

export interface RoleInputs {
  roles: readonly RoleDocument[]
  save: RoleSettingsPorts['saveRole']
  remove: RoleSettingsPorts['deleteRole']
  reload(): Promise<RoleDocument[] | null>
  updated(roles: RoleDocument[]): void
}

interface RoleSnapshot {
  readonly editing: Readonly<{ id: string; text: string; version: string | null }> | null
  readonly deleting: Readonly<RoleDocument> | null
  readonly mode: 'edit' | 'preview'
  readonly busy: boolean
  readonly confirmDiscard: boolean
  readonly error: Readonly<Notice> | null
}

const initialText = '# New role\n\n'
const closed: RoleSnapshot = Object.freeze({
  editing: null, deleting: null, mode: 'preview', busy: false, confirmDiscard: false, error: null,
})

/** Share admission between controls and actions. Even an unmodified open editor blocks navigation.
 */
export function roleActions({ editing, deleting, busy }: RoleSnapshot) {
  const active = Boolean(editing || deleting || busy)
  return {
    active, reload: !active, available: !busy,
    save: !busy && Boolean(editing?.id.trim() && editing.text.trim()),
  }
}

/** Keep drafts and captured versions independent of the current list owned by process settings.
 */
export class RoleSettingsModel {
  private readonly workspaceId: string
  private inputs: RoleInputs
  private readonly listeners = new Set<() => void>()
  private snapshot = closed
  private disposed = false

  constructor(workspaceId: string, inputs: RoleInputs) {
    this.workspaceId = workspaceId
    this.inputs = inputs
  }

  /** Return the same immutable snapshot until a transition.*/
  getSnapshot = (): RoleSnapshot => this.snapshot

  /** Observe transitions for this settings section.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Refresh list and callbacks without changing the open draft or confirmation.*/
  update(inputs: RoleInputs): void {
    this.inputs = inputs
  }

  /** Create in edit mode or preview an independent copy of the loaded document.*/
  open(role?: RoleDocument): void {
    if (!roleActions(this.snapshot).available) return
    const editing = role ? { ...role } : { id: '', text: initialText, version: null }
    this.publish({ ...closed, editing, mode: role ? 'preview' : 'edit' })
  }

  /** Only a new role has an editable identifier.*/
  change(field: 'id' | 'text', value: string): void {
    const { editing } = this.snapshot
    if (!editing || !roleActions(this.snapshot).available || (field === 'id' && editing.version !== null)) return
    if (editing[field] !== value) this.publish({ editing: { ...editing, [field]: value } })
  }

  /** Switch views of the same draft.*/
  setMode(mode: RoleSnapshot['mode']): void {
    if (this.snapshot.editing && roleActions(this.snapshot).available) this.publish({ mode })
  }

  /** Compare against the current list for close only. Writes still use the original version.
   */
  requestClose(): void {
    const { editing } = this.snapshot
    if (!editing || !roleActions(this.snapshot).available) return
    const changed = editing.version === null ? editing.id !== '' || editing.text !== initialText
      : editing.text !== this.inputs.roles.find(role => role.id === editing.id)?.text
    if (changed) this.publish({ confirmDiscard: true })
    else this.discard()
  }

  /** Dismiss only the question, even during a pending save.*/
  keepEditing(): void {
    this.publish({ confirmDiscard: false })
  }

  /** Cancel without writing or close after explicit discard.*/
  discard(): void {
    if (roleActions(this.snapshot).available) this.publish(closed)
  }

  /** Capture the displayed version before confirmation.*/
  requestDelete(role: RoleDocument): void {
    if (roleActions(this.snapshot).available) this.publish({ ...closed, deleting: { ...role } })
  }

  /** Keep native form validation visible and guard direct submissions with the shared ID syntax.
   */
  async save(): Promise<void> {
    const { editing } = this.snapshot
    if (!editing || !roleActions(this.snapshot).save) return
    const { id, text, version } = editing
    if (version === null && !settingsIdPattern.test(id)) return
    await this.run('roleSaveFailed', async () => {
      const value = await this.inputs.save(this.workspaceId, id, text, version)
      return [...this.inputs.roles.filter(role => role.id !== value.id), value].sort((a, b) => a.id.localeCompare(b.id))
    })
  }

  /** Delete only the confirmed role, preserving current unrelated rows.*/
  async confirmDelete(): Promise<void> {
    const { deleting } = this.snapshot
    if (!deleting || !roleActions(this.snapshot).available) return
    await this.run('roleDeleteFailed', async () => {
      await this.inputs.remove(this.workspaceId, deleting.id, deleting.version)
      return this.inputs.roles.filter(role => role.id !== deleting.id)
    })
  }

  /** Start the explicit settings read in the caller's action.*/
  async reload(): Promise<void> {
    if (roleActions(this.snapshot).reload) await this.run('rolesReadFailed', () => this.inputs.reload())
  }

  /** Retire the section without applying pending results to the next owner.*/
  dispose(): void {
    this.disposed = true
    this.listeners.clear()
  }

  /** Deliver confirmed rows before clearing activity. On failure retain the draft and the original diagnostic.
   */
  private async run(key: 'roleSaveFailed' | 'roleDeleteFailed' | 'rolesReadFailed', operation: () => Promise<RoleDocument[] | null>) {
    if (this.disposed) return
    this.publish({ busy: true, error: null })
    let roles: RoleDocument[] | null
    try {
      roles = await operation()
    } catch (error) {
      if (!this.disposed) this.publish({ busy: false, error: snapshotNotice(notice(error, { key })) })
      return
    }
    if (this.disposed) return
    if (roles) this.inputs.updated(roles)
    this.publish(closed)
  }

  /** Publish one complete transition, freezing only owned data.*/
  private publish(change: Partial<RoleSnapshot>): void {
    if (this.disposed || Object.entries(change).every(([key, value]) => this.snapshot[key as keyof RoleSnapshot] === value)) return
    this.snapshot = freeze({ ...this.snapshot, ...change })
    for (const listener of this.listeners) listener()
  }
}
