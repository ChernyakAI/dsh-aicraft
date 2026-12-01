/**
 * FILE: plugin/src/execution-accounting/aggregate.ts
 * DESCRIPTION: Aggregate unique compact session contributions into task and chat views
 */
import type { UiMessage } from '../ui-message.ts'
import type { StatisticsAggregate, StatisticsAggregateCost, StatisticsModel, DistributedTiming } from './types.ts'
import type { AccountingState, CostState } from './accounting.ts'
import { addTotals, intervalUnion, zeroCost, zeroTotals } from './accounting.ts'
import { emptyGenerationSpeed, finishGenerationSpeed, generationReasons } from './generation.ts'

export interface SessionContribution {
  state: AccountingState | null
  cost?: CostState
  live: boolean
  children: string[]
  reasons: UiMessage[]
}
const unavailable = { key: 'reasonSomeTimingDataIsUnavailable' } as const
const undistributed = { key: 'statisticsTimingDistributionIncomplete' } as const
/** Preserve measured zero, missing boundaries and unattributed time independently.*/
function metric(ms: number, count: number, missing: boolean, distributionIncomplete = false, unattributedMs = 0): DistributedTiming {
  return { availability: !missing ? 'complete' : count > 0 ? 'partial' : 'unavailable',
    reasons: [...(missing ? [unavailable] : []), ...(distributionIncomplete ? [undistributed] : [])],
    distributionIncomplete, unattributedMs }
}
/** Combine known session values and mark gaps in the monetary data independently.*/
export function aggregateStatistics(ids: Set<string>, roots: Set<string>, values: Map<string, SessionContribution>, now: number,
  costMode: StatisticsAggregate['costState'] = 'disabled')
  : StatisticsAggregate {
  let totals = zeroTotals(), sessions = 0, running = false
  let llmMs = 0, toolMs = 0, llmCount = 0, toolCount = 0, elapsedCount = 0
  let llmMissing = false, toolMissing = false, elapsedMissing = false, llmDistribution = false, toolDistribution = false
  let unattributedLlm = 0, unattributedTools = 0
  const intervals: Array<[number, number]> = [], reasons = new Map<string, UiMessage>()
  const speedReasons: UiMessage[] = []
  const models = new Map<string, StatisticsModel & {
    llmCount: number
    toolCount: number
    llmMissing: boolean
    toolMissing: boolean
    llmDistribution: boolean
  }>()
  const rowFor = (provider: string, model: string) => {
    const key = JSON.stringify([provider, model])
    let row = models.get(key)
    if (!row) {
      row = { provider, model, totals: zeroTotals(), llmMs: 0, toolMs: 0, generationSpeed: emptyGenerationSpeed(),
        llmCount: 0, toolCount: 0,
        llmMissing: false, toolMissing: false, llmDistribution: false, timing: { llm: metric(0, 0, false), tools: metric(0, 0, false) } }
      models.set(key, row)
    }
    return row
  }
  for (const id of ids) {
    const value = values.get(id)!, state = value.state
    for (const reason of value.reasons) reasons.set(JSON.stringify(reason), reason)
    speedReasons.push(...value.reasons)
    if (!state) {
      llmMissing = toolMissing = true
      if (roots.has(id)) elapsedMissing = true
      continue
    }
    sessions++; totals = addTotals(totals, state.totals)
    speedReasons.push(...generationReasons(state.generation.reasons))
    for (const source of state.generation.models) {
      const speed = rowFor(source.provider, source.model).generationSpeed
      speed.outputTokens += source.outputTokens; speed.durationMs += source.durationMs; speed.samples += source.samples
      speed.reasons.push(...generationReasons(source.reasons))
    }
    running ||= state.attempt !== null || state.openSince !== null
    const timing = state.timing
    const openLlm = timing.step !== null && !timing.step.closed
    const openTools = timing.calls.some(call => !call.closed)
    llmMs += timing.llm.ms; toolMs += timing.tools.ms
    llmCount += timing.llm.count || (!timing.llm.missing && !openLlm ? 1 : 0)
    toolCount += timing.tools.count || (!timing.tools.missing && !openTools ? 1 : 0)
    llmMissing ||= timing.llm.missing || openLlm
    toolMissing ||= timing.tools.missing || openTools
    llmDistribution ||= timing.llmDistributionIncomplete; toolDistribution ||= timing.toolDistributionIncomplete
    unattributedLlm += timing.unattributedLlmMs; unattributedTools += timing.unattributedToolMs
    if (roots.has(id)) {
      intervals.push(...state.intervals)
      elapsedCount += state.intervals.length || (!timing.elapsedMissing && state.openSince === null ? 1 : 0)
      elapsedMissing ||= timing.elapsedMissing
      if (state.openSince !== null) {
        if (value.live) { intervals.push([state.openSince, Math.max(state.openSince, now)]); elapsedCount++ }
        elapsedMissing = true
      }
    }
    for (const source of state.models) {
      const row = rowFor(source.provider, source.model)
      row.totals = addTotals(row.totals, source.totals)
    }
    for (const source of timing.models) {
      const row = rowFor(source.provider, source.model)
      row.llmMs += source.llm.ms; row.toolMs += source.tools.ms
      row.llmCount += source.llm.count; row.toolCount += source.tools.count
      row.llmDistribution ||= source.llmDistributionIncomplete
      row.llmMissing ||= source.llm.missing; row.toolMissing ||= source.tools.missing
    }
    if (openLlm) for (const route of timing.step!.routes) rowFor(route.provider, route.model).llmMissing = true
    for (const call of timing.calls) if (call.route && !call.closed) rowFor(call.route.provider, call.route.model).toolMissing = true
  }
  const timing = { elapsed: metric(intervalUnion(intervals), elapsedCount, elapsedMissing),
    llm: metric(llmMs, llmCount, llmMissing, llmDistribution, unattributedLlm),
    tools: metric(toolMs, toolCount, toolMissing, toolDistribution, unattributedTools) }
  if (totals.unknownUsage) reasons.set('usage', { key: 'reasonSomeRequestsDidNotReportCompleteTokenUsage' })
  if (totals.unknownCache) reasons.set('cache', { key: 'reasonSomeRequestsDidNotReportCacheDetails' })
  const incompleteMessages = [...reasons.values()]
  const costIds = costMode === 'enabled' ? [...ids].filter(id => values.get(id)!.cost !== undefined) : []
  const costReason: UiMessage | undefined = costMode === 'unavailable' ? { key: 'statisticsCostUnavailable' }
    : costMode === 'enabled' && costIds.length < ids.size ? { key: 'statisticsCostSourcesUnavailable' } : undefined
  const cost = costMode === 'enabled' && (costIds.length > 0 || ids.size === 0) ? aggregateCost(costIds, values, models) : undefined
  return { ...totals, costState: costReason ? 'unavailable' : costMode, ...(costReason && { costReason }),
    ...(cost && { cost }), elapsedMs: intervalUnion(intervals), llmMs, toolMs, timing,
    running, sessions, coverageIncomplete: [...ids].some(id => values.get(id)!.reasons.length > 0),
    incomplete: incompleteMessages.map(message => ({
      reasonSomeSessionStatisticsAreUnavailable: 'Some session statistics are unavailable.',
      reasonEarlierSubagentUsageMayBeMissing: 'Earlier subagent usage may be missing.',
      reasonDelegationAccountingMetadataIsUnavailable: 'Delegation accounting metadata is unavailable.',
      reasonSubagentDiscoveryIsUnavailable: 'Subagent discovery is unavailable.',
      reasonExternalSubagentUsageIsUnavailable: 'External subagent usage is unavailable.',
      reasonSomeRequestsDidNotReportCompleteTokenUsage: 'Some requests did not report complete token usage.',
      reasonSomeRequestsDidNotReportCacheDetails: 'Some requests did not report cache details.',
    } as Record<string, string>)[message.key]!), incompleteMessages,
    models: [...models.values()].sort((a, b) => a.provider.localeCompare(b.provider, 'en') || a.model.localeCompare(b.model, 'en'))
      .map(({ llmCount, toolCount, llmMissing, toolMissing, llmDistribution, ...row }) => ({ ...row,
        generationSpeed: finishGenerationSpeed({ ...row.generationSpeed, reasons: [...row.generationSpeed.reasons, ...speedReasons] }),
        timing: { llm: metric(row.llmMs, llmCount, llmMissing, llmDistribution), tools: metric(row.toolMs, toolCount, toolMissing) } })) }
}


/** Sum the optional buckets over the same unique session set, without changing usage totals.*/
function aggregateCost(ids: string[], values: Map<string, SessionContribution>, models: Map<string, StatisticsModel>)
  : StatisticsAggregateCost {
  let totals = zeroCost()
  const buckets = new Map<string, StatisticsAggregateCost['buckets'][number]>()
  for (const id of ids) {
    for (const bucket of values.get(id)?.cost?.buckets ?? []) {
      const key = JSON.stringify([bucket.provider, bucket.model, bucket.period])
      const previous = buckets.get(key)
      buckets.set(key, previous ? { ...bucket, totals: addTotals(previous.totals, bucket.totals),
        cost: addTotals(previous.cost, bucket.cost) } : bucket)
      totals = addTotals(totals, bucket.cost)
      const model = models.get(JSON.stringify([bucket.provider, bucket.model]))
      if (model) model.cost = addTotals(model.cost ?? zeroCost(), bucket.cost)
    }
  }
  return { ...totals, buckets: [...buckets.values()] }
}
