/**
 * FILE: plugin/src/step-execution/models.ts
 * DESCRIPTION: Save task step model assignments after native validation
 */
import { OperationRefusal } from '../operation-problem.ts'
import { writeConfirmed } from '../dsh-integration/file-write.ts'
import { validate } from '../validation.ts'
import { ownMessage, withUiMessage } from '../ui-message.ts'
import { diagnosticOperation, diagnosticPublication, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { join } from 'node:path'
import { readRuns } from '../step-execution/history.ts'
import { hasActiveRun } from '../step-execution/runs.ts'
import { modelAssignmentSchema } from '../step-execution/schemas.ts'
import type { RunModel,RunView } from '../step-execution/types.ts'
import { readTaskSnapshot,readTaskState } from '../task-management/queries.ts'
import { targetFor } from '../work-materials/artifact-files.ts'
import { type processSchema } from '../project-settings/schemas.ts'
import type { z } from 'zod'
type ProcessStep = z.infer<typeof processSchema>['steps'][number]
/**
 * START_METHOD_setStepModel
 * Persist a task-specific model assignment without changing project templates.
 */
export async function setStepModel(
  fs: FileSystem,
  waitMs: number,
  isActive: (run: RunView) => boolean | Promise<boolean>,
  cwd: string,
  taskId: string,
  stepId: string,
  input: RunModel,
  signal: AbortSignal,
  resolveModel: (model: RunModel, signal: AbortSignal) => Promise<RunModel>,
): Promise<void> {
  return diagnosticOperation({ path: 'src/step-execution/models.ts', method: 'setStepModel' }, { projectPath: cwd, taskId: taskId, stepId: stepId }, async () => {
    await changeAssignment(fs, waitMs, isActive, cwd, taskId, stepId, signal, () => {
      const model = validate(modelAssignmentSchema, input)
      return async (step) => {
        await resolveModel(model, signal)
        step.model = model
      }
    })
  })
}
// END_METHOD_setStepModel

/** Fence a task step assignment with the project lock and saved process version.*/
async function changeAssignment(fs: FileSystem, waitMs: number, isActive: (run: RunView) => boolean | Promise<boolean>,
  cwd: string, taskId: string, stepId: string, signal: AbortSignal,
  validateChange: () => (step: ProcessStep) => void | Promise<void>): Promise<void> {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId) || !/^[a-z][a-z0-9-]*$/.test(stepId)) throw diagnosticRejection(withUiMessage(new Error('Invalid task or step ID'), ownMessage({ key: 'reasonInvalidTaskOrStepID' })))
  const change = validateChange()
  await targetFor(fs, cwd, `.aicraft/tasks/${taskId}/process.json`, signal)
  await withFileLock(join(cwd, '.aicraft'), async () => {
    const snapshot = await readTaskSnapshot(fs, cwd, signal)
    if (snapshot.kind !== 'task' || snapshot.tasks[0]?.id !== taskId) throw diagnosticRejection(withUiMessage(new Error('Only the open, unambiguous task can be changed'), ownMessage({ key: 'reasonOnlyTheOpenUnambiguousTaskCanBeChanged' })))
    const path = `.aicraft/tasks/${taskId}/process.json`
    const target = await targetFor(fs, cwd, path, signal)
    const info = await fs.lstat(path, { cwd }, signal)
    if (info && info.type !== 'file') throw diagnosticRejection(withUiMessage(new Error('Task process must be a regular file'), ownMessage({ key: 'reasonTaskProcessMustBeARegularFile' })))
    const conflict = () => diagnosticRejection(withUiMessage(
      new OperationRefusal('version-conflict', 'Task process changed while loading; refresh before saving'),
      ownMessage({ key: 'reasonTaskProcessChangedWhileLoadingRefreshBeforeSaving' })))
    const state = await readTaskState(fs, cwd, taskId, signal, (source, version) => {
      if (source === path && version !== info?.version) throw conflict()
    })
    const runs = await readRuns(fs, cwd, taskId, signal)
    if (await hasActiveRun(runs, isActive)) {
      throw diagnosticRejection(withUiMessage(new Error('Wait for the task executor before changing its model'),
        ownMessage({ key: 'reasonWaitForTheTaskExecutorBeforeChangingItsModel' })))
    }
    const index = state.process.steps.findIndex(step => step.id === stepId)
    if (index < 0) throw diagnosticRejection(withUiMessage(new Error('Step is missing from the task process'), ownMessage({ key: 'reasonStepIsMissingFromTheTaskProcess' })))
    const step = state.process.steps[index]!
    await change(step)
    if ((await targetFor(fs, cwd, path, signal)).targetKey !== target.targetKey) throw conflict()
    const content = JSON.stringify(state.process, null, 2) + '\n'
    await diagnosticPublication(() => writeConfirmed(fs, target, content, info ? { kind: 'replaceIfVersion', version: info.version }
      : { kind: 'createIfAbsent' }, signal, { mode: 'workspace-write', workspaceRoot: cwd }, { readSignal: signal }), target, 'writeText')
  }, { waitMs: waitMs })

}
