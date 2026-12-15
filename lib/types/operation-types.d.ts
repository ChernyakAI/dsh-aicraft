/**
 * FILE: plugin/src/operation-types.ts
 * DESCRIPTION: Shared operation outcomes independent of execution and presentation
 */
import type { UiMessage } from './ui-message.ts';
import type { RunObservation, WorkActivity } from './step-execution/types.ts';
/**
 * Known problem and original call identity returned separately from mutation confirmation.
 */
export interface OperationProblem {
    code: 'invalid-input' | 'access-denied' | 'not-found' | 'state-conflict' | 'version-conflict' | 'dependency-unavailable' | 'outcome-unknown';
    message: string;
    uiMessage?: UiMessage;
    cause?: string;
    correlationId: string;
}
/**
 * Address the original object for explicit verification after an unknown outcome.
 */
export interface VerificationRequest {
    workspaceId: string;
    taskId: string;
    runId?: string;
    attemptId?: string;
    operation: 'run' | 'task' | 'material';
    path?: string;
}
/**
 * Separate established confirmation, known refusal and an outcome requiring original-object verification.
 */
export type OperationResult<T> = {
    operationStatus: 'confirmed';
    value: T;
    refreshIssue?: OperationProblem;
} | {
    operationStatus: 'rejected';
    problem: OperationProblem;
} | {
    operationStatus: 'unknown';
    problem: OperationProblem;
    verification: VerificationRequest;
    lastConfirmedState?: LastConfirmedState;
};
/**
 * Previously established public facts, separate from claims about current state.
 */
export interface LastConfirmedState {
    taskId?: string;
    status?: 'open' | 'completed' | 'cancelled';
    currentStep?: string | null;
    attemptId?: string;
    runId?: string;
    stepId?: string;
    sessionId?: string;
    initialAssignmentStatus?: RunObservation['initialOutcome']['state'];
    conversationActivity?: WorkActivity['state'];
}
