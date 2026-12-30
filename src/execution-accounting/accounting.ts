/**
 * FILE: plugin/src/execution-accounting/accounting.ts
 * DESCRIPTION: Project usage events and aggregate billable attempts and time intervals
 */
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import { lastAssistantStreamChunk, type AssistantStreamRecord } from '@deepseek-ai/dsh-llm/assistant-stream'
import { z } from 'zod'
import { emptyGeneration, foldGeneration, ownGenerationSchema } from './generation.ts'
import { emptyTiming, foldTiming, ownTimingSchema } from './timing.ts'
import { ACCOUNTING_VERSION,isPeakTime,priceRequest } from './pricing.ts'
import { addTotals } from './totals.ts'

export { addTotals } from './totals.ts'

const count = z.number().int().nonnegative()
const routeSchema = z.object({ provider: z.string(), model: z.string() })
const totalsSchema = z.object({ input: count, output: count, unknownOutput: count, total: count, cacheRead: count,
  requests: count, unknownUsage: count, unknownCache: count, knownCacheInput: count, knownCacheRead: count })
export type AccountingTotals = z.infer<typeof totalsSchema>
/** Initialize only the ordinary counters.*/
export const zeroTotals = (): AccountingTotals => ({ input: 0, output: 0, unknownOutput: 0, total: 0,
  cacheRead: 0, requests: 0, unknownUsage: 0, unknownCache: 0, knownCacheInput: 0, knownCacheRead: 0 })

export const costTotalsSchema = z.object({ unknownPrice: count, priced: count, local: count,
  uncachedCost: count, cacheCost: count, outputCost: count })
export type CostTotals = z.infer<typeof costTotalsSchema>
/** Initialize the counters owned by the optional price calculation.*/
export const zeroCost = (): CostTotals => ({ unknownPrice: 0, priced: 0, local: 0, uncachedCost: 0, cacheCost: 0, outputCost: 0 })

const usageSchema = z.object({ inputTokens: count, outputTokens: count, totalTokens: count.optional(),
  cacheReadTokens: count.optional(), cacheWriteTokens: count.optional() })
const modelSchema = routeSchema.extend({ totals: totalsSchema })
const bucketSchema = modelSchema.extend({ period: z.enum(['peak', 'off-peak', 'unavailable']),
  cost: costTotalsSchema })
const attemptSchema = z.object({ start: count.nullable(), finished: z.boolean(), route: routeSchema.nullable(),
  sample: usageSchema.nullable() })
const accountingFields = z.object({ boundary: count, route: routeSchema.nullable() })
export const accountingSchema = accountingFields.extend({
  attempt: attemptSchema.extend({ charged: modelSchema.nullable() }).nullable(), generation: ownGenerationSchema, timing: ownTimingSchema,
  tracked: z.boolean(), totals: totalsSchema, models: z.array(modelSchema), intervals: z.array(z.tuple([count,count])),
  openSince: count.nullable(), children: z.array(z.object({ id:z.string(), local:z.boolean(), provider:z.string() })) })
export const costSchema = accountingFields.extend({
  attempt: attemptSchema.extend({ charged: bucketSchema.nullable() }).nullable(), buckets: z.array(bucketSchema) })
export type AccountingState = z.infer<typeof accountingSchema>
export type CostState = z.infer<typeof costSchema>

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap { aicraftAccounting: AccountingState; aicraftCost: CostState }
  interface SessionProjectionStateMap { aicraftAccounting: AccountingState; aicraftCost: CostState }
}
declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    'aicraft/accounting': { version: 1 }
    'aicraft/delegation': { id: string; local: boolean; provider: string }
  }
}
export const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string,unknown> : {}
/** Normalize attempted usage once per refinement without applying a tariff.*/
function contribution(attempt: z.infer<typeof attemptSchema>) {
  const totals = zeroTotals()
  totals.requests = 1
  const unavailable = () => {
    totals.unknownUsage = totals.unknownOutput = totals.unknownCache = 1
    return { totals, usage: null }
  }
  const u = attempt.sample
  if (!u) return unavailable()
  const read = u.cacheReadTokens ?? null
  let write = u.cacheWriteTokens ?? null
  const prompt = u.totalTokens === undefined ? null : u.totalTokens - u.outputTokens
  if (prompt !== null && prompt < u.inputTokens + (read ?? 0) + (write ?? 0)) return unavailable()
  if (prompt !== null && read !== null && write === null && prompt === u.inputTokens + read) write = 0
  if (prompt !== null && read !== null && write !== null && prompt !== u.inputTokens + read + write) return unavailable()
  totals.input = prompt ?? u.inputTokens + (read ?? 0) + (write ?? 0)
  totals.output = u.outputTokens
  totals.total = totals.input + totals.output
  totals.cacheRead = read ?? 0
  if (prompt === null && (read === null || write === null)) totals.unknownUsage = 1
  if (read === null || (prompt === null && write === null)) totals.unknownCache = 1
  if (!totals.unknownUsage && !totals.unknownCache) {
    totals.knownCacheInput = totals.input
    totals.knownCacheRead = totals.cacheRead
  }
  return { totals, usage: { input: u.inputTokens, cacheRead: read, cacheWrite: write, output: u.outputTokens } }
}

