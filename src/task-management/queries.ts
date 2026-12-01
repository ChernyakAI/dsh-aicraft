/**
 * FILE: plugin/src/task-management/queries.ts
 * DESCRIPTION: Read task data without modifying project files
 */
import { validate } from '../validation.ts'
import { ownMessage, withUiMessage, messageOf, externalMessage } from '../ui-message.ts'
import { OperationRefusal } from '../step-execution/application/observe-run.ts'
import { diagnosticOperation, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import { z } from 'zod'
import { parse,type ParseError } from 'jsonc-parser'
import { processSchema } from '../project-settings/schemas.ts'
import { readRuns } from '../step-execution/history.ts'
import { targetFor } from '../work-materials/artifact-files.ts'
import { stateSchema } from './schemas.ts'
import { actualCurrentStep, currentStepOf } from './state.ts'
import { AMBIGUOUS_TASKS_MESSAGE,type TaskData,type TaskDataSnapshot,type TaskReadIssue } from './types.ts'
type ObserveVersion = (path: string, version: FsVersion | undefined) => void

/** Capture the version of the file used for the launch, and reject a change during its read.*/
async function readTaskSource(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal, observe?: ObserveVersion) {
  const target = await targetFor(fs, cwd, path, signal)
  if (!observe) return fs.readText(target, signal)
  const before = (await fs.stat(target, signal))?.version
  const text = await fs.readText(target, signal)
  if (before === undefined || before !== (await fs.stat(await targetFor(fs, cwd, path, signal), signal))?.version) {
    throw withUiMessage(new OperationRefusal('version-conflict', 'Task data changed during launch preparation'),
      ownMessage({ key: 'reasonTaskDataChangedDuringLaunch' }))
  }
  observe(path, before)
  return text
}

/**
 * START_METHOD_assertProjectWritable
 * Recheck task states under the writer lock and explain any established conflict.
 */
export async function assertProjectWritable(fs: FileSystem, cwd: string, signal: AbortSignal, conflict?: TaskReadIssue): Promise<void> {
  return diagnosticOperation({ path: 'src/task-management/queries.ts', method: 'assertProjectWritable' }, { projectPath: cwd }, async () => {
    const { states, openTasks, issues } = await readTaskStates(fs, cwd, signal)
    if (openTasks.length > 1) {
      // Route and title failures can explain an established refusal, but cannot prevent independent writes.
      for (const state of states) {
        try {
          await readTaskProcess(fs, cwd, state, signal)
        } catch (error) {
          signal.throwIfAborted()
          issues.push(taskReadIssue(error))
        }
        const { issue } = await readTaskTitle(fs, cwd, state, signal)
        if (issue) issues.push(issue)
      }
    }
    const refusal = taskSnapshotRefusal({ openTasks, issues }, conflict)
    if (refusal) throw diagnosticRejection(refusal)
  })
}
// END_METHOD_assertProjectWritable

/**
 * START_METHOD_readTaskState
 * Read validated task data with its title for callers requiring a complete task.
 */
export async function readTaskState(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal) {
  const state = await readTaskRoute(fs, cwd, taskId, signal)
  const { title, issue } = await readTaskTitle(fs, cwd, state, signal)
  if (issue) throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: issue.cause }), issue.uiMessage)
  return { ...state, taskTitle: title, title }
}
// END_METHOD_readTaskState

/**
 * START_METHOD_readTaskRoute
 * Validate the saved state and its process without reading the task request.
 */
export async function readTaskRoute(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal) {
  return diagnosticOperation({ path: 'src/task-management/queries.ts', method: 'readTaskRoute' }, { projectPath: cwd, taskId }, async () => {
    const state = await readSavedTaskState(fs, cwd, taskId, signal)
    return { ...state, process: await readTaskProcess(fs, cwd, state, signal) }
  })
}
// END_METHOD_readTaskRoute

/**
 * Read and validate the authoritative state file independently of the task's route.
 */
