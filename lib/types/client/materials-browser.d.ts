import { type MaterialGroupIntent } from './logic/materials-model.ts';
import type { PanelFace } from './panel-ports.ts';
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { TaskView } from 'dsh-aicraft/types';
import { type ReactNode } from 'react';
/**
 * Material catalog stays visible while documents open in independent floating panels.
 */
export declare function MaterialsBrowser({ visible, materialsOpen, workspaceId, workspaceTitle, task, canDelete, busy, deleteArtifacts, intent, refresh, resetScroll, t, loadMaterials, openMaterial }: {
    visible: boolean;
    materialsOpen: boolean;
    workspaceId: string;
    workspaceTitle: string;
    task: TaskView | null;
    canDelete(stepId: string): boolean;
    busy: boolean;
    deleteArtifacts(workspaceId: string, taskId: string, stepId: string): Promise<void>;
    intent: MaterialGroupIntent | null;
    refresh: number;
    resetScroll(): void;
    t: PropsLocale<'aicraft'>['t'];
    loadMaterials: PanelFace['loadMaterials'];
    openMaterial: PanelFace['openMaterial'];
}): ReactNode;
