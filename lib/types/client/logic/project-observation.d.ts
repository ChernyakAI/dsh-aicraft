/**
 * FILE: plugin/src/client/logic/project-observation.ts
 * DESCRIPTION: Coordinate one panel context's initial read, change stream and explicit refreshes
 */
import type { ProjectChange, ProjectView } from 'dsh-aicraft/types';
/** Read and follow the selected project, with independent cancellation.
 */
export interface ProjectObservationPorts {
    followProject(workspaceId: string, taskId: string | null, signal: AbortSignal): AsyncIterable<ProjectChange>;
    loadProject(workspaceId: string, signal: AbortSignal): Promise<ProjectView>;
}
interface Observation<Context> extends ProjectObservationPorts {
    workspaceId: string;
    taskId: string | null;
    connected: boolean;
    capture(): Context;
    publish(value: ProjectView, context: Context, ready: boolean): boolean;
    failed(error: unknown, context: Context, last: boolean): boolean;
    frame(value: ProjectChange, artifactsChanged: boolean, settingsChanged: boolean, ready: boolean): void;
    watchFailed(error: unknown): void;
}
/**
 * Keep the stream independent of read failures and cancel both when the context ends.
 */
export declare function observeProject<Context>(options: Observation<Context>): {
    start: () => void;
    read: () => void;
    close: () => void;
};
export {};
