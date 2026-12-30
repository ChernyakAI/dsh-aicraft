/**
 * FILE: plugin/src/step-execution/history.ts
 * DESCRIPTION: Read durable executor history independently of task state
 */
import { withSourceAccess } from '../dsh-integration/source-access.ts'
import { writeConfirmed } from '../dsh-integration/file-write.ts'
import { validate } from '../validation.ts'
import { messageOf, ownMessage, withUiMessage } from '../ui-message.ts'
import { diagnosticAccepted, diagnosticOperation, diagnosticPublication } from '../dsh-integration/diagnostics.ts'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import { join } from 'node:path'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { z } from 'zod'
import { readOptionalSourceText, targetFor, taskFileAbsent } from '../work-materials/artifact-files.ts'
import { assertProjectWritable } from '../task-management/queries.ts'
import { preparationSchema, runSchema } from './schemas.ts'
import type { RunView, TaskPreparation } from './types.ts'
import type { RunStore } from './ports.ts'
import { assertRunIdentity, advanceDispatch } from './domain/run-state.ts'
import { OperationRefusal } from '../operation-problem.ts'
/** Validate links across the complete history without changing legacy records or observation outcomes.
 */
function historySchema(taskId: string) {
  return z.array(runSchema).superRefine((runs, ctx) => {
    const attempts = new Set<string>()
    for (const [index, run] of runs.entries()) {
      if (run.taskId !== undefined && run.taskId !== taskId) ctx.addIssue({
        code: 'custom', path: [index, 'taskId'], message: 'Executor history belongs to a different task',
        params: { uiMessage: ownMessage({ key: 'reasonExecutorHistoryBelongsToADifferentTask' }) },
      })
      if (run.attemptId !== undefined) {
        if (attempts.has(run.attemptId)) ctx.addIssue({
          code: 'custom', path: [index, 'attemptId'], message: 'Executor history contains duplicate attempt IDs',
          params: { uiMessage: ownMessage({ key: 'reasonExecutorHistoryContainsDuplicateAttemptIDs' }) },
        })
        attempts.add(run.attemptId)
      }
    }
  })
}

/**
 * Publish the initial document through the task creator's staging directory.
 */
export function initialHistory(preparation: TaskPreparation): string {
  return serializeHistory([], validate(preparationSchema, preparation))
}

/** Keep the original root shape through every phase of dispatch and settlement.
 */
function serializeHistory(runs: RunView[], preparation: TaskPreparation | null) {
  return JSON.stringify(preparation ? { preparation, runs } : runs, null, 2) + '\n'
}

/**
 * START_METHOD_readRuns
 * Executor history is independent of the task state schema.
 */
export async function readRuns(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal) {
  return (await readHistory(fs, cwd, taskId, signal)).runs
}

/** Keep the validated list, target and write precondition from the same observation.
 */
export async function readHistory(fs: FileSystem, cwd: string, taskId: string, signal?: AbortSignal) {
  return diagnosticOperation({ path: 'src/step-execution/history.ts', method: 'readRuns' }, { projectPath: cwd, taskId: taskId }, async () => {
    if (typeof taskId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(taskId)) throw withUiMessage(new OperationRefusal('invalid-input', 'Invalid task identifier'), ownMessage({ key: 'reasonInvalidTaskIdentifier' }))
    const path = `.aicraft/tasks/${taskId}/runs.json`
    return withSourceAccess(fs, cwd, signal, async (access) => {
      const { target, info, text } = await readOptionalSourceText(fs, cwd, path, signal, access)
      if (text === undefined) {
        if (await taskFileAbsent(fs, cwd, path, signal, access)) return { target, info, runs: [] as RunView[], preparation: null }
        // Observation must remain unknown when the original history cannot be read.
        throw withUiMessage(new Error('Cannot resolve run history'), ownMessage({ key: 'taskReadSourceUnavailable' }))
      }
      const source: unknown = JSON.parse(text)
      const records = historySchema(taskId)
      if (Array.isArray(source)) return { target, info, runs: validate(records, source), preparation: null }
      const { runs, preparation } = validate(z.strictObject({ runs: records, preparation: z.unknown().nonoptional() }), source)
      try {
        const link = validate(z.object({ preparation: preparationSchema }), { preparation })
        return { target, info, runs, preparation: link.preparation }
      } catch (error) {
        if (!(error instanceof z.ZodError)) throw error
        const failure = new OperationRefusal('state-conflict', path + ': ' + error.message, { cause: error })
        return { target, info, runs, preparation: null, preparationIssue: withUiMessage(failure, messageOf(error)!) }
      }
    })

  })
}
// END_METHOD_readRuns

