/**
 * FILE: plugin/src/operation-problem.ts
 * DESCRIPTION: Preserve established refusal and cause across operation owners
 */
import { messageOf } from './ui-message.ts'
import type { OperationProblem } from './operation-types.ts'
/**
 * Only an explicitly established refusal can be reported as rejected.
 */
export class OperationRefusal extends Error {
  constructor(readonly code: Exclude<OperationProblem['code'], 'outcome-unknown'>, message: string, options?: ErrorOptions) { super(message, options) }
}

/**
 * Keep the typed problem, original cause and call identity in the common operation result.
 */
export function operationProblem(context: { callId: string }, error: unknown): OperationProblem {
  const cause = error instanceof Error ? error.cause : undefined
  return { code: error instanceof OperationRefusal ? error.code : 'outcome-unknown',
    message: error instanceof Error ? error.message : String(error), correlationId: context.callId,
    ...(messageOf(error) ? { uiMessage: messageOf(error) } : {}),
    ...(cause === undefined ? {} : { cause: cause instanceof Error ? cause.message : String(cause) }) }
}