export async function readSavedTaskState(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal, observe?: ObserveVersion) {
  const source = `.aicraft/tasks/${taskId}/state.json`
  try {
    const state = parseState(await readTaskSource(fs, cwd, source, signal, observe))
    if (state.taskIdentifier !== taskId) throw withUiMessage(new OperationRefusal('state-conflict', 'taskIdentifier must match the task directory'), ownMessage({ key: 'reasonTaskIdentifierMustMatchTheTaskDirectory' }))
    // taskType is data, never an unchecked path supplied to the filesystem.
    if (!/^[a-z][a-z0-9-]*$/.test(state.taskType)) throw withUiMessage(new OperationRefusal('state-conflict', 'taskType must name a process file'), ownMessage({ key: 'reasonTaskTypeMustNameAProcessFile' }))
    return state
  } catch (error) {
    signal?.throwIfAborted()
    if (observe && error instanceof OperationRefusal && error.code === 'version-conflict') throw error
    const issue = taskReadIssue(error, `${source}: `)
    throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
  }
}

/**
 * Resolve the saved or legacy process and check it against the state already read.
 */
export async function readTaskProcess(
  fs: FileSystem, cwd: string, state: Awaited<ReturnType<typeof readSavedTaskState>>, signal?: AbortSignal, observe?: ObserveVersion,
) {
  const taskId = state.taskIdentifier
  const root = `.aicraft/tasks/${taskId}`
  const statePath = `${root}/state.json`
  const savedProcessPath = `${root}/process.json`
  let source = savedProcessPath
  try {
    const saved = await fs.stat(await targetFor(fs, cwd, savedProcessPath, signal), signal)
    const processPath = saved ? savedProcessPath : `.aicraft/config/processes/${state.taskType}.jsonc`
    source = processPath
    if (!saved) observe?.(savedProcessPath, undefined)
    const errors: ParseError[] = []
    const route = parse(await readTaskSource(fs, cwd, processPath, signal, observe), errors, { allowTrailingComma: true })
    if (errors.length) throw withUiMessage(new OperationRefusal('state-conflict', 'Task process contains invalid JSONC'), ownMessage({ key: 'reasonTaskProcessContainsInvalidJSONC' }))
    let process
    try { process = validate(processSchema, route) }
    catch (error) { throw new OperationRefusal('state-conflict', error instanceof Error ? error.message : String(error), { cause: error }) }
    const ids = process.steps.map(step => step.id)
    source = `${statePath} ↔ ${processPath}`
    if (state.stepStates.length !== ids.length || state.stepStates.some(step => !ids.includes(step.id))) throw withUiMessage(new OperationRefusal('state-conflict', 'stepStates must match the process steps'), ownMessage({ key: 'reasonStepStatesMustMatchTheProcessSteps' }))
    return process
  } catch (error) {
    signal?.throwIfAborted()
    if (observe && error instanceof OperationRefusal && error.code === 'version-conflict') throw error
    const issue = taskReadIssue(error, `${source}: `)
    throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
  }
}

const invalidTaskDirectory: TaskReadIssue = {
  code: 'state-conflict', message: '.aicraft/tasks must be a directory', uiMessage: { key: 'taskDirectoryRequired' },
}

/**
 * Enumerate task directories under the project, reporting an invalid root separately.
 */
async function listTaskIds(fs: FileSystem, cwd: string, signal: AbortSignal, observe?: ObserveVersion): Promise<string[] | null> {
  const target = await targetFor(fs, cwd, '.aicraft/tasks', signal)
  const info = await fs.stat(target, signal)
  observe?.('.aicraft/tasks', info?.version)
  if (!info) return []
  if (info.type !== 'directory') return null
  return (await fs.listDir(target, signal))
    .filter(entry => entry.type === 'directory' && !entry.name.startsWith('.'))
    .map(entry => entry.name)
}

/**
 * START_METHOD_readTaskStates
 * Establish the open-task set and retain every state failure for writes and reconciliation.
 */
export async function readTaskStates(fs: FileSystem, cwd: string, signal: AbortSignal, observe?: ObserveVersion) {
  return diagnosticOperation({ path: 'src/task-management/queries.ts', method: 'readTaskStates' }, { projectPath: cwd }, async () => {
    const states: Awaited<ReturnType<typeof readSavedTaskState>>[] = []
    const issues: TaskReadIssue[] = []
    const ids = await listTaskIds(fs, cwd, signal, observe)
    if (ids === null) issues.push(invalidTaskDirectory)
    for (const taskId of ids ?? []) {
      signal.throwIfAborted()
      try {
        states.push(await readSavedTaskState(fs, cwd, taskId, signal, observe))
      } catch (error) {
        signal.throwIfAborted()
        if (observe && error instanceof OperationRefusal && error.code === 'version-conflict') throw error
        issues.push(taskReadIssue(error))
      }
    }
    return { states, openTasks: states.filter(state => state.status === 'open'), issues }
  }).catch((error) => {
    signal.throwIfAborted()
    if (observe && error instanceof OperationRefusal && error.code === 'version-conflict') throw error
    const issue = taskReadIssue(error)
    throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
  })
}
// END_METHOD_readTaskStates

