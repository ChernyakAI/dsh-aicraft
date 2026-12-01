/**
 * FILE: plugin/src/execution-accounting/totals.ts
 * DESCRIPTION: Combine statistical counters without loading projection schemas
 */

/** Add or subtract counters of the same kind, including incomplete measurements.*/
export function addTotals<T extends { [K in keyof T]: number }>(a: T, b: T, sign = 1): T {
  return Object.fromEntries((Object.keys(a) as Array<keyof T>).map(key => [key, a[key] + sign * b[key]])) as T
}
