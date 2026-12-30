/**
 * FILE: plugin/src/client/messages.ts
 * DESCRIPTION: Render retained presentation facts using the current translator
 */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { messageOf, messageParts, type UiMessage } from '../ui-message.ts'
import { notice, type Notice } from './notice.ts'
import { en } from './locale.ts'

export type Translator = PropsLocale<'aicraft'>['t']

/** Compare individual constraints within their source, even if the primary constraint changed.
 * Task reads prefix the first part with the file, history reads use a heading with a path.
 */
function explanationParts(message: UiMessage) {
  let source: string | undefined
  return messageParts(message).map((part) => {
    const [first, ...rest] = part.details ?? []
    const path = first?.startsWith('.aicraft/') ? first : undefined
    if (part.key === 'runHistoryReadFailed') source = String(part.params?.path)
    else if (path || part.key === 'ambiguousTasks') source = path
    const params = Object.entries(part.params ?? {}).sort(([a], [b]) => a.localeCompare(b))
    return { part, source, id: JSON.stringify([source, part.key, params, path ? rest : part.details ?? []]) }
  })
}

/** Render only new causes, retaining the file of a newly exposed secondary constraint.
 */
export function additionalMessage(t: Translator, shown: UiMessage | undefined, message: UiMessage | undefined, original?: string): string {
  if (!shown || !message) return messageText(t, message, original)
  const known = new Set(explanationParts(shown).map(item => item.id))
  const lines: string[] = []
  let previous: string | undefined
  for (const { part, source, id } of explanationParts(message)) {
    if (known.has(id)) continue
    if (source && source !== previous && part.details?.[0] !== source && part.params?.path !== source) lines.push(source)
    lines.push(messageText(t, part, original))
    previous = source
  }
  return lines.join('\n')
}
/**
 * Translate a known descriptor; unknown keys use an action explanation and the original diagnostic.
 */
export function messageText(t: Translator, message: UiMessage | undefined, original?: string | null): string {
  const related = message?.related?.map(reason => messageText(t, reason)) ?? []
  if (!message || !Object.hasOwn(en, message.key)) {
    const details = original ?? message?.details?.join('\n')
    return [details ? `${t('originalDetails')}: ${details}` : t('operationFailed'), ...related].join('\n')
  }
  let params = message.key === 'launchFound' && message.params ? { ...message.params, outcome: t(message.params.outcome === 'failed' ? 'runFailed' : message.params.outcome as 'completed' | 'interrupted' | 'unknown'), availability: t(message.params.availability as 'available' | 'unavailable') } : message.params
  if (message.key === 'reasonRunPublicationUnconfirmed' && message.params) {
    const phase = message.params.phase
    const phases = { registered: 'publicationRegistered', submitting: 'publicationSubmitting', accepted: 'publicationAccepted', rejected: 'publicationRejected' } as const
    if (typeof phase === 'string' && Object.hasOwn(phases, phase)) params = { ...params, phase: t(phases[phase as keyof typeof phases]) }
  }
  return [t(message.key as keyof typeof en, params), ...(message.details ?? []),
    ...related].join('\n')
}

/**
 * Render a retained failure at display time, preserving structured reasons and original external details.
 */
export function noticeText(t: Translator, retained: Notice | null): string {
  if (!retained) return ''
  if (retained.value && typeof retained.value === 'object' && 'value' in retained.value) return [retained.context && messageText(t, retained.context), noticeText(t, retained.value as Notice)].filter(Boolean).join('\n')
  const value = retained.value as {
    key?: string
    message?: string
    problem?: unknown
    verification?: { operation?: string; path?: string }
    details?: { problem?: unknown; operationStatus?: string; verification?: { operation?: string; path?: string } }
    cause?: unknown
  } | null
  const problem = value?.problem ?? value?.details?.problem
  const descriptor = value?.key ? value as UiMessage : messageOf(value)
  const original = value instanceof Error ? value.message : typeof value === 'string' ? value : value?.message
  const text = problem ? noticeText(t, notice(problem)) : descriptor
    ? messageText(t, descriptor, original)
    : [!retained.context && t('operationFailed'), messageText(t, descriptor, original)].filter(Boolean).join('\n')
  const verification = value?.verification ?? value?.details?.verification
  const outcome = verification || value?.details?.operationStatus === 'unknown'
    ? verification?.operation === 'material' ? t('outcomeUnknownMaterial', { path: verification.path ?? '' }) : t('outcomeUnknown')
    : ''
  return [retained.context && messageText(t, retained.context), text, outcome].filter(Boolean).join('\n')
}
