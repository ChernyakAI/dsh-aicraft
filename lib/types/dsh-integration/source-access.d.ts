/**
 * FILE: plugin/src/dsh-integration/source-access.ts
 * DESCRIPTION: Coordinate guarded source observations with AICraft file publication
 */
import type { FileSystem } from '@deepseek-ai/dsh-fs';
/** An explicit owner for awaited file operations inside one coordinated transaction.
 */
export type SourceAccess = Readonly<{
    projectKey: string;
    active: boolean;
}>;
/** Keep one complete source observation or publication at a time in the canonical project.
 * External changes remain subject to the native target and version checks.
 */
export declare function withSourceAccess<T>(fs: FileSystem, cwd: string, signal: AbortSignal | undefined, operation: (access: SourceAccess) => Promise<T>, owner?: SourceAccess): Promise<T>;
