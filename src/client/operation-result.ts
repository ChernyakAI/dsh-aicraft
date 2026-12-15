/**
 * FILE: plugin/src/client/operation-result.ts
 * DESCRIPTION: Consume operation confirmation and retain original verification addresses
 */
import type { OperationResult, OperationProblem, VerificationRequest } from '../operation-types.ts'
/**
 * Presentation consumes the union without changing its meaning or retrying.
 */
export function requireConfirmation<T>(result: OperationResult<T>): T {
  if (result.operationStatus === 'confirmed') return result.value
  throw new OperationPresentationError(result.problem, result.operationStatus === 'unknown' ? result.verification : undefined)
}

/**
 * Present a known problem with the original read address when the mutation outcome is unknown.
 */
export class OperationPresentationError extends Error {
  readonly problem: OperationProblem
  readonly verification?: VerificationRequest
  constructor(problem: OperationProblem, verification?: VerificationRequest) {
    super(verification ? `${problem.message} Outcome unknown. Read the original ${verification.operation}; do not repeat the change.` : problem.message)
    this.problem = problem
    this.verification = verification
  }
}
