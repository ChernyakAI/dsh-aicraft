/**
 * FILE: plugin/src/client/logic/role-settings-model.ts
 * DESCRIPTION: Own one project's role draft, versioned commands and explicit reload
 */
import type { RoleDocument } from '../../types.ts';
import { type Notice } from '../notice.ts';
/** Versioned writes supplied by the panel.*/
export interface RoleSettingsPorts {
    saveRole(workspaceId: string, id: string, text: string, version: string | null): Promise<RoleDocument>;
    deleteRole(workspaceId: string, id: string, version: string): Promise<void>;
}
export interface RoleInputs {
    roles: readonly RoleDocument[];
    save: RoleSettingsPorts['saveRole'];
    remove: RoleSettingsPorts['deleteRole'];
    reload(): Promise<RoleDocument[] | null>;
    updated(roles: RoleDocument[]): void;
}
interface RoleSnapshot {
    readonly editing: Readonly<{
        id: string;
        text: string;
        version: string | null;
    }> | null;
    readonly deleting: Readonly<RoleDocument> | null;
    readonly mode: 'edit' | 'preview';
    readonly busy: boolean;
    readonly confirmDiscard: boolean;
    readonly error: Readonly<Notice> | null;
}
/** Share admission between controls and actions. Even an unmodified open editor blocks navigation.
 */
export declare function roleActions({ editing, deleting, busy }: RoleSnapshot): {
    active: boolean;
    reload: boolean;
    available: boolean;
    save: boolean;
};
/** Keep drafts and captured versions independent of the current list owned by process settings.
 */
export declare class RoleSettingsModel {
    private readonly workspaceId;
    private inputs;
    private readonly listeners;
    private snapshot;
    private disposed;
    constructor(workspaceId: string, inputs: RoleInputs);
    /** Return the same immutable snapshot until a transition.*/
    getSnapshot: () => RoleSnapshot;
    /** Observe transitions for this settings section.*/
    subscribe: (listener: () => void) => (() => void);
    /** Refresh list and callbacks without changing the open draft or confirmation.*/
    update(inputs: RoleInputs): void;
    /** Create in edit mode or preview an independent copy of the loaded document.*/
    open(role?: RoleDocument): void;
    /** Only a new role has an editable identifier.*/
    change(field: 'id' | 'text', value: string): void;
    /** Switch views of the same draft.*/
    setMode(mode: RoleSnapshot['mode']): void;
    /** Compare against the current list for close only. Writes still use the original version.
     */
    requestClose(): void;
    /** Dismiss only the question, even during a pending save.*/
    keepEditing(): void;
    /** Cancel without writing or close after explicit discard.*/
    discard(): void;
    /** Capture the displayed version before confirmation.*/
    requestDelete(role: RoleDocument): void;
    /** Keep native form validation visible and guard direct submissions with the shared ID syntax.
     */
    save(): Promise<void>;
    /** Delete only the confirmed role, preserving current unrelated rows.*/
    confirmDelete(): Promise<void>;
    /** Start the explicit settings read in the caller's action.*/
    reload(): Promise<void>;
    /** Retire the section without applying pending results to the next owner.*/
    dispose(): void;
    /** Deliver confirmed rows before clearing activity. On failure retain the draft and the original diagnostic.
     */
    private run;
    /** Publish one complete transition, freezing only owned data.*/
    private publish;
}
export {};
