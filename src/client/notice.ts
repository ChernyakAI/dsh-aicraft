/**
 * FILE: plugin/src/client/notice.ts
 * DESCRIPTION: Retain operation results independently of the current translator
 */
import type { UiMessage } from '../ui-message.ts'

/** Local messages retain the original failure, including unknown outcomes and nested causes. */
export interface Notice { value: unknown; context?: UiMessage }

/**
 * Retain an asynchronous result without freezing its language.
 */
export function notice(value: unknown, context?: UiMessage): Notice {
  return value && typeof value === 'object' && 'value' in value && !context ? value as Notice : { value, context }
}

/**
 * Capture diagnostic data for an immutable model snapshot, retaining Error's own message and cause.
 */
export function snapshotNotice(value: unknown): Readonly<Notice> {
  const copies = new WeakMap<object, object>()
  const copy = (source: unknown): unknown => {
    if (source === null || typeof source !== 'object') return source
    const existing = copies.get(source)
    if (existing) return existing
    const result = Array.isArray(source) ? [] : {}
    copies.set(source, result)
    for (const key of Object.getOwnPropertyNames(source)) {
      Object.defineProperty(result, key, {
        value: copy((source as Record<string, unknown>)[key]),
        enumerable: Object.prototype.propertyIsEnumerable.call(source, key),
      })
    }
    return Object.freeze(result)
  }
  return copy(notice(value)) as Readonly<Notice>
}
