/**
 * FILE: plugin/src/dsh-integration/file-write.ts
 * DESCRIPTION: Confirm one DSH file write without repeating an uncertain publication
 */
import { type SourceAccess } from './source-access.ts';
import type { FileSystem, FsVersion, FsTarget, FsWriteIntent } from '@deepseek-ai/dsh-fs';
type ProjectWriteAccess = {
    mode: 'workspace-write';
    workspaceRoot: string;
};
/** Classify established DSH refusals without interpreting error messages.
 */
export declare function fileWriteRefusal(error: unknown): 'version-conflict' | 'access-denied' | undefined;
/** Confirm exact UTF-8 bytes under the caller's existing lock and verification policy.
 * A failed verification preserves the original write error. Receipt writes may use a
 * different cancellation signal from verification; neither signal is replaced here.
 */
export declare function writeConfirmed(fs: FileSystem, target: FsTarget, text: string, intent: FsWriteIntent, signal: AbortSignal | undefined, access: ProjectWriteAccess, options?: {
    readSignal?: AbortSignal;
    verify?: (read: (limit?: number) => Promise<void>) => Promise<FsVersion>;
    refusal?: (error: unknown, category: 'version-conflict' | 'access-denied') => unknown;
}): Promise<{
    version: FsVersion | undefined;
}>;
/** Publish through DSH without overlapping a guarded read in this project.
 */
export declare function writeProjectText(fs: FileSystem, target: FsTarget, text: string, intent: FsWriteIntent, signal: AbortSignal | undefined, access: ProjectWriteAccess, owner?: SourceAccess): Promise<import("@deepseek-ai/dsh-fs").FsWriteOutcome>;
export {};
