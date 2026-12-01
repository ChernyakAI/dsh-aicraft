/**
 * FILE: plugin/src/execution-accounting/totals.ts
 * DESCRIPTION: Combine statistical counters without loading projection schemas
 */
/** Add or subtract counters of the same kind, including incomplete measurements.*/
export declare function addTotals<T extends {
    [K in keyof T]: number;
}>(a: T, b: T, sign?: number): T;
