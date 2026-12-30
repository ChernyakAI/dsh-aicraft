/**
 * FILE: plugin/src/client/logic/freeze.ts
 * DESCRIPTION: Freeze owned wire data for immutable model snapshots
 */

/** Freeze owned wire data recursively before publishing it.*/
export function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}
