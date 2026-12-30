/**
 * FILE: plugin/src/client/logic/executor-launch.ts
 * DESCRIPTION: Retain the latest executor attempt per task and own its explicit verification
 */
import type { MaterialDocument, ProjectView, RunModel, RunObservation, RunView, VerificationRequest } from '../../types.ts'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { OperationPresentationError } from '../operation-result.ts'

type Address = { workspaceId: string; taskId: string; stepId: string; attemptId: string }
export type LaunchAttempt = Address & (
  | { outcome: 'waiting' }
  | { outcome: 'confirmed'; run: RunView; refresh: 'pending' | 'failed' | 'seen' }
  | { outcome: 'rejected'; reason: Notice }
  | { outcome: 'unknown'; reason: Notice; verification?: VerificationRequest; result?: Notice; checkError?: Notice }
)
type WaitingAttempt = Extract<LaunchAttempt, { outcome: 'waiting' }>
/** Submit an executor start with its original attempt identity.*/
export interface ExecutorStartPorts {
  startStep(workspaceId: string, taskId: string, stepId: string, model: RunModel | null, attemptId: string): Promise<RunView>
}

/** Verify an original launch or open its original document.*/
export interface ExecutorCheckPorts {
  /** Cancel explicit verification independently of history navigation.*/
  observeRun(workspaceId: string, taskId: string, runId: string | null, attemptId: string | null,
    signal?: AbortSignal): Promise<RunObservation>
  loadMaterial(workspaceId: string, path: string, signal: AbortSignal): Promise<MaterialDocument>
  openMaterial(workspaceId: string, workspaceTitle: string, path: string, preview?: MaterialDocument): void
}
const key = (workspaceId: string, taskId: string) => JSON.stringify([workspaceId, taskId])

/** Own synchronous attempt identity and retain records for the panel model.
 */
export function executorLaunches() {
  const records = new Map<string, LaunchAttempt>()
  let checking: AbortController | undefined
  const save = (attempt: LaunchAttempt) => { records.set(key(attempt.workspaceId, attempt.taskId), attempt) }
  const selected = (workspaceId: string, taskId: string) => records.get(key(workspaceId, taskId))
  /** End only the explicit read, retaining its original address.
   */
  const cancel = () => {
    checking?.abort()
    checking = undefined
  }

  /** Establish the original identity before occupying the command queue.
   */
  function begin(workspaceId: string, taskId: string, stepId: string): WaitingAttempt {
    cancel()
    const address = { workspaceId, taskId, stepId, attemptId: crypto.randomUUID() }
    const waiting = { ...address, outcome: 'waiting' as const }
    save(waiting)
    return waiting
  }

  /** Submit the admitted attempt after publishing the occupied command queue.*/
  async function start(waiting: WaitingAttempt, model: RunModel | null, send: ExecutorStartPorts['startStep']) {
    const { workspaceId, taskId, stepId, attemptId } = waiting
    const address = { workspaceId, taskId, stepId, attemptId }
    let result: LaunchAttempt
    try {
      const run = await send(workspaceId, taskId, stepId, model, attemptId)
      result = { ...address, outcome: 'confirmed', run, refresh: 'pending' }
    } catch (error) {
      if (error instanceof OperationPresentationError) {
        result = error.verification
          ? { ...address, outcome: 'unknown', reason: snapshotNotice(error), verification: { ...error.verification } }
          : { ...address, outcome: 'rejected', reason: snapshotNotice(error) }
      } else result = { ...address, outcome: 'unknown', reason: snapshotNotice(notice(error, { key: 'outcomeUnknown' })) }
    }
    if (records.get(key(workspaceId, taskId)) === waiting) save(result)
  }

  /** Only a read begun after confirmation can settle its refresh, including a bounded retry.
   */
  function capture(workspaceId: string) {
    const pending = [...records.values()].filter(item => item.workspaceId === workspaceId
      && item.outcome === 'confirmed' && item.refresh !== 'seen')
    return (project: ProjectView | null) => {
      for (const original of pending) {
        const attempt = records.get(key(workspaceId, original.taskId))
        if (attempt?.outcome !== 'confirmed' || attempt.attemptId !== original.attemptId || attempt.refresh === 'seen') continue
        const task = project?.task.allTasks.find(item => item.id === attempt.taskId)
        const found = task?.runs?.some(run => run.id === attempt.run.id && run.sessionId === attempt.run.sessionId
          && run.attemptId === attempt.attemptId && run.stepId === attempt.stepId)
        const refresh = found ? 'seen' : 'failed'
        if (attempt.refresh !== refresh) save({ ...attempt, refresh })
      }
    }
  }

  /** Apply a result only while both the attempt and this continuous view's latest check are current.
   */
  async function check(original: LaunchAttempt, title: string, ports: ExecutorCheckPorts, changed: () => void, refresh: () => void) {
    const { workspaceId, taskId, attemptId, stepId } = original
    const id = key(workspaceId, taskId)
    if (original.outcome !== 'unknown' || records.get(id) !== original) return
    cancel()
    const request = new AbortController()
    checking = request
    const current = () => checking === request && records.get(id) === original
    try {
      const target = original.verification
      if (target && (target.workspaceId !== workspaceId || target.taskId !== taskId
        || target.attemptId !== undefined && target.attemptId !== attemptId || target.operation === 'task')) throw { key: 'verificationForeign' }
      if (target?.operation === 'material') {
        const root = `.aicraft/tasks/${taskId}`
        if (target.path !== `${root}/process.json` && target.path !== `${root}/${stepId}/input-prompt.md`) throw { key: 'verificationForeign' }
        const document = await ports.loadMaterial(workspaceId, target.path, request.signal)
        if (!current()) return
        if (document.path !== target.path) throw { key: 'verificationForeign' }
        ports.openMaterial(workspaceId, title, target.path, document)
        save({ ...original, checkError: undefined, result: snapshotNotice({ key: 'launchDocumentReadable' }) })
        changed()
      } else {
        const observed = await ports.observeRun(workspaceId, taskId, null, attemptId, request.signal)
        if (!current()) return
        save({ ...original, checkError: undefined, result: snapshotNotice({ key: 'launchFound',
          params: { outcome: observed.initialOutcome.state, availability: observed.availability.executor.state } }) })
        changed()
        if (checking === request) refresh()
      }
    } catch (error) {
      if (current()) {
        save({ ...original, checkError: snapshotNotice(error) })
        changed()
      }
    } finally {
      if (checking === request) checking = undefined
    }
  }
  return { begin, start, cancel, check, capture, selected }
}
