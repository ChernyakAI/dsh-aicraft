import type { OperationProblem } from './operation-types.ts';
/**
 * Only an explicitly established refusal can be reported as rejected.
 */
export declare class OperationRefusal extends Error {
    readonly code: Exclude<OperationProblem['code'], 'outcome-unknown'>;
    constructor(code: Exclude<OperationProblem['code'], 'outcome-unknown'>, message: string, options?: ErrorOptions);
}
/**
 * Keep the typed problem, original cause and call identity in the common operation result.
 */
export declare function operationProblem(context: {
    callId: string;
}, error: unknown): OperationProblem;
/** Keep the operation owner's code and distinguish file access denial from an unavailable dependency.
 */
export declare function creationFailureReason(error: unknown, path?: string): OperationRefusal & {
    uiMessage: import("./ui-message.ts").UiMessage;
};
