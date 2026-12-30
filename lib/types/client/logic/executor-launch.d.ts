/**
 * FILE: plugin/src/client/logic/executor-launch.ts
 * DESCRIPTION: Retain the latest executor attempt per task and own its explicit verification
 */
import type { MaterialDocument, ProjectView, RunModel, RunObservation, RunView, VerificationRequest } from '../../types.ts';
import { type Notice } from '../notice.ts';
type Address = {
    workspaceId: string;
    taskId: string;
    stepId: string;
    attemptId: string;
};
export type LaunchAttempt = Address & ({
    outcome: 'waiting';
} | {
    outcome: 'confirmed';
    run: RunView;
    refresh: 'pending' | 'failed' | 'seen';
} | {
    outcome: 'rejected';
    reason: Notice;
} | {
    outcome: 'unknown';
    reason: Notice;
    verification?: VerificationRequest;
    result?: Notice;
    checkError?: Notice;
});
type WaitingAttempt = Extract<LaunchAttempt, {
    outcome: 'waiting';
}>;
/** Submit an executor start with its original attempt identity.*/
export interface ExecutorStartPorts {
    startStep(workspaceId: string, taskId: string, stepId: string, model: RunModel | null, attemptId: string): Promise<RunView>;
}
/** Verify an original launch or open its original document.*/
export interface ExecutorCheckPorts {
    /** Cancel explicit verification independently of history navigation.*/
    observeRun(workspaceId: string, taskId: string, runId: string | null, attemptId: string | null, signal?: AbortSignal): Promise<RunObservation>;
    loadMaterial(workspaceId: string, path: string, signal: AbortSignal): Promise<MaterialDocument>;
    openMaterial(workspaceId: string, workspaceTitle: string, path: string, preview?: MaterialDocument): void;
}
/** Own synchronous attempt identity and retain records for the panel model.
 */
export declare function executorLaunches(): {
    begin: (workspaceId: string, taskId: string, stepId: string) => WaitingAttempt;
    start: (waiting: WaitingAttempt, model: RunModel | null, send: ExecutorStartPorts["startStep"]) => Promise<void>;
    cancel: () => void;
    check: (original: LaunchAttempt, title: string, ports: ExecutorCheckPorts, changed: () => void, refresh: () => void) => Promise<void>;
    capture: (workspaceId: string) => (project: ProjectView | null) => void;
    selected: (workspaceId: string, taskId: string) => LaunchAttempt | undefined;
};
export {};
