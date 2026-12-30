import type { Context } from '@deepseek-ai/cordis';
import type { McpPanelSnapshot, McpProfileAction, McpProfileView, PackagedSkillAvailability } from './mcp-profile-data.ts';
import { OperationRefusal } from '../operation-problem.ts';
import type { EdtMcpAccess } from './edt-mcp-group.ts';
/** Explain unconfirmed permission at either launch check.*/
export declare function unavailableEdtPresetPermission(cause?: unknown): OperationRefusal;
/** Report an unavailable profile owner without losing the original launch diagnostic.*/
export declare function unavailableEdtPresetProfile(): OperationRefusal;
interface DshMcpRow {
    name: string;
    configured: boolean;
    status: {
        state: string;
        reason?: string;
        toolCount?: number;
    };
}
export interface McpManager {
    list(): DshMcpRow[];
    register(name: string, config: {
        transport: 'streamable-http';
        url: string;
        headers?: Record<string, string>;
    }): () => void;
    watch(signal: AbortSignal): AsyncIterable<DshMcpRow[]>;
}
/** Manage only the registrations whose disposers were returned to this instance.*/
export declare class McpProfile {
    private readonly ctx;
    private readonly manager;
    private readonly ambient;
    private readonly access;
    private readonly skillsAvailabilityChanged;
    private readonly transientResults;
    private lastReadResults;
    private readonly retiring;
    private readonly transport;
    private readonly active;
    private readonly observers;
    private readonly lifetime;
    private readonly path;
    private readonly credentials;
    private initialized;
    private availableSkills;
    private closed;
    private startupRefusal;
    /** Capture the services provided by the current DSH profile.*/
    constructor(ctx: Context, manager: McpManager, ambient: McpManager, access: EdtMcpAccess, skillsAvailabilityChanged: () => void);
    /** Expose confirmed material permission and types independently of connection status.
     */
    skillAvailability(): PackagedSkillAvailability;
    /** Update from confirmed rows only, including when reconciling an interrupted operation.*/
    private observeConfirmedSkills;
    /** Start saved registrations independently of opening any settings page.*/
    start(): Promise<void>;
    /** Read the confirmed choice independently of individual connection status.*/
    launchPermission(): Promise<boolean | null>;
    /** Stop the local capability before waiting on any outstanding writer.*/
    dispose(): Promise<void>;
    /** Release the port only after the private manager scope has closed.*/
    closeTransport(): Promise<void>;
    /** Revoke before unregistering and retain the reference until both sides have drained.
     */
    private withdraw;
    /** Reconcile coalesced profile settlements and manager events after installing both observations.
     */
    follow(signal: AbortSignal): AsyncGenerator<McpPanelSnapshot>;
    /**
     * START_METHOD_panelSnapshot
     * Keep confirmed settings and attributable counts even if releasing the profile lock fails.
     */
    private panelSnapshot;
    /** Retain a safe failure category and fingerprint without profile contents or native payloads.
     */
    private panelFailure;
    /** Hold the profile writer lock through native dispatch without waiting for native completion.*/
    fenceLaunch<T>(signal: AbortSignal, expected: boolean, dispatch: (verify: () => Promise<void>) => Promise<T>): Promise<T>;
    /** Read the snapshot and the addressed outcome independently, even when the snapshot fails.*/
    read(actionId?: string): Promise<McpProfileView>;
    /** Fence a profile write and withdraw provisional routes if publication is not confirmed.
     */
    change(action: McpProfileAction): Promise<McpProfileView>;
    /** Record reuse of a known action without reporting another publication.*/
    private replay;
    /** Prefer final publications and otherwise report only evidence for the requested action.*/
    private resultFor;
    /** Use profile-local history when the current file cannot establish the outcome.*/
    private rememberedResult;
    /** Retain recent outcomes that could not be published with the file.*/
    private remember;
    /** Bound final outcomes while carrying them across subsequent profile writes.*/
    private appendResult;
    /** Keep the refusal when a prepared intent is discarded without applying it.*/
    private discardPrepared;
    /** Preserve the established profile view if only lock release fails.
     */
    private lock;
    /** Read an intact document and version even when the file has been edited outside AICraft.*/
    private load;
    /** Parse and version raw settings without activating any migration or pending target.
     */
    private readDocument;
    /** Fence profile replacements and report stored intents without marking a result as published.*/
    private publish;
    /** Publish legacy bindings before restoring confirmed entries. Panel observations never call this operation.
     */
    private open;
    /** Revoke obsolete routes on external changes without registering from panel observations.
     */
    private reconcile;
    /** Require the same confirmed endpoint and grant for chats, settings and panel counts.
     */
    private matches;
    /** Suppress affected publications until the intent settles.*/
    private syncAccess;
    /** Include owned runtime registrations even if the current file no longer lists them as enabled.*/
    private disableNames;
    /** Separate confirmed launch permission from the state of individual connections.*/
    private edtPresetAllowed;
    /** Detect when the current file supersedes the interrupted action's input.*/
    private pendingConflict;
    /** Validate names, including replacements of active connections, before writing an intent.
     */
    private plan;
    /** Let a fresh edit resolve an interrupted enable without enabling the confirmed disabled row.
     */
    private repairEnable;
    /** Allocate only a reference DSH currently reports as free and writable.*/
    private freeKey;
    /** Recheck names before replacing connections and restore confirmed rows in the private manager on rollback.
     */
    private apply;
    /** Refuse a proposed registration while the name belongs to an ambient server.*/
    private assertAmbientNameFree;
    /** Register only the private route and revoke it if registration fails.*/
    private register;
    /** Await route drain and native removal within one deadline.*/
    private removed;
    /** Release only confirmed retired keys whose registrations and profile references are gone.*/
    private collectKeys;
    /** Report conflicts in both chat modes independently of the owned connection's native status.
     */
    private view;
}
export {};
