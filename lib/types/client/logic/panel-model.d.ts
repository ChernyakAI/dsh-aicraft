/**
 * FILE: plugin/src/client/logic/panel-model.ts
 * DESCRIPTION: Own project and task context, observation, command execution and diagnostics for the panel
 */
import type { CreateTaskRequest, InitializeProjectRequest, ProjectPresence, ProjectView, RunModel, SessionActivity, TaskView } from 'dsh-aicraft/types';
import type { ProjectSelectionSnapshot } from '../../dsh-integration/profile-snapshot.ts';
import { AssistantEntry, type AssistantPorts } from './assistant-entry.ts';
import { type Notice } from '../notice.ts';
import { type PanelCommand } from './action-availability.ts';
import { type ProjectObservationPorts } from './project-observation.ts';
import { type ProjectSelectionPorts } from './project-selection.ts';
import { type TaskCreationAttempt, type TaskCreationPorts } from './task-creation.ts';
import { type LaunchAttempt, type ExecutorStartPorts, type ExecutorCheckPorts } from './executor-launch.ts';
/** External operations consumed by the project context of the panel.
 */
export interface PanelProjectPorts extends ProjectSelectionPorts {
    /** Read connectivity of the AICraft service.*/
    checkConnection(): Promise<string>;
    /** Read AICraft presence in the registered projects.*/
    loadProjects(signal: AbortSignal): Promise<ProjectPresence[]>;
}
/** Commands consumed by the panel model.
 */
