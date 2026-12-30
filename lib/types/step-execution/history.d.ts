import type { FileSystem } from '@deepseek-ai/dsh-fs';
import type { RunView, TaskPreparation } from './types.ts';
import type { RunStore } from './ports.ts';
import { OperationRefusal } from '../operation-problem.ts';
/**
 * Publish the initial document through the task creator's staging directory.
 */
export declare function initialHistory(preparation: TaskPreparation): string;
/**
 * START_METHOD_readRuns
 * Executor history is independent of the task state schema.
 */
export declare function readRuns(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal): Promise<RunView[] | {
    id: string;
    stepId: string;
    sessionId: string;
    status: "running" | "completed" | "starting" | "interrupted" | "failed";
    startedAt: string;
    finishedAt: string | null;
    outputPath: string;
    model: {
        provider: string;
        model: string;
        reasoningEffort: string | null;
    };
    error: string | null;
    errorMessage?: import("../ui-message.ts").UiMessage | undefined;
    taskId?: string | undefined;
    attemptId?: string | undefined;
    callerSessionId?: string | null | undefined;
    request?: {
        stepId: string;
        modelOverride: {
            provider: string;
            model: string;
            reasoningEffort: string | null;
        } | null;
    } | undefined;
    dispatch?: {
        phase: "registered" | "submitting" | "accepted" | "rejected";
        messageId: string | null;
        reason: string | null;
        reasonCode?: "invalid-input" | "access-denied" | "not-found" | "state-conflict" | "version-conflict" | "dependency-unavailable" | undefined;
        reasonMessage?: import("../ui-message.ts").UiMessage | undefined;
    } | undefined;
    initialTurn?: {
        turn: number | null;
        messageId: string | null;
    } | undefined;
    promptVersion?: string | undefined;
    promptSha256?: string | undefined;
    executionBackend?: {
        kind: "standalone" | "spawn-in-process";
        providerName: string | null;
    } | undefined;
}[]>;
/** Keep the validated list, target and write precondition from the same observation.
 */
export declare function readHistory(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal): Promise<{
    target: import("@deepseek-ai/dsh-fs").FsTarget;
    info: undefined;
    runs: RunView[];
    preparation: null;
    preparationIssue?: undefined;
} | {
    target: import("@deepseek-ai/dsh-fs").FsTarget;
    info: import("@deepseek-ai/dsh-fs").FsInfo;
    runs: {
        id: string;
        stepId: string;
        sessionId: string;
        status: "running" | "completed" | "starting" | "interrupted" | "failed";
        startedAt: string;
        finishedAt: string | null;
        outputPath: string;
        model: {
            provider: string;
            model: string;
            reasoningEffort: string | null;
        };
        error: string | null;
        errorMessage?: import("../ui-message.ts").UiMessage | undefined;
        taskId?: string | undefined;
        attemptId?: string | undefined;
        callerSessionId?: string | null | undefined;
        request?: {
            stepId: string;
            modelOverride: {
                provider: string;
                model: string;
                reasoningEffort: string | null;
            } | null;
        } | undefined;
        dispatch?: {
            phase: "registered" | "submitting" | "accepted" | "rejected";
            messageId: string | null;
            reason: string | null;
            reasonCode?: "invalid-input" | "access-denied" | "not-found" | "state-conflict" | "version-conflict" | "dependency-unavailable" | undefined;
            reasonMessage?: import("../ui-message.ts").UiMessage | undefined;
        } | undefined;
        initialTurn?: {
            turn: number | null;
            messageId: string | null;
        } | undefined;
        promptVersion?: string | undefined;
        promptSha256?: string | undefined;
        executionBackend?: {
            kind: "standalone" | "spawn-in-process";
            providerName: string | null;
        } | undefined;
    }[];
    preparation: null;
    preparationIssue?: undefined;
} | {
    target: import("@deepseek-ai/dsh-fs").FsTarget;
    info: import("@deepseek-ai/dsh-fs").FsInfo;
    runs: {
        id: string;
        stepId: string;
        sessionId: string;
        status: "running" | "completed" | "starting" | "interrupted" | "failed";
        startedAt: string;
        finishedAt: string | null;
        outputPath: string;
        model: {
            provider: string;
            model: string;
            reasoningEffort: string | null;
        };
        error: string | null;
        errorMessage?: import("../ui-message.ts").UiMessage | undefined;
        taskId?: string | undefined;
        attemptId?: string | undefined;
        callerSessionId?: string | null | undefined;
        request?: {
            stepId: string;
            modelOverride: {
                provider: string;
                model: string;
                reasoningEffort: string | null;
            } | null;
        } | undefined;
        dispatch?: {
            phase: "registered" | "submitting" | "accepted" | "rejected";
            messageId: string | null;
            reason: string | null;
            reasonCode?: "invalid-input" | "access-denied" | "not-found" | "state-conflict" | "version-conflict" | "dependency-unavailable" | undefined;
            reasonMessage?: import("../ui-message.ts").UiMessage | undefined;
        } | undefined;
        initialTurn?: {
            turn: number | null;
            messageId: string | null;
        } | undefined;
        promptVersion?: string | undefined;
        promptSha256?: string | undefined;
        executionBackend?: {
            kind: "standalone" | "spawn-in-process";
            providerName: string | null;
        } | undefined;
    }[];
    preparation: {
        sessionId: string;
        startedAt: string;
        model: {
            provider: string;
            model: string;
            reasoningEffort: string | null;
        };
    };
    preparationIssue?: undefined;
} | {
    target: import("@deepseek-ai/dsh-fs").FsTarget;
    info: import("@deepseek-ai/dsh-fs").FsInfo;
    runs: {
        id: string;
        stepId: string;
        sessionId: string;
        status: "running" | "completed" | "starting" | "interrupted" | "failed";
        startedAt: string;
        finishedAt: string | null;
        outputPath: string;
        model: {
            provider: string;
            model: string;
            reasoningEffort: string | null;
        };
        error: string | null;
        errorMessage?: import("../ui-message.ts").UiMessage | undefined;
        taskId?: string | undefined;
        attemptId?: string | undefined;
        callerSessionId?: string | null | undefined;
        request?: {
            stepId: string;
            modelOverride: {
                provider: string;
                model: string;
                reasoningEffort: string | null;
            } | null;
        } | undefined;
        dispatch?: {
            phase: "registered" | "submitting" | "accepted" | "rejected";
            messageId: string | null;
            reason: string | null;
            reasonCode?: "invalid-input" | "access-denied" | "not-found" | "state-conflict" | "version-conflict" | "dependency-unavailable" | undefined;
            reasonMessage?: import("../ui-message.ts").UiMessage | undefined;
        } | undefined;
        initialTurn?: {
            turn: number | null;
            messageId: string | null;
        } | undefined;
        promptVersion?: string | undefined;
        promptSha256?: string | undefined;
        executionBackend?: {
            kind: "standalone" | "spawn-in-process";
            providerName: string | null;
        } | undefined;
    }[];
    preparation: null;
    preparationIssue: OperationRefusal & {
        uiMessage: import("../ui-message.ts").UiMessage;
    };
}>;
/**
 * Persist only established facts under the existing project lock.
 */
export declare function createRunStore(fs: FileSystem, waitMs: number): RunStore;
