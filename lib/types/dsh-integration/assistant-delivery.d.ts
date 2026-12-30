/**
 * FILE: plugin/src/dsh-integration/assistant-delivery.ts
 * DESCRIPTION: Hold a native submission through the first receipt, display and prompt settlement
 */
import type { WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { SessionBinding, SessionFace } from '@deepseek-ai/dsh-api-session-controller/client';
import type { OperationProblem } from '../operation-types.ts';
export type ConversationSource = {
    kind: 'journal';
    address: [string, string];
} | {
    kind: 'delivery';
    address: [string, string];
    title: string;
};
/** Verify the exact open session. A saved link follows the task directory, while a new prompt also requires ownership.
 */
export declare function verifyConversation(target: SessionId, binding: SessionBinding, known: boolean, source: ConversationSource | undefined, items: readonly WorkspaceView[]): void;
/** Bind a first receipt or delivery problem to its session.*/
export type AssistantReceipt = {
    operationStatus: 'confirmed';
    value: {
        assistantSessionId: string;
        requestId: string;
    };
} | {
    operationStatus: 'rejected' | 'unknown';
    phase: 'preparation' | 'delivery';
    assistantSessionId: string;
    problem: OperationProblem;
};
/** Bound the current phase only. A receipt can start display while the RPC is still pending.
 */
export declare function deadline(owner: AbortSignal): {
    signal: AbortSignal;
    stop: () => void;
};
/** Stop waiting for a shared catalog pull without cancelling other consumers.*/
export declare function waitForDsh<T>(pending: Promise<T>, signal: AbortSignal): Promise<T>;
/** Identify a proven pre-dispatch failure without inferring refusal from a transport error.*/
export declare function invalidAssistantRequest(code: string): code is "gateway/input-invalid" | "gateway/bad-request";
/** Preserve native details, including structured transport errors.*/
export declare function deliveryProblem(assistantSessionId: string, reason: unknown, phase: 'preparation' | 'delivery', correlationId: string, refused?: boolean): AssistantReceipt;
/** Admit exactly one original text block. Either native receipt wins once, even if the other is lost.
 */
export declare function deliverPrompt(session: SessionFace, text: string, owner: AbortSignal, accepted: (receipt: Extract<AssistantReceipt, {
    operationStatus: 'confirmed';
}>, open: () => Promise<void>) => Promise<void>, show: () => Promise<void>): Promise<AssistantReceipt>;
