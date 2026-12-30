/**
 * FILE: plugin/src/client/mcp-connections-panel.tsx
 * DESCRIPTION: Lay out the task footer according to the current profile's MCP mode
 */
import { type McpFacts, type McpPorts } from './logic/mcp-panel-model.ts';
import { type ReactNode } from 'react';
import type { Translator } from './messages.ts';
/** Keep the common footer and observe MCP only while its task view is active.
 */
export declare function TaskFooter({ t, follow, visible, taskOpen, taskSelected, children }: {
    t: Translator;
    follow: McpPorts['followMcpPanel'];
    children: ReactNode;
} & McpFacts): ReactNode;
