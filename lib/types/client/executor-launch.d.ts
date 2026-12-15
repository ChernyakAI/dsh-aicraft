/**
 * FILE: plugin/src/client/executor-launch.ts
 * DESCRIPTION: Retain the latest executor attempt per task and own its explicit verification
 */
import type { ProjectView, RunModel, RunView, VerificationRequest } from '../types.ts';
import type { PanelFace } from './panel.tsx';
import { type Notice } from './messages.ts';
type Address = {
    workspaceId: string;
    taskId: string;
    stepId: string;
    attemptId: string;
};
type Attempt = Address & ({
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
type CheckPorts = Pick<PanelFace, 'loadMaterial' | 'openMaterial' | 'observeRun'>;
/** Own synchronous attempt identity across renders and publish immutable panel snapshots.
 */
export declare function executorLaunches(publish: (snapshot: ReadonlyMap<string, Attempt>) => void): {
    start: (workspaceId: string, taskId: string, stepId: string, model: RunModel | null, send: PanelFace["startStep"]) => Promise<void>;
    cancel: () => void;
    check: (original: Attempt, title: string, ports: CheckPorts, refresh: () => void) => Promise<void>;
    capture: (workspaceId: string) => (project: ProjectView | null) => void;
};
export type LaunchSnapshot = ReadonlyMap<string, Attempt>;
export declare const selectedLaunch: (snapshot: LaunchSnapshot, workspaceId: string, taskId: string) => Attempt | undefined;
export {};
