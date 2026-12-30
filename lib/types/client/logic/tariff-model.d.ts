/**
 * FILE: plugin/src/client/logic/tariff-model.ts
 * DESCRIPTION: Own current tariff reads, cancellation and the next tariff boundary
 */
import type { TariffStatus } from '../../types.ts';
import { type Notice } from '../notice.ts';
type VisibleTariff = Exclude<TariffStatus, {
    mode: 'disabled';
}>;
/** Read the tariff for the current profile.*/
export interface TariffPorts {
    readCostStatus(signal: AbortSignal): Promise<TariffStatus>;
}
export interface TariffFacts {
    visible: boolean;
    connected: boolean;
    costEnabled: boolean;
    documentVisible: boolean;
    epoch: number;
}
interface TariffSnapshot {
    readonly status: VisibleTariff | null;
    readonly error: Readonly<Notice> | null;
}
interface TariffClock {
    now(): number;
    schedule(callback: () => void, delay: number): () => void;
}
/** Reconcile the profile tariff independently of the visible panel section.*/
export declare class TariffModel {
    private readonly listeners;
    private snapshot;
    private facts;
    private controller;
    private cancelTimer;
    private disposed;
    private readonly ports;
    private readonly clock;
    /** Bind the profile operation and time source.*/
    constructor(ports: TariffPorts, clock?: TariffClock);
    /** Return the current tariff presentation.*/
    getSnapshot: () => TariffSnapshot;
    /** Observe changes to the immutable tariff snapshot.*/
    subscribe: (listener: () => void) => (() => void);
    /** Replace the current cycle for every changed tariff fact.*/
    update(facts: TariffFacts): void;
    /** Clear both resources before any replacement request.*/
    private stop;
    /** Publish only an unexpired result and schedule its next server boundary.*/
    private read;
    /** Publish status and diagnosis as one transition.*/
    private publish;
    /** End the tariff lifetime and release its timer and request.*/
    dispose(): void;
}
export {};
