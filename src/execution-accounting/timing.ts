/**
 * FILE: plugin/src/execution-accounting/timing.ts
 * DESCRIPTION: Fold owned native timing boundaries and confirmed model attribution
 */
import { z } from 'zod'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'

export const routeSchema = z.object({ provider: z.string().min(1), model: z.string().min(1) })
const measurement = z.object({ ms: z.number().nonnegative(), count: z.number().int().nonnegative(), missing: z.boolean() })
const modelTiming = routeSchema.extend({ llm: measurement, tools: measurement, llmDistributionIncomplete: z.boolean() })
const step = z.object({ turn: z.number(), step: z.number(), start: z.number(), closed: z.boolean(),
  routes: z.array(routeSchema), unknown: z.boolean() })
const call = z.object({ turn: z.number(), step: z.number(), id: z.string(), start: z.number().nullable(),
  route: routeSchema.nullable(), closed: z.boolean() })
export const ownTimingSchema = z.object({ llm: measurement, tools: measurement, elapsedMissing: z.boolean(),
  unattributedLlmMs: z.number(), unattributedToolMs: z.number(), llmDistributionIncomplete: z.boolean(),
  toolDistributionIncomplete: z.boolean(), models: z.array(modelTiming), step: step.nullable(), calls: z.array(call) })
export type OwnTiming = z.infer<typeof ownTimingSchema>
type Route = z.infer<typeof routeSchema>
const emptyMeasurement = () => ({ ms: 0, count: 0, missing: false })
export const emptyTiming = (): OwnTiming => ({ llm: emptyMeasurement(), tools: emptyMeasurement(), elapsedMissing: false,
  unattributedLlmMs: 0, unattributedToolMs: 0, llmDistributionIncomplete: false, toolDistributionIncomplete: false,
  models: [], step: null, calls: [] })
const object = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null
  ? value as Record<string, unknown> : {}
const same = (a: Route, b: Route) => a.provider === b.provider && a.model === b.model
function model(timing: OwnTiming, route: Route) {
  let row = timing.models.find(item => same(item, route))
  if (!row) {
    row = { ...route, llm: emptyMeasurement(), tools: emptyMeasurement(), llmDistributionIncomplete: false }
    timing.models.push(row)
  }
  return row
}
function addRoute(timing: OwnTiming, route: Route | null) {
  if (!timing.step || timing.step.closed) return
  if (!route) timing.step.unknown = true
  else if (!timing.step.routes.some(item => same(item, route))) timing.step.routes.push(route)
}
function loseStep(timing: OwnTiming) {
  if (!timing.step || timing.step.closed) return
  timing.llm.missing = true
  for (const route of timing.step.routes) model(timing, route).llm.missing = true
}
/** Consume owned boundaries; native recovery results never supply a missing finish timestamp.
 * Recovery for inherited calls has no owned pending call and contributes no measurement.
 */
export function foldTiming(previous: OwnTiming, event: SessionEvent, currentRoute: Route | null): OwnTiming {
  const timing: OwnTiming = structuredClone(previous), data = object(event.data), type = String(event.type)
  const matches = () => timing.step?.turn === data.turn && timing.step?.step === data.step
  if (type === 'step/start') {
    loseStep(timing)
    timing.step = { turn: Number(data.turn), step: Number(data.step), start: event.time, closed: false, routes: [], unknown: false }
  } else if (type === 'request/header') {
    const route = routeSchema.safeParse(object(data.header).config)
    addRoute(timing, route.success ? route.data : null)
  } else if (type === 'assistant/attempt' && matches()) addRoute(timing, currentRoute)
  else if (type === 'assistant/message') {
    const message = object(data.message), source = routeSchema.safeParse(message.source)
    const route = source.success ? source.data : null
    if (matches() && timing.step && !timing.step.closed) {
      addRoute(timing, route)
      const ms = Math.max(0, event.time - timing.step.start)
      timing.llm.ms += ms; timing.llm.count++
      if (!timing.step.unknown && timing.step.routes.length === 1) {
        const row = model(timing, timing.step.routes[0]); row.llm.ms += ms; row.llm.count++
      } else {
        timing.unattributedLlmMs += ms; timing.llmDistributionIncomplete = true
        for (const candidate of timing.step.routes) {
          const row = model(timing, candidate); row.llm.missing = true; row.llmDistributionIncomplete = true
        }
      }
      timing.step.closed = true
    } else if (!matches()) { timing.llm.missing = true; if (route) model(timing, route).llm.missing = true }
    for (const value of Array.isArray(message.content) ? message.content : []) {
      const block = object(value)
      if (block.type !== 'tool-call' || typeof block.id !== 'string') continue
      if (!timing.calls.some(call => call.id === block.id && call.turn === data.turn && call.step === data.step))
        timing.calls.push({ id: block.id, turn: Number(data.turn), step: Number(data.step), start: null, route, closed: false })
    }
  } else if (type === 'tool/call') {
    const call = timing.calls.find(call => call.id === data.callId && call.turn === data.turn && call.step === data.step)
    if (call) { if (call.start === null) call.start = event.time }
    else timing.calls.push({ id: String(data.callId), turn: Number(data.turn), step: Number(data.step),
      start: event.time, route: null, closed: false })
  } else if (type === 'tool/result') {
    const id = object(data.message).toolCallId
    const index = timing.calls.findIndex(call => call.id === id && call.turn === data.turn && call.step === data.step)
    const call = timing.calls[index]
    if (call?.closed) return timing
    const code = object(data.error).code
    if (!call && (code === 'TOOL_NOT_STARTED' || code === 'TOOL_OUTCOME_UNKNOWN')) return timing
    if (code === 'TOOL_NOT_STARTED' && call?.start === null) {
      timing.tools.count++
      if (call.route) model(timing, call.route).tools.count++
    } else if (code === 'TOOL_OUTCOME_UNKNOWN' || !call || call.start === null) {
      timing.tools.missing = true
      if (call?.route) model(timing, call.route).tools.missing = true
    }
    else {
      const ms = Math.max(0, event.time - call.start)
      timing.tools.ms += ms; timing.tools.count++
      if (call.route) { const row = model(timing, call.route); row.tools.ms += ms; row.tools.count++ }
      else { timing.unattributedToolMs += ms; timing.toolDistributionIncomplete = true }
    }
    if (call) call.closed = true
  } else if (type === 'step/end' && matches()) { loseStep(timing); timing.step = null }
  else if (type === 'turn/end') {
    loseStep(timing); timing.step = null
    for (const call of timing.calls.filter(call => !call.closed)) {
      timing.tools.missing = true
      if (call.route) model(timing, call.route).tools.missing = true
    }
    timing.calls = []
  }
  return timing
}
