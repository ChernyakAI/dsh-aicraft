import type { ComponentProps } from 'react';
import type { CreateTaskRequest, StepView } from 'dsh-aicraft/types';
import type { UiMessage } from '../ui-message.ts';
import { type Translator } from './messages.ts';
import type { PanelSnapshot } from './logic/panel-model.ts';
import { ExecutionStatistics } from './execution-statistics.tsx';
import { StepActions } from './task-view.tsx';
interface StageProps extends Pick<PanelSnapshot, 'project' | 'projectId' | 'operation' | 'creation' | 'canCheckLaunch' | 'sessionActivity' | 'watchReady'> {
    t: Translator;
    task: PanelSnapshot['viewedTask'];
    attempt: PanelSnapshot['launch'];
    workspaceId?: string;
    pendingCreation: boolean;
    refusal?: UiMessage;
    canCreate: boolean;
    inlineDraft?: CreateTaskRequest;
    editInline(request: CreateTaskRequest): void;
    creationModalOpen: boolean;
    checkIssue?: UiMessage;
    submitCreation(request: CreateTaskRequest): Promise<void>;
    showStageMaterials(stepId: string): void;
    controls(step: StepView): Omit<ComponentProps<typeof StepActions>, 't' | 'step' | 'busy'>;
    statistics: ComponentProps<typeof ExecutionStatistics>['load'];
    archivedSessionIds: ComponentProps<typeof ExecutionStatistics>['archivedSessionIds'];
    visible: boolean;
    statisticsVisible: boolean;
    costEnabled: boolean;
    costEpoch: number;
    canClose: boolean;
    canReopen: boolean;
    finish(): void;
    reopen(): void;
    checkLaunch(): void;
}
/** Scope stage dialogs to the task while keeping creation drafts under their project keys.
 */
export declare function PanelStages({ t, task, project, projectId, workspaceId, operation, creation, pendingCreation, canCreate, inlineDraft, editInline, creationModalOpen, checkIssue, refusal, submitCreation, showStageMaterials, controls, statistics, archivedSessionIds, visible, statisticsVisible, watchReady, sessionActivity, costEnabled, costEpoch, canClose, canReopen, finish, reopen, attempt, canCheckLaunch, checkLaunch }: StageProps): import("react").JSX.Element;
export {};
