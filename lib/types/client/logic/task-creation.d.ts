/**
 * FILE: plugin/src/client/logic/task-creation.ts
 * DESCRIPTION: Retain each creation attempt independently of project snapshots
 */
import type { Notice } from '../notice.ts';
import type { CreateTaskRequest, TaskCreationConfirmation } from 'dsh-aicraft/types';
/** Create a task through the shared server operation.*/
export interface TaskCreationPorts {
    createTask(workspaceId: string, request: CreateTaskRequest): Promise<TaskCreationConfirmation>;
}
/** Local attempt identity, its admission hold and separately read result.
 */
export interface TaskCreationAttempt {
    workspaceId: string;
    taskIdentifier: string;
    request: CreateTaskRequest;
    sequence: number;
    outcome: 'sending' | 'created' | 'not-created' | 'unknown';
    confirmation: TaskCreationConfirmation | null;
    reason: Notice | null;
    check: TaskCreationCheck | null;
    blockedByOpenTasks?: boolean;
}
/** Accept a restriction only from the typed refusal for the submitted task.
 */
export declare function creationRefusal(error: unknown, taskIdentifier: string): {
    taskIdentifier: string;
    outcome: "not-created";
    blockedByOpenTasks?: true;
    uiMessage?: UiMessage;
} | undefined;
/** Find the most recent attempt without discarding earlier project/task pairs. */
export declare function latestCreation(attempts: Record<string, TaskCreationAttempt>, workspaceId: string): TaskCreationAttempt | undefined;
import { type UiMessage } from '../../ui-message.ts';
import type { ProjectView, TaskCreationCheck } from '../../dsh-integration/types.ts';
/**
 * Interpret an explicit fresh read in its original workspace, including closed tasks.
 */
export declare function checkTaskCreation(workspaceId: string, taskIdentifier: string, project: ProjectView | null, reason?: string | null, reasonMessage?: UiMessage): TaskCreationCheck;
type CreationKey = Readonly<Pick<TaskCreationAttempt, 'workspaceId' | 'taskIdentifier' | 'sequence'>>;
type CreationResult = {
    outcome: 'created';
    confirmation: TaskCreationConfirmation;
} | {
    outcome: 'unknown';
    reason: Notice;
} | {
    outcome: 'not-created';
    reason: Notice;
    blockedByOpenTasks: boolean;
};
/** Identify attempts still awaiting a usable project read.*/
export declare function awaitingCreation(attempt?: TaskCreationAttempt): boolean;
/**
 * Keep command outcomes and checks for the lifetime of the panel, across observation changes.
 */
export declare function creationHistory(changed: (value: Record<string, TaskCreationAttempt>) => void): {
    /** Assign the identity before dispatch.*/
    start(workspaceId: string, request: CreateTaskRequest): CreationKey;
    /** Apply only the original command's response.*/
    finish(key: CreationKey, result: CreationResult): boolean;
    /** Bind once per read cycle, including its bounded retry.*/
    capture(workspaceId: string): CreationKey | null;
    /**
     * Reject stale reads before publishing either outcome. Only the unknown block owns its read error.
     */
    reconcile(workspaceId: string, key: CreationKey | null, project: ProjectView | null, error?: unknown): {
        select: string | null;
        explainInCheck: boolean;
    } | null;
};
export {};
