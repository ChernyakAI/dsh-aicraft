/**
 * FILE: plugin/src/step-execution/domain/conversations.ts
 * DESCRIPTION: Project a history into the common order for the journal and usage breakdown
 */
import type { RunView, TaskPreparation } from '../types.ts';
type Conversation = {
    sessionId: string;
    startedAt: string;
} & ({
    run: RunView;
    number: number;
} | {
    preparation: TaskPreparation;
});
/** Assign numbers before sorting or filtering. Preparation follows equal-time launches.
 */
export declare function conversations(runs: readonly RunView[], preparation: TaskPreparation | null): Conversation[];
export {};
