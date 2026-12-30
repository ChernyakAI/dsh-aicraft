/**
 * FILE: plugin/src/dsh-integration/project-context.ts
 * DESCRIPTION: Resolve registered workspaces and session-owned project paths
 */
import { ownMessage, withUiMessage } from '../ui-message.ts'
import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import { isAbsolute, relative, sep } from 'node:path'
import { realpathSync } from 'node:fs'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { OperationRefusal } from '../operation-problem.ts'

/** Treat the active execution host's entire placeholder store as reserved.
 */
export function remoteDirectory(ctx: Context, directory: string): boolean {
  const provider = ctx.get('execHostOption')
  if (!provider) return false
  const store: unknown = Reflect.get(provider, 'store')
  if (typeof store !== 'string' || !isAbsolute(store)) throw new Error('Cannot verify the DSH execution host store')
  const contains = (root: string) => {
    const path = relative(root, directory)
    return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)
  }
  if (contains(store)) return true
  try { return contains(realpathSync.native(store)) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

/** The supplied directory is only a precondition. Always use the registry's own path.
 */
export function resolveProject(ctx: Context, workspaceId: string, mainDirectory: string): string {
  const workspace = ctx.workspaceRegistry.get(brandString<WorkspaceId>(workspaceId))
  if (!workspace) throw withUiMessage(new OperationRefusal('not-found', 'The selected project is no longer registered in DSH'), ownMessage({ key: 'reasonTheSelectedProjectIsNoLongerRegisteredInDSH' }))
  const directory = ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)
  if (remoteDirectory(ctx, directory)) throw withUiMessage(new OperationRefusal('access-denied', 'Remote DSH workspaces are not supported'),
    ownMessage({ key: 'remoteProject' }))
  if (directory !== mainDirectory) throw withUiMessage(new OperationRefusal('state-conflict', 'The main project directory changed'),
    ownMessage({ key: 'mainDirectoryChanged' }))
  const cwd = ctx.fs.processPathFromHostPath(directory)
  if (cwd === undefined) throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The filesystem provider cannot read this project'), ownMessage({ key: 'reasonTheFilesystemProviderCannotReadThisProject' }))
  return cwd
}

/** Use the actual session owner, or require unique directory ownership for an unattached session.
 */
export async function workspaceForAgent(ctx: Context, agent: Agent): Promise<string> {
  const registry = ctx.workspaceRegistry
  const owner = registry.resolveBySession(agent.session.id)
  if (owner) return owner.id
  const matches = await registry.findByMainDirectory(agent.session.header.cwd!)
  if (matches.length !== 1) throw new OperationRefusal('access-denied', matches.length
    ? 'Multiple DSH projects share the session directory' : 'The session directory is not a registered DSH project')
  return matches[0].id
}

/** Archive holds the workspace write queue while requesting stop. Let factory cancellation
 * release its writer without waiting for a queued attachment behind that archive.
 */
export async function attachSession(workspace: { attachSession(id: Agent['session']['id']): Promise<void> },
  id: Agent['session']['id'], signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  const cancelled = Promise.withResolvers<void>()
  const abort = () => cancelled.reject(signal!.reason)
  signal?.addEventListener('abort', abort, { once: true })
  try { await Promise.race([workspace.attachSession(id), cancelled.promise]) }
  finally { signal?.removeEventListener('abort', abort) }
}
