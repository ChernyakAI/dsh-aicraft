/**
 * FILE: plugin/src/dsh-integration/mcp-panel-observer.ts
 * DESCRIPTION: Maintain one MCP observation through sequential native stream openings
 */
import type { ConnectionHandle, ClientRemote } from '@deepseek-ai/dsh-api-remotes/client'
import type { McpPanelSnapshot } from '../mcp-access/mcp-profile-data.ts'

/** Serialize replacement streams across view lifetimes; DSH still owns carrier recovery.
 */
export function mcpPanelObserver(
  connection: Pick<ConnectionHandle, 'generation'>,
  remote: Pick<ClientRemote, '$stream'>,
  open: (signal: AbortSignal) => AsyncIterable<McpPanelSnapshot>,
): (signal: AbortSignal) => AsyncIterable<McpPanelSnapshot> {
  let closing = Promise.resolve()
  return async function* (signal) {
    await closing
    let previous: string | undefined
    let delay = 1000
    while (!signal.aborted) {
      await connected(connection, signal)
      if (signal.aborted) return
      const stream = remote.$stream<McpPanelSnapshot>({
        name: 'AICraft MCP connections', open,
        ended: () => new Error('MCP panel updates ended'),
      })
      let disposal: Promise<void> | undefined
      const close = () => disposal ??= closing = stream.dispose()
      const cancel = () => { void close().catch(() => {}) }
      signal.addEventListener('abort', cancel, { once: true })
      let healthySince: number | undefined
      let generationSignal: AbortSignal | undefined
      const endHealthy = () => {
        if (healthySince !== undefined && Date.now() - healthySince >= 30_000) delay = 1000
        healthySince = undefined
      }
      let connectionGeneration = connection.generation.getSnapshot()
      const unsubscribe = connection.generation.subscribe(() => {
        const next = connection.generation.getSnapshot()
        if (next !== connectionGeneration) endHealthy()
        connectionGeneration = next
      })
      try {
        const iterator = stream[Symbol.asyncIterator]()
        while (!signal.aborted) {
          const item = await iterator.next()
          if (signal.aborted || item.done) break
          const frame = item.value
          if (frame.signal.aborted) continue
          if (generationSignal !== frame.signal) {
            endHealthy()
            generationSignal?.removeEventListener('abort', endHealthy)
            generationSignal = frame.signal
            generationSignal.addEventListener('abort', endHealthy, { once: true })
          }
          if (frame.value.state === 'available') healthySince ??= Date.now()
          else endHealthy()
          const key = JSON.stringify(frame.value)
          if (key !== previous) {
            previous = key
            yield frame.value
          }
          if (!signal.aborted && !frame.signal.aborted) frame.accept()
          if (frame.value.state === 'unavailable') break
        }
      } catch (error) {
        if (!signal.aborted) {
          const code = (error as { code?: unknown })?.code
          const known = ['gateway/internal', 'gateway/service-unavailable', 'gateway/protocol',
            'gateway/peer-disposed', 'remote-access/denied']
          console.warn('AICraft MCP observation interrupted; reopening', {
            code: typeof code === 'string' && known.includes(code) ? code : 'unclassified',
          })
        }
      } finally {
        endHealthy()
        generationSignal?.removeEventListener('abort', endHealthy)
        unsubscribe()
        signal.removeEventListener('abort', cancel)
        await close()
      }
      if (signal.aborted) return
      await pause(delay, signal)
      delay = Math.min(delay * 2, 30_000)
    }
  }
}

/** Await a native connection notification without opening requests while disconnected.
 */
async function connected(connection: Pick<ConnectionHandle, 'generation'>, signal: AbortSignal): Promise<void> {
  if (signal.aborted || connection.generation.getSnapshot() !== undefined) return
  await new Promise<void>((resolve) => {
    let unsubscribe = () => {}
    const finish = () => { unsubscribe(); signal.removeEventListener('abort', finish); resolve() }
    const inspect = () => { if (connection.generation.getSnapshot() !== undefined) finish() }
    unsubscribe = connection.generation.subscribe(inspect)
    signal.addEventListener('abort', finish, { once: true })
    if (signal.aborted) finish()
    else inspect()
  })
}

/** Own one cancellable failure pause and leave no timer in an intact stream.
 */
async function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return
  await new Promise<void>((resolve) => {
    const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve() }
    const timer = setTimeout(finish, milliseconds)
    signal.addEventListener('abort', finish, { once: true })
    if (signal.aborted) finish()
  })
}
