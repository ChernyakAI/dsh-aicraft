import type { FileSystem, FsTarget, FsVersion } from '@deepseek-ai/dsh-fs';
import { type SourceAccess } from '../dsh-integration/source-access.ts';
/** Internal knowledge selection shared by discovery and the watch snapshot.
 */
export declare const KNOWLEDGE_ROOT = ".aicraft/knowledge-base";
/**
 * Recognize ordinary Markdown files for knowledge selection.
 */
export declare function isKnowledgeFile(name: string, type: string | undefined): boolean;
/**
 * START_METHOD_targetFor
 * Resolve only AICraft materials inside the registered project, including link targets.
 */
export declare function targetFor(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal): Promise<FsTarget>;
/** Capture the physical directory chain for one DSH read. Restoring a moved directory
 * can restore the file version too, even though the provider read a different copy.
 */
export declare function guardSource(fs: FileSystem, cwd: string, path: string, target: FsTarget, signal?: AbortSignal, version?: FsVersion, changed?: () => Error): Promise<() => Promise<FsVersion>>;
/** Confirm a negative lookup at the canonical parent without listing sibling tasks or templates.
 */
export declare function confirmAbsent(fs: FileSystem, cwd: string, path: string, parent: FsTarget, signal?: AbortSignal, owner?: SourceAccess): Promise<void>;
/** Return text only after checking its source, retaining the version for conditional writes.
 */
export declare function readSourceText(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal, source?: {
    target: FsTarget;
    version: FsVersion;
}, owner?: SourceAccess): Promise<{
    text: string;
    version: FsVersion;
}>;
/** Read an optional source from the same observation that establishes its write version.
 */
export declare function readOptionalSourceText(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal, owner?: SourceAccess): Promise<{
    target: FsTarget;
    info: undefined;
    text: undefined;
} | {
    target: FsTarget;
    info: import("@deepseek-ai/dsh-fs").FsInfo;
    text: string;
}>;
/** Check the directory itself even when DSH returns no children.
 */
export declare function readDirectory(fs: FileSystem, cwd: string, path: string, target: FsTarget | undefined, signal: AbortSignal, version?: FsVersion, owner?: SourceAccess): Promise<import("@deepseek-ai/dsh-fs").FsDirEntry[]>;
/** A missing optional file is meaningful only inside an accessible task directory.
 */
export declare function taskFileAbsent(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal, owner?: SourceAccess): Promise<boolean>;
/** Distinguish an absent component from an unavailable root, invalid parent or dangling link.
 */
export declare function projectDirectory(fs: FileSystem, cwd: string, directory: string, signal: AbortSignal, owner?: SourceAccess): Promise<FsTarget | null>;
/** Share bounded discovery: shallow knowledge selection, recursive stage materials.
 * Native DSH list failures propagate before selection.
 */
export declare function createArtifactScanner(fs: FileSystem, cwd: string, signal: AbortSignal, maxFiles?: number, firstOnly?: boolean): (path: string, depth?: number) => Promise<string[]>;
/**
 * START_METHOD_artifactSummary
 * Artifact discovery failures must not invalidate otherwise valid task state.
 */
export declare function artifactSummary(fs: FileSystem, cwd: string, path: string, signal: AbortSignal): Promise<{
    artifactCount: number | null;
    artifactIssue: string | null;
    artifactIssueMessage?: import('../ui-message.ts').UiMessage;
}>;
/**
 * START_METHOD_hasKnowledgeMaterials
 * Detect a first usable knowledge material without loading the corpus.
 */
export declare function hasKnowledgeMaterials(fs: FileSystem, cwd: string, signal: AbortSignal): Promise<boolean>;
