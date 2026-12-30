/**
 * FILE: plugin/src/dsh-integration/assistant-delivery.ts
 * DESCRIPTION: Hold a native submission through the first receipt, display and prompt settlement
 */
import type { WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionBinding, SessionFace } from '@deepseek-ai/dsh-api-session-controller/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { OperationProblem } from '../operation-types.ts'
import { messageOf, withUiMessage } from '../ui-message.ts'

export type ConversationSource = { kind: 'journal'; address: [string, string] } | { kind: 'delivery'; address: [string, string]; title: string }

/** Verify the exact open session. A saved link follows the task directory, while a new prompt also requires ownership.
 */
export function verifyConversation(target: SessionId, binding: SessionBinding, known: boolean,
  source: ConversationSource | undefined, items: readonly WorkspaceView[]): void {
  const { session } = binding
  const opened = session.getSnapshot()
  if (opened.openError) throw opened.openError
  if (!known || opened.openState !== 'open' || opened.removed || opened.sessionId !== target
    || binding.sessionId !== target || session.sessionId !== target) {
    throw withUiMessage(new Error('The original conversation is unavailable'), { key: 'sourceUnavailable' })
  }
  if (!source) return
  const [registration, original] = source.address
  const project = items.find(item => item.workspaceId === registration)
  const directory = session.projections.faceOf('workingDirectory').getSnapshot()
  if (project?.path === original && directory === original) {
    if (source.kind === 'journal') return
    const owner = items.find(item => item.sessionIds.includes(target))
    if (owner ? owner === project : items.filter(item => item.path === original).length === 1) return
  }
  throw withUiMessage(new Error('Cannot verify the original project'), { key: 'assistantWrongProject' })
}

/** Bind a first receipt or delivery problem to its session.*/
export type AssistantReceipt = { operationStatus: 'confirmed'; value: { assistantSessionId: string; requestId: string } }
  | { operationStatus: 'rejected' | 'unknown'; phase: 'preparation' | 'delivery'; assistantSessionId: string; problem: OperationProblem }

/** Bound the current phase only. A receipt can start display while the RPC is still pending.
 */
export function deadline(owner: AbortSignal) {
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(withUiMessage(new Error('DSH timed out'), { key: 'assistantTimeout' })), 15000)
  return { signal: AbortSignal.any([owner, timeout.signal]), stop: () => clearTimeout(timer) }
}

/** Stop waiting for a shared catalog pull without cancelling other consumers.*/
export async function waitForDsh<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  const stopped = Promise.withResolvers<never>()
  const abort = () => stopped.reject(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  if (signal.aborted) abort()
  try { return await Promise.race([pending, stopped.promise]) }
  finally { signal.removeEventListener('abort', abort) }
}

// DSH validates the wire input before dispatch and the owner validates the request before admission.
/** Identify a proven pre-dispatch failure without inferring refusal from a transport error.*/
export function invalidAssistantRequest(code: string) {
  return code === 'gateway/input-invalid' || code === 'gateway/bad-request'
}

/** Preserve native details, including structured transport errors.*/
export function deliveryProblem(assistantSessionId: string, reason: unknown, phase: 'preparation' | 'delivery',
  correlationId: string, refused = false): AssistantReceipt {
  const known = phase === 'preparation' || refused
  const message = reason && typeof reason === 'object' && 'message' in reason ? String(reason.message) : String(reason)
  return { operationStatus: known ? 'rejected' : 'unknown', phase, assistantSessionId,
    problem: { code: known ? 'dependency-unavailable' : 'outcome-unknown', correlationId, message, uiMessage: messageOf(reason) } }
}

/** Admit exactly one original text block. Either native receipt wins once, even if the other is lost.
 */
export async function deliverPrompt(session: SessionFace, text: string, owner: AbortSignal,
  accepted: (receipt: Extract<AssistantReceipt, { operationStatus: 'confirmed' }>, open: () => Promise<void>) => Promise<void>,
  show: () => Promise<void>): Promise<AssistantReceipt> {
  owner.throwIfAborted()
  const id = session.sessionId
  const receipt = Promise.withResolvers<AssistantReceipt>()
  const submission = session.beginSubmission({ text, mode: 'queue', attachments: [], onAccept: () => {
    receipt.resolve({ operationStatus: 'confirmed', value: { assistantSessionId: id, requestId: submission.requestId } })
  } })
  const { requestId } = submission
  const limit = deadline(owner)
  try {
    let rpc: ReturnType<SessionFace['prompt']>
    try {
      limit.signal.throwIfAborted()
      rpc = session.prompt([{ type: 'text', text }], 'queue', limit.signal, requestId)
    } catch (error) {
      submission.abandon()
      return deliveryProblem(id, error, 'preparation', requestId)
    }
    const settled = waitForDsh<RemoteResult<{ accepted: true }>>(rpc, limit.signal).then((result) => {
      if (result.ok && result.value?.accepted === true) receipt.resolve({ operationStatus: 'confirmed', value: { assistantSessionId: id, requestId } })
      else if (!result.ok) receipt.resolve(deliveryProblem(id, result.error, 'delivery', requestId,
        result.error.code === 'session/agent-busy' || invalidAssistantRequest(result.error.code)))
      else receipt.resolve(deliveryProblem(id, { uiMessage: { key: 'assistantMissingReceipt' } }, 'delivery', requestId))
    }, error => receipt.resolve(deliveryProblem(id, error, 'delivery', requestId)))
    const result = await receipt.promise
    try {
      if (result.operationStatus === 'confirmed') await accepted(result, show)
      return result
    } finally { await settled }
  } finally { limit.stop() }
}
