/**
 * FILE: plugin/src/client/logic/materials-model.ts
 * DESCRIPTION: Own material catalog reads, group selection and deletion confirmation
 */
import type { MaterialGroup } from 'dsh-aicraft/types';
import { type Notice } from '../notice.ts';
/** Catalog reads belong to the material model.*/
export interface MaterialsReadPorts {
    /** Read the original project and selected task with cancellation.*/
    loadMaterials(workspaceId: string, taskId: string | null, signal: AbortSignal): Promise<MaterialGroup[]>;
}
interface MaterialsPorts extends MaterialsReadPorts {
    /** Delegate the exact confirmed stage to the panel command.*/
    deleteArtifacts(workspaceId: string, taskId: string, stepId: string): Promise<void>;
}
export interface MaterialsFacts {
    readonly visible: boolean;
    readonly materialsOpen: boolean;
    readonly busy: boolean;
    readonly refresh: number;
}
export interface MaterialGroupIntent {
    readonly group: string;
    readonly sequence: number;
}
interface MaterialsSnapshot {
    readonly groups: readonly MaterialGroup[] | null;
    readonly visibleGroups: readonly MaterialGroup[] | null;
    readonly groupId: string | null;
    readonly error: Readonly<Notice> | null;
    readonly deleteTarget: string | null;
}
/** Compute the controls from current panel admission and the catalog group.
 */
export declare function materialActions(admitted: boolean, busy: boolean, group?: MaterialGroup): {
    request: boolean;
    confirm: boolean;
    cancel: boolean;
    deleting: boolean;
};
/** Retain the catalog and its original command address for one mounted block.
 */
export declare class MaterialsModel {
    private readonly workspaceId;
    private readonly taskId;
    private readonly ports;
    private facts;
    private sequence;
    private controller;
    private disposed;
    private readonly listeners;
    private snapshot;
    /** Apply the first group before the first rendering without starting a request.*/
    constructor(workspaceId: string, taskId: string | null, ports: MaterialsPorts, intent: MaterialGroupIntent | null);
    /** Keep a stable immutable snapshot across unchanged inputs.*/
    getSnapshot: () => MaterialsSnapshot;
    /** Observe model changes while the block is mounted.*/
    subscribe: (listener: () => void) => (() => void);
    /** Accept distinct group intents and reconcile activity after the rendering commits.
     */
    update(facts: MaterialsFacts, intent: MaterialGroupIntent | null): void;
    /** Return to the group list without reapplying the last intent.*/
    showAll(): void;
    /** Replace the current read only while the material presentation is active.
     */
    retry(): void;
    /** Retain only the most recent uncancelled response and its original diagnostic.*/
    private read;
    /** Retain the selected stage for confirmation only in a task context.*/
    requestDeletion(stepId: string): void;
    /** Dismiss the confirmation through its rendered available action.*/
    cancelDeletion(): void;
    /** Delegate admission to the panel command and reread after its outcome.*/
    confirmDeletion(): Promise<void>;
    /** Cancel reads and prevent later completions from publishing into a destroyed block.*/
    dispose(): void;
    /** Commit each changed state with its derived groups in one notification.*/
    private publish;
}
export {};
