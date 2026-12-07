/**
 * FILE: plugin/src/step-execution/prompts.ts
 * DESCRIPTION: Open saved prompts and compose defaults from current inputs
 */
import { ownMessage, withUiMessage } from '../ui-message.ts'
import { diagnosticPublication, diagnosticOperation, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { join } from 'node:path'
import { readRulesAndRole } from '../project-settings/rules.ts'
import { readTaskSnapshot,readTaskState,taskSnapshotRefusal } from '../task-management/queries.ts'
import { AMBIGUOUS_TASKS_MESSAGE } from '../task-management/types.ts'
import { hasKnowledgeMaterials } from '../work-materials/artifact-files.ts'
import { readMaterial,targetFor } from '../work-materials/materials.ts'
import type { MaterialDocument } from '../work-materials/types.ts'
import { OperationRefusal } from './application/observe-run.ts'
import type { MutationProgress } from './types.ts'

/**
 * Validate and read the same executor inputs for the panel and dispatch.
 * @param fs - DSH filesystem provider.
 * @param cwd - Registered project directory.
 * @param taskId - Task identity obtained from the current snapshot.
 * @param roleId - Role identity from the saved process.
 * @param signal - Caller cancellation.
 * @returns Current rules, role and task requirements.
 */
export async function readExecutionInputs(fs: FileSystem, cwd: string, taskId: string, roleId: string, signal: AbortSignal) {
  const read = async (path: string, missing: string): Promise<string> => {
    const target = await targetFor(fs, cwd, path, signal)
    const info = await fs.stat(target, signal)
    if (!info) throw withUiMessage(new Error(missing), ownMessage({ key: 'missingInput', params: { path } }))
    if (info.type !== 'file') throw withUiMessage(new Error(`Executor input must be a file: ${path}`), ownMessage({ key: 'reasonExecutorInputMustBeAFileValue0', params: { value0: path } }))
    const content = await fs.readText(target, signal)
    if (!content.trim()) throw withUiMessage(new Error(`Executor input must not be empty: ${path}`), ownMessage({ key: 'reasonExecutorInputMustNotBeEmptyValue0', params: { value0: path } }))
    return content
  }
  const { rules, role } = await readRulesAndRole(fs, cwd, roleId, signal)
  const requestPath = `.aicraft/tasks/${taskId}/request.md`
  const request = await read(requestPath, `Add task requirements in ${requestPath} before starting an executor.`)
  return { rules, role, request }
}

/**
 * START_METHOD_openStepPrompt
 * Open or create the editable prompt without creating a run.
 */
export async function openStepPrompt(
  fs: FileSystem,
  waitMs: number,
  cwd: string,
  taskId: string,
  stepId: string,
  signal: AbortSignal,
  beforeCreate?: () => Promise<void>,
  progress?: MutationProgress<MaterialDocument>,
): Promise<string> {
  return diagnosticOperation({ path: 'src/step-execution/prompts.ts', method: 'openStepPrompt' }, { projectPath: cwd, taskId: taskId, stepId: stepId }, async () => {
    return withFileLock(join(cwd, '.aicraft'), () => inputPrompt(fs, cwd, taskId, stepId, signal, undefined, beforeCreate, progress), { waitMs: waitMs })

  })
}
// END_METHOD_openStepPrompt

/**
 * START_METHOD_defaultStepPrompt
 * Generate editor defaults without changing the saved prompt or its version.
 */
export async function defaultStepPrompt(
  fs: FileSystem,
  waitMs: number,
  cwd: string,
  taskId: string,
  stepId: string,
  version: string,
  signal: AbortSignal,
): Promise<MaterialDocument> {
  return diagnosticOperation({ path: 'src/step-execution/prompts.ts', method: 'defaultStepPrompt' }, { projectPath: cwd, taskId: taskId, stepId: stepId }, async () => {
    if (!version) throw diagnosticRejection(withUiMessage(new OperationRefusal('invalid-input', 'The original file version is required'), ownMessage({ key: 'reasonTheOriginalFileVersionIsRequired' })))
    return withFileLock(join(cwd, '.aicraft'), async () => {
      const text = await inputPrompt(fs, cwd, taskId, stepId, signal, version)
      return { path: `.aicraft/tasks/${taskId}/${stepId}/input-prompt.md`, text, version, format: 'markdown' }
    }, { waitMs: waitMs })

  })
}
// END_METHOD_defaultStepPrompt

/** Compose stage scaffolding from verified task data without reading or publishing files.
 */
function composeAssignment(
  state: Awaited<ReturnType<typeof readTaskState>>,
  taskId: string,
  stepId: string,
  rules: string,
  role: string,
  request: string,
  hasKnowledge: boolean,
): string {
  const step = state.process.steps.find(item => item.id === stepId)!
  const outputPath = `.aicraft/tasks/${taskId}/${stepId}`
  const position = state.process.steps.indexOf(step)
  const completed = new Set(state.stepStates.filter(item => item.status === 'done').map(item => item.id))
  const previous = state.process.steps.slice(0, position).filter(item => completed.has(item.id))
  // Legacy and manual processes without language metadata use English scaffolding.
  const language = state.process.language ?? 'en'
  const labels = language === 'ru'
    ? { step: 'Этап', role: 'Роль', rules: 'Общие правила', assignment: 'Твоя задача', artifacts: 'Дополнительные материалы', knowledge: 'База знаний', directory: 'Рабочий каталог этапа', previous: 'Предыдущие этапы работы', request: 'Исходная постановка' }
    : { step: 'Step', role: 'Role', rules: 'Project rules', assignment: 'Your task', artifacts: 'Additional materials', knowledge: 'Knowledge base', directory: 'Stage working directory', previous: 'Previous work stages', request: 'Original request' }
  const firstInstruction = language === 'ru'
    ? 'Выполни первый этап в пределах назначенной роли по исходной постановке, правилам проекта и инструкции роли.'
    : 'Perform the first stage within your assigned role using the original request, project rules, and role instructions.'
  const searchInstruction = language === 'ru'
    ? 'Изучи подготовленные результаты завершённых этапов от ближайшего к самому раннему и найди задание своей роли. Входящий input-prompt.md прошлого этапа сам по себе не является результатом. Если ближайшая папка пуста, результатов или задания нет, продолжай поиск по более ранним завершённым этапам. Выполни найденное задание в пределах своей роли, сохраняя согласованные требования, контракты и архитектурные решения. После исчерпания поиска, при противоречии либо недоступности материала, необходимого для найденного задания, опиши проблему и запроси решение до зависимой работы.'
    : "Study the prepared results of completed stages from nearest to earliest to find your role's assignment. A previous stage's input-prompt.md alone is not its result. If the nearest directory is empty, results or an assignment are absent, continue searching earlier completed stages. Perform the found assignment within your role, preserving agreed requirements, contracts, and architectural decisions. If the search is exhausted, results conflict, or material needed for the found assignment is unavailable, describe the problem and request a decision before dependent work."
  const noPrevious = language === 'ru'
    ? 'Завершённых предшествующих этапов нет. Опиши проблему и запроси решение до зависимой работы.'
    : 'There are no completed preceding stages. Describe the problem and request a decision before dependent work.'
  // Keep each process entry on one line without translating or synthesizing metadata.
  const line = (value: string) => value.replace(/[\r\n]+/g, ' ')
  const assignment = position === 0
    ? `${labels.step}: ${step.title}\n${labels.role}: ${step.role}\n\n${request}\n\n${firstInstruction}`
    : `${labels.step}: ${step.title}\n${labels.role}: ${step.role}\n\n${labels.previous}:\n\n- ${labels.request}: \`.aicraft/tasks/${taskId}/request.md\`\n${previous.length ? previous.map(item => `- ${line(item.title)} — ${labels.role}: ${line(item.role)}${item.description ? ` — ${line(item.description)}` : ''} — \`.aicraft/tasks/${taskId}/${item.id}/\``).join('\n') : `\n${noPrevious}`}\n\n${searchInstruction}`
  return [
    `# AICraft: ${state.title}\n${labels.step}: ${step.title}\n${labels.role}: ${step.role}`,
    `## ${labels.rules}\n${rules}`, `## ${labels.role}\n${role}`,
    `## ${labels.assignment}\n${assignment}`,
    `## ${labels.artifacts}\n\n${hasKnowledge ? `${labels.knowledge}: \`.aicraft/knowledge-base/\`\n\n` : ''}${labels.directory}:\n\n- \`${outputPath}/\``,
  ].join('\n\n') + '\n'
}

