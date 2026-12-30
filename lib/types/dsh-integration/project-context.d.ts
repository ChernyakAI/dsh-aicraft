import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
/** Treat the active execution host's entire placeholder store as reserved.
 */
export declare function remoteDirectory(ctx: Context, directory: string): boolean;
/** The supplied directory is only a precondition. Always use the registry's own path.
 */
export declare function resolveProject(ctx: Context, workspaceId: string, mainDirectory: string): string;
/** Use the actual session owner, or require unique directory ownership for an unattached session.
 */
export declare function workspaceForAgent(ctx: Context, agent: Agent): Promise<string>;
/** Archive holds the workspace write queue while requesting stop. Let factory cancellation
 * release its writer without waiting for a queued attachment behind that archive.
 */
export declare function attachSession(workspace: {
    attachSession(id: Agent['session']['id']): Promise<void>;
}, id: Agent['session']['id'], signal?: AbortSignal): Promise<void>;
