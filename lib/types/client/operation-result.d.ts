/**
 * FILE: plugin/src/client/operation-result.ts
 * DESCRIPTION: Consume operation confirmation and retain original verification addresses
 */
import type { OperationResult, OperationProblem, VerificationRequest } from '../operation-types.ts';
/**
 * Presentation consumes the union without changing its meaning or retrying.
 */
export declare function requireConfirmation<T>(result: OperationResult<T>): T;
/**
 * Present a known problem with the original read address when the mutation outcome is unknown.
 */
export declare class OperationPresentationError extends Error {
    readonly problem: OperationProblem;
    readonly verification?: VerificationRequest;
    constructor(problem: OperationProblem, verification?: VerificationRequest);
}
