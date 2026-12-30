/**
 * FILE: plugin/src/client/logic/mcp-panel-model.ts
 * DESCRIPTION: Own the profile observation for the open task presentation
 */
import type { McpPanelSnapshot } from 'dsh-aicraft/types';
/** Follow the profile independently of any project or selected task address.*/
export interface McpPorts {
    followMcpPanel(signal: AbortSignal): AsyncIterable<McpPanelSnapshot>;
}
export interface McpFacts {
    visible: boolean;
    taskOpen: boolean;
    taskSelected: boolean;
}
export interface McpSnapshot {
    readonly active: boolean;
    readonly mode: 'enabled' | 'disabled' | 'unknown';
    readonly unavailable: boolean;
    readonly rows: ReadonlyArray<Extract<McpPanelSnapshot, {
        state: 'available';
    }>['connections'][number]>;
}
/** Keep one logical observation alive even while its list is hidden.*/
export declare class McpPanelModel {
    private readonly listeners;
    private snapshot;
    private controller;
    private disposed;
    private readonly ports;
    /** Bind one profile observation port to the presentation.*/
    constructor(ports: McpPorts);
    /** Return the semantic profile state for layout and display.*/
    getSnapshot: () => McpSnapshot;
    /** Observe changes to the complete current presentation.*/
    subscribe: (listener: () => void) => (() => void);
    /** Start or cancel observation only when the task presentation's activity changes.*/
    update(facts: McpFacts): void;
    /** Apply full current snapshots; the integration adapter owns all recovery.*/
    private follow;
    /** Commit each changed complete snapshot once.*/
    private publish;
    /** Cancel observation at the end of the footer's lifetime.*/
    dispose(): void;
}
