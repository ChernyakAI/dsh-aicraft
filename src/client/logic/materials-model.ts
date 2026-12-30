/**
 * FILE: plugin/src/client/logic/materials-model.ts
 * DESCRIPTION: Own material catalog reads, group selection and deletion confirmation
 */
import type { MaterialGroup } from 'dsh-aicraft/types'
import { freeze } from './freeze.ts'
import { notice, snapshotNotice, type Notice } from '../notice.ts'

/** Catalog reads belong to the material model.*/
export interface MaterialsReadPorts {
  /** Read the original project and selected task with cancellation.*/
  loadMaterials(workspaceId: string, taskId: string | null, signal: AbortSignal): Promise<MaterialGroup[]>
}

interface MaterialsPorts extends MaterialsReadPorts {
  /** Delegate the exact confirmed stage to the panel command.*/
  deleteArtifacts(workspaceId: string, taskId: string, stepId: string): Promise<void>
}

export interface MaterialsFacts {
  readonly visible: boolean
  readonly materialsOpen: boolean
  readonly busy: boolean
  readonly refresh: number
}

export interface MaterialGroupIntent {
  readonly group: string
  readonly sequence: number
}

interface MaterialsSnapshot {
  readonly groups: readonly MaterialGroup[] | null
  readonly visibleGroups: readonly MaterialGroup[] | null
  readonly groupId: string | null
  readonly error: Readonly<Notice> | null
  readonly deleteTarget: string | null
}

/** Compute the controls from current panel admission and the catalog group.
 */
export function materialActions(admitted: boolean, busy: boolean, group?: MaterialGroup) {
  return {
    request: admitted && !!group && (!!group.issue || group.files.some(file => file.name !== 'input-prompt.md')),
    confirm: admitted, cancel: !busy, deleting: busy,
  }
}

/** The current filter keeps request, knowledge, failed scans and nonempty stage groups.
 */
function visibleGroups(groups: MaterialsSnapshot['groups'], groupId: string | null): MaterialsSnapshot['visibleGroups'] {
  return groups === null ? null : Object.freeze(groups.filter(group =>
    (group.id === 'request' || group.id === 'knowledge' || group.issue || group.files.length > 0) &&
    (groupId === null || group.id === groupId)))
}

/** Retain the catalog and its original command address for one mounted block.
 */
export class MaterialsModel {
  private readonly workspaceId: string
  private readonly taskId: string | null
  private readonly ports: MaterialsPorts
  private facts: MaterialsFacts | null = null
  private sequence: number | null
  private controller: AbortController | null = null
  private disposed = false
  private readonly listeners = new Set<() => void>()
  private snapshot: MaterialsSnapshot

  /** Apply the first group before the first rendering without starting a request.*/
  constructor(workspaceId: string, taskId: string | null, ports: MaterialsPorts, intent: MaterialGroupIntent | null) {
    this.workspaceId = workspaceId
    this.taskId = taskId
    this.ports = ports
    this.sequence = intent?.sequence ?? null
    this.snapshot = Object.freeze({ groups: null, visibleGroups: null, groupId: intent?.group ?? null, error: null, deleteTarget: null })
  }

  /** Keep a stable immutable snapshot across unchanged inputs.*/
  getSnapshot = (): MaterialsSnapshot => this.snapshot

  /** Observe model changes while the block is mounted.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Accept distinct group intents and reconcile activity after the rendering commits.
   */
  update(facts: MaterialsFacts, intent: MaterialGroupIntent | null): void {
    if (this.disposed) return
    if (intent && (this.sequence === null || intent.sequence > this.sequence)) {
      this.sequence = intent.sequence
      this.publish({ groupId: intent.group })
    }
    const previous = this.facts
    this.facts = { ...facts }
    if (!previous || previous.visible !== facts.visible || previous.materialsOpen !== facts.materialsOpen ||
      previous.busy !== facts.busy || previous.refresh !== facts.refresh) this.retry()
  }

  /** Return to the group list without reapplying the last intent.*/
  showAll(): void { this.publish({ groupId: null }) }

  /** Replace the current read only while the material presentation is active.
   */
  retry(): void {
    this.controller?.abort()
    this.controller = null
    if (this.disposed || !this.facts?.visible || !this.facts.materialsOpen || this.facts.busy) return
    const controller = new AbortController()
    this.controller = controller
    void this.read(controller)
  }

  /** Retain only the most recent uncancelled response and its original diagnostic.*/
  private async read(controller: AbortController): Promise<void> {
    try {
      const value = await this.ports.loadMaterials(this.workspaceId, this.taskId, controller.signal)
      if (!controller.signal.aborted) {
        const groups = JSON.stringify(this.snapshot.groups) === JSON.stringify(value) ? this.snapshot.groups : freeze(value)
        this.publish({ groups, error: null })
      }
    } catch (error) {
      if (!controller.signal.aborted) this.publish({ error: snapshotNotice(notice(error, { key: 'materialsReadFailed' })) })
    }
  }

  /** Retain the selected stage for confirmation only in a task context.*/
  requestDeletion(stepId: string): void {
    if (this.taskId !== null) this.publish({ deleteTarget: stepId })
  }

  /** Dismiss the confirmation through its rendered available action.*/
  cancelDeletion(): void { this.publish({ deleteTarget: null }) }

  /** Delegate admission to the panel command and reread after its outcome.*/
  async confirmDeletion(): Promise<void> {
    const { deleteTarget } = this.snapshot
    if (this.disposed || this.taskId === null || deleteTarget === null) return
    await this.ports.deleteArtifacts(this.workspaceId, this.taskId, deleteTarget)
    if (this.disposed) return
    this.publish({ deleteTarget: null })
    this.retry()
  }

  /** Cancel reads and prevent later completions from publishing into a destroyed block.*/
  dispose(): void {
    this.disposed = true
    this.controller?.abort()
    this.listeners.clear()
  }

  /** Commit each changed state with its derived groups in one notification.*/
  private publish(change: Partial<MaterialsSnapshot>): void {
    if (this.disposed || Object.entries(change).every(([key, value]) => this.snapshot[key as keyof MaterialsSnapshot] === value)) return
    const next = { ...this.snapshot, ...change }
    if (next.groups !== this.snapshot.groups || next.groupId !== this.snapshot.groupId) {
      next.visibleGroups = visibleGroups(next.groups, next.groupId)
    }
    this.snapshot = Object.freeze(next)
    for (const listener of this.listeners) listener()
  }
}
