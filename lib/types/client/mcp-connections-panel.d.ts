/**
 * FILE: plugin/src/client/mcp-connections-panel.tsx
 * DESCRIPTION: Lay out the task footer according to the current profile's MCP mode
 */
import type { McpPanelSnapshot } from 'dsh-aicraft/types';
import { type ReactNode } from 'react';
import type { Translator } from './messages.ts';
/** Keep observing MCP for the lifetime of the task footer and lay out the last confirmed mode.
 */
export declare function TaskFooter({ t, follow, children }: {
    t: Translator;
    follow(signal: AbortSignal): AsyncIterable<McpPanelSnapshot>;
    children: ReactNode;
}): ReactNode;
