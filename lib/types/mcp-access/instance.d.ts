/**
 * FILE: plugin/src/mcp-access/instance.ts
 * DESCRIPTION: Own one isolated group and the pending and active grants to its agents
 */
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { McpProfile } from './mcp-profile.ts';
/** One lifetime per group even when DSH supplies the same profile again.*/
export declare class McpInstance {
    private readonly access;
    private readonly grants;
    private readonly removed;
    private group?;
    private closed;
    profile?: McpProfile;
    private readonly revoked;
    private readonly opening;
    readonly ready: Promise<void>;
    constructor(ctx: Context, host: NodeJS.Require, changed: () => void);
    /** Keep a late mount private until disposal.*/
    private open;
    /** Reserve before waiting so disposal and duplicate delivery share one grant.*/
    attach(agent: Agent, preset: string | undefined): Promise<void>;
    /** Withdraw the exact native instance.*/
    remove(agent: Agent): void;
    /** Revoke before the first wait, then drain the mount and its own registrations.*/
    dispose(): Promise<void>;
}
