/**
 * FILE: plugin/src/client/logic/action-availability.ts
 * DESCRIPTION: Decide which panel actions are available and admit commands by the same rules
 */
import type { ProjectView, RunView, SessionActivity, StepView, TaskView } from 'dsh-aicraft/types';
/** Facts of one rendered panel state. Open sections, tabs and dialogs belong to the composition.
 */
export interface PanelState {
    workspaceId: string | null;
    /** The retained snapshot of the selected project, if it has been read. */
    project: ProjectView | null;
    reading: boolean;
    viewedTask: TaskView | undefined;
    sessionActivity: Readonly<Record<string, Pick<SessionActivity, 'running'>>>;
    commandRunning: boolean;
    settingsDirty: boolean;
    pendingCreation: boolean;
    blockedByOpenTasks: boolean;
    selectionWrite: {
        outcome: string;
        reconciled: boolean;
    };
}
type StepCommand = 'prompt' | 'set-model' | 'start' | 'complete' | 'skip' | 'goto' | 'delete-materials';
/** A command carries its whole task and stage address; the project address comes from the checked state.
 */
export type PanelCommand = {
    kind: 'prepare' | 'create';
} | {
    kind: 'close' | 'reopen';
    taskId: string;
} | {
    kind: StepCommand;
    taskId: string;
    stepId: string;
} | {
    kind: 'return';
    taskId: string;
    stepId: string;
    targetId: string;
};
/** Prefer native session activity to the saved run status.*/
export declare const isRunning: (activity: PanelState["sessionActivity"], run: RunView) => boolean;
/** A configured project can be edited even if its first process has no steps yet.
 */
export declare function hasProjectProcess(project: ProjectView): boolean;
/** The menu does not require existing tasks. Only the manual entry requires a free project.
 */
export declare function taskMenuActions(state: PanelState): {
    menu: boolean;
    assistant: boolean;
};
/** Return the availability of project and task actions.
 */
export declare function panelActions(state: PanelState): {
    selectProject: boolean;
    openSettings: boolean;
    leaveSettings: boolean;
    switchView: boolean;
    refresh: boolean;
    prepare: boolean;
    selectTask: boolean;
    openCreation: boolean;
    create: boolean;
    checkCreation: boolean;
    openRequest: boolean;
    close: boolean;
    reopen: boolean;
    /** The materials block receives command progress separately. */
    deleteMaterials: boolean;
};
/** Return the availability of one stage's actions, shared by its menu, dialogs and commands.
 */
export declare function stepActions(state: PanelState, step: StepView): {
    current: boolean;
    returnTargets: StepView[];
    menu: boolean;
    prompt: boolean;
    'set-model': boolean;
    start: boolean;
    complete: boolean;
    skip: boolean;
    goto: boolean;
    return: boolean;
};
export type StepAvailability = ReturnType<typeof stepActions>;
/** Apply the displayed rule to the exact task, stage and return target named by a command.
 */
export declare function admits(state: PanelState, command: PanelCommand): boolean;
/** Send an admitted command once, passing on the very address that was checked.
 * A refused command never reaches its operation.
 */
export declare function dispatch<Command extends PanelCommand>(state: PanelState, command: Command, send: (workspaceId: string, command: Command) => Promise<void>): Promise<void>;
/** Change the project only while its control is available; it needs no previously selected project.
 */
export declare function changeProject(state: PanelState, workspaceId: string | null, change: (workspaceId: string | null) => void): void;
export {};