/** Confirm the current route and the versions participating in the launch decision.*/
export async function readLaunchStage(fs: FileSystem, cwd: string, taskId: string, stepId: string, signal: AbortSignal) {
  const versions = new Map<string, FsVersion | undefined>()
  const observe: ObserveVersion = (path, version) => { versions.set(path, version) }
  const { openTasks, issues } = await readTaskStates(fs, cwd, signal, observe)
  const refusal = taskSnapshotRefusal({ openTasks, issues })
  if (refusal) throw refusal
  const state = openTasks[0]
  if (state?.taskIdentifier !== taskId || actualCurrentStep(state) !== stepId) {
    throw withUiMessage(new OperationRefusal('state-conflict', 'Only the current running stage can start an executor'),
      ownMessage({ key: 'reasonOnlyTheCurrentRunningStageCanStartAnExecutor' }))
  }
  const process = await readTaskProcess(fs, cwd, state, signal, observe)
  for (const [path, version] of versions) {
    if ((await fs.stat(await targetFor(fs, cwd, path, signal), signal))?.version !== version) {
      throw withUiMessage(new OperationRefusal('version-conflict', 'Task data changed during launch preparation'),
        ownMessage({ key: 'reasonTaskDataChangedDuringLaunch' }))
    }
  }
  return process.steps.find(step => step.id === stepId)!
}

/**
 * Resolve a legacy title and retain request failures independently of the validated task.
 */
