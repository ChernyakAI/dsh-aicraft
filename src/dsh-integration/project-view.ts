/**
 * FILE: plugin/src/dsh-integration/project-view.ts
 * DESCRIPTION: Compose project readiness, task data, history and material counts
 */
import { messageOf, externalMessage, ownMessage, messageParts } from '../ui-message.ts'
import { diagnosticOperation, diagnosticRejection } from './diagnostics.ts'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type Subprocess from '@deepseek-ai/dsh-subprocess'
import { readProjectReadiness } from '../project-settings/project.ts'
import { readHistory } from '../step-execution/history.ts'
import { readExecutionInputs } from '../step-execution/prompts.ts'
import { readTaskSnapshot, taskReadIssue, creationRestriction, verifyMissingCollection } from '../task-management/queries.ts'
import { OpenTaskConflict } from '../task-management/creation-result.ts'
import { creationFailureReason } from '../operation-problem.ts'
import { artifactSummary } from '../work-materials/artifact-files.ts'
import type { ProjectConfig } from './config.ts'
import { currentBranch } from './git.ts'
import type { ProjectView,TaskSnapshot,TaskView } from './types.ts'
/**
 * START_METHOD_readProject
 * Read preparation, current branch, process choices and the current task.
 * @param fs - DSH filesystem.
 * @param subprocess - DSH process provider for read-only Git commands.
 * @param cwd - Canonical local project directory.
 * @param config - Operation limits.
 * @param signal - Caller cancellation.
 * @returns Project readiness and task state.
 */
export async function readProject(
  fs: FileSystem,
  subprocess: Subprocess,
  cwd: string,
  config: ProjectConfig,
  signal: AbortSignal,
  purpose?: 'creation',
): Promise<ProjectView> {
  return diagnosticOperation({ path: 'src/dsh-integration/project-view.ts', method: 'readProject' }, { projectPath: cwd }, async () => {
    const { task, restriction, collectionMissing } = await projectTasks(fs, cwd, signal)
    const branch = await currentBranch(subprocess, cwd, config, signal)
    let readiness
    try {
      const result = await readProjectReadiness(fs, cwd, signal, restriction)
      if (collectionMissing) await verifyMissingCollection(fs, cwd, signal)
      if (purpose === 'creation' && result.refusal) throw diagnosticRejection(result.refusal)
      readiness = result.readiness
    } catch (error) {
      signal.throwIfAborted()
      if (purpose !== 'creation' || !(restriction instanceof OpenTaskConflict) || error === restriction) throw error
      // A failed readiness probe does not undo the open-task observation.
      throw diagnosticRejection(new OpenTaskConflict(creationFailureReason(error)))
    }
    const result: ProjectView = { ...readiness, branch, executionIssue: null, task }
    if (task.kind === 'task') {
      const current = task.tasks[0]!
      const step = current.steps.find(item => item.id === current.currentStep)
      if (step) {
        try { await readExecutionInputs(fs, cwd, current.id, step.role, signal) }
        catch (error) {
          signal.throwIfAborted()
          result.executionIssue = error instanceof Error ? error.message : String(error)
          result.executionIssueMessage = messageOf(error) ?? externalMessage('executionInputsUnavailable', error)
        }
      }
    }
    return result

  })
}
// END_METHOD_readProject

/**
 * Add history and material counts, projecting owner-reported issues to the panel's text format.
 */
export async function readTaskView(fs: FileSystem, cwd: string, signal: AbortSignal): Promise<TaskSnapshot> {
  return (await projectTasks(fs, cwd, signal)).task
}

/** Retain typed history failures through the creation decision, projecting only panel fields for Remote.
 */
async function projectTasks(fs: FileSystem, cwd: string, signal: AbortSignal) {
  const snapshot = await readTaskSnapshot(fs, cwd, signal, false)
  const allTasks: TaskView[] = []
  const issues = [...snapshot.issues]
  for (const task of snapshot.allTasks) {
    const path = `.aicraft/tasks/${task.id}/runs.json`
    let history: Pick<TaskView, 'runs' | 'preparation' | 'preparationIssue'> = { runs: null, preparation: null }
    try {
      const { runs, preparation, preparationIssue } = await readHistory(fs, cwd, task.id, signal)
      history = { runs, preparation, ...(preparationIssue ? { preparationIssue: preparationIssue.uiMessage } : {}) }
    } catch (error) {
      signal.throwIfAborted()
      const issue = taskReadIssue(error, `${path}: `)
      const descriptor = messageOf(error)
      const heading = ownMessage({ key: 'runHistoryReadFailed', params: { path } })
      issue.uiMessage = descriptor ? { ...heading, related: messageParts(descriptor) }
        : { ...heading, details: [error instanceof Error ? error.message : String(error)] }
      issues.push(issue)
    }
    const steps = await Promise.all(task.steps.map(async step => ({
      ...step, ...await artifactSummary(fs, cwd, `.aicraft/tasks/${task.id}/${step.id}`, signal),
    })))
    allTasks.push({ ...task, ...history, steps })
  }
  const tasks = allTasks.filter(task => task.status === 'open')
  const task: TaskSnapshot = { kind: issues.length ? 'invalid' : snapshot.kind, ambiguous: snapshot.openTasks.length > 1,
    tasks: issues.length ? [] : tasks, allTasks, issues: issues.map(issue => issue.message),
    issueMessages: issues.map(issue => issue.uiMessage) }
  return {
    task, collectionMissing: snapshot.collectionMissing,
    restriction: creationRestriction({ openTasks: snapshot.openTasks, issues }),
  }
}
