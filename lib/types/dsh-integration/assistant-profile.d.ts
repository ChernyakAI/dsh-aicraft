/**
 * FILE: plugin/src/dsh-integration/assistant-profile.ts
 * DESCRIPTION: Validate the two profile fields independently of the catalog
 */
import type { RunModel } from '../step-execution/types.ts';
export type AssistantModel = {
    kind: 'unset';
} | ({
    kind: 'selected';
} & RunModel);
export type AssistantField = 'assistantModel' | 'assistantInstruction';
/** Only a readable profile can establish which settings are missing.
 */
export declare function assistantValues(source: unknown): Readonly<{
    assistantModel: Readonly<AssistantModel>;
    assistantInstruction: string;
    missing: readonly AssistantField[];
}> | undefined;
export type AssistantValues = NonNullable<ReturnType<typeof assistantValues>>;
export interface AssistantSnapshot {
    status: 'loading' | 'ready' | 'unavailable';
    generation: number;
    revision?: number;
    writable: boolean;
    values?: AssistantValues;
    readReason?: unknown;
    reset?: 'pending' | Exclude<AssistantWrite, {
        operationStatus: 'confirmed';
    }>;
}
export type AssistantVersion = {
    generation: number;
    revision: number;
};
export type AssistantWrite = {
    operationStatus: 'confirmed';
    version: AssistantVersion;
} | {
    operationStatus: 'rejected' | 'unknown';
    reason: unknown;
};
export type AssistantMutation = ['assistantModel', AssistantModel] | ['assistantInstruction', string] | ['reset'];
export interface AssistantProfile {
    getAssistantSnapshot(): AssistantSnapshot;
    subscribe(listener: () => void): () => void;
    readAssistant(): Promise<AssistantVersion & {
        values: AssistantValues;
        writable: boolean;
    }>;
    writeAssistant(version: AssistantVersion, ...action: AssistantMutation): Promise<AssistantWrite>;
}
