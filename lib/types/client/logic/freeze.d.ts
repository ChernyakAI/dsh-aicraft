/**
 * FILE: plugin/src/client/logic/freeze.ts
 * DESCRIPTION: Freeze owned wire data for immutable model snapshots
 */
/** Freeze owned wire data recursively before publishing it.*/
export declare function freeze<T>(value: T): T;
