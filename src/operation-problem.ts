/**
 * FILE: plugin/src/operation-problem.ts
 * DESCRIPTION: Preserve established refusal and cause across operation owners
 */
import { messageOf, externalMessage, withUiMessage } from './ui-message.ts'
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

/** Keep the operation owner's code and distinguish file access denial from an unavailable dependency.
 */
export function creationFailureReason(error: unknown, path?: string) {
  if (error instanceof Error && (error.name === 'AbortError' || 'code' in error && error.code === 'FS_ABORTED')) throw error
  const code = error instanceof OperationRefusal && error.code !== 'version-conflict' ? error.code
    : error && typeof error === 'object' && 'code' in error &&
      ['FS_PERMISSION_DENIED', 'FS_SANDBOX_DENIED', 'EACCES', 'EPERM'].includes(String(error.code))
      ? 'access-denied' : 'dependency-unavailable'
  const message = error instanceof Error ? error.message : String(error)
  const descriptor = messageOf(error) ?? externalMessage('creationBlocked', error)
  return withUiMessage(new OperationRefusal(code, path ? `${path}: ${message}` : message, { cause: error }),
    path ? { ...descriptor, details: [path, ...descriptor.details ?? []] } : descriptor)
}
