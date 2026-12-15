import { type Context } from '@deepseek-ai/cordis';
import { type AccountingState, type CostState } from './accounting.ts';
export interface StatisticsPacket {
    state: AccountingState;
    cost?: CostState;
    catalog: unknown;
    live: boolean;
}
interface Stamp {
    dataOwner: object;
    owner: object | symbol;
    revision: string | number;
    key: string;
}
export interface CachedPacket {
    stamp: Stamp;
    packet: StatisticsPacket;
}
/**
 * Encode UTF-16 units as the pinned JSONL layout does, including isolated surrogates.
 */
export declare function encodeSessionSegment(value: string): string;
/**
 * The readable project key is lossy; it must never replace header cwd validation.
 */
export declare function sessionProjectKey(cwd: string): string;
/** One-shot source; the controller owns the only LRU and admission queue. */
export declare class SessionSource {
    private readonly ctx;
    constructor(ctx: Context);
    private backend;
    private live;
    /** After each wait, honor cancellation and reject changes to the live session, data owner or storage backend. */
    private check;
    /** Resolve metadata from the provider's own Loader tree and verify the loaded module identity. */
    private compatible;
    /** Prefer live data, then an eligible stored log, otherwise Session Query. Capture the selected source's revision for reuse. */
    private select;
    /**
     * START_METHOD_SessionSource.packet
     * Read detached values synchronously from one data view; a stopped key can still expose a valid prefix.
     */
    private packet;
    /**
     * Prepare a file revision and read selected folds without persistent checkpoints.
     */
    private direct;
    /**
     * Read or validate a compact packet with one shared retry budget for source and physical changes.
     */
    read(cwd: string, value: string, signal: AbortSignal, cached?: CachedPacket, includeCost?: () => boolean): Promise<{
        packet: StatisticsPacket | null;
        stamp?: Stamp;
    }>;
}
export {};