/**
 * Persist only established facts under the existing project lock.
 */
export function createRunStore(fs: FileSystem, waitMs: number): RunStore {
  return {
    read: (context, taskId, signal) => readRuns(fs, context.projectRoot, taskId, signal),
    /**
     * Hold the existing project lock across attempt lookup and publication; lock release can still fail.
     */
    transaction: (context, taskId, signal, operation) => diagnosticOperation({ path: 'src/step-execution/history.ts' },
      { workspaceId: context.workspaceId, projectPath: context.projectRoot, taskId }, () => withFileLock(join(context.projectRoot, '.aicraft'), async () => {
        signal.throwIfAborted()
        return operation({
          read: () => readHistory(fs, context.projectRoot, taskId, signal),
          /**
           * Publish validated run facts without changing the original attempt links.
           */
          async save(run) {
            validate(runSchema, run)
            if (run.taskId !== undefined && run.taskId !== taskId) throw withUiMessage(new Error('The run must belong to the original task'), ownMessage({ key: 'reasonTheRunMustBelongToTheOriginalTask' }))
            const { target, info, runs, preparation, preparationIssue } = await readHistory(fs, context.projectRoot, taskId)
            if (preparationIssue) throw preparationIssue
            const index = runs.findIndex(item => item.id === run.id)
            if (index >= 0) {
              assertRunIdentity(runs[index]!, run)
              if (run.dispatch) advanceDispatch(runs[index]!, run.dispatch)
              runs[index] = run
            } else {
              if (run.taskId === undefined) throw withUiMessage(new Error('New records require their original task identity'), ownMessage({ key: 'reasonNewRecordsRequireTheirOriginalTaskIdentity' }))
              if (runs.some(item => item.attemptId === run.attemptId)) throw withUiMessage(new Error('The original attempt is already registered'), ownMessage({ key: 'reasonTheOriginalAttemptIsAlreadyRegistered' }))
              runs.push(run)
            }
            await assertProjectWritable(fs, context.projectRoot, new AbortController().signal, {
              code: 'state-conflict', message: 'Run history cannot be changed while multiple tasks are open',
              uiMessage: ownMessage({ key: 'reasonRunHistoryCannotBeChangedWhileMultipleTasksAreOpen' }),
            })
            const path = `.aicraft/tasks/${taskId}/runs.json`
            const current = await targetFor(fs, context.projectRoot, path)
            if (current.targetKey !== target.targetKey || (await fs.stat(current))?.version !== info?.version) {
              throw withUiMessage(new OperationRefusal('version-conflict', 'The file changed while reading; reload it'),
                ownMessage({ key: 'reasonTheFileChangedWhileReadingReloadIt', details: [path] }))
            }
            // Retain a known native receipt even when the original preparation signal was cancelled.
            diagnosticAccepted({ runId: run.id, taskId, sessionId: run.sessionId })
            const text = serializeHistory(runs, preparation)
            await diagnosticPublication(() => writeConfirmed(fs, target, text, info
              ? { kind: 'replaceIfVersion', version: info.version } : { kind: 'createIfAbsent' }, undefined,
            { mode: 'workspace-write', workspaceRoot: context.projectRoot }, { readSignal: signal,
              refusal: (error, category) => new OperationRefusal(category,
                error instanceof Error ? error.message : String(error), { cause: error }),
            }), target, 'writeText')
          },
        })
      }, { waitMs })),
  }
}
