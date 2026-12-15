import type { PanelFace } from './panel.tsx';
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { SessionActivity, TaskView } from 'dsh-aicraft/types';
import { type ReactNode } from 'react';
/** Render a collapsible task journal with retained capacity and native conversation actions.
 */
export declare function RunHistory({ readOnly, hidden, task, workspaceId, sessionActivity, archivedSessionIds, t, openExecutor, stopGenerating, archiveChat, observeRun }: {
    readOnly: boolean;
    hidden: boolean;
    task: TaskView;
    workspaceId: string;
    sessionActivity: Record<string, SessionActivity & {
        completed: string;
    }>;
    archivedSessionIds: readonly SessionId[];
    stopGenerating(sessionId: string): Promise<void>;
    archiveChat(sessionId: string): Promise<void>;
    t: PropsLocale<'aicraft'>['t'];
    openExecutor(sessionId: string): void;
    observeRun: PanelFace['observeRun'];
}): ReactNode;
