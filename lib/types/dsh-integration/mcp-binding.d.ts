/**
 * FILE: plugin/src/dsh-integration/mcp-binding.ts
 * DESCRIPTION: Bind the current DSH context and forward native agent events to its MCP group
 */
import type { Context } from '@deepseek-ai/cordis';
import { McpInstance } from '../mcp-access/instance.ts';
/** Route DSH events and invalidate consumers on source changes.*/
export declare class McpBinding {
    current?: McpInstance;
    private readonly observers;
    /** Subscribe before enumerating native instances on each binding.*/
    install(ctx: Context): void;
    /** Await the replacement as well if a native creation straddles reconfiguration.*/
    private forward;
    /** Replace the group even if its native context is reused.*/
    bind(owner: Context): McpInstance;
    /** Clear identity synchronously before waiting for native cleanup.*/
    unbind(instance: McpInstance): Promise<void>;
    private notify;
    /** Invalidate material discovery on source and settings changes.*/
    observe(notify: () => void): () => void;
    /** Follow the active source across asynchronous startup.*/
    wait(): Promise<void>;
}
