/**
 * FILE: plugin/src/execution-accounting/types.ts
 * DESCRIPTION: Define derived usage, timing availability and chat statistics contracts
 */
import type { UiMessage } from '../ui-message.ts';
import type { RunModel, RunView } from '../step-execution/types.ts';
export interface StatisticsTotals {
    input: number;
    output: number;
    total: number;
    cacheRead: number;
    knownCacheInput: number;
    knownCacheRead: number;
    requests: number;
    unknownUsage: number;
    unknownOutput: number;
    unknownCache: number;
}
export interface StatisticsCost {
    unknownPrice: number;
    priced: number;
    local: number;
    uncachedCost: number;
    cacheCost: number;
    outputCost: number;
}
export interface StatisticsAggregateCost extends StatisticsCost {
    buckets: StatisticsBucket[];
}
export interface StatisticsBucket {
    provider: string;
    model: string;
    period: 'peak' | 'off-peak' | 'unavailable';
    totals: StatisticsTotals;
    cost: StatisticsCost;
}
export interface TimingAvailability {
    availability: 'complete' | 'partial' | 'unavailable';
    reasons: UiMessage[];
}
/** Comparable final-message samples, independent of usage and wall-clock timing completeness. */
export interface GenerationSpeed extends TimingAvailability {
    outputTokens: number;
    durationMs: number;
    samples: number;
}
export interface DistributedTiming extends TimingAvailability {
    distributionIncomplete: boolean;
    unattributedMs: number;
}
export interface StatisticsTiming {
    elapsed: TimingAvailability;
    llm: DistributedTiming;
    tools: DistributedTiming;
}
export interface StatisticsModel {
    provider: string;
    model: string;
    totals: StatisticsTotals;
    cost?: StatisticsCost;
    llmMs: number;
    toolMs: number;
    generationSpeed: GenerationSpeed;
    timing: Pick<StatisticsTiming, 'llm' | 'tools'>;
}
/** An aggregate represents a set of unique owned contributions, not sums of its display rows. */
export interface StatisticsAggregate extends StatisticsTotals {
    elapsedMs: number;
    llmMs: number;
    toolMs: number;
    timing: StatisticsTiming;
    models: StatisticsModel[];
    running: boolean;
    costState: 'enabled' | 'disabled' | 'unavailable';
    costReason?: UiMessage;
    cost?: StatisticsAggregateCost;
    sessions: number;
    coverageIncomplete: boolean;
    incomplete: string[];
    incompleteMessages?: UiMessage[];
}
/** Distinguish the preparation group without inventing a stage or run.
 */
export type StatisticsChat = StatisticsAggregate & {
    sessionId: string;
} & ({
    run: {
        id: string;
        stepId: string;
        number: number;
        startedAt: string;
        status: RunView['status'];
        model: RunModel;
    };
} | {
    preparation: {
        startedAt: string;
        model: RunModel;
    };
});
/** Read-only derived statistics; unknown measurements never imply a confirmed zero. */
export interface ExecutionStatistics extends StatisticsAggregate {
    pricingGeneration: number;
    chats: StatisticsChat[];
}
export interface PriceUsage {
    input: number;
    cacheRead: number | null;
    cacheWrite: number | null;
    output: number;
}
export type PriceResult = {
    kind: 'priced';
    uncached: number;
    cache: number;
    output: number;
} | {
    kind: 'local' | 'unknown';
};
export type TariffStatus = {
    mode: 'disabled';
    generation: number;
} | {
    mode: 'peak' | 'off-peak' | 'unavailable';
    generation: number;
    evaluatedAt: number;
    nextCheckAt: number;
};
