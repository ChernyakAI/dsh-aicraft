import { type Translator } from './messages.ts';
import { type UiMessage } from '../ui-message.ts';
import { type StatisticsFacts, type StatisticsPorts } from './logic/statistics-model.ts';
export interface StatisticsProps {
    t: Translator;
    workspaceId: string;
    taskId: string;
    facts: StatisticsFacts;
    load: StatisticsPorts['statistics'];
    steps: readonly {
        id: string;
        title: string;
    }[];
    archivedSessionIds: readonly string[];
    title?: string;
    preparationIssue?: UiMessage;
}
/**
 * Metrics have their own asynchronous lifecycle; they never block project, table or chat rendering.
 */
export declare function ExecutionStatistics({ t, workspaceId, taskId, facts, load, title, steps, archivedSessionIds, preparationIssue }: StatisticsProps): import("react").JSX.Element;
