import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client';
import type { PanelSnapshot } from './logic/panel-model.ts';
import type { ProjectSelectionSnapshot } from '../dsh-integration/profile-snapshot.ts';
import { type Translator } from './messages.ts';
interface ConnectionProps extends Pick<PanelSnapshot, 'watchError' | 'connectionError'> {
    t: Translator;
    workspaceSnapshot: Pick<WorkspaceSnapshot, 'state' | 'error'>;
    preference: ProjectSelectionSnapshot;
    readingState: boolean;
    reload(): void;
    refreshSelection(): void;
}
/** Show independent errors and their own recovery actions above project content.
 */
export declare function ConnectionMessages({ t, workspaceSnapshot, preference, watchError, connectionError, readingState, reload, refreshSelection }: ConnectionProps): import("react").JSX.Element;
interface ProjectProps extends Pick<PanelSnapshot, 'projectsError' | 'readError' | 'creation' | 'operationError'> {
    t: Translator;
    pendingCreation: boolean;
    showCommandError: boolean;
    canCheckCreation: boolean;
    checkCreation(): void;
}
/** Keep the original creation result visible while the project read is unresolved.
 */
export declare function ProjectMessages({ t, projectsError, pendingCreation, creation, readError, operationError, showCommandError, canCheckCreation, checkCreation }: ProjectProps): import("react").JSX.Element;
export {};
