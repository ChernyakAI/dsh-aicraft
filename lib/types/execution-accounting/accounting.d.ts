/**
 * FILE: plugin/src/execution-accounting/accounting.ts
 * DESCRIPTION: Project usage events and aggregate billable attempts and time intervals
 */
import type { SessionEvent } from '@deepseek-ai/dsh-session/types';
import { z } from 'zod';
export { addTotals } from './totals.ts';
declare const totalsSchema: z.ZodObject<{
    input: z.ZodNumber;
    output: z.ZodNumber;
    unknownOutput: z.ZodNumber;
    total: z.ZodNumber;
    cacheRead: z.ZodNumber;
    requests: z.ZodNumber;
    unknownUsage: z.ZodNumber;
    unknownCache: z.ZodNumber;
    knownCacheInput: z.ZodNumber;
    knownCacheRead: z.ZodNumber;
}, z.core.$strip>;
export type AccountingTotals = z.infer<typeof totalsSchema>;
/** Initialize only the ordinary counters.*/
export declare const zeroTotals: () => AccountingTotals;
export declare const costTotalsSchema: z.ZodObject<{
    unknownPrice: z.ZodNumber;
    priced: z.ZodNumber;
    local: z.ZodNumber;
    uncachedCost: z.ZodNumber;
    cacheCost: z.ZodNumber;
    outputCost: z.ZodNumber;
}, z.core.$strip>;
export type CostTotals = z.infer<typeof costTotalsSchema>;
/** Initialize the counters owned by the optional price calculation.*/
export declare const zeroCost: () => CostTotals;
export declare const accountingSchema: z.ZodObject<{
    boundary: z.ZodNumber;
    route: z.ZodNullable<z.ZodObject<{
        provider: z.ZodString;
        model: z.ZodString;
    }, z.core.$strip>>;
    attempt: z.ZodNullable<z.ZodObject<{
        start: z.ZodNullable<z.ZodNumber>;
        finished: z.ZodBoolean;
        route: z.ZodNullable<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        sample: z.ZodNullable<z.ZodObject<{
            inputTokens: z.ZodNumber;
            outputTokens: z.ZodNumber;
            totalTokens: z.ZodOptional<z.ZodNumber>;
            cacheReadTokens: z.ZodOptional<z.ZodNumber>;
            cacheWriteTokens: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strip>>;
        charged: z.ZodNullable<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
            totals: z.ZodObject<{
                input: z.ZodNumber;
                output: z.ZodNumber;
                unknownOutput: z.ZodNumber;
                total: z.ZodNumber;
                cacheRead: z.ZodNumber;
                requests: z.ZodNumber;
                unknownUsage: z.ZodNumber;
                unknownCache: z.ZodNumber;
                knownCacheInput: z.ZodNumber;
                knownCacheRead: z.ZodNumber;
            }, z.core.$strip>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    generation: z.ZodObject<{
        route: z.ZodNullable<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        step: z.ZodNullable<z.ZodObject<{
            turn: z.ZodNumber;
            step: z.ZodNumber;
            started: z.ZodBoolean;
            first: z.ZodNullable<z.ZodNumber>;
            closed: z.ZodBoolean;
            routes: z.ZodArray<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
            }, z.core.$strip>>;
            unknown: z.ZodBoolean;
        }, z.core.$strip>>;
        models: z.ZodArray<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
            outputTokens: z.ZodNumber;
            durationMs: z.ZodNumber;
            samples: z.ZodNumber;
            reasons: z.ZodArray<z.ZodEnum<{
                first: "first";
                output: "output";
                route: "route";
                boundary: "boundary";
            }>>;
        }, z.core.$strip>>;
        reasons: z.ZodArray<z.ZodEnum<{
            first: "first";
            output: "output";
            route: "route";
            boundary: "boundary";
        }>>;
    }, z.core.$strip>;
    timing: z.ZodObject<{
        llm: z.ZodObject<{
            ms: z.ZodNumber;
            count: z.ZodNumber;
            missing: z.ZodBoolean;
        }, z.core.$strip>;
        tools: z.ZodObject<{
            ms: z.ZodNumber;
            count: z.ZodNumber;
            missing: z.ZodBoolean;
        }, z.core.$strip>;
        elapsedMissing: z.ZodBoolean;
        unattributedLlmMs: z.ZodNumber;
        unattributedToolMs: z.ZodNumber;
        llmDistributionIncomplete: z.ZodBoolean;
        toolDistributionIncomplete: z.ZodBoolean;
        models: z.ZodArray<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
            llm: z.ZodObject<{
                ms: z.ZodNumber;
                count: z.ZodNumber;
                missing: z.ZodBoolean;
            }, z.core.$strip>;
            tools: z.ZodObject<{
                ms: z.ZodNumber;
                count: z.ZodNumber;
                missing: z.ZodBoolean;
            }, z.core.$strip>;
            llmDistributionIncomplete: z.ZodBoolean;
        }, z.core.$strip>>;
        step: z.ZodNullable<z.ZodObject<{
            turn: z.ZodNumber;
            step: z.ZodNumber;
            start: z.ZodNumber;
            closed: z.ZodBoolean;
            routes: z.ZodArray<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
            }, z.core.$strip>>;
            unknown: z.ZodBoolean;
        }, z.core.$strip>>;
        calls: z.ZodArray<z.ZodObject<{
            turn: z.ZodNumber;
            step: z.ZodNumber;
            id: z.ZodString;
            start: z.ZodNullable<z.ZodNumber>;
            route: z.ZodNullable<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
            }, z.core.$strip>>;
            closed: z.ZodBoolean;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    tracked: z.ZodBoolean;
    totals: z.ZodObject<{
        input: z.ZodNumber;
        output: z.ZodNumber;
        unknownOutput: z.ZodNumber;
        total: z.ZodNumber;
        cacheRead: z.ZodNumber;
        requests: z.ZodNumber;
        unknownUsage: z.ZodNumber;
        unknownCache: z.ZodNumber;
        knownCacheInput: z.ZodNumber;
        knownCacheRead: z.ZodNumber;
    }, z.core.$strip>;
    models: z.ZodArray<z.ZodObject<{
        provider: z.ZodString;
        model: z.ZodString;
        totals: z.ZodObject<{
            input: z.ZodNumber;
            output: z.ZodNumber;
            unknownOutput: z.ZodNumber;
            total: z.ZodNumber;
            cacheRead: z.ZodNumber;
            requests: z.ZodNumber;
            unknownUsage: z.ZodNumber;
            unknownCache: z.ZodNumber;
            knownCacheInput: z.ZodNumber;
            knownCacheRead: z.ZodNumber;
        }, z.core.$strip>;
    }, z.core.$strip>>;
    intervals: z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
    openSince: z.ZodNullable<z.ZodNumber>;
    children: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        local: z.ZodBoolean;
        provider: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const costSchema: z.ZodObject<{
    boundary: z.ZodNumber;
    route: z.ZodNullable<z.ZodObject<{
        provider: z.ZodString;
        model: z.ZodString;
    }, z.core.$strip>>;
    attempt: z.ZodNullable<z.ZodObject<{
        start: z.ZodNullable<z.ZodNumber>;
        finished: z.ZodBoolean;
        route: z.ZodNullable<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        sample: z.ZodNullable<z.ZodObject<{
            inputTokens: z.ZodNumber;
            outputTokens: z.ZodNumber;
            totalTokens: z.ZodOptional<z.ZodNumber>;
            cacheReadTokens: z.ZodOptional<z.ZodNumber>;
            cacheWriteTokens: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strip>>;
        charged: z.ZodNullable<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
            totals: z.ZodObject<{
                input: z.ZodNumber;
                output: z.ZodNumber;
                unknownOutput: z.ZodNumber;
                total: z.ZodNumber;
                cacheRead: z.ZodNumber;
                requests: z.ZodNumber;
                unknownUsage: z.ZodNumber;
                unknownCache: z.ZodNumber;
                knownCacheInput: z.ZodNumber;
                knownCacheRead: z.ZodNumber;
            }, z.core.$strip>;
            period: z.ZodEnum<{
                unavailable: "unavailable";
                peak: "peak";
                "off-peak": "off-peak";
            }>;
            cost: z.ZodObject<{
                unknownPrice: z.ZodNumber;
                priced: z.ZodNumber;
                local: z.ZodNumber;
                uncachedCost: z.ZodNumber;
                cacheCost: z.ZodNumber;
                outputCost: z.ZodNumber;
            }, z.core.$strip>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    buckets: z.ZodArray<z.ZodObject<{
        provider: z.ZodString;
        model: z.ZodString;
        totals: z.ZodObject<{
            input: z.ZodNumber;
            output: z.ZodNumber;
            unknownOutput: z.ZodNumber;
            total: z.ZodNumber;
            cacheRead: z.ZodNumber;
            requests: z.ZodNumber;
            unknownUsage: z.ZodNumber;
            unknownCache: z.ZodNumber;
            knownCacheInput: z.ZodNumber;
            knownCacheRead: z.ZodNumber;
        }, z.core.$strip>;
        period: z.ZodEnum<{
            unavailable: "unavailable";
            peak: "peak";
            "off-peak": "off-peak";
        }>;
        cost: z.ZodObject<{
            unknownPrice: z.ZodNumber;
            priced: z.ZodNumber;
            local: z.ZodNumber;
            uncachedCost: z.ZodNumber;
            cacheCost: z.ZodNumber;
            outputCost: z.ZodNumber;
        }, z.core.$strip>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type AccountingState = z.infer<typeof accountingSchema>;
export type CostState = z.infer<typeof costSchema>;
declare module '@deepseek-ai/dsh-session-projection/types' {
    interface SessionProjectionMap {
        aicraftAccounting: AccountingState;
        aicraftCost: CostState;
    }
    interface SessionProjectionStateMap {
        aicraftAccounting: AccountingState;
        aicraftCost: CostState;
    }
}
declare module '@deepseek-ai/dsh-session/types' {
    interface SessionEventMap {
        'aicraft/accounting': {
            version: 1;
        };
        'aicraft/delegation': {
            id: string;
            local: boolean;
            provider: string;
        };
    }
}
export declare const record: (value: unknown) => Record<string, unknown>;
/** Fold price only while DSH owns an active registration for this unit.*/
export declare const costProjection: {
    key: "aicraftCost";
    stateVersion: number;
    stateSchema: z.ZodObject<{
        boundary: z.ZodNumber;
        route: z.ZodNullable<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        attempt: z.ZodNullable<z.ZodObject<{
            start: z.ZodNullable<z.ZodNumber>;
            finished: z.ZodBoolean;
            route: z.ZodNullable<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
            }, z.core.$strip>>;
            sample: z.ZodNullable<z.ZodObject<{
                inputTokens: z.ZodNumber;
                outputTokens: z.ZodNumber;
                totalTokens: z.ZodOptional<z.ZodNumber>;
                cacheReadTokens: z.ZodOptional<z.ZodNumber>;
                cacheWriteTokens: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strip>>;
            charged: z.ZodNullable<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
                totals: z.ZodObject<{
                    input: z.ZodNumber;
                    output: z.ZodNumber;
                    unknownOutput: z.ZodNumber;
                    total: z.ZodNumber;
                    cacheRead: z.ZodNumber;
                    requests: z.ZodNumber;
                    unknownUsage: z.ZodNumber;
                    unknownCache: z.ZodNumber;
                    knownCacheInput: z.ZodNumber;
                    knownCacheRead: z.ZodNumber;
                }, z.core.$strip>;
                period: z.ZodEnum<{
                    unavailable: "unavailable";
                    peak: "peak";
                    "off-peak": "off-peak";
                }>;
                cost: z.ZodObject<{
                    unknownPrice: z.ZodNumber;
                    priced: z.ZodNumber;
                    local: z.ZodNumber;
                    uncachedCost: z.ZodNumber;
                    cacheCost: z.ZodNumber;
                    outputCost: z.ZodNumber;
                }, z.core.$strip>;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        buckets: z.ZodArray<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
            totals: z.ZodObject<{
                input: z.ZodNumber;
                output: z.ZodNumber;
                unknownOutput: z.ZodNumber;
                total: z.ZodNumber;
                cacheRead: z.ZodNumber;
                requests: z.ZodNumber;
                unknownUsage: z.ZodNumber;
                unknownCache: z.ZodNumber;
                knownCacheInput: z.ZodNumber;
                knownCacheRead: z.ZodNumber;
            }, z.core.$strip>;
            period: z.ZodEnum<{
                unavailable: "unavailable";
                peak: "peak";
                "off-peak": "off-peak";
            }>;
            cost: z.ZodObject<{
                unknownPrice: z.ZodNumber;
                priced: z.ZodNumber;
                local: z.ZodNumber;
                uncachedCost: z.ZodNumber;
                cacheCost: z.ZodNumber;
                outputCost: z.ZodNumber;
            }, z.core.$strip>;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    init: (_header: unknown, boundary: number) => CostState;
    apply: (state: CostState, event: SessionEvent) => CostState;
    wire: {
        viewSchema: z.ZodObject<{
            boundary: z.ZodNumber;
            route: z.ZodNullable<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
            }, z.core.$strip>>;
            attempt: z.ZodNullable<z.ZodObject<{
                start: z.ZodNullable<z.ZodNumber>;
                finished: z.ZodBoolean;
                route: z.ZodNullable<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                }, z.core.$strip>>;
                sample: z.ZodNullable<z.ZodObject<{
                    inputTokens: z.ZodNumber;
                    outputTokens: z.ZodNumber;
                    totalTokens: z.ZodOptional<z.ZodNumber>;
                    cacheReadTokens: z.ZodOptional<z.ZodNumber>;
                    cacheWriteTokens: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strip>>;
                charged: z.ZodNullable<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                    totals: z.ZodObject<{
                        input: z.ZodNumber;
                        output: z.ZodNumber;
                        unknownOutput: z.ZodNumber;
                        total: z.ZodNumber;
                        cacheRead: z.ZodNumber;
                        requests: z.ZodNumber;
                        unknownUsage: z.ZodNumber;
                        unknownCache: z.ZodNumber;
                        knownCacheInput: z.ZodNumber;
                        knownCacheRead: z.ZodNumber;
                    }, z.core.$strip>;
                    period: z.ZodEnum<{
                        unavailable: "unavailable";
                        peak: "peak";
                        "off-peak": "off-peak";
                    }>;
                    cost: z.ZodObject<{
                        unknownPrice: z.ZodNumber;
                        priced: z.ZodNumber;
                        local: z.ZodNumber;
                        uncachedCost: z.ZodNumber;
                        cacheCost: z.ZodNumber;
                        outputCost: z.ZodNumber;
                    }, z.core.$strip>;
                }, z.core.$strip>>;
            }, z.core.$strip>>;
            buckets: z.ZodArray<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
                totals: z.ZodObject<{
                    input: z.ZodNumber;
                    output: z.ZodNumber;
                    unknownOutput: z.ZodNumber;
                    total: z.ZodNumber;
                    cacheRead: z.ZodNumber;
                    requests: z.ZodNumber;
                    unknownUsage: z.ZodNumber;
                    unknownCache: z.ZodNumber;
                    knownCacheInput: z.ZodNumber;
                    knownCacheRead: z.ZodNumber;
                }, z.core.$strip>;
                period: z.ZodEnum<{
                    unavailable: "unavailable";
                    peak: "peak";
                    "off-peak": "off-peak";
                }>;
                cost: z.ZodObject<{
                    unknownPrice: z.ZodNumber;
                    priced: z.ZodNumber;
                    local: z.ZodNumber;
                    uncachedCost: z.ZodNumber;
                    cacheCost: z.ZodNumber;
                    outputCost: z.ZodNumber;
                }, z.core.$strip>;
            }, z.core.$strip>>;
        }, z.core.$strip>;
        view: (state: CostState) => {
            boundary: number;
            route: {
                provider: string;
                model: string;
            } | null;
            attempt: {
                start: number | null;
                finished: boolean;
                route: {
                    provider: string;
                    model: string;
                } | null;
                sample: {
                    inputTokens: number;
                    outputTokens: number;
                    totalTokens?: number | undefined;
                    cacheReadTokens?: number | undefined;
                    cacheWriteTokens?: number | undefined;
                } | null;
                charged: {
                    provider: string;
                    model: string;
                    totals: {
                        input: number;
                        output: number;
                        unknownOutput: number;
                        total: number;
                        cacheRead: number;
                        requests: number;
                        unknownUsage: number;
                        unknownCache: number;
                        knownCacheInput: number;
                        knownCacheRead: number;
                    };
                    period: "unavailable" | "peak" | "off-peak";
                    cost: {
                        unknownPrice: number;
                        priced: number;
                        local: number;
                        uncachedCost: number;
                        cacheCost: number;
                        outputCost: number;
                    };
                } | null;
            } | null;
            buckets: {
                provider: string;
                model: string;
                totals: {
                    input: number;
                    output: number;
                    unknownOutput: number;
                    total: number;
                    cacheRead: number;
                    requests: number;
                    unknownUsage: number;
                    unknownCache: number;
                    knownCacheInput: number;
                    knownCacheRead: number;
                };
                period: "unavailable" | "peak" | "off-peak";
                cost: {
                    unknownPrice: number;
                    priced: number;
                    local: number;
                    uncachedCost: number;
                    cacheCost: number;
                    outputCost: number;
                };
            }[];
        };
    };
};
/** Fold base usage and owned intervals. Inherited events establish routing only.*/
export declare const accountingProjection: {
    key: "aicraftAccounting";
    stateVersion: number;
    stateSchema: z.ZodObject<{
        boundary: z.ZodNumber;
        route: z.ZodNullable<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        attempt: z.ZodNullable<z.ZodObject<{
            start: z.ZodNullable<z.ZodNumber>;
            finished: z.ZodBoolean;
            route: z.ZodNullable<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
            }, z.core.$strip>>;
            sample: z.ZodNullable<z.ZodObject<{
                inputTokens: z.ZodNumber;
                outputTokens: z.ZodNumber;
                totalTokens: z.ZodOptional<z.ZodNumber>;
                cacheReadTokens: z.ZodOptional<z.ZodNumber>;
                cacheWriteTokens: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strip>>;
            charged: z.ZodNullable<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
                totals: z.ZodObject<{
                    input: z.ZodNumber;
                    output: z.ZodNumber;
                    unknownOutput: z.ZodNumber;
                    total: z.ZodNumber;
                    cacheRead: z.ZodNumber;
                    requests: z.ZodNumber;
                    unknownUsage: z.ZodNumber;
                    unknownCache: z.ZodNumber;
                    knownCacheInput: z.ZodNumber;
                    knownCacheRead: z.ZodNumber;
                }, z.core.$strip>;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        generation: z.ZodObject<{
            route: z.ZodNullable<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
            }, z.core.$strip>>;
            step: z.ZodNullable<z.ZodObject<{
                turn: z.ZodNumber;
                step: z.ZodNumber;
                started: z.ZodBoolean;
                first: z.ZodNullable<z.ZodNumber>;
                closed: z.ZodBoolean;
                routes: z.ZodArray<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                }, z.core.$strip>>;
                unknown: z.ZodBoolean;
            }, z.core.$strip>>;
            models: z.ZodArray<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
                outputTokens: z.ZodNumber;
                durationMs: z.ZodNumber;
                samples: z.ZodNumber;
                reasons: z.ZodArray<z.ZodEnum<{
                    first: "first";
                    output: "output";
                    route: "route";
                    boundary: "boundary";
                }>>;
            }, z.core.$strip>>;
            reasons: z.ZodArray<z.ZodEnum<{
                first: "first";
                output: "output";
                route: "route";
                boundary: "boundary";
            }>>;
        }, z.core.$strip>;
        timing: z.ZodObject<{
            llm: z.ZodObject<{
                ms: z.ZodNumber;
                count: z.ZodNumber;
                missing: z.ZodBoolean;
            }, z.core.$strip>;
            tools: z.ZodObject<{
                ms: z.ZodNumber;
                count: z.ZodNumber;
                missing: z.ZodBoolean;
            }, z.core.$strip>;
            elapsedMissing: z.ZodBoolean;
            unattributedLlmMs: z.ZodNumber;
            unattributedToolMs: z.ZodNumber;
            llmDistributionIncomplete: z.ZodBoolean;
            toolDistributionIncomplete: z.ZodBoolean;
            models: z.ZodArray<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
                llm: z.ZodObject<{
                    ms: z.ZodNumber;
                    count: z.ZodNumber;
                    missing: z.ZodBoolean;
                }, z.core.$strip>;
                tools: z.ZodObject<{
                    ms: z.ZodNumber;
                    count: z.ZodNumber;
                    missing: z.ZodBoolean;
                }, z.core.$strip>;
                llmDistributionIncomplete: z.ZodBoolean;
            }, z.core.$strip>>;
            step: z.ZodNullable<z.ZodObject<{
                turn: z.ZodNumber;
                step: z.ZodNumber;
                start: z.ZodNumber;
                closed: z.ZodBoolean;
                routes: z.ZodArray<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                }, z.core.$strip>>;
                unknown: z.ZodBoolean;
            }, z.core.$strip>>;
            calls: z.ZodArray<z.ZodObject<{
                turn: z.ZodNumber;
                step: z.ZodNumber;
                id: z.ZodString;
                start: z.ZodNullable<z.ZodNumber>;
                route: z.ZodNullable<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                }, z.core.$strip>>;
                closed: z.ZodBoolean;
            }, z.core.$strip>>;
        }, z.core.$strip>;
        tracked: z.ZodBoolean;
        totals: z.ZodObject<{
            input: z.ZodNumber;
            output: z.ZodNumber;
            unknownOutput: z.ZodNumber;
            total: z.ZodNumber;
            cacheRead: z.ZodNumber;
            requests: z.ZodNumber;
            unknownUsage: z.ZodNumber;
            unknownCache: z.ZodNumber;
            knownCacheInput: z.ZodNumber;
            knownCacheRead: z.ZodNumber;
        }, z.core.$strip>;
        models: z.ZodArray<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
            totals: z.ZodObject<{
                input: z.ZodNumber;
                output: z.ZodNumber;
                unknownOutput: z.ZodNumber;
                total: z.ZodNumber;
                cacheRead: z.ZodNumber;
                requests: z.ZodNumber;
                unknownUsage: z.ZodNumber;
                unknownCache: z.ZodNumber;
                knownCacheInput: z.ZodNumber;
                knownCacheRead: z.ZodNumber;
            }, z.core.$strip>;
        }, z.core.$strip>>;
        intervals: z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
        openSince: z.ZodNullable<z.ZodNumber>;
        children: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            local: z.ZodBoolean;
            provider: z.ZodString;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    init: (_header: unknown, boundary: number) => AccountingState;
    apply: (state: AccountingState, event: SessionEvent) => AccountingState;
    wire: {
        viewSchema: z.ZodObject<{
            boundary: z.ZodNumber;
            route: z.ZodNullable<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
            }, z.core.$strip>>;
            attempt: z.ZodNullable<z.ZodObject<{
                start: z.ZodNullable<z.ZodNumber>;
                finished: z.ZodBoolean;
                route: z.ZodNullable<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                }, z.core.$strip>>;
                sample: z.ZodNullable<z.ZodObject<{
                    inputTokens: z.ZodNumber;
                    outputTokens: z.ZodNumber;
                    totalTokens: z.ZodOptional<z.ZodNumber>;
                    cacheReadTokens: z.ZodOptional<z.ZodNumber>;
                    cacheWriteTokens: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strip>>;
                charged: z.ZodNullable<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                    totals: z.ZodObject<{
                        input: z.ZodNumber;
                        output: z.ZodNumber;
                        unknownOutput: z.ZodNumber;
                        total: z.ZodNumber;
                        cacheRead: z.ZodNumber;
                        requests: z.ZodNumber;
                        unknownUsage: z.ZodNumber;
                        unknownCache: z.ZodNumber;
                        knownCacheInput: z.ZodNumber;
                        knownCacheRead: z.ZodNumber;
                    }, z.core.$strip>;
                }, z.core.$strip>>;
            }, z.core.$strip>>;
            generation: z.ZodObject<{
                route: z.ZodNullable<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                }, z.core.$strip>>;
                step: z.ZodNullable<z.ZodObject<{
                    turn: z.ZodNumber;
                    step: z.ZodNumber;
                    started: z.ZodBoolean;
                    first: z.ZodNullable<z.ZodNumber>;
                    closed: z.ZodBoolean;
                    routes: z.ZodArray<z.ZodObject<{
                        provider: z.ZodString;
                        model: z.ZodString;
                    }, z.core.$strip>>;
                    unknown: z.ZodBoolean;
                }, z.core.$strip>>;
                models: z.ZodArray<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                    outputTokens: z.ZodNumber;
                    durationMs: z.ZodNumber;
                    samples: z.ZodNumber;
                    reasons: z.ZodArray<z.ZodEnum<{
                        first: "first";
                        output: "output";
                        route: "route";
                        boundary: "boundary";
                    }>>;
                }, z.core.$strip>>;
                reasons: z.ZodArray<z.ZodEnum<{
                    first: "first";
                    output: "output";
                    route: "route";
                    boundary: "boundary";
                }>>;
            }, z.core.$strip>;
            timing: z.ZodObject<{
                llm: z.ZodObject<{
                    ms: z.ZodNumber;
                    count: z.ZodNumber;
                    missing: z.ZodBoolean;
                }, z.core.$strip>;
                tools: z.ZodObject<{
                    ms: z.ZodNumber;
                    count: z.ZodNumber;
                    missing: z.ZodBoolean;
                }, z.core.$strip>;
                elapsedMissing: z.ZodBoolean;
                unattributedLlmMs: z.ZodNumber;
                unattributedToolMs: z.ZodNumber;
                llmDistributionIncomplete: z.ZodBoolean;
                toolDistributionIncomplete: z.ZodBoolean;
                models: z.ZodArray<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                    llm: z.ZodObject<{
                        ms: z.ZodNumber;
                        count: z.ZodNumber;
                        missing: z.ZodBoolean;
                    }, z.core.$strip>;
                    tools: z.ZodObject<{
                        ms: z.ZodNumber;
                        count: z.ZodNumber;
                        missing: z.ZodBoolean;
                    }, z.core.$strip>;
                    llmDistributionIncomplete: z.ZodBoolean;
                }, z.core.$strip>>;
                step: z.ZodNullable<z.ZodObject<{
                    turn: z.ZodNumber;
                    step: z.ZodNumber;
                    start: z.ZodNumber;
                    closed: z.ZodBoolean;
                    routes: z.ZodArray<z.ZodObject<{
                        provider: z.ZodString;
                        model: z.ZodString;
                    }, z.core.$strip>>;
                    unknown: z.ZodBoolean;
                }, z.core.$strip>>;
                calls: z.ZodArray<z.ZodObject<{
                    turn: z.ZodNumber;
                    step: z.ZodNumber;
                    id: z.ZodString;
                    start: z.ZodNullable<z.ZodNumber>;
                    route: z.ZodNullable<z.ZodObject<{
                        provider: z.ZodString;
                        model: z.ZodString;
                    }, z.core.$strip>>;
                    closed: z.ZodBoolean;
                }, z.core.$strip>>;
            }, z.core.$strip>;
            tracked: z.ZodBoolean;
            totals: z.ZodObject<{
                input: z.ZodNumber;
                output: z.ZodNumber;
                unknownOutput: z.ZodNumber;
                total: z.ZodNumber;
                cacheRead: z.ZodNumber;
                requests: z.ZodNumber;
                unknownUsage: z.ZodNumber;
                unknownCache: z.ZodNumber;
                knownCacheInput: z.ZodNumber;
                knownCacheRead: z.ZodNumber;
            }, z.core.$strip>;
            models: z.ZodArray<z.ZodObject<{
                provider: z.ZodString;
                model: z.ZodString;
                totals: z.ZodObject<{
                    input: z.ZodNumber;
                    output: z.ZodNumber;
                    unknownOutput: z.ZodNumber;
                    total: z.ZodNumber;
                    cacheRead: z.ZodNumber;
                    requests: z.ZodNumber;
                    unknownUsage: z.ZodNumber;
                    unknownCache: z.ZodNumber;
                    knownCacheInput: z.ZodNumber;
                    knownCacheRead: z.ZodNumber;
                }, z.core.$strip>;
            }, z.core.$strip>>;
            intervals: z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
            openSince: z.ZodNullable<z.ZodNumber>;
            children: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                local: z.ZodBoolean;
                provider: z.ZodString;
            }, z.core.$strip>>;
        }, z.core.$strip>;
        view: (state: AccountingState) => {
            boundary: number;
            route: {
                provider: string;
                model: string;
            } | null;
            attempt: {
                start: number | null;
                finished: boolean;
                route: {
                    provider: string;
                    model: string;
                } | null;
                sample: {
                    inputTokens: number;
                    outputTokens: number;
                    totalTokens?: number | undefined;
                    cacheReadTokens?: number | undefined;
                    cacheWriteTokens?: number | undefined;
                } | null;
                charged: {
                    provider: string;
                    model: string;
                    totals: {
                        input: number;
                        output: number;
                        unknownOutput: number;
                        total: number;
                        cacheRead: number;
                        requests: number;
                        unknownUsage: number;
                        unknownCache: number;
                        knownCacheInput: number;
                        knownCacheRead: number;
                    };
                } | null;
            } | null;
            generation: {
                route: {
                    provider: string;
                    model: string;
                } | null;
                step: {
                    turn: number;
                    step: number;
                    started: boolean;
                    first: number | null;
                    closed: boolean;
                    routes: {
                        provider: string;
                        model: string;
                    }[];
                    unknown: boolean;
                } | null;
                models: {
                    provider: string;
                    model: string;
                    outputTokens: number;
                    durationMs: number;
                    samples: number;
                    reasons: ("first" | "output" | "route" | "boundary")[];
                }[];
                reasons: ("first" | "output" | "route" | "boundary")[];
            };
            timing: {
                llm: {
                    ms: number;
                    count: number;
                    missing: boolean;
                };
                tools: {
                    ms: number;
                    count: number;
                    missing: boolean;
                };
                elapsedMissing: boolean;
                unattributedLlmMs: number;
                unattributedToolMs: number;
                llmDistributionIncomplete: boolean;
                toolDistributionIncomplete: boolean;
                models: {
                    provider: string;
                    model: string;
                    llm: {
                        ms: number;
                        count: number;
                        missing: boolean;
                    };
                    tools: {
                        ms: number;
                        count: number;
                        missing: boolean;
                    };
                    llmDistributionIncomplete: boolean;
                }[];
                step: {
                    turn: number;
                    step: number;
                    start: number;
                    closed: boolean;
                    routes: {
                        provider: string;
                        model: string;
                    }[];
                    unknown: boolean;
                } | null;
                calls: {
                    turn: number;
                    step: number;
                    id: string;
                    start: number | null;
                    route: {
                        provider: string;
                        model: string;
                    } | null;
                    closed: boolean;
                }[];
            };
            tracked: boolean;
            totals: {
                input: number;
                output: number;
                unknownOutput: number;
                total: number;
                cacheRead: number;
                requests: number;
                unknownUsage: number;
                unknownCache: number;
                knownCacheInput: number;
                knownCacheRead: number;
            };
            models: {
                provider: string;
                model: string;
                totals: {
                    input: number;
                    output: number;
                    unknownOutput: number;
                    total: number;
                    cacheRead: number;
                    requests: number;
                    unknownUsage: number;
                    unknownCache: number;
                    knownCacheInput: number;
                    knownCacheRead: number;
                };
            }[];
            intervals: [number, number][];
            openSince: number | null;
            children: {
                id: string;
                local: boolean;
                provider: string;
            }[];
        };
    };
};
/** Union root activity intervals; concurrent executor chats must not double elapsed task time. */
export declare function intervalUnion(intervals: readonly (readonly [number, number])[]): number;
