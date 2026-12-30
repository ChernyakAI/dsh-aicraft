import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import { type ReactNode } from 'react';
import type { PanelFace } from './panel-ports.ts';
export type PanelProps = PropsRuntime<'main'> & PropsLocale<'aicraft'> & InjectFace<PanelFace> & {
    sessionId?: SessionId;
    visible: boolean;
};
/**
 * START_METHOD_AicraftPanel
 * Place the blocks, own navigation and dialogs, and synchronize the persistent model.
 * @param props - Slot-owned translations and server operation.
 * @returns The AICraft panel.
 */
export declare function AicraftPanel({ t, assistant, checkConnection, loadProjects, loadProject, followProject, followMcpPanel, statistics, useCostPreference, useProjectSelection, saveProjectSelection, refreshProjectSelection, readCostStatus, prepareProject, createTask, goToStep, returnStep, skipStep, completeStep, closeTask, reopenTask, startStep, observeRun, loadMaterials, loadMaterial, saveMaterial, setStepModel, deleteStepMaterials, openMaterial, openProjectRules, showStepPrompt, modelCatalog, loadSettings, saveProcess, saveRole, deleteRole, openExecutor, openPreparation, stopGenerating, archiveChat, useWorkspaces, useConnectionGeneration, sessionId, visible }: PanelProps): ReactNode;
