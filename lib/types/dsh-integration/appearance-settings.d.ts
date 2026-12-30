/**
 * FILE: plugin/src/dsh-integration/appearance-settings.tsx
 * DESCRIPTION: Reconcile shared profile fields with native settings revisions and connection generations
 */
import type { Context } from '@deepseek-ai/cordis';
import { type AssistantMutation, type AssistantSnapshot, type AssistantWrite, type AssistantVersion } from './assistant-profile.ts';
import type { ProjectSelection } from './project-selection.ts';
import type { AppearanceSnapshot, CostPreferenceSnapshot, ProjectSelectionSnapshot } from './profile-snapshot.ts';
/**
 * Own native profile observation independently of the settings page.
 */
export declare class ProfileSettings {
    private readonly ctx;
    private state;
    private assistant;
    private assistantTrusted;
    private cost;
    private selection;
    private listeners;
    private alive;
    private readonly mirror;
    private readonly disposers;
    private own?;
    private native?;
    private reading?;
    private reread;
    private mirrorTrusted;
    private costMirrorTrusted;
    private selectionMirrorTrusted;
    private readSequence;
    private unknownAfterRead;
    /** Subscribe before the first read and keep the shared DSH mirror as the native settings source.
     */
    constructor(ctx: Context);
    /** Read the immutable accepted appearance facts.*/
    getSnapshot: () => AppearanceSnapshot;
    /** Return the accepted preference even if appearance is unavailable.*/
    getCostSnapshot: () => CostPreferenceSnapshot;
    /** Read selection facts independently of theme and cost.*/
    getProjectSelectionSnapshot: () => ProjectSelectionSnapshot;
    /** Observe profile values even without a selected project.*/
    getAssistantSnapshot: () => AssistantSnapshot;
    /** Share the existing revision gate and subscribers while retaining an independent read failure.
     */
    private publishAssistant;
    /** Refresh within the same connection. Never interpret a read failure as absent settings.
     */
    readAssistant: () => Promise<{
        values: Readonly<{
            assistantModel: Readonly<import("./assistant-profile.ts").AssistantModel>;
            assistantInstruction: string;
            missing: readonly import("./assistant-profile.ts").AssistantField[];
        }>;
        generation: number;
        revision: number;
        writable: boolean;
    }>;
    /** Keep reset progress and its outcome across page mounts, independently of profile reads.
     */
    private publishReset;
    /** Admit a single reset per connection until the write and reconciliation have settled.
     */
    writeAssistant: (version: AssistantVersion, ...action: AssistantMutation) => Promise<AssistantWrite>;
    /** Use the draft's original generation and revision, never the latest revision of an unrelated edit.
     */
    private mutateAssistant;
    /** Observe changes until the caller releases its subscription.*/
    subscribe: (listener: () => void) => (() => void);
    private publish;
    /** Update only the cost snapshot and notify its consumers through the shared subscription.*/
    private publishCost;
    /** Publish immutable selection facts through the existing profile subscription.*/
    private publishSelection;
    /** Start a new connection generation without comparing its revisions to the previous server.
     */
    private reset;
    /** Discard stale namespace answers before folding them into the shared mirror.
     */
    private accept;
    /** Publish only complete, valid profile facts; a missing namespace is not a default false.
     */
    private derive;
    /** Reconcile ordinary native updates while preserving the connection-generation fence.
     */
    private adoptMirror;
    /** Read fresh Host facts, without repeating a mutation after an uncertain settlement.
     */
    refresh: () => Promise<void>;
    /** Save only the appearance field at the observed revision.*/
    setOneCDark(value: boolean): Promise<boolean>;
    /** Save only the cost field at the observed revision.*/
    setCalculateCost(value: boolean): Promise<boolean>;
    /** Save one explicit selection, retaining a local refusal when no write can be sent.*/
    setProjectSelection(value: Exclude<ProjectSelection, {
        kind: 'unset';
    }>): Promise<boolean>;
    /** Submit one native mutation and read after any unconfirmed outcome.
     */
    private write;
    /** End observation without deleting the saved profile preference.*/
    dispose(): void;
}
