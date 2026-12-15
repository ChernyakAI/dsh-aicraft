/**
 * FILE: plugin/src/client/task-creation.ts
 * DESCRIPTION: Retain each creation attempt independently of project snapshots
 */
import type { Notice } from './messages.ts'
import type { CreateTaskRequest,TaskCreationConfirmation } from 'dsh-aicraft/types'

/** Local attempt identity and its separately read result. */
export interface TaskCreationAttempt {
  workspaceId: string
  taskIdentifier: string
  request: CreateTaskRequest
  sequence: number
  outcome: 'sending' | 'created' | 'not-created' | 'unknown'
  confirmation: TaskCreationConfirmation | null
  reason: Notice | null
  check: TaskCreationCheck | null
}

/** Preserve the Remote failure code and payload supplied by the generated adapter. */
export function isCreationRefusal(error: unknown, taskIdentifier: string): boolean {
  const failure = error as { code?: string; details?: { taskIdentifier?: string; outcome?: string } } | null
  return failure?.code === 'aicraft/task-not-created' && failure.details?.outcome === 'not-created'
    && failure.details.taskIdentifier === taskIdentifier
}

/** Find the most recent attempt without discarding earlier project/task pairs. */
export function latestCreation(attempts: Record<string, TaskCreationAttempt>, workspaceId: string): TaskCreationAttempt | undefined {
  return Object.values(attempts).filter(attempt => attempt.workspaceId === workspaceId)
    .sort((left, right) => right.sequence - left.sequence)[0]
}

import { externalMessage, messageOf, type UiMessage } from '../ui-message.ts'
import type { ProjectView,TaskCreationCheck } from '../dsh-integration/types.ts'

/**
 * Interpret an explicit fresh read in its original workspace, including closed tasks.
 */
export function checkTaskCreation(workspaceId: string, taskIdentifier: string, project: ProjectView | null,
  reason: string | null = null, reasonMessage?: UiMessage): TaskCreationCheck {
  if (!project || project.task.kind === 'invalid' || project.task.kind === 'ambiguous') return {
    outcome: 'unavailable', workspaceId, taskIdentifier, task: null,
    reasonMessage: reasonMessage ?? project?.task.issueMessages?.[0]
      ?? (reason ? externalMessage('projectReadFailed', reason) : { key: 'projectReadFailed' }),
    reason: reason ?? (project?.task.issues.join('; ') || 'Project state is unavailable'),
  }
  const task = project.task.allTasks.find(item => item.id === taskIdentifier) ?? null
  return { outcome: task ? 'found' : 'not-found', workspaceId, taskIdentifier, task, reason: null }
}

type CreationKey = Readonly<Pick<TaskCreationAttempt, 'workspaceId' | 'taskIdentifier' | 'sequence'>>
type CreationResult = { outcome: 'created'; confirmation: TaskCreationConfirmation }
  | { outcome: 'unknown' | 'not-created'; reason: Notice }

/** Identify attempts still awaiting a usable project read.*/
export function awaitingCreation(attempt?: TaskCreationAttempt): boolean {
  return (attempt?.outcome === 'created' || attempt?.outcome === 'unknown') && attempt.check?.outcome !== 'found'
}

/**
 * Keep command outcomes and checks for the lifetime of the panel, across observation changes.
 */
export function creationHistory(changed: (value: Record<string, TaskCreationAttempt>) => void) {
  let records: Record<string, TaskCreationAttempt> = {}
  let sequence = 0
  const save = (attempt: TaskCreationAttempt) => {
    records = { ...records, [JSON.stringify([attempt.workspaceId, attempt.taskIdentifier])]: attempt }
    changed(records)
  }
  const current = (key: CreationKey) => {
    const attempt = latestCreation(records, key.workspaceId)
    return attempt?.sequence === key.sequence && attempt.taskIdentifier === key.taskIdentifier ? attempt : undefined
  }
  return {
    /** Assign the identity before dispatch.*/
    start(workspaceId: string, request: CreateTaskRequest): CreationKey {
      const key = { workspaceId, taskIdentifier: request.taskIdentifier, sequence: ++sequence }
      save({ ...key, request, outcome: 'sending', confirmation: null, reason: null, check: null })
      return key
    },
    /** Apply only the original command's response.*/
    finish(key: CreationKey, result: CreationResult) {
      const attempt = current(key)
      if (attempt?.outcome !== 'sending') return false
      save({ ...attempt, ...result })
      return true
    },
    /** Bind once per read cycle, including its bounded retry.*/
    capture(workspaceId: string): CreationKey | null {
      const attempt = latestCreation(records, workspaceId)
      return attempt && awaitingCreation(attempt)
        ? { workspaceId, taskIdentifier: attempt.taskIdentifier, sequence: attempt.sequence } : null
    },
    /**
     * Reject stale reads before publishing either outcome. Only the unknown block owns its read error.
     */
    reconcile(workspaceId: string, key: CreationKey | null, project: ProjectView | null, error?: unknown) {
      if (!key) return awaitingCreation(latestCreation(records, workspaceId)) ? null : { select: null, explainInCheck: false }
      const attempt = current(key)
      if (workspaceId !== key.workspaceId || !attempt || !awaitingCreation(attempt)) return null
      const check = project ? checkTaskCreation(workspaceId, key.taskIdentifier, project)
        : checkTaskCreation(workspaceId, key.taskIdentifier, null, error instanceof Error ? error.message : String(error), messageOf(error))
      save({ ...attempt, check })
      return { select: check.outcome === 'found' ? key.taskIdentifier : null, explainInCheck: attempt.outcome === 'unknown' }
    },
  }
}
