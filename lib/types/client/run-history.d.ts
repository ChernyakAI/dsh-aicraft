import { type JournalPorts } from './logic/journal-model.ts';
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { SessionActivity, TaskView } from 'dsh-aicraft/types';
import { type ReactNode } from 'react';
/** Render a collapsible task journal with retained capacity and native conversation actions.
 */
export declare function RunHistory({ readOnly, hidden, task, workspaceId, sessionActivity, archivedSessionIds, t, openExecutor, openPreparation, stopGenerating, archiveChat, observeRun }: {
    readOnly: boolean;
    hidden: boolean;
    task: TaskView;
    workspaceId: string;
    sessionActivity: Record<string, SessionActivity & {
        completed: string;
    }>;
    archivedSessionIds: readonly SessionId[];
    t: PropsLocale<'aicraft'>['t'];
} & JournalPorts): ReactNode;
