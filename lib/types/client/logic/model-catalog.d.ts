/**
 * FILE: plugin/src/client/logic/model-catalog.ts
 * DESCRIPTION: Own catalog reads and admissibility of a stage model selection
 */
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types';
import type { RunModel } from 'dsh-aicraft/types';
import { type Notice } from '../notice.ts';
/** Read the platform catalog for the consumer's presentation.*/
export interface ModelCatalogPorts {
    modelCatalog(): Promise<ModelCatalog>;
}
export interface CatalogSnapshot {
    readonly catalog: ModelCatalog | null;
    readonly error: Readonly<Notice> | null;
}
/** Determine the selected model, explicit effort availability and confirmation from the same catalog.
 */
export declare function modelChoice(catalog: ModelCatalog | null, draft: RunModel | null, allowed: boolean): {
    selected: import("@deepseek-ai/dsh-api-settings-controller/types").ModelCatalogModel | undefined;
    unavailableEffort: boolean;
    canConfirm: boolean;
};
/** One catalog request per mounted presentation, with late-result exclusion.*/
export declare class ModelCatalogModel {
    private readonly listeners;
    private snapshot;
    private started;
    private disposed;
    private readonly ports;
    /** Bind the catalog port without issuing a request.*/
    constructor(ports: ModelCatalogPorts);
    /** Return the stable current catalog or failure.*/
    getSnapshot: () => CatalogSnapshot;
    /** Subscribe for the lifetime of the consuming presentation.*/
    subscribe: (listener: () => void) => (() => void);
    /** Read once after mounting and retain an original diagnostic on failure.*/
    start(): Promise<void>;
    /** Publish one complete outcome.*/
    private publish;
    /** Exclude later responses from the closed presentation.*/
    dispose(): void;
}
