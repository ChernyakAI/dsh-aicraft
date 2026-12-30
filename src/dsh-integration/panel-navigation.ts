/**
 * FILE: plugin/src/dsh-integration/panel-navigation.ts
 * DESCRIPTION: Restore the native AICraft tab across main-conversation navigation
 */
import { withUiMessage } from '../ui-message.ts'
import type { ISidebarRight } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/**
 * Observe navigation outside tab occurrences and own one cancellable reveal.
 * Visibility reports belong only to the currently mounted main conversation.
 */
export function mountPanelNavigation(sidebar: Pick<ISidebarRight, 'mounted' | 'openTab' | 'isFullscreen' | 'toggleExpanded'>) {
  let wanted = false
  let suspended = false
  let shown: SessionId | undefined
  let frame: number | undefined
  let disposed = false
  let pending: { target: SessionId; finish(error?: unknown): void } | undefined
  const interrupted = () => withUiMessage(new Error('Chat navigation was not confirmed'), { key: 'chatSelectionUnknown' })
  const cancel = (): void => {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
  }
  /** Restore only the mounted target and collapse an overlay before confirming selection.
   */
  const reveal = (): void => {
    cancel()
    const session = sidebar.mounted.getSnapshot()
    const intent = pending
    if (!wanted || session === undefined || disposed || intent && intent.target !== session) return
    // DSH publishes mounted before React creates the target session's store.
    frame = requestAnimationFrame(() => {
      frame = undefined
      if (disposed || !wanted || pending !== intent || sidebar.mounted.getSnapshot() !== session) return
      try {
        sidebar.openTab('aicraft')
        if (!intent || pending !== intent) return
        if (sidebar.isFullscreen()) {
          wanted = false
          shown = undefined
          sidebar.toggleExpanded()
        }
        if (sidebar.mounted.getSnapshot() !== session || sidebar.isFullscreen()) throw interrupted()
        intent.finish()
      } catch (error) {
        if (!intent) throw error
        intent.finish(error)
      }
    })
  }
  const unsubscribe = sidebar.mounted.subscribe(() => {
    shown = undefined
    if (pending && sidebar.mounted.getSnapshot() !== pending.target) pending.finish(interrupted())
    reveal()
  })
  return {
    /** Own the command and its synchronous mounted notification, including same-chat opens.
     */
    select(target: SessionId, signal: AbortSignal, open: () => void): Promise<void> {
      if (disposed || signal.aborted) return Promise.reject(signal.reason ?? interrupted())
      pending?.finish(interrupted())
      cancel()
      suspended = false
      wanted = true
      return new Promise<void>((resolve, reject) => {
        const abort = () => intent.finish(signal.reason)
        const intent = { target, finish(error?: unknown) {
          if (pending !== intent) return
          pending = undefined
          cancel()
          signal.removeEventListener('abort', abort)
          if (error) reject(error)
          else resolve()
        } }
        pending = intent
        signal.addEventListener('abort', abort, { once: true })
        try {
          open()
          if (pending === intent && frame === undefined) reveal()
        } catch (error) { intent.finish(error) }
      })
    },
    /** Explicit opening resumes restoration after a manual hide.*/
    open() { pending?.finish(interrupted()); suspended = false; wanted = true; reveal() },
    /** Ignore outgoing containers and distinguish a native open from an arriving visible tab.*/
    visibility(session: SessionId | undefined, visible: boolean, opened = false) {
      if (disposed || session === undefined || session !== sidebar.mounted.getSnapshot()) return
      if (visible) {
        shown = session
        // A visible arriving tab is not an explicit reopening after a hide.
        if (!suspended || opened) { suspended = false; wanted = true }
      } else if (shown === session) { shown = undefined; suspended = true; wanted = false; cancel(); pending?.finish(interrupted()) }
    },
    /** An explicit tab close cancels a reveal even before its first render.*/
    close(session: SessionId) {
      if (session !== sidebar.mounted.getSnapshot()) return
      shown = undefined; suspended = true; wanted = false; cancel(); pending?.finish(interrupted())
    },
    /** Release the connection's observation and deferred work.*/
    dispose() { disposed = true; pending?.finish(interrupted()); cancel(); unsubscribe() },
  }
}
