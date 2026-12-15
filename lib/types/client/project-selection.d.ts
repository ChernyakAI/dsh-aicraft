/**
 * FILE: plugin/src/client/project-selection.ts
 * DESCRIPTION: Restore and explicitly change the panel's local project context
 */
import type { ProjectSelection, ProjectSelectionSnapshot } from '../dsh-integration/appearance-settings.tsx';
/** Local context shared by the panel and controlled-client checks; owns no platform resources.
 */
export declare class ProjectSelectionController {
    private initialized;
    private projectId;
    private readonly listeners;
    /** Expose the working project consumed by the panel.*/
    getSnapshot: () => string | null;
    /** Observe local context; the subscriber owns its release.*/
    subscribe: (listener: () => void) => (() => void);
    /** Apply initial confirmed facts once; unset waits for a known conversation project.
     */
    restore(preference: ProjectSelectionSnapshot, ready: boolean, workspaceIds: readonly string[], conversationProjectId: string | null): void;
    /** Change local work immediately and delegate one write; settlement stays in the profile adapter.
     */
    select(id: string | null, save: (value: Exclude<ProjectSelection, {
        kind: 'unset';
    }>) => Promise<boolean>): Promise<boolean>;
    private publish;
}
