/**
 * FILE: plugin/src/client/logic/statistics-model.ts
 * DESCRIPTION: Own task statistics reads and monetary result admission
 */
import type { ExecutionStatistics, RunView, SessionActivity } from 'dsh-aicraft/types';
import { type Notice } from '../notice.ts';
/** Read statistics for one original task address.*/
export interface StatisticsPorts {
    statistics(workspaceId: string, taskId: string, sessionId: string | null, signal: AbortSignal, includeCost: boolean): Promise<ExecutionStatistics>;
}
export interface StatisticsFacts {
    visible: boolean;
    statisticsVisible: boolean;
    watchReady: boolean;
    preparation: string | null | false;
    runs: readonly RunView[];
    sessionActivity: Readonly<Record<string, SessionActivity & {
        completed: string;
    }>>;
    includeCost: boolean;
    costEpoch: number;
}
interface StatisticsSnapshot {
    readonly data: ExecutionStatistics | null;
    readonly error: Readonly<Notice> | null;
    readonly showCost: boolean;
}
/** Read only while the statistics block is visible with established project observation.
 */
export declare class StatisticsModel {
    private snapshot;
    private readonly listeners;
    private controller;
    private facts;
    private acceptedEpoch;
    private disposed;
    private readonly workspaceId;
    private readonly taskId;
    private readonly ports;
    /** Bind the model to its original address and port.*/
    constructor(workspaceId: string, taskId: string, ports: StatisticsPorts);
    /** Return the current immutable result.*/
    getSnapshot: () => StatisticsSnapshot;
    /** Observe the current task's statistics.*/
    subscribe: (listener: () => void) => (() => void);
    /** Reconcile actual activity and completed work, independent of render and translation.
     */
    update(facts: StatisticsFacts): void;
    /** Only the uncancelled read can replace data or publish a diagnostic.*/
    private read;
    /** Admit monetary surfaces only for the current confirmed choice and accepted epoch.*/
    private publish;
    /** Cancel the original task's read when its presentation ends.*/
    dispose(): void;
}
export {};
