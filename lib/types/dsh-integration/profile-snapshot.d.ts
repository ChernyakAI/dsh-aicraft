/**
 * FILE: plugin/src/dsh-integration/profile-snapshot.ts
 * DESCRIPTION: Share profile read and write facts without exposing native services
 */
import type { ProjectSelection } from './project-selection.ts';
export type NativePreference = 'light' | 'dark' | 'system';
export interface ProfileSnapshot {
    status: 'loading' | 'ready' | 'unavailable';
    revision?: number;
    generation: number;
    writable: boolean;
    writeOutcome: 'idle' | 'pending' | 'confirmed' | 'rejected' | 'unknown';
    /** Keep the last write cause independent of subsequent profile reads. */
    reason?: unknown;
    readReason?: unknown;
    reconciled: boolean;
}
/** Retain the last accepted appearance on read failure.*/
export interface AppearanceSnapshot extends ProfileSnapshot {
    oneCDark?: boolean;
    nativePreference?: NativePreference;
}
/** Independent selection read and write facts on the shared namespace revision.*/
export interface ProjectSelectionSnapshot extends ProfileSnapshot {
    selection?: ProjectSelection;
    attemptedSelection?: ProjectSelection;
}
/** Cost has its own read and write outcomes, independent of the native theme namespace.*/
export interface CostPreferenceSnapshot extends ProfileSnapshot {
    enabled?: boolean;
    epoch: number;
}
