/**
 * FILE: plugin/src/client/logic/project-observation.ts
 * DESCRIPTION: Coordinate one panel context's initial read, change stream and explicit refreshes
 */
import type { ProjectChange, ProjectView } from 'dsh-aicraft/types'
import { projectReader } from './project-sync.ts'

/** Read and follow the selected project, with independent cancellation.
 */
export interface ProjectObservationPorts {
  followProject(workspaceId: string, taskId: string | null, signal: AbortSignal): AsyncIterable<ProjectChange>
  loadProject(workspaceId: string, signal: AbortSignal): Promise<ProjectView>
}

interface Observation<Context> extends ProjectObservationPorts {
  workspaceId: string
  taskId: string | null
  connected: boolean
  capture(): Context
  publish(value: ProjectView, context: Context, ready: boolean): boolean
  failed(error: unknown, context: Context, last: boolean): boolean
  frame(value: ProjectChange, artifactsChanged: boolean, settingsChanged: boolean, ready: boolean): void
  watchFailed(error: unknown): void
}

/**
 * Keep the stream independent of read failures and cancel both when the context ends.
 */
export function observeProject<Context>(options: Observation<Context>) {
  const { workspaceId, taskId, followProject } = options
  const controller = new AbortController()
  let watching = false, synchronized = false
  const reader = projectReader<ProjectView, Context>(
    signal => options.loadProject(workspaceId, signal), controller.signal, () => options.connected,
    (value, context) => {
      if (options.publish(value, context, watching)) synchronized = true
    },
    (error, context, last) => {
      if (options.failed(error, context, last)) synchronized = false
    },
  )
  const read = () => reader(options.capture())
  const start = () => {
    read()
    if (controller.signal.aborted) return
    void (async () => {
      try {
        for await (const frame of followProject(workspaceId, taskId, controller.signal)) {
          if (controller.signal.aborted) return
          const artifactPath = (path: string) => path.startsWith('.aicraft/knowledge-base')
            || (taskId !== null && new RegExp(`^\\.aicraft/tasks/${taskId}/[a-z][a-z0-9-]*(?:/|$)`).test(path))
          const projectChanged = frame.kind === 'ready' || frame.paths.some(path => !path.startsWith('$git/') && !artifactPath(path))
          watching = true
          if (frame.kind === 'ready') synchronized = false
          // A read started before an incremental update must not overwrite that newer snapshot field.
          if (projectChanged || (reader.pending() && (frame.branch !== undefined || frame.counts.length > 0))) read()
          const artifactsChanged = frame.kind === 'ready' || frame.paths.some(artifactPath) || projectChanged
          const settingsChanged = frame.kind === 'ready' || frame.paths.some(path => path.startsWith('.aicraft/config/') || path === '.aicraft/project-rules.md' || path === '.aicraft/agent-rules.md')
          options.frame(frame, artifactsChanged, settingsChanged, synchronized)
        }
      } catch (error) {
        watching = false
        if (!controller.signal.aborted) {
          options.watchFailed(error)
        }
      }
    })()
  }
  return { start, read, close: () => controller.abort() }
}
