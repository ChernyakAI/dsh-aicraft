/**
 * FILE: plugin/src/client/project-observation.ts
 * DESCRIPTION: Coordinate one panel context's initial read, change stream and explicit refreshes
 */
import type { PanelFace } from './panel.tsx';
import type { ProjectView, SessionActivity } from 'dsh-aicraft/types';
type Activity = Record<string, SessionActivity & {
    completed: string;
}>;
interface Observation<Context> extends Pick<PanelFace, 'loadProject' | 'followProject'> {
    workspaceId: string;
    taskId: string | null;
    connected: boolean;
    capture(): Context;
    publish(value: ProjectView, context: Context): boolean;
    failed(error: unknown, context: Context): boolean;
    setSnapshot(update: (previous: ProjectView | null) => ProjectView | null): void;
    setSessionActivity(update: (previous: Activity) => Activity): void;
    setWatchReady(ready: boolean): void;
    watchFailed(error: unknown): void;
    artifactsChanged(): void;
    settingsChanged(): void;
    finishRefresh(): void;
}
/**
 * Keep the stream independent of read failures and cancel both when the context ends.
 */
export declare function observeProject<Context>(options: Observation<Context>): {
    read: () => void;
    close: () => void;
};
export {};
