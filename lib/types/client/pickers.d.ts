/**
 * FILE: plugin/src/client/pickers.tsx
 * DESCRIPTION: Select registered projects and saved tasks
 */
import type { WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client';
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { ProjectPresence, TaskView } from 'dsh-aicraft/types';
import { type ReactNode } from 'react';
/** Use DSH's standard menu so project entries can carry the sidebar icon.
 */
export declare function ProjectPicker({ projects, presence, selectedId, disabled, t, select }: {
    projects: readonly WorkspaceView[];
    presence: readonly Readonly<ProjectPresence>[];
    selectedId: string;
    disabled: boolean;
    t: PropsLocale<'aicraft'>['t'];
    select(id: string): void;
}): ReactNode;
/** Keep both creation actions in the menu's keyboard order above the scrolling task history.
 */
export declare function TaskPicker({ tasks, selectedId, disabled, t, select, create, canCreate, assist, canAssist }: {
    tasks: TaskView[];
    selectedId: string;
    disabled: boolean;
    t: PropsLocale<'aicraft'>['t'];
    select(id: string): void;
    create(): void;
    canCreate: boolean;
    assist(): void;
    canAssist: boolean;
}): ReactNode;
/**
 * Render the AICraft sidebar icon.
 * @param props - Icon size supplied by the sidebar.
 * @returns A forged crafting hammer with three magic sparks.
 */
export declare function AicraftIcon({ size }: {
    size: number;
}): ReactNode;
