/**
 * FILE: plugin/src/client/logic/task-creation.ts
 * DESCRIPTION: Retain each creation attempt independently of project snapshots
 */
import type { Notice } from '../notice.ts'
import type { RemoteErrorDetailsMap } from '@deepseek-ai/dsh-typert-protocol'
import type { CreateTaskRequest,TaskCreationConfirmation } from 'dsh-aicraft/types'

/** Create a task through the shared server operation.*/
export interface TaskCreationPorts {
  createTask(workspaceId: string, request: CreateTaskRequest): Promise<TaskCreationConfirmation>
}

/** Local attempt identity, its admission hold and separately read result.
 */
export interface TaskCreationAttempt {
  workspaceId: string
  taskIdentifier: string
  request: CreateTaskRequest
  sequence: number
  outcome: 'sending' | 'created' | 'not-created' | 'unknown'
  confirmation: TaskCreationConfirmation | null
  reason: Notice | null
  check: TaskCreationCheck | null
  blockedByOpenTasks?: boolean
}

/** Accept a restriction only from the typed refusal for the submitted task.
 */
export function creationRefusal(error: unknown, taskIdentifier: string) {
  const failure = error as { code?: string; details?: RemoteErrorDetailsMap['aicraft/task-not-created'] } | null
  return failure?.code === 'aicraft/task-not-created' && failure.details?.outcome === 'not-created'
    && failure.details.taskIdentifier === taskIdentifier ? failure.details : undefined
}

/** Find the most recent attempt without discarding earlier project/task pairs. */
export function latestCreation(attempts: Record<string, TaskCreationAttempt>, workspaceId: string): TaskCreationAttempt | undefined {
  return Object.values(attempts).filter(attempt => attempt.workspaceId === workspaceId)
    .sort((left, right) => right.sequence - left.sequence)[0]
}

import { externalMessage, messageOf, type UiMessage } from '../../ui-message.ts'
import type { ProjectView,TaskCreationCheck } from '../../dsh-integration/types.ts'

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
  | { outcome: 'unknown'; reason: Notice }
  | { outcome: 'not-created'; reason: Notice; blockedByOpenTasks: boolean }

/** Identify attempts still awaiting a usable project read.*/
export function awaitingCreation(attempt?: TaskCreationAttempt): boolean {
  return (attempt?.outcome === 'created' || attempt?.outcome === 'unknown') && attempt.check?.outcome !== 'found'
}

/** A known conflict needs a fresh snapshot but never a check for publication.
 */
function needsRead(attempt?: TaskCreationAttempt): boolean {
  return awaitingCreation(attempt) || attempt?.blockedByOpenTasks === true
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
      return attempt && needsRead(attempt)
        ? { workspaceId, taskIdentifier: attempt.taskIdentifier, sequence: attempt.sequence } : null
    },
    /**
     * Reject stale reads before publishing either outcome. Only the unknown block owns its read error.
     */
    reconcile(workspaceId: string, key: CreationKey | null, project: ProjectView | null, error?: unknown) {
      if (!key) return needsRead(latestCreation(records, workspaceId)) ? null : { select: null, explainInCheck: false }
      const attempt = current(key)
      if (workspaceId !== key.workspaceId || !attempt || !needsRead(attempt)) return null
      if (attempt.outcome === 'not-created') {
        // The accepted snapshot takes over admission in the same model publication.
        if (project) save({ ...attempt, blockedByOpenTasks: false })
        return { select: null, explainInCheck: false }
      }
      const check = project ? checkTaskCreation(workspaceId, key.taskIdentifier, project)
        : checkTaskCreation(workspaceId, key.taskIdentifier, null, error instanceof Error ? error.message : String(error), messageOf(error))
      save({ ...attempt, check })
      return { select: check.outcome === 'found' ? key.taskIdentifier : null, explainInCheck: attempt.outcome === 'unknown' }
    },
  }
}
