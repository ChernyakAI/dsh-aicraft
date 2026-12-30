/**
 * FILE: plugin/src/client/logic/assistant-entry.ts
 * DESCRIPTION: Coordinate one panel request and its independent creation and launch confirmations
 */
import type { AssistantReceipt } from '../../dsh-integration/assistant-delivery.ts';
import type { AssistantChange, AssistantOpenResult, ProjectView } from '../../types.ts';
import type { AssistantProfile, AssistantField } from '../../dsh-integration/assistant-profile.ts';
import { type Notice } from '../notice.ts';
import { type ModelCatalogPorts } from './model-catalog.ts';
export interface AssistantPorts extends ModelCatalogPorts {
    profile: AssistantProfile;
    defaults(): string;
    preset(): Promise<void>;
    title(): string;
    deliver(workspaceId: string, id: string, title: string, text: string, generation: number | undefined, signal: AbortSignal, accepted: (receipt: Extract<AssistantReceipt, {
        operationStatus: 'confirmed';
    }>, show: () => Promise<void>) => Promise<void>): Promise<AssistantReceipt>;
    create(workspaceId: string, clientId: string, title: string, signal: AbortSignal): Promise<AssistantOpenResult & {
        generation?: number;
    }>;
    follow(clientId: string, signal: AbortSignal): AsyncIterable<AssistantChange>;
    show(sessionId: string, signal: AbortSignal, from?: string): Promise<void>;
}
interface Snapshot {
    phase: 'idle' | 'checking' | 'warning' | 'settings' | 'compose' | 'creating' | 'sending' | 'showing';
    missing: readonly AssistantField[];
    issue?: Notice;
    observationIssue?: Notice;
    launchIssue?: Notice;
}
/** Keep panel selection independent from launch navigation and from the manual form.
 */
export declare class AssistantEntry {
    private snapshot;
    private readonly listeners;
    private readonly lifetime;
    private readonly clientId;
    private readonly opened;
    private entry?;
    private observing;
    private choice;
    private readonly ports;
    private readonly refresh;
    constructor(ports: AssistantPorts, refresh: () => void);
    getSnapshot: () => Snapshot;
    subscribe: (listener: () => void) => () => void;
    private publish;
    /** Capture the choice at the original click, including time spent editing settings.
     */
    begin(workspaceId: string, registrationId: string): void;
    /** Replace the warning while retaining the original entry.*/
    configure(): void;
    /** Only the outer settings dialog can continue the original request.
     */
    close(): void;
    /** Release the current entry while retaining confirmed conversations for subsequent events.
     */
    private finish;
    /** Check the saved profile, catalog and shared preset before offering the prompt.
     */
    private check;
    /** Share the admission rule with the send button.*/
    canSubmit(text: string): boolean;
    /** Claim this entry before any asynchronous work and preserve the original untrimmed text.
     */
    submit(text: string): Promise<void>;
    /** A ready frame repeats only the task address. It never authorizes chat navigation.
     */
    private observe;
    /** Refresh only the first matching creation unless a manual choice superseded it.
     */
    private created;
    /** Manual selection permanently retires the corresponding selection intent.
     */
    changedChoice(): void;
    /** Wait for a matching detailed snapshot; do not infer success from disk alone.
     */
    selection(workspaceId: string, value: ProjectView): string | undefined;
    /** Cancel the panel subscription and release its local selection intents.
     */
    dispose(): void;
}
export {};
