/**
 * FILE: plugin/src/dsh-integration/source-access.ts
 * DESCRIPTION: Coordinate guarded source observations with AICraft file publication
 */
import type { FileSystem } from '@deepseek-ai/dsh-fs'

const pending = new Map<string, Promise<void>>()

/** An explicit owner for awaited file operations inside one coordinated transaction.
 */
export type SourceAccess = Readonly<{ projectKey: string; active: boolean }>

/** Keep one complete source observation or publication at a time in the canonical project.
 * External changes remain subject to the native target and version checks.
 */
export async function withSourceAccess<T>(fs: FileSystem, cwd: string, signal: AbortSignal | undefined,
  operation: (access: SourceAccess) => Promise<T>, owner?: SourceAccess): Promise<T> {
  const root = await fs.resolve(cwd, { signal })
  const key = root.targetKey
  if (owner) {
    if (!owner.active || owner.projectKey !== key) throw new Error('The coordinated source access is no longer available for this project')
    signal?.throwIfAborted()
    return operation(owner)
  }
  const access = { projectKey: key, active: true }
  const previous = pending.get(key)
  const current = Promise.withResolvers<void>()
  const tail = previous?.then(() => current.promise) ?? current.promise
  pending.set(key, tail)
  const cancelled = Promise.withResolvers<never>()
  const abort = () => cancelled.reject(signal?.reason)
  try {
    signal?.throwIfAborted()
    signal?.addEventListener('abort', abort, { once: true })
    try { await Promise.race([previous, cancelled.promise]) }
    finally { signal?.removeEventListener('abort', abort) }
    signal?.throwIfAborted()
    return await operation(access)
  } finally {
    access.active = false
    current.resolve()
    // Cancellation while waiting must not allow the next operation to overtake the current owner.
    void tail.then(() => {
      if (pending.get(key) === tail) pending.delete(key)
    })
  }
}
