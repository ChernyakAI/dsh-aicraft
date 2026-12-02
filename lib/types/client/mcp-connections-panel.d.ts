/**
 * FILE: plugin/src/client/mcp-connections-panel.tsx
 * DESCRIPTION: Lay out the task footer according to the current profile's MCP mode
 */
import type { McpPanelSnapshot } from 'dsh-aicraft/types';
import { type ReactNode } from 'react';
import type { Translator } from './messages.ts';
/** Keep the common footer and observe MCP only while its task view is active.
 */
export declare function TaskFooter({ t, follow, active, children }: {
    t: Translator;
    follow(signal: AbortSignal): AsyncIterable<McpPanelSnapshot>;
    active: boolean;
    children: ReactNode;
}): ReactNode;
