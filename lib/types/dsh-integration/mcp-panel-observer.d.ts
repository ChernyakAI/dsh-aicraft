/**
 * FILE: plugin/src/dsh-integration/mcp-panel-observer.ts
 * DESCRIPTION: Maintain one MCP observation through sequential native stream openings
 */
import type { ConnectionHandle, ClientRemote } from '@deepseek-ai/dsh-api-remotes/client';
import type { McpPanelSnapshot } from '../mcp-access/mcp-profile-data.ts';
/** Serialize replacement streams across view lifetimes; DSH still owns carrier recovery.
 */
export declare function mcpPanelObserver(connection: Pick<ConnectionHandle, 'generation'>, remote: Pick<ClientRemote, '$stream'>, open: (signal: AbortSignal) => AsyncIterable<McpPanelSnapshot>): (signal: AbortSignal) => AsyncIterable<McpPanelSnapshot>;
