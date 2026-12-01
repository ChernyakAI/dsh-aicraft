/**
 * FILE: plugin/src/execution-accounting/generation.ts
 * DESCRIPTION: Fold comparable owned final-response tokens and decode durations
 */
import { z } from 'zod'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import { assistantStreamFirstTokenTime } from '@deepseek-ai/dsh-llm/assistant-stream'
import type { AssistantStreamRecord } from '@deepseek-ai/dsh-llm/assistant-stream'
import { routeSchema } from './timing.ts'
import { ownMessage } from '../ui-message.ts'
import type { UiMessage } from '../ui-message.ts'
import type { GenerationSpeed } from './types.ts'

const reasonSchema = z.enum(['boundary', 'first', 'output', 'route'])
const sums = z.object({ outputTokens: z.number().nonnegative(), durationMs: z.number().nonnegative(),
  samples: z.number().int().nonnegative(), reasons: z.array(reasonSchema) })
const stepSchema = z.object({ turn: z.number(), step: z.number(), started: z.boolean(), first: z.number().nullable(),
  closed: z.boolean(), routes: z.array(routeSchema), unknown: z.boolean() })
export const ownGenerationSchema = z.object({ route: routeSchema.nullable(), step: stepSchema.nullable(),
  models: z.array(routeSchema.extend(sums.shape)), reasons: z.array(reasonSchema) })
export type OwnGeneration = z.infer<typeof ownGenerationSchema>
type Route = z.infer<typeof routeSchema>
type Reason = z.infer<typeof reasonSchema>
export const emptyGeneration = (): OwnGeneration => ({ route: null, step: null, models: [], reasons: [] })
export const emptyGenerationSpeed = (): GenerationSpeed => ({ outputTokens: 0, durationMs: 0, samples: 0,
  availability: 'unavailable', reasons: [] })
const object = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object'
  ? value as Record<string, unknown> : {}
const same = (a: Route, b: Route) => a.provider === b.provider && a.model === b.model
function rowFor(state: OwnGeneration, route: Route) {
  let row = state.models.find(row => same(row, route))
  if (!row) { row = { ...route, outputTokens: 0, durationMs: 0, samples: 0, reasons: [] }; state.models.push(row) }
  return row
}
function addRoute(step: z.infer<typeof stepSchema>, route: Route | null) {
  if (!route) step.unknown = true
  else if (!step.routes.some(candidate => same(candidate, route))) step.routes.push(route)
}
/** Keep retry's first output, ignore inherited measurements and close each final contribution once.
 * Routing before the first output is context; routing afterwards constrains attribution.
 */
export function foldGeneration(previous: OwnGeneration, event: SessionEvent, owned: boolean): OwnGeneration {
  const type = String(event.type), data = object(event.data)
  if (type === 'request/header') {
    const parsed = routeSchema.safeParse(object(data.header).config)
    const state = structuredClone(previous)
    state.route = parsed.success ? parsed.data : null
    if (owned && state.step && state.step.first !== null && !state.step.closed) addRoute(state.step, state.route)
    return state
  }
  if (!owned || !['step/start', 'step/end', 'turn/end', 'assistant/attempt', 'assistant/message'].includes(type)) return previous
  const state = structuredClone(previous)
  const matches = state.step?.turn === data.turn && state.step?.step === data.step
  if (type === 'step/start') {
    state.step = { turn: Number(data.turn), step: Number(data.step), started: true, first: null,
      closed: false, routes: [], unknown: false }
  } else if (type === 'turn/end' || type === 'step/end' && matches) state.step = null
  else if (type === 'assistant/attempt' || type === 'assistant/message') {
    const final = type === 'assistant/message'
    if (!matches) {
      if (!final) return previous
      state.step = { turn: Number(data.turn), step: Number(data.step), started: false, first: null,
        closed: false, routes: [], unknown: false }
    }
    const step = state.step!
    if (step.closed) return previous
    const parsed = routeSchema.safeParse(object(data.message).source)
    const route = final ? parsed.success ? parsed.data : null : state.route
    const first = Array.isArray(data.stream)
      ? assistantStreamFirstTokenTime(data.stream as AssistantStreamRecord[]) : undefined
    if (step.first === null && first !== undefined) step.first = first
    if (step.first !== null) addRoute(step, route)
    if (!final) return state
    // A final source is required even when its stream contains no first output.
    if (step.first === null) addRoute(step, route)
    const output = object(data.usage).outputTokens
    const reasons: Reason[] = []
    if (!step.started) reasons.push('boundary')
    if (step.first === null) reasons.push('first')
    if (typeof output !== 'number' || !Number.isFinite(output) || output < 0) reasons.push('output')
    if (step.unknown || step.routes.length !== 1) reasons.push('route')
    if (reasons.length) {
      const targets = step.unknown || step.routes.length === 0 ? [state] : step.routes.map(route => rowFor(state, route))
      for (const target of targets) target.reasons = [...new Set([...target.reasons, ...reasons])]
    } else {
      const row = rowFor(state, step.routes[0])
      row.outputTokens += output as number
      row.durationMs += Math.max(0, event.time - step.first!)
      row.samples++
    }
    state.step = { ...step, closed: true, first: null, routes: [], unknown: false }
  }
  return state
}
/** Translate fold facts into locale-independent reasons; presentation owns the actual language.
 */
export function generationReasons(reasons: Reason[]): UiMessage[] {
  const keys = {
    boundary: 'statisticsSpeedMissingBoundary', first: 'statisticsSpeedMissingFirst',
    output: 'statisticsSpeedMissingOutput', route: 'statisticsSpeedUnconfirmedRoute',
  } as const
  return [...new Set(reasons)].map(reason => ownMessage({ key: keys[reason] }))
}
/** Finalize only comparable sums; coverage and final-message gaps never disappear in aggregation.
 */
export function finishGenerationSpeed(value: GenerationSpeed): GenerationSpeed {
  const reasons = [...new Map(value.reasons.map(reason => [JSON.stringify(reason), reason])).values()]
  if (!value.samples) reasons.push(ownMessage({ key: 'statisticsSpeedNoSamples' }))
  else if (value.durationMs === 0) reasons.push(ownMessage({ key: 'statisticsSpeedZeroDuration' }))
  return { ...value, reasons, availability: value.durationMs > 0 ? reasons.length ? 'partial' : 'complete' : 'unavailable' }
}
