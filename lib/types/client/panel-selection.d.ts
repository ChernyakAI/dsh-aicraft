/**
 * FILE: plugin/src/client/panel-selection.tsx
 * DESCRIPTION: Render the persistent project and task controls
 */
import type { WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client';
import type { ProjectView } from 'dsh-aicraft/types';
import type { PanelSnapshot } from './logic/panel-model.ts';
import type { Translator } from './messages.ts';
interface SelectionProps extends Pick<PanelSnapshot, 'projectId' | 'projectPresence' | 'operation' | 'settingsDirty' | 'manualRefreshing'> {
    t: Translator;
    workspaces: readonly WorkspaceView[];
    allTasks: ProjectView['task']['allTasks'];
    taskId: string;
    canSelectProject: boolean;
    canSelectTask: boolean;
    canCreate: boolean;
    canAssist: boolean;
    assist(): void;
    canOpenSettings: boolean;
    canOpenRequest: boolean;
    canRefresh: boolean;
    selectProject(id: string): void;
    selectTask(id: string): void;
    openSettings(): void;
    openRequest(): void;
    create(): void;
    refresh(): void;
}
/** Show the same two rows during reads, commands and navigation.
 */
export declare function PanelSelection({ t, workspaces, projectPresence, projectId, allTasks, taskId, operation, settingsDirty, manualRefreshing, canSelectProject, canSelectTask, assist, canAssist, canOpenRequest, canOpenSettings, canCreate, canRefresh, selectProject, selectTask, openSettings, openRequest, create, refresh }: SelectionProps): import("react").JSX.Element;
export {};
