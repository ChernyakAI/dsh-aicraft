/**
 * FILE: plugin/src/client/logic/project-selection.ts
 * DESCRIPTION: Restore and explicitly change the panel's local project context
 */
import type { ProjectSelectionSnapshot } from '../../dsh-integration/profile-snapshot.ts'
import type { ProjectSelection } from '../../dsh-integration/project-selection.ts'

/** Operations for explicit selection and reconciliation of profile facts.
 */
export interface ProjectSelectionPorts {
  /** Save only an explicit project choice or clearing.*/
  saveProjectSelection(value: Exclude<ProjectSelection, { kind: 'unset' }>): Promise<boolean>
  /** Reread profile facts without retrying a write.*/
  refreshProjectSelection(): Promise<void>
}

/** Local context shared by the panel and controlled-client checks; owns no platform resources.
 */
export class ProjectSelectionController {
  private initialized = false
  private projectId: string | null = null
  private readonly listeners = new Set<() => void>()

  /** Expose the working project consumed by the panel.*/
  getSnapshot = (): string | null => this.projectId

  /** Observe local context; the subscriber owns its release.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Apply initial confirmed facts once; unset waits for a known conversation project.
   */
  restore(preference: ProjectSelectionSnapshot, ready: boolean, workspaceIds: readonly string[],
    conversationProjectId: string | null): void {
    if (this.initialized || !ready || preference.status !== 'ready' || !preference.selection) return
    const selection = preference.selection
    if (selection.kind === 'unset' && !conversationProjectId) return
    this.initialized = true
    this.publish(selection.kind === 'unset' ? conversationProjectId
      : selection.kind === 'project' && workspaceIds.includes(selection.workspaceId) ? selection.workspaceId : null)
  }

  /** Change local work immediately and delegate one write; settlement stays in the profile adapter.
   */
  select(id: string | null, save: ProjectSelectionPorts['saveProjectSelection']): Promise<boolean> {
    this.initialized = true
    this.publish(id)
    return save(id ? { kind: 'project', workspaceId: id } : { kind: 'cleared' })
  }

  private publish(id: string | null): void {
    if (this.projectId === id) return
    this.projectId = id
    for (const listener of this.listeners) listener()
  }
}
