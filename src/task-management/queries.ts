/**
 * FILE: plugin/src/task-management/queries.ts
 * DESCRIPTION: Read task data without modifying project files
 */
import { withSourceAccess, type SourceAccess } from '../dsh-integration/source-access.ts'
import { taskIdPattern } from './identifier.ts'
import { OpenTaskConflict } from './creation-result.ts'
import { settingsIdPattern } from '../project-settings/identifier.ts'
import { validate } from '../validation.ts'
import { ownMessage, withUiMessage, messageOf, messageParts, externalMessage } from '../ui-message.ts'
import { OperationRefusal } from '../operation-problem.ts'
import { diagnosticAccepted, diagnosticEvent, diagnosticFailure, diagnosticOperation, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import { z } from 'zod'
import { parse,type ParseError } from 'jsonc-parser'
import { processSchema } from '../project-settings/schemas.ts'
import { readRuns } from '../step-execution/history.ts'
import { confirmAbsent, projectDirectory, readDirectory, readSourceText, targetFor, taskFileAbsent } from '../work-materials/artifact-files.ts'
import { stateSchema } from './schemas.ts'
import { actualCurrentStep, currentStepOf } from './state.ts'
import { AMBIGUOUS_TASKS_MESSAGE,type TaskData,type TaskDataSnapshot,type TaskReadIssue } from './types.ts'
type ObserveVersion = (path: string, version: FsVersion | undefined) => void
/** Only the server composing project data needs to distinguish an absent collection from an empty one.
 */
type TaskDiscovery = TaskDataSnapshot & { collectionMissing: boolean }

/** Read one verified task source and expose its version for launch, assignment or transition.
 */
async function readTaskSource(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal,
  observe?: ObserveVersion, owner?: SourceAccess) {
  const { text, version } = await readSourceText(fs, cwd, path, signal, undefined, owner)
  observe?.(path, version)
  return text
}

/**
 * START_METHOD_assertProjectWritable
 * Recheck task states under the writer lock and explain any established conflict.
 */
export async function assertProjectWritable(fs: FileSystem, cwd: string, signal: AbortSignal, conflict?: TaskReadIssue): Promise<void> {
  return diagnosticOperation({ path: 'src/task-management/queries.ts', method: 'assertProjectWritable' }, { projectPath: cwd }, async () => {
    const { states, openTasks, issues, collectionMissing } = await readTaskStates(fs, cwd, signal)
    if (collectionMissing) await verifyMissingCollection(fs, cwd, signal)
    if (openTasks.length > 1) {
      // Route and title failures can explain an established refusal, but cannot prevent independent writes.
      for (const state of states) {
        try {
          await readTaskProcess(fs, cwd, state, signal)
        } catch (error) {
          signal.throwIfAborted()
          issues.push(collectedIssue(error))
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
 * Read just the requested directory, independently of other tasks, histories and the panel selection.
 */
export async function lookupTask(fs: FileSystem, cwd: string, taskId: string, signal: AbortSignal) {
  return diagnosticOperation({ path: 'src/task-management/queries.ts' }, { projectPath: cwd, taskId }, async () => {
    signal.throwIfAborted()
    if (!taskIdPattern.test(taskId)) throw diagnosticRejection(new OperationRefusal('invalid-input',
      'taskId must contain 1–128 ASCII letters, digits, hyphens or underscores, starting with a letter or digit.'))
    diagnosticAccepted({ taskId })
    const directory = `.aicraft/tasks/${taskId}`
    try {
      if (!await projectDirectory(fs, cwd, directory, signal).catch((error) => {
        signal.throwIfAborted()
        const issue = taskReadIssue(error, `${directory}: `)
        throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
      })) {
        throw new OperationRefusal('not-found', `Task '${taskId}' was not found in this project.`)
      }
      const state = await readTaskState(fs, cwd, taskId, signal)
      const statuses = new Map(state.stepStates.map(step => [step.id, step.status]))
      return { taskId, title: state.title, status: state.status,
        stepStates: state.process.steps.map(({ id }) => ({ id, status: statuses.get(id)! })) }
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof OperationRefusal) throw diagnosticRejection(error)
      const issue = taskReadIssue(error, `${directory}: `)
      throw diagnosticRejection(new OperationRefusal(issue.code, issue.message, { cause: error }))
    }
  })
}

/**
 * START_METHOD_readTaskState
 * Read validated task data with its title for callers requiring a complete task.
 */
export async function readTaskState(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal, observe?: ObserveVersion) {
  const state = await readTaskRoute(fs, cwd, taskId, signal, observe)
  const { title, issue } = await readTaskTitle(fs, cwd, state, signal)
  if (issue) throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: issue.cause }), issue.uiMessage)
  return { ...state, taskTitle: title, title }
}
// END_METHOD_readTaskState

/**
 * START_METHOD_readTaskRoute
 * Validate the saved state and its process without reading the task request.
 */
export async function readTaskRoute(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal, observe?: ObserveVersion) {
  return diagnosticOperation({ path: 'src/task-management/queries.ts', method: 'readTaskRoute' }, { projectPath: cwd, taskId }, async () => {
    const state = await readSavedTaskState(fs, cwd, taskId, signal, observe)
    return { ...state, process: await readTaskProcess(fs, cwd, state, signal, observe) }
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
    if (!settingsIdPattern.test(state.taskType)) throw withUiMessage(new OperationRefusal('state-conflict', 'taskType must name a process file'), ownMessage({ key: 'reasonTaskTypeMustNameAProcessFile' }))
    return state
  } catch (error) {
    signal?.throwIfAborted()
    if (observe && error instanceof OperationRefusal && error.code === 'version-conflict') throw error
    const issue = taskReadIssue(error, `${source}: `)
    throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
  }
}

/** Share the saved-process decision with operations that may materialize a legacy route.
 */
export async function savedProcessFile(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal, owner?: SourceAccess) {
  return withSourceAccess(fs, cwd, signal, async (access) => {
    const path = `.aicraft/tasks/${taskId}/process.json`
    const target = await targetFor(fs, cwd, path, signal)
    const info = await fs.stat(target, signal)
    if (!info && !await taskFileAbsent(fs, cwd, path, signal, access)) {
      throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The saved task process is unavailable'),
        ownMessage({ key: 'taskReadSourceUnavailable', details: [path] }))
    }
    return { target, info }
  }, owner)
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
    return await withSourceAccess(fs, cwd, signal, async (access) => {
      const { info: saved } = await savedProcessFile(fs, cwd, taskId, signal, access)
      const processPath = saved ? savedProcessPath : `.aicraft/config/processes/${state.taskType}.jsonc`
      source = processPath
      if (!saved) observe?.(savedProcessPath, undefined)
      const errors: ParseError[] = []
      const route = parse(await readTaskSource(fs, cwd, processPath, signal, observe, access), errors, { allowTrailingComma: true })
      if (errors.length) throw withUiMessage(new OperationRefusal('state-conflict', 'Task process contains invalid JSONC'), ownMessage({ key: 'reasonTaskProcessContainsInvalidJSONC' }))
      let process
      try { process = validate(processSchema, route) }
      catch (error) { throw new OperationRefusal('state-conflict', error instanceof Error ? error.message : String(error), { cause: error }) }
      const ids = process.steps.map(step => step.id)
      source = `${statePath} ↔ ${processPath}`
      if (state.stepStates.length !== ids.length || state.stepStates.some(step => !ids.includes(step.id))) throw withUiMessage(new OperationRefusal('state-conflict', 'stepStates must match the process steps'), ownMessage({ key: 'reasonStepStatesMustMatchTheProcessSteps' }))
      return process
    })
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

/** Resolve the collection for discovery and ID checks without treating a broken path as empty.
 */
export async function taskCollection(fs: FileSystem, cwd: string, signal: AbortSignal, owner?: SourceAccess) {
  return withSourceAccess(fs, cwd, signal, async (access) => {
    const path = '.aicraft/tasks'
    const parent = await projectDirectory(fs, cwd, '.aicraft', signal, access)
    if (!parent) return undefined
    const target = await targetFor(fs, cwd, path, signal)
    const info = await fs.stat(target, signal)
    if (info) return { target, info }
    if (await fs.lstat(path, { cwd }, signal)) throw withUiMessage(new Error('Cannot resolve task directory'),
      ownMessage({ key: 'taskReadSourceUnavailable' }))
    await confirmAbsent(fs, cwd, path, parent, signal, access)
    return undefined
  }, owner)
}

/** Reject an absent collection that reappeared during a composite read. Never retry discovery.
 */
export async function verifyMissingCollection(fs: FileSystem, cwd: string, signal: AbortSignal) {
  const path = '.aicraft/tasks'
  try {
    if (await taskCollection(fs, cwd, signal)) throw withUiMessage(
      new Error('The task directory appeared during the project read'),
      ownMessage({ key: 'taskReadSourceUnavailable' }))
  } catch (error) {
    signal.throwIfAborted()
    const issue = taskReadIssue(error, `${path}: `)
    throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
  }
}

/** Enumerate task directories under the project, reporting an invalid root separately.
 */
async function listTaskIds(fs: FileSystem, cwd: string, signal: AbortSignal, observe?: ObserveVersion) {
  const path = '.aicraft/tasks'
  try {
    return await withSourceAccess(fs, cwd, signal, async (access) => {
      const collection = await taskCollection(fs, cwd, signal, access)
      observe?.(path, collection?.info.version)
      if (!collection) return undefined
      if (collection.info.type !== 'directory') return null
      const entries = await readDirectory(fs, cwd, path, collection.target, signal, collection.info.version, access)
      return entries.filter(entry => entry.type === 'directory' && !entry.name.startsWith('.')).map(entry => entry.name)
    })
  } catch (error) {
    signal.throwIfAborted()
    const issue = taskReadIssue(error, `${path}: `)
    throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
  }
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
        issues.push(collectedIssue(error))
      }
    }
    return { states, openTasks: states.filter(state => state.status === 'open'), issues, collectionMissing: ids === undefined }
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
    const request = await readTaskSource(fs, cwd, path, signal)
    return { title: request.match(/^#[ \t]+(\S.*)$/m)?.[1]?.trim() || state.taskIdentifier }
  } catch (error) {
    signal?.throwIfAborted()
    return { title: state.taskIdentifier, issue: collectedIssue(error, `${path}: `) }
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
): Promise<TaskDiscovery> {
  return diagnosticOperation<TaskDiscovery>({ path: 'src/task-management/queries.ts', method: 'readTaskSnapshot' }, { projectPath: cwd }, async () => {
    const { states, openTasks: openStates, issues, collectionMissing } = await readTaskStates(fs, cwd, signal)
    const tasks: TaskData[] = []
    for (const state of states) {
      signal.throwIfAborted()
      const taskId = state.taskIdentifier
      let process
      try {
        process = await readTaskProcess(fs, cwd, state, signal)
      } catch (error) {
        signal.throwIfAborted()
        issues.push(collectedIssue(error))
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
    return { kind, tasks: kind === 'invalid' ? [] : openTasks, allTasks: tasks, openTasks, issues, collectionMissing }

  }).catch((error) => {
    signal.throwIfAborted()
    const issue = taskReadIssue(error)
    throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage)
  })
}
// END_METHOD_readTaskSnapshot

/** Preserve the original failure before a task read returns an issue instead of throwing.
 */
function collectedIssue(error: unknown, prefix = ''): TaskReadIssue {
  const issue = taskReadIssue(error, prefix)
  diagnosticEvent('task.read-issue', { code: issue.code, message: issue.message, error: diagnosticFailure(error) },
    { path: 'src/task-management/queries.ts' })
  return issue
}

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
    related: [...primary.uiMessage.related ?? [],
      ...issues.filter(issue => issue !== primary).flatMap(issue => messageParts(issue.uiMessage))],
  })
}

/** Combine task and history failures before considering a single open task.
 */
export function creationRestriction(snapshot: Pick<TaskDataSnapshot, 'openTasks' | 'issues'>) {
  const refusal = taskSnapshotRefusal(snapshot)
  const task = snapshot.openTasks[0]
  if (!task) return refusal
  return new OpenTaskConflict(refusal ?? withUiMessage(
    new OperationRefusal('state-conflict', `This project already has an open task: ${task.id}.`),
    ownMessage({ key: 'taskAlreadyOpen', params: { id: task.id } })))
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
export function taskReadIssue(error: unknown, prefix = ''): TaskReadIssue {
  if (error instanceof Error && (error.name === 'AbortError' || 'code' in error && error.code === 'FS_ABORTED')) throw error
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
