/**
 * FILE: plugin/src/client/project-observation.ts
 * DESCRIPTION: Coordinate one panel context's initial read, change stream and explicit refreshes
 */
import type { PanelFace } from './panel.tsx'
import type { ProjectView, SessionActivity, TaskView } from 'dsh-aicraft/types'
import { projectReader } from './project-sync.ts'

type Activity = Record<string, SessionActivity & { completed: string }>
interface Observation<Context> extends Pick<PanelFace, 'loadProject' | 'followProject'> {
  workspaceId: string
  taskId: string | null
  connected: boolean
  capture(): Context
  publish(value: ProjectView, context: Context): boolean
  failed(error: unknown, context: Context): boolean
  setSnapshot(update: (previous: ProjectView | null) => ProjectView | null): void
  setSessionActivity(update: (previous: Activity) => Activity): void
  setWatchReady(ready: boolean): void
  watchFailed(error: unknown): void
  artifactsChanged(): void
  settingsChanged(): void
  finishRefresh(): void
}

/**
 * Keep the stream independent of read failures and cancel both when the context ends.
 */
export function observeProject<Context>(options: Observation<Context>) {
  const { workspaceId, taskId, followProject, setSnapshot, setSessionActivity, setWatchReady } = options
  const controller = new AbortController()
  let watching = false, synchronized = false
  const reader = projectReader<ProjectView, Context>(
    signal => options.loadProject(workspaceId, signal), controller.signal, () => options.connected,
    (value, context) => {
      if (!options.publish(value, context)) return
      synchronized = true
      setWatchReady(watching)
    },
    (error, context) => {
      if (!options.failed(error, context)) return
      synchronized = false
      setWatchReady(false)
    },
    options.finishRefresh,
  )
  const read = () => reader(options.capture())
  read()
  void (async () => {
    try {
      for await (const frame of followProject(workspaceId, taskId, controller.signal)) {
        if (controller.signal.aborted) return
        const artifactPath = (path: string) => path.startsWith('.aicraft/knowledge-base')
          || (taskId !== null && new RegExp(`^\\.aicraft/tasks/${taskId}/[a-z][a-z0-9-]*(?:/|$)`).test(path))
        const projectChanged = frame.kind === 'ready' || frame.paths.some(path => !path.startsWith('$git/') && !artifactPath(path))
        watching = true
        if (frame.kind === 'ready') { synchronized = false; setWatchReady(false) }
        // A read started before an incremental update must not overwrite that newer snapshot field.
        if (projectChanged || (reader.pending() && (frame.branch !== undefined || frame.counts.length > 0))) read()
        if (frame.branch !== undefined) setSnapshot(previous => previous && ({ ...previous, branch: frame.branch! }))
        if (frame.counts.length) setSnapshot((previous) => {
          if (!previous) return previous
          const update = (task: TaskView) => ({ ...task, steps: task.steps.map((step) => {
            const count = frame.counts.find(value => value.taskId === task.id && value.stepId === step.id)
            return count ? { ...step, artifactCount: count.count, artifactIssue: count.issue,
              artifactIssueMessage: count.issueMessage } : step
          }) })
          return { ...previous, task: { ...previous.task, tasks: previous.task.tasks.map(update), allTasks:
             previous.task.allTasks.map(update) } }
        })
        if (frame.kind === 'ready' || frame.paths.some(artifactPath) || projectChanged) options.artifactsChanged()
        if (frame.kind === 'ready' || frame.paths.some(path => path.startsWith('.aicraft/config/') || path === '.aicraft/project-rules.md' || path === '.aicraft/agent-rules.md')) options.settingsChanged()
        if (frame.sessions.length) setSessionActivity((previous) => {
          const next = { ...previous }
          for (const activity of frame.sessions) next[activity.id] = { ...activity, completed: activity.running ? previous[activity.id]?.completed ?? '' : activity.revision }
          return JSON.stringify(previous) === JSON.stringify(next) ? previous : next
        })
        setWatchReady(synchronized)
      }
    } catch (error) {
      watching = false
      if (!controller.signal.aborted) {
        setWatchReady(false)
        options.watchFailed(error)
      }
    }
  })()
  return { read, close: () => controller.abort() }
}
