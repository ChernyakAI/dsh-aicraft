/**
 * FILE: plugin/src/execution-accounting/breakdown.ts
 * DESCRIPTION: Compute browser-compatible usage contributions and numerical cost breakdown
 */
import type { StatisticsModel, StatisticsBucket, StatisticsCost, StatisticsTotals } from './types.ts';
/** Sum known monetary components in integer nanodollars.*/
export declare const totalCost: (cost: StatisticsCost) => number;
/** Select official-provider buckets without mixing other providers.*/
export declare const deepSeekBuckets: (buckets: readonly StatisticsBucket[]) => StatisticsBucket[];
/** Sum available official-provider costs for the summary.*/
export declare const deepSeekCost: (buckets: readonly StatisticsBucket[]) => number;
/** Pair period counters and their own monetary components.*/
export declare function tariffCategories(bucket: StatisticsBucket): {
    key: string;
    value: number;
    unknown: number;
    amount: number;
}[];
export interface ChatUsageRow {
    totals: StatisticsTotals;
    bucket?: StatisticsBucket;
    price?: StatisticsCost;
}
/** Keep the usage outside the tariff buckets in a separate row without assigning it a period.
 */
export declare function chatUsageRows(model: StatisticsModel, chatBuckets: readonly StatisticsBucket[], includeCost?: boolean): ChatUsageRow[];
