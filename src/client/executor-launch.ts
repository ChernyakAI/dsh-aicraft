/**
 * FILE: plugin/src/client/executor-launch.ts
 * DESCRIPTION: Retain the latest executor attempt per task and own its explicit verification
 */
import type { ProjectView, RunModel, RunView, VerificationRequest } from '../types.ts'
import type { PanelFace } from './panel.tsx'
import { notice, type Notice } from './messages.ts'
import { OperationPresentationError } from './operation-result.ts'

type Address = { workspaceId: string; taskId: string; stepId: string; attemptId: string }
type Attempt = Address & (
  | { outcome: 'waiting' }
  | { outcome: 'confirmed'; run: RunView; refresh: 'pending' | 'failed' | 'seen' }
  | { outcome: 'rejected'; reason: Notice }
  | { outcome: 'unknown'; reason: Notice; verification?: VerificationRequest; result?: Notice; checkError?: Notice }
)
type CheckPorts = Pick<PanelFace, 'loadMaterial' | 'openMaterial' | 'observeRun'>
const key = (workspaceId: string, taskId: string) => JSON.stringify([workspaceId, taskId])

/** Own synchronous attempt identity across renders and publish immutable panel snapshots.
 */
export function executorLaunches(publish: (snapshot: ReadonlyMap<string, Attempt>) => void) {
  let records = new Map<string, Attempt>()
  let checking: AbortController | undefined
  const save = (attempt: Attempt) => {
    records = new Map(records).set(key(attempt.workspaceId, attempt.taskId), attempt)
    publish(records)
  }
  /** End only the explicit read, retaining its original address.
   */
  const cancel = () => {
    checking?.abort()
    checking = undefined
  }

  /** Send once, retaining the command result independently of visibility and project reads.
   */
  async function start(workspaceId: string, taskId: string, stepId: string, model: RunModel | null, send: PanelFace['startStep']) {
    cancel()
    const address = { workspaceId, taskId, stepId, attemptId: crypto.randomUUID() }
    const waiting = { ...address, outcome: 'waiting' as const }
    save(waiting)
    let result: Attempt
    try {
      const run = await send(workspaceId, taskId, stepId, model, address.attemptId)
      result = { ...address, outcome: 'confirmed', run, refresh: 'pending' }
    } catch (error) {
      if (error instanceof OperationPresentationError) {
        result = error.verification
          ? { ...address, outcome: 'unknown', reason: notice(error), verification: error.verification }
          : { ...address, outcome: 'rejected', reason: notice(error) }
      } else result = { ...address, outcome: 'unknown', reason: notice(error, { key: 'outcomeUnknown' }) }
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
  async function check(original: Attempt, title: string, ports: CheckPorts, refresh: () => void) {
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
        save({ ...original, checkError: undefined, result: notice({ key: 'launchDocumentReadable' }) })
      } else {
        const observed = await ports.observeRun(workspaceId, taskId, null, attemptId, request.signal)
        if (!current()) return
        save({ ...original, checkError: undefined, result: notice({ key: 'launchFound',
          params: { outcome: observed.initialOutcome.state, availability: observed.availability.executor.state } }) })
        refresh()
      }
    } catch (error) {
      if (current()) save({ ...original, checkError: notice(error) })
    } finally {
      if (checking === request) checking = undefined
    }
  }
  return { start, cancel, check, capture }
}

export type LaunchSnapshot = ReadonlyMap<string, Attempt>
export const selectedLaunch = (snapshot: LaunchSnapshot, workspaceId: string, taskId: string) => snapshot.get(key(workspaceId, taskId))
