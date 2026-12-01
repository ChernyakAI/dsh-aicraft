import { OperationRefusal } from '../step-execution/application/observe-run.ts';
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs';
import { type TaskDataSnapshot, type TaskReadIssue } from './types.ts';
type ObserveVersion = (path: string, version: FsVersion | undefined) => void;
/**
 * START_METHOD_assertProjectWritable
 * Recheck task states under the writer lock and explain any established conflict.
 */
export declare function assertProjectWritable(fs: FileSystem, cwd: string, signal: AbortSignal, conflict?: TaskReadIssue): Promise<void>;
/**
 * START_METHOD_readTaskState
 * Read validated task data with its title for callers requiring a complete task.
 */
export declare function readTaskState(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal): Promise<{
    taskTitle: string;
    title: string;
    process: {
        [x: string]: unknown;
        name: string;
        steps: {
            [x: string]: unknown;
            id: string;
            title: string;
            role: string;
            model: import("../types.ts").RunModel;
            description?: string | undefined;
        }[];
        language?: "ru" | "en" | undefined;
    };
    taskType: string;
    taskIdentifier: string;
    status: "completed" | "cancelled" | "open";
    stepStates: {
        id: string;
        status: "pending" | "skipped" | "cancelled" | "current" | "done";
    }[];
    updatedAt?: string | undefined;
    createdBranch?: string | undefined;
}>;
/**
 * START_METHOD_readTaskRoute
 * Validate the saved state and its process without reading the task request.
 */
export declare function readTaskRoute(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal): Promise<{
    process: {
        [x: string]: unknown;
        name: string;
        steps: {
            [x: string]: unknown;
            id: string;
            title: string;
            role: string;
            model: import("../types.ts").RunModel;
            description?: string | undefined;
        }[];
        language?: "ru" | "en" | undefined;
    };
    taskType: string;
    taskIdentifier: string;
    status: "completed" | "cancelled" | "open";
    stepStates: {
        id: string;
        status: "pending" | "skipped" | "cancelled" | "current" | "done";
    }[];
    taskTitle?: string | undefined;
    updatedAt?: string | undefined;
    createdBranch?: string | undefined;
}>;
/**
 * Read and validate the authoritative state file independently of the task's route.
 */
export declare function readSavedTaskState(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal, observe?: ObserveVersion): Promise<{
    taskType: string;
    taskIdentifier: string;
    status: "completed" | "cancelled" | "open";
    stepStates: {
        id: string;
        status: "pending" | "skipped" | "cancelled" | "current" | "done";
    }[];
    taskTitle?: string | undefined;
    updatedAt?: string | undefined;
    createdBranch?: string | undefined;
}>;
/**
 * Resolve the saved or legacy process and check it against the state already read.
 */
export declare function readTaskProcess(fs: FileSystem, cwd: string, state: Awaited<ReturnType<typeof readSavedTaskState>>, signal?: AbortSignal, observe?: ObserveVersion): Promise<{
    [x: string]: unknown;
    name: string;
    steps: {
        [x: string]: unknown;
        id: string;
        title: string;
        role: string;
        model: import("../types.ts").RunModel;
        description?: string | undefined;
    }[];
    language?: "ru" | "en" | undefined;
}>;
/**
 * START_METHOD_readTaskStates
 * Establish the open-task set and retain every state failure for writes and reconciliation.
 */
export declare function readTaskStates(fs: FileSystem, cwd: string, signal: AbortSignal, observe?: ObserveVersion): Promise<{
    states: {
        taskType: string;
        taskIdentifier: string;
        status: "completed" | "cancelled" | "open";
        stepStates: {
            id: string;
            status: "pending" | "skipped" | "cancelled" | "current" | "done";
        }[];
        taskTitle?: string | undefined;
        updatedAt?: string | undefined;
        createdBranch?: string | undefined;
    }[];
    openTasks: {
        taskType: string;
        taskIdentifier: string;
        status: "completed" | "cancelled" | "open";
        stepStates: {
            id: string;
            status: "pending" | "skipped" | "cancelled" | "current" | "done";
        }[];
        taskTitle?: string | undefined;
        updatedAt?: string | undefined;
        createdBranch?: string | undefined;
    }[];
    issues: TaskReadIssue[];
}>;
/** Confirm the current route and the versions participating in the launch decision.*/
export declare function readLaunchStage(fs: FileSystem, cwd: string, taskId: string, stepId: string, signal: AbortSignal): Promise<{
    [x: string]: unknown;
    id: string;
    title: string;
    role: string;
    model: import("../types.ts").RunModel;
    description?: string | undefined;
}>;
/**
 * START_METHOD_readTaskSnapshot
 * Establish open tasks from validated states before reading their routes.
 * State-based operations can defer legacy titles until a conflict is known.
 * @param fs - DSH filesystem provider.
 * @param cwd - Project directory in the provider's execution world.
 * @param signal - Caller cancellation.
 * @param validateHistory - Whether to validate saved run histories.
 * @param legacyTitles - Whether to resolve legacy titles for all reads or only to report failures alongside an open-task conflict.
 * @returns A task, an empty project, or explicit invalid/ambiguous state.
 */
export declare function readTaskSnapshot(fs: FileSystem, cwd: string, signal: AbortSignal, validateHistory?: boolean, legacyTitles?: 'always' | 'on-conflict'): Promise<TaskDataSnapshot>;
/**
 * Retain the established conflict and every read failure, choosing the most specific refusal code.
 */
export declare function taskSnapshotRefusal(snapshot: {
    openTasks: readonly unknown[];
    issues: readonly TaskReadIssue[];
}, conflict?: TaskReadIssue): OperationRefusal | undefined;
export {};