export interface PanelCommandPorts {
    prepareProject(workspaceId: string, request: InitializeProjectRequest): Promise<ProjectView>;
    goToStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>;
    returnStep(workspaceId: string, taskId: string, fromStepId: string, stepId: string): Promise<ProjectView>;
    skipStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>;
    completeStep(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>;
    reopenTask(workspaceId: string, taskId: string): Promise<ProjectView>;
    closeTask(workspaceId: string, taskId: string): Promise<ProjectView>;
    setStepModel(workspaceId: string, taskId: string, stepId: string, model: RunModel): Promise<ProjectView>;
    deleteStepMaterials(workspaceId: string, taskId: string, stepId: string): Promise<ProjectView>;
    showStepPrompt(workspaceId: string, workspaceTitle: string, taskId: string, stepId: string): Promise<void>;
    openProjectRules(workspaceId: string, workspaceTitle: string): Promise<void>;
}
type ModelPorts = PanelProjectPorts & ProjectObservationPorts & PanelCommandPorts & TaskCreationPorts & ExecutorStartPorts & ExecutorCheckPorts & {
    assistant: AssistantPorts;
};
type Mutation = {
    kind: 'prepare';
    request: InitializeProjectRequest;
} | {
    kind: 'close' | 'reopen';
    taskId: string;
} | {
    kind: 'goto' | 'skip' | 'complete' | 'delete-materials';
    taskId: string;
    stepId: string;
} | {
    kind: 'return';
    taskId: string;
    stepId: string;
    targetId: string;
} | {
    kind: 'set-model';
    taskId: string;
    stepId: string;
    model: RunModel;
} | {
    kind: 'prompt';
    taskId: string;
    stepId: string;
    workspaceTitle: string;
};
type CreationOutcome = Exclude<TaskCreationAttempt['outcome'], 'sending'>;
type Activity = Record<string, SessionActivity & {
    completed: string;
}>;
/** One committed update from the React bridge.*/
export interface PanelProjectFacts {
    readonly workspaces: readonly {
        workspaceId: string;
        contextId: string;
    }[];
    readonly registryReady: boolean;
    readonly preference: ProjectSelectionSnapshot;
    readonly conversationProjectId: string | null;
    readonly connectionGeneration: number | null;
    readonly visible: boolean;
    readonly launchBlockVisible: boolean;
}
/** Retained project context, original creation outcome and independent diagnostics.
 */
export interface PanelSnapshot {
    readonly projectId: string | null;
    readonly workspaceId: string | null;
    readonly projectLocation: 'unknown' | 'local' | 'remote';
    readonly projectPresence: readonly Readonly<ProjectPresence>[];
    readonly projectsError: Readonly<Notice> | null;
    readonly connectionError: Readonly<Notice> | null;
    readonly project: ProjectView | null;
    readonly viewedTask: TaskView | undefined;
    readonly assistantSelection: number;
    readonly reading: boolean;
    readonly readError: Readonly<Notice> | null;
    readonly watchError: Readonly<Notice> | null;
    readonly watchReady: boolean;
    readonly sessionActivity: Readonly<Activity>;
    readonly refresh: number;
    readonly artifactRevision: number;
    readonly settingsRevision: number;
    readonly manualRefreshing: boolean;
    readonly operation: 'idle' | PanelCommand['kind'];
    readonly operationError: Readonly<{
        projectId: string;
        message: Readonly<Notice>;
    }> | null;
    readonly creation: Readonly<TaskCreationAttempt> | undefined;
    readonly launch: Readonly<LaunchAttempt> | undefined;
    readonly canCheckLaunch: boolean;
    readonly settingsDirty: boolean;
}
/** Project and task context for the lifetime of the persistent panel.*/
export declare class PanelModel {
    readonly assistant: AssistantEntry;
    private ports;
    private readonly selection;
    private readonly listeners;
    private snapshot;
    private creationAttempts;
    private readonly attempts;
    private readonly launches;
    private facts;
    private projectsRequest;
    private connectionRequest;
    private observation;
    private retainedProject;
    private phase;
    private readError;
    private readonly contexts;
    private readonly taskSelections;
    private refreshRequest;
    /** Keep selection publication synchronous with the selection controller.
     */
    constructor(ports: ModelPorts);
    /** Return the same immutable snapshot until a transition is published.*/
    getSnapshot: () => PanelSnapshot;
    /** Subscribe for the lifetime of a reader.*/
    subscribe: (listener: () => void) => (() => void);
    /** Apply external facts and an explicit resume request together before restarting reads.
     */
    update(facts: PanelProjectFacts, ports: ModelPorts, resumeObservation?: boolean): void;
    /** Apply the same selection admission rule used by the panel controls.
     */
    selectProject(id: string | null): void;
    /** Preserve the previously displayed task through a refresh without a creation receipt.
     */
    beginAssistant(workspaceId: string): void;
    /** Keep each project's task selection and use the same admission rule as the picker.
     */
    selectTask(workspaceId: string, id: string): void;
    /** Refresh from the toolbar without allowing a disabled action to start reads.
     */
    refresh(workspaceId: string): void;
    /** Check the original creation through a full refresh, even if its project is absent from the registry.
     */
    checkCreation(): void;
    /** Refresh all the existing independently owned reads and material revisions.
     */
    refreshAll(): void;
    /** Request a read within the current observation, if one is active.
     */
    readProject: () => void;
    /** Reread profile preference without another write.*/
    refreshProjectSelection(): Promise<void>;
    /** Retain the form's dirty fact independently of the React bridge.*/
    setSettingsDirty: (dirty: boolean) => void;
    /** Admit the exact start once and retain its independent outcome before restarting observation.
     */
    startExecutor(workspaceId: string, taskId: string, stepId: string, modelOverride: RunModel | null): Promise<void>;
    /** Check only the attempt displayed in the current, continuously visible launch block.
     */
    checkLaunch(attempt: Readonly<LaunchAttempt>, workspaceTitle: string): Promise<void>;
    /** Retain the submitted request and its original outcome before resuming the shared observation.
     * Report only this admitted submission's outcome to the composition while the queue is occupied.
     */
    createTask(workspaceId: string, request: CreateTaskRequest, completed: (outcome: CreationOutcome) => void): Promise<void>;
    /** Admit one command synchronously, close observation, and publish its result before reopening observation.
     */
    private executeCommand;
    /** Execute the existing project and task operations through their owned ports.
     */
    executeMutation(workspaceId: string, command: Mutation, prepared?: (current: boolean) => void): Promise<void>;
    /** Rules open independently of the task command queue and retain their original project's diagnostic.
     */
    openProjectRules(workspaceId: string, workspaceTitle: string): Promise<void>;
    /** Apply confirmed data for the source context and presence list without an intermediate publication.
     */
    private commandProject;
    /** Merge a confirmed result for one registration and main directory into the picker snapshot.
     */
    private updatePresence;
    /** Preserve the original operation and exact address of each admitted mutation.
     */
    private callMutation;
    /** End in-flight reads at unmount; a subsequent bridge update starts a new cycle.
     */
    dispose(): void;
    /** Apply the latest owned facts and read the current selection preference.
     */
    private currentState;
    /** Publish the selected context and observation transition atomically.
     */
    private synchronize;
    /** Capture the command attempts and refresh owner for a continuous observation.
     */
    private startObservation;
    /** Apply all fields of one change frame without mutating retained snapshots.
     */
    private applyFrame;
    /** Replace the presence list and clear its diagnostic in one publication.*/
    private readProjects;
    /** Ignore checks invalidated by a newer connection, refresh or unmount.*/
    private checkConnection;
    /** Publish one complete snapshot per transition.*/
    private publish;
}
export {};
