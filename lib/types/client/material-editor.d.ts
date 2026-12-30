import { type Notice } from './notice.ts';
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import { type ReactNode } from 'react';
import type { LocaleSource } from '../dsh-integration/client-locale.tsx';
import type { MaterialDocument, OperationResult } from '../types.ts';
/**
 * Read and version-save editor documents and request a default prompt draft.
 */
export interface MaterialEditorApi {
    t: PropsLocale<'aicraft'>['t'];
    load(workspaceId: string, path: string, signal: AbortSignal): Promise<MaterialDocument>;
    /**
     * Editor save port supplied by PanelFace.saveMaterial.
     */
    save(workspaceId: string, path: string, text: string, version: string, signal: AbortSignal): Promise<OperationResult<MaterialDocument>>;
    resetPrompt?(workspaceId: string, taskId: string, stepId: string, version: string, signal: AbortSignal): Promise<MaterialDocument>;
    saved(workspaceId: string, path: string): void;
}
interface Entry {
    workspaceId: string;
    workspaceTitle: string;
    path: string;
    preview?: MaterialDocument;
    dirty: boolean;
    saving: boolean;
    confirmClose: boolean;
    status(dirty: boolean, saving: boolean): void;
    close(): void;
    keep(): void;
}
/**
 * START_METHOD_mountMaterialEditors
 * DSH's own floating layout, independent of a chat or the selected project.
 */
export declare function mountMaterialEditors(api: MaterialEditorApi & {
    locale: LocaleSource;
}): {
    open(workspaceId: string, workspaceTitle: string, path: string, preview?: MaterialDocument): void;
    dispose(): void;
};
/**
 * The task request uses the same versioned Markdown editor in a modal.
 */
export declare function TaskRequestDialog({ workspaceId, workspaceTitle, taskId, taskTitle, t, load, save, close }: {
    workspaceId: string;
    workspaceTitle: string;
    taskId: string;
    taskTitle: string;
    t: MaterialEditorApi['t'];
    load: MaterialEditorApi['load'];
    save: MaterialEditorApi['save'];
    close(): void;
}): ReactNode;
type Draft<V> = {
    text: string;
    version: V;
    readOnly?: boolean;
    format: 'text' | 'markdown';
};
export type EditorOwner = Pick<Entry, 'status' | 'confirmClose' | 'close' | 'keep'>;
/** Share the editor surface and draft protections without coupling profile revisions to file versions.
 */
export declare function MarkdownEditor<V>({ entry, t, title, path, editable: writable, previewOnly, markdown, load, save: persist, reset: restore, readOnly, defaults }: {
    entry: EditorOwner;
    t: MaterialEditorApi['t'];
    title: string;
    path?: string;
    editable: boolean;
    previewOnly?: boolean;
    markdown: boolean;
    readOnly?: boolean;
    load(signal: AbortSignal): Promise<Draft<V>>;
    save(draft: string, version: V, signal: AbortSignal): Promise<{
        error: Notice;
    } | {
        value: Draft<V>;
        warning?: Notice;
    }>;
    reset?(version: V, signal: AbortSignal): Promise<string>;
    defaults?(): string;
}): ReactNode;
export {};
