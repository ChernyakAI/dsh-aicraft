/**
 * FILE: plugin/src/mcp-access/edt-mcp-group.ts
 * DESCRIPTION: Own the EDT-MCP manager scope and publish its connection-owned capabilities
 */
import { type Context } from '@deepseek-ai/cordis';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import type { McpManager } from './mcp-profile.ts';
type PromptSection = Parameters<Context['systemPrompt']['section']>[0];
interface ResourceProvider {
    request(...args: unknown[]): Promise<unknown>;
}
/** Relay registrations only while their owning native client instance is alive.*/
declare class Captures<T> {
    readonly values: Map<string, T>;
    /** Tie one captured registration to its actual Cordis caller's lifetime.*/
    register(ctx: Context, name: string, value: T, refresh: () => void): () => void;
}
/** Create one native manager in a scope no chat inherits.*/
export declare function mountEdtMcpGroup(ctx: Context, access: EdtMcpAccess, host: NodeJS.Require): Promise<{
    manager: McpManager;
    ambient: McpManager;
    /** Withdraw chat publications before disposing the isolated manager.*/
    dispose(): Promise<void>;
}>;
/** Project active native registrations into the supported agents' own scopes.*/
export declare class EdtMcpAccess {
    private group?;
    private readonly views;
    private servers;
    private scheduled;
    /** Observe the native registrations backing every publication.*/
    connect(ctx: Context, key: object, ambient: McpManager, resources: Captures<ResourceProvider>, prompts: Captures<PromptSection>, toolOwners: WeakMap<ToolDefinition, string>): () => void;
    /** Follow the lifetime of one native Standard Mode or EDT-MCP agent.*/
    attach(ctx: Context): () => void;
    /** Revoke synchronously so a closed publication cannot admit a later call.*/
    setServers(servers: Iterable<string>): void;
    /** Clear all publications if the native registries cannot apply the current selection.*/
    private refreshViews;
    /** Coalesce native tool churn without allowing stale definitions to execute.*/
    schedule(): void;
    /** Remove obsolete publications by their original source while retaining live siblings.*/
    private withdraw;
    /** Report scoped tools shadowed by another registration without inferring the owner from its name.
     */
    toolConflicts(): string[] | undefined;
    /** Keep one source across profile changes so DSH can supersede saved instructions even after restart.
     * Native MCP text already includes the server heading.
     */
    private instructions;
    /** Give a configured profile server precedence across all group capabilities.*/
    private visibleServers;
    /** Bind the current capability identity and withdraw stale or colliding ones.*/
    private refresh;
}
export {};
