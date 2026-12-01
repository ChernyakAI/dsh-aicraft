/**
 * FILE: plugin/src/client/execution-statistics.tsx
 * DESCRIPTION: Display derived execution usage and cost
 */
import { type Translator } from './messages.ts';
import type { ExecutionStatistics as Statistics } from '../types.ts';
export interface StatisticsProps {
    t: Translator;
    workspaceId: string;
    taskId: string;
    active: boolean;
    revision: string;
    includeCost: boolean;
    costEpoch: number;
    load(workspaceId: string, taskId: string, sessionId: string | null, signal: AbortSignal, includeCost: boolean): Promise<Statistics>;
    steps: readonly {
        id: string;
        title: string;
    }[];
    archivedSessionIds: readonly string[];
    title?: string;
}
/**
 * Metrics have their own asynchronous lifecycle; they never block project, table or chat rendering.
 */
export declare function ExecutionStatistics({ t, workspaceId, taskId, active, revision, load, title, steps, archivedSessionIds, includeCost, costEpoch }: StatisticsProps): import("react").JSX.Element;
