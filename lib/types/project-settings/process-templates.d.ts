/**
 * FILE: plugin/src/project-settings/process-templates.ts
 * DESCRIPTION: Read saved templates independently of task creation and editor state
 */
import type { FileSystem } from '@deepseek-ai/dsh-fs';
import { definition } from './processes.ts';
import type { ProcessView, ProcessTemplateLanguage } from './types.ts';
/** Keep the filename identity separate from arbitrary metadata in the definition.
 */
export interface SavedTemplate {
    id: string;
    definition: ReturnType<typeof definition> & {
        language: ProcessTemplateLanguage;
    };
}
/** Return a complete catalog of ordinary files or reject the entire request.
 */
export declare function listProcessTemplates(fs: FileSystem, cwd: string, signal: AbortSignal): Promise<ProcessView[]>;
/** Validate the supplied ID before constructing any path, without enumerating sibling definitions.
 */
export declare function readProcessTemplate(fs: FileSystem, cwd: string, id: string, signal: AbortSignal): Promise<SavedTemplate>;
