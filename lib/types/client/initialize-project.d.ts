import type { Translator } from './messages.ts';
import type { InitializeProjectRequest } from '../types.ts';
export interface InitializationDraft {
    template: InitializeProjectRequest['template'];
    id: string;
    name: string;
}
/**
 * Choose a demo process or create an empty process for project settings.
 */
export declare function InitializeProject({ t, busy, submit, cancel, dirtyChanged, draft, change }: {
    draft: InitializationDraft;
    change(draft: InitializationDraft): void;
    t: Translator;
    busy: boolean;
    submit(request: InitializeProjectRequest): Promise<void>;
    cancel(): void;
    dirtyChanged(dirty: boolean): void;
}): import("react").JSX.Element;
