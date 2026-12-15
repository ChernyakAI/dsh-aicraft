import type { CallContext, MutationProgress, OperationResult, VerificationRequest } from '../step-execution/types.ts';
/**
 * Preserve confirmation independently of errors during later refresh or lock release.
 */
export declare function mutationResult<T>(context: CallContext, verification: VerificationRequest, perform: (progress: MutationProgress<T>) => Promise<unknown>): Promise<OperationResult<T>>;
/**
 * Read-only failures cannot be successful empty reads or mutation confirmations.
 */
export declare function readResult<T>(context: CallContext, read: () => Promise<T>): Promise<OperationResult<T>>;