type Attempt = z.infer<typeof attemptSchema>
type AttemptState<T> = z.infer<typeof accountingFields> & { attempt: (Attempt & { charged: T | null }) | null }
const routeOf = (attempt: Attempt) => attempt.route ?? { provider: 'unknown', model: 'unknown' }
const routeKey = (route: NonNullable<Attempt['route']>) => JSON.stringify([route.provider, route.model])
const bucketKey = (row: z.infer<typeof bucketSchema>) => JSON.stringify([row.provider, row.model, row.period])

/** Replace the previously charged row contribution while retaining all other attempts.*/
function replaceRow<T extends { totals: AccountingTotals }>(rows: T[], keyOf: (row: T) => string,
  previous: T | null, next: T, adjust: (row: T, delta: T, sign: number) => T): T[] {
  const updated = [...rows]
  const change = (key: string, delta: T, sign: number) => {
    const index = updated.findIndex(row => keyOf(row) === key)
    if (index < 0) updated.push(delta)
    else updated[index] = adjust(updated[index], delta, sign)
  }
  if (previous) change(keyOf(previous), previous, -1)
  change(keyOf(next), next, 1)
  return updated.filter(row => row.totals.requests > 0)
}

/** Read usage from the event's canonical report or its native usage chunk.*/
function sampleOf(data: Record<string,unknown>) {
  let sample:unknown = data.usage
  if (!sample && Array.isArray(data.stream)) for (const item of data.stream) {
    const chunk=record(record(item).chunk)
    if (chunk.type === 'usage') sample=chunk.usage
  }
  const parsed=usageSchema.safeParse(sample)
  return parsed.success ? parsed.data : null
}

/** Resolve route, attempt ownership and usage refinement identically in the two projections.*/
function foldAttempt<T, S extends AttemptState<T>>(state: S, event: SessionEvent,
  charge: (state: S, attempt: Attempt, previous: T | null) => S): S {
  const data = record(event.data), type = String(event.type), current = state.attempt
  if (type === 'request/header') {
    const parsed = routeSchema.safeParse(record(data.header).config)
    return parsed.success ? { ...state, route: parsed.data,
      attempt: current && current.charged === null ? { ...current, route: parsed.data } : current } : state
  }
  if (event.seq < state.boundary) return state
  const settle = () => current && current.charged === null ? charge(state, current, null) : state
  if (type === 'step/start' || type === 'llm/retry-started') {
    return { ...settle(), attempt: { start: event.time, finished: false, route: state.route, sample: null, charged: null } }
  }
  if ((type === 'assistant/attempt' || type === 'assistant/message') && current) {
    const parsed = routeSchema.safeParse(record(data.message).source)
    // A compacted retry can start without a retry-started event. No stream time is a request start.
    const attempt = current.finished ? { start: null, route: state.route, sample: null, charged: null } : current
    const finished = type === 'assistant/attempt' && Array.isArray(data.stream)
      && lastAssistantStreamChunk(data.stream as AssistantStreamRecord[], 'finish') !== undefined
    const next = { ...attempt, finished, sample: sampleOf(data) ?? attempt.sample, route: parsed.success ? parsed.data : attempt.route }
    return charge(state, next, attempt.charged)
  }
  if (type === 'llm/retry') return settle()
  if (type === 'step/end' || type === 'turn/end') return { ...settle(), attempt: null }
  return state
}

/** Update base aggregates by route, independent of price and tariff availability.*/
function chargeUsage(state: AccountingState, attempt: Attempt, previous: z.infer<typeof modelSchema> | null): AccountingState {
  const next = { ...routeOf(attempt), totals: contribution(attempt).totals }
  const totals = addTotals(previous ? addTotals(state.totals, previous.totals, -1) : state.totals, next.totals)
  const models = replaceRow(state.models, routeKey, previous, next,
    (row, delta, sign) => ({ ...row, totals: addTotals(row.totals, delta.totals, sign) }))
  return { ...state, totals, models, attempt: { ...attempt, charged: next } }
}

