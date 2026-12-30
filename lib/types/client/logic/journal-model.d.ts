/**
 * FILE: plugin/src/client/logic/journal-model.ts
 * DESCRIPTION: Own conversation navigation, native commands and journal outcomes
 */
import type { RunView, SessionActivity, TaskPreparation } from 'dsh-aicraft/types';
import { type Notice } from '../notice.ts';
import type { ExecutorCheckPorts } from './executor-launch.ts';
/** Native conversation operations share the existing run observation port.*/
export interface JournalPorts extends Pick<ExecutorCheckPorts, 'observeRun'> {
    openExecutor(sessionId: string): Promise<void>;
    openPreparation(sessionId: string, workspaceId: string): Promise<void>;
    stopGenerating(sessionId: string): Promise<void>;
    archiveChat(sessionId: string): Promise<void>;
}
interface JournalFacts {
    readOnly: boolean;
    sessionActivity: Readonly<Record<string, Pick<SessionActivity, 'running'>>>;
}
type CommandKind = 'stop' | 'archive';
type Confirmation = Readonly<{
    kind: CommandKind;
    run: Readonly<Pick<RunView, 'id' | 'sessionId' | 'stepId' | 'startedAt'>>;
}> | Readonly<{
    kind: 'archive';
    preparation: TaskPreparation;
}>;
interface JournalSnapshot {
    readonly confirmation: Confirmation | null;
    readonly busy: boolean;
    readonly error: Readonly<Notice> | null;
    readonly conversationIssue: Readonly<{
        runId?: string;
        preparationId?: string;
        message: Readonly<Notice>;
    }> | null;
}
/** The same admission rules serve a rendered row, its confirmation dialog and the command.
 */
export declare function journalActions(readOnly: boolean, running: boolean, busy: boolean): {
    stop: boolean;
    archive: boolean;
    confirm: boolean;
    cancel: boolean;
};
/** Retain the journal action state for one project and task, independently of visibility.
 */
export declare class JournalModel {
    private readonly workspaceId;
    private readonly taskId;
    private facts;
    private ports;
    private readonly listeners;
    private snapshot;
    /** Initialize admission with the same facts used for the first rendering.*/
    constructor(workspaceId: string, taskId: string, facts: JournalFacts, ports: JournalPorts);
    /** Return the same immutable snapshot until a state transition.*/
    getSnapshot: () => JournalSnapshot;
    /** Observe changes for the lifetime of the reader.*/
    subscribe: (listener: () => void) => (() => void);
    /** Refresh admission facts and native operations without publishing unrelated state.*/
    update(facts: JournalFacts, ports: JournalPorts): void;
    /** Check the original conversation before opening it, retaining its original diagnostic.
     */
    openConversation(run: RunView, caller?: boolean): Promise<void>;
    /** Preparation has no run to observe. Verify its session against the original project.
     */
    openPreparation(id: string): Promise<void>;
    /** Archive only the confirmed session, independently of executor activity.
     */
    archivePreparation(preparation: TaskPreparation): void;
    /** Retain the selected native session and clear any previous command failure together.
     */
    requestConfirmation(kind: CommandKind, run: RunView): void;
    /** Cancel only while no native command is pending.*/
    cancelConfirmation(): void;
    /** Occupy the confirmation synchronously and submit its original address exactly once.
     */
    confirm(): Promise<void>;
    /** Publish each changed state as a single immutable snapshot.*/
    private publish;
}
export {};
