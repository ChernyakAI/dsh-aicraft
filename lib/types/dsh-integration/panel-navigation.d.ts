import type { ISidebarRight } from '@deepseek-ai/dsh-client-ui-sidebar-right/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
/**
 * Observe navigation outside tab occurrences and own one cancellable reveal.
 * Visibility reports belong only to the currently mounted main conversation.
 */
export declare function mountPanelNavigation(sidebar: Pick<ISidebarRight, 'mounted' | 'openTab' | 'isFullscreen' | 'toggleExpanded'>): {
    /** Own the command and its synchronous mounted notification, including same-chat opens.
     */
    select(target: SessionId, signal: AbortSignal, open: () => void): Promise<void>;
    /** Explicit opening resumes restoration after a manual hide.*/
    open(): void;
    /** Ignore outgoing containers and distinguish a native open from an arriving visible tab.*/
    visibility(session: SessionId | undefined, visible: boolean, opened?: boolean): void;
    /** An explicit tab close cancels a reveal even before its first render.*/
    close(session: SessionId): void;
    /** Release the connection's observation and deferred work.*/
    dispose(): void;
};
