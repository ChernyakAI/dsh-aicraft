/**
 * FILE: plugin/src/dsh-integration/profile-snapshot.ts
 * DESCRIPTION: Share profile read and write facts without exposing native services
 */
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
