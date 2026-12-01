/**
 * FILE: plugin/src/execution-accounting/aggregate.ts
 * DESCRIPTION: Aggregate unique compact session contributions into task and chat views
 */
import type { UiMessage } from '../ui-message.ts';
import type { StatisticsAggregate } from './types.ts';
import type { AccountingState, CostState } from './accounting.ts';
export interface SessionContribution {
    state: AccountingState | null;
    cost?: CostState;
    live: boolean;
    children: string[];
    reasons: UiMessage[];
}
/** Combine known session values and mark gaps in the monetary data independently.*/
export declare function aggregateStatistics(ids: Set<string>, roots: Set<string>, values: Map<string, SessionContribution>, now: number, costMode?: StatisticsAggregate['costState']): StatisticsAggregate;
