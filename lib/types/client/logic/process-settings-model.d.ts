/**
 * FILE: plugin/src/client/logic/process-settings-model.ts
 * DESCRIPTION: Own one project's process drafts, settings reads and versioned saves
 */
import type { ProcessDefinition, ProcessDocument, ProcessTemplateLanguage, ProjectSettings, RoleDocument } from '../../types.ts';
import { type Notice } from '../notice.ts';
import { RoleSettingsModel, type RoleInputs } from './role-settings-model.ts';
/** Operations supplied by the panel for editable settings.*/
export interface ProcessSettingsPorts {
    loadSettings(workspaceId: string, signal: AbortSignal): Promise<ProjectSettings>;
    saveProcess(workspaceId: string, id: string, definition: ProcessDefinition, version: string | null, templateLanguage: ProcessTemplateLanguage | null): Promise<ProcessDocument>;
}
export interface ProcessInputs {
    load: ProcessSettingsPorts['loadSettings'];
    save: ProcessSettingsPorts['saveProcess'];
    dirtyChanged(dirty: boolean): void;
    saved(): void;
    projectRules(): void;
}
type Step = ProcessDefinition['steps'][number];
type Template = ProcessTemplateLanguage | 'manual';
interface ProcessSnapshot {
    readonly settings: ProjectSettings | null;
    readonly document: ProcessDocument | null;
    readonly draft: ProcessDefinition | null;
    readonly id: string;
    readonly creating: boolean;
    readonly choosingTemplate: boolean;
    readonly templateLanguage: Template;
    readonly busy: boolean;
    readonly error: Notice | null;
    readonly editing: {
        index: number | null;
        step: Step;
    } | null;
    readonly roleActive: boolean;
}
/** Share admission between the form and direct actions. Only a changed process needs saving.
 */
export declare function processActions(state: ProcessSnapshot): {
    dirty: boolean;
    unsaved: boolean;
    editable: boolean;
    rules: boolean;
    invalidId: boolean;
    create: boolean;
    choose: boolean;
    changeId: boolean;
    reload: boolean;
    reloadSteps: boolean;
    apply: boolean;
    cancel: boolean;
    save: boolean;
    move: (index: number, offset: -1 | 1) => boolean;
    remove: boolean;
};
/** Keep the form and its reads scoped to one open project section.
 */
export declare class ProcessSettingsModel {
    private readonly workspaceId;
    private inputs;
    private snapshot;
    private readonly listeners;
    private readonly reads;
    private general?;
    private revision?;
    private disposed;
    private detached;
    private roles?;
    constructor(workspaceId: string, inputs: ProcessInputs);
    /** Return a stable immutable snapshot.*/
    getSnapshot: () => ProcessSnapshot;
    /** Observe whole transitions.*/
    subscribe: (listener: () => void) => (() => void);
    /** Keep the role editor and its original file version with the process section across remounts.
     */
    roleEditor(inputs: RoleInputs): RoleSettingsModel;
    /** Start on attachment and refresh only on a new external revision while clean.
     */
    update(inputs: ProcessInputs, revision: number): void;
    /** Release the current navigation guard without dropping edits or redirecting a pending save.
     */
    detach(): void;
    /** Retire pending reads and release navigation even if a draft was open.*/
    dispose(): void;
    private actions;
    /** Publish once and reconcile the aggregate guard. A confirmed save starts its own read before automatic refresh.
     */
    private publish;
    /** Cancel reads on detachment. Ignore late replies even when the transport ignored cancellation.
     */
    private read;
    /** Use the selection captured when the read started. An empty list retains the prior ID.
     */
    private readAll;
    /** Retry or explicitly refresh the complete form.*/
    reload(): void;
    /** Replace only the process list and the requested document.*/
    reloadSteps(): Promise<void>;
    /** Forward explicit reload to the role owner without replacing the process draft.*/
    reloadRoles: () => Promise<RoleDocument[] | null>;
    /** Include role dialogs and requests in the shared navigation guard.*/
    roleStatus: (roleActive: boolean) => void;
    /** Accept confirmed role rows before the role owner releases its guard.*/
    rolesUpdated: (rows: RoleDocument[]) => void;
    /** Delegate to the existing document editor.*/
    openRules(): void;
    /** Choose a loaded process without restarting a pending read.*/
    choose(id: string): void;
    /** Keep the template preference for the lifetime of the section.*/
    chooseTemplate(open: boolean): void;
    /** The template language is independent of the UI locale.*/
    setTemplate(templateLanguage: Template): void;
    /** Replace the chooser with a new dirty draft in one transition.*/
    create(): void;
    /** Only a new process has an editable identifier.*/
    changeId(id: string): void;
    /** Retain the exact entered text and route metadata.*/
    rename(name: string): void;
    /** Restore the selected document or drop the new draft without writing.*/
    cancel(): void;
    /** Allocate the first available stage identifier with the bundled initial model.
     */
    newStep(): void;
    /** Share the immutable original until the first local edit.*/
    editStep(index: number): void;
    /** Update a single stage field without touching the process draft.*/
    changeStep(changes: Partial<Pick<Step, 'title' | 'role' | 'model'>>): void;
    /** A different model starts with its default effort.*/
    selectModel(provider: string, model: string): void;
    /** Keep the assigned model when changing only its effort.*/
    setEffort(effort: string): void;
    /** Drop just the unconfirmed stage.*/
    cancelStep(): void;
    /** Apply the complete stage locally, preserving other fields.*/
    applyStep(): void;
    /** Move one stage within the draft.*/
    move(index: number, offset: -1 | 1): void;
    /** Keep the last remaining stage.*/
    remove(index: number): void;
    /** Submit the original version once. Publish the returned document before either settings refresh.
     */
    save(): Promise<void>;
    /** Refresh lists independently of document selection and retain a confirmed write on read failure.
     */
    private refreshSaved;
}
export {};