/** Preserve tariff categories for the estimated price by actual attempt time.*/
function costBucket(attempt: Attempt): z.infer<typeof bucketSchema> {
  const route = routeOf(attempt)
  const { totals, usage } = contribution(attempt)
  const cost = zeroCost()
  const price = usage && attempt.start !== null ? priceRequest(route.provider, route.model, attempt.start, usage)
    : { kind: route.provider === 'lmstudio' ? 'local' : 'unknown' } as const
  if (price.kind === 'local') cost.local = 1
  else if (price.kind === 'priced') {
    cost.priced = 1
    cost.uncachedCost = price.uncached
    cost.cacheCost = price.cache
    cost.outputCost = price.output
  } else cost.unknownPrice = 1
  const peak = cost.priced && attempt.start !== null ? isPeakTime(attempt.start) : null
  return { ...route, totals, cost, period: peak === null ? 'unavailable' : peak ? 'peak' : 'off-peak' }
}

/** Fold price only while DSH owns an active registration for this unit.*/
export const costProjection = {
  key: 'aicraftCost' as const, stateVersion: ACCOUNTING_VERSION, stateSchema: costSchema,
  init: (_header: unknown, boundary: number): CostState => ({ boundary, route: null, attempt: null, buckets: [] }),
  apply: (state: CostState, event: SessionEvent): CostState => foldAttempt<z.infer<typeof bucketSchema>, CostState>(
    state, event, (current, attempt, previous) => {
      const next = costBucket(attempt)
      const buckets = replaceRow(current.buckets, bucketKey, previous, next, (row, delta, sign) => ({
        ...row, totals: addTotals(row.totals, delta.totals, sign), cost: addTotals(row.cost, delta.cost, sign),
      }))
      return { ...current, buckets, attempt: { ...attempt, charged: next } }
    }),
  wire: { viewSchema: costSchema, view: (state: CostState) => state },
}

/** Fold base usage and owned intervals. Inherited events establish routing only.*/
export const accountingProjection = {
  key: 'aicraftAccounting' as const, stateVersion: 2026123001, stateSchema: accountingSchema,
  init: (_header: unknown, boundary: number): AccountingState => ({ generation: emptyGeneration(), timing: emptyTiming(),
    boundary, tracked: false, route: null, totals: zeroTotals(), models: [], attempt: null, intervals: [],
    openSince: null, children: [] }),
  apply: (state: AccountingState, event: SessionEvent): AccountingState => {
    const data = record(event.data), type = String(event.type), owned = event.seq >= state.boundary
    state = { ...state, generation: foldGeneration(state.generation, event, owned) }
    if (owned) {
      state = { ...state, timing: foldTiming(state.timing, event, state.route) }
      if (type === 'turn/start' && state.openSince !== null) state.timing.elapsedMissing = true
      if (type === 'turn/end' && state.openSince === null && record(data.reason).kind !== 'forked') state.timing.elapsedMissing = true
    }
    state = foldAttempt<z.infer<typeof modelSchema>, AccountingState>(state, event, chargeUsage)
    if (!owned) return state
    if (type === 'aicraft/accounting') return { ...state, tracked: true }
    if (type === 'aicraft/delegation') {
      if (state.children.some(child => child.id === data.id)) return state
      return { ...state,
        children: [...state.children, { id: String(data.id), local: data.local === true, provider: String(data.provider) }] }
    }
    if (type === 'turn/start') return { ...state, openSince: event.time }
    if (type === 'turn/end') {
      const recovered = ['interrupted', 'forked'].includes(String(record(data.reason).kind))
      if (recovered && state.openSince !== null) state.timing.elapsedMissing = true
      return { ...state, openSince: null, intervals: state.openSince === null || recovered ? state.intervals
        : [...state.intervals, [state.openSince, Math.max(state.openSince, event.time)]] }
    }
    return state
  },
  wire: { viewSchema: accountingSchema, view: (state: AccountingState) => state },
}
/** Union root activity intervals; concurrent executor chats must not double elapsed task time. */
export function intervalUnion(intervals:readonly (readonly [number,number])[]):number {
  const sorted=[...intervals].sort((a,b)=>a[0]-b[0]);let total=0,end=-Infinity
  for(const [from,to]of sorted){total+=Math.max(0,to-Math.max(from,end));end=Math.max(end,to)}
  return total
}