async function readTaskTitle(
  fs: FileSystem,
  cwd: string,
  state: Pick<Awaited<ReturnType<typeof readTaskRoute>>, 'taskTitle' | 'taskIdentifier'>,
  signal?: AbortSignal,
): Promise<{ title: string; issue?: TaskReadIssue }> {
  if (state.taskTitle !== undefined) return { title: state.taskTitle }
  const path = `.aicraft/tasks/${state.taskIdentifier}/request.md`
  try {
    const request = await fs.readText(await targetFor(fs, cwd, path, signal), signal)
    return { title: request.match(/^#\s+(.+)$/m)?.[1]?.trim() || state.taskIdentifier }
  } catch (error) {
    signal?.throwIfAborted()
    return { title: state.taskIdentifier, issue: taskReadIssue(error, `${path}: `) }
  }
}

/**
 * START_METHOD_readTaskSnapshot
 * Establish open tasks from validated states before reading their routes.
 * State-based operations can defer legacy titles until a conflict is known.
 * @param fs - DSH filesystem provider.
 * @param cwd - Project directory in the provider's execution world.
 * @param signal - Caller cancellation.
 * @param validateHistory - Whether to validate saved run histories.
 * @param legacyTitles - Whether to resolve legacy titles for all reads or only to report failures alongside an open-task conflict.
 * @returns A task, an empty project, or explicit invalid/ambiguous state.
 */
export async function readTaskSnapshot(
  fs: FileSystem,
  cwd: string,
  signal: AbortSignal,
  validateHistory = true,
  legacyTitles: 'always' | 'on-conflict' = 'always',
): Promise<TaskDataSnapshot> {
  return diagnosticOperation<TaskDataSnapshot>({ path: 'src/task-management/queries.ts', method: 'readTaskSnapshot' }, { projectPath: cwd }, async () => {
    const { states, openTasks: openStates, issues } = await readTaskStates(fs, cwd, signal)
    const tasks: TaskData[] = []
    for (const state of states) {
      signal.throwIfAborted()
      const taskId = state.taskIdentifier
      let process
      try {
        process = await readTaskProcess(fs, cwd, state, signal)
      } catch (error) {
        signal.throwIfAborted()
        issues.push(taskReadIssue(error))
        if (state.status !== 'open') continue
      }
      const { title, issue } = legacyTitles === 'always' || openStates.length > 1
        ? await readTaskTitle(fs, cwd, state, signal)
        : { title: state.taskTitle ?? taskId }
      if (issue) issues.push(issue)
      tasks.push({
        id: taskId, title, status: state.status, updatedAt: state.updatedAt ?? null, processName: process?.name ?? null,
        currentStep: currentStepOf(state), createdBranch: state.createdBranch ?? null,
        steps: process?.steps.map(step => ({
          ...step, status: state.stepStates.find(item => item.id === step.id)!.status,
        })) ?? [],
      })
      if (process && validateHistory) {
        try {
          await readRuns(fs, cwd, taskId, signal)
        } catch (error) {
          signal.throwIfAborted()
          issues.push(taskReadIssue(error, `.aicraft/tasks/${taskId}/runs.json: `))
        }
      }
    }
    tasks.sort((a, b) => (b.updatedAt ? Date.parse(b.updatedAt) : -Infinity) - (a.updatedAt ? Date.parse(a.updatedAt) :
      -Infinity) || a.id.localeCompare(b.id))
    const openTasks = tasks.filter(task => task.status === 'open')
    const kind = issues.length ? 'invalid' : openTasks.length === 0 ? 'empty' : openTasks.length === 1 ? 'task' : 'ambiguous'
    return { kind, tasks: kind === 'invalid' ? [] : openTasks, allTasks: tasks, openTasks, issues }

  }).catch((error) => {
    signal.throwIfAborted()
    const issue = taskReadIssue(error)
    throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
  })
}
// END_METHOD_readTaskSnapshot

/**
 * Retain the established conflict and every read failure, choosing the most specific refusal code.
 */
export function taskSnapshotRefusal(
  snapshot: { openTasks: readonly unknown[]; issues: readonly TaskReadIssue[] },
  conflict: TaskReadIssue = { code: 'state-conflict', message: AMBIGUOUS_TASKS_MESSAGE, uiMessage: ownMessage({ key: 'ambiguousTasks' }) },
): OperationRefusal | undefined {
  const issues = snapshot.openTasks.length > 1 ? [conflict, ...snapshot.issues] : snapshot.issues
  const primary = issues.find(issue => issue.code === 'access-denied')
    ?? issues.find(issue => issue.code === 'dependency-unavailable')
    ?? issues[0]
  if (!primary) return undefined
  const message = issues.map(issue => issue.message).join('; ')
  const causes = issues.flatMap(issue => issue.cause === undefined ? [] : [issue.cause])
  const refusal = new OperationRefusal(primary.code, message, { cause: new AggregateError(causes, primary.message) })
  return withUiMessage(refusal, {
    ...primary.uiMessage,
    related: issues.filter(issue => issue !== primary).map(issue => issue.uiMessage),
  })
}

/**
 * Classify invalid saved state at the parser boundary, keeping filesystem failures outside it.
 */
function parseState(text: string) {
  try { return validate(stateSchema, JSON.parse(text)) }
  catch (error) { throw new OperationRefusal('state-conflict', error instanceof Error ? error.message : String(error), { cause: error }) }
}

/**
 * Classify typed failures and retain their localized explanations and original details.
 */
function taskReadIssue(error: unknown, prefix = ''): TaskReadIssue {
  const code = error instanceof OperationRefusal && ['access-denied', 'state-conflict', 'dependency-unavailable'].includes(error.code)
    ? error.code as TaskReadIssue['code']
    : error instanceof SyntaxError || error instanceof z.ZodError ? 'state-conflict'
      : error !== null && typeof error === 'object' && 'code' in error
        && ['FS_PERMISSION_DENIED', 'FS_SANDBOX_DENIED'].includes(String(error.code)) ? 'access-denied' : 'dependency-unavailable'
  const key = code === 'access-denied' ? 'taskReadAccessDenied'
    : code === 'dependency-unavailable' ? 'taskReadSourceUnavailable' : 'invalidTaskState'
  const uiMessage = messageOf(error) ?? externalMessage(key, error)
  return { code, uiMessage: { ...uiMessage, details: [prefix.trimEnd(), ...(uiMessage.details ?? [])].filter(Boolean) },
    message: prefix + (error instanceof Error ? error.message : String(error)), cause: error }
}