/** Read the saved assignment or prepare it from the current stage inputs.
 */
export async function inputPrompt(
  fs: FileSystem,
  cwd: string,
  taskId: string,
  stepId: string,
  signal: AbortSignal,
  previewVersion?: string,
  beforeCreate?: () => Promise<void>,
  progress?: MutationProgress<MaterialDocument>,
): Promise<string> {
  const snapshot = await readTaskSnapshot(fs, cwd, signal)
  if (snapshot.kind === 'ambiguous') throw withUiMessage(new OperationRefusal('state-conflict', AMBIGUOUS_TASKS_MESSAGE), ownMessage({ key: 'ambiguousTasks' }))
  if (previewVersion !== undefined && snapshot.kind === 'invalid'
    && snapshot.openTasks.length > 1 && snapshot.openTasks.some(task => task.processName === null)) {
    const cause = taskSnapshotRefusal(snapshot)!
    throw new OperationRefusal('state-conflict', cause.message, { cause })
  }
  if (snapshot.kind === 'invalid' || !snapshot.allTasks.some(task => task.id === taskId)) throw withUiMessage(new OperationRefusal('state-conflict', 'Task is missing or invalid'), ownMessage({ key: 'reasonTaskIsMissingOrInvalid' }))
  const state = await readTaskState(fs, cwd, taskId, signal)
  const step = state.process.steps.find(item => item.id === stepId)
  if (!step) throw withUiMessage(new OperationRefusal('not-found', 'Step is missing from the task process'), ownMessage({ key: 'reasonStepIsMissingFromTheTaskProcess' }))
  const outputPath = `.aicraft/tasks/${taskId}/${stepId}`
  const path = `${outputPath}/input-prompt.md`
  const target = await targetFor(fs, cwd, path, signal)
  if (previewVersion !== undefined) {
    const current = await readMaterial(fs, cwd, path, signal)
    if (current.version !== previewVersion) throw withUiMessage(new OperationRefusal('version-conflict', 'The file changed outside the editor. Reload it before resetting the prompt.'), ownMessage({ key: 'reasonTheFileChangedOutsideTheEditorReloadItBeforeResettingThePrompt' }))
  } else if (await fs.lstat(path, { cwd }, signal)) return (await readMaterial(fs, cwd, path, signal)).text
  if (previewVersion === undefined) await beforeCreate?.()
  const { rules, role, request } = await readExecutionInputs(fs, cwd, taskId, step.role, signal)
  const hasKnowledge = await hasKnowledgeMaterials(fs, cwd, signal)
  const text = composeAssignment(state, taskId, stepId, rules, role, request, hasKnowledge)
  if (text.includes('\0') || request.includes('\0')) throw withUiMessage(new OperationRefusal('invalid-input', 'The generated prompt must not contain NUL bytes'), ownMessage({ key: 'reasonTheGeneratedPromptMustNotContainNULBytes' }))
  if (new TextEncoder().encode(text).length > 2 * 1024 * 1024 || new TextEncoder().encode(request).length > 2 * 1024 * 1024) throw withUiMessage(new OperationRefusal('invalid-input', 'The generated prompt is too large (limit: 2 MiB)'), ownMessage({ key: 'reasonTheGeneratedPromptIsTooLargeLimit2MiB' }))
  if (previewVersion === undefined) {
    const prepared = new TextEncoder().encode(text)
    progress?.submitting()
    const saved = await diagnosticPublication(async () => {
      try { return await fs.writeText(target, text, { kind: 'createIfAbsent' }, signal, { mode: 'workspace-write', workspaceRoot: cwd }) }
      catch (error) {
        if (error !== null && typeof error === 'object' && 'code' in error && ['FS_STALE_VERSION', 'FS_NOT_OBSERVED'].includes(String(error.code))) throw error
        if (error !== null && typeof error === 'object' && 'code' in error && ['FS_PERMISSION_DENIED', 'FS_SANDBOX_DENIED'].includes(String(error.code))) {
          throw new OperationRefusal('access-denied', error instanceof Error ? error.message : String(error), { cause: error })
        }
        // Only this owner retains the exact generated bytes before the original write.
        try {
          const before = await fs.stat(target, signal)
          const bytes = await fs.readBytes(target, signal, 2 * 1024 * 1024)
          const after = await fs.stat(target, signal)
          if (before?.type === 'file' && after?.type === 'file' && after.version === before.version
            && bytes.length === prepared.length && bytes.every((byte, index) => byte === prepared[index])) return after
        } catch { /* An unavailable read leaves preparation uncertain. */ }
        throw error
      }
    }, target, 'writeText')
    progress?.confirmed({ path, text, version: saved.version, format: 'markdown' })
  }
  return text
}
