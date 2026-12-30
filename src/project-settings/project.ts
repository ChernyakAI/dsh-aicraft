/**
 * FILE: plugin/src/project-settings/project.ts
 * DESCRIPTION: Read project readiness and prepare missing settings
 */
import { creationFailureReason, OperationRefusal } from '../operation-problem.ts'
import { settingsIdPattern } from './identifier.ts'
import type { ProjectReader } from '../dsh-integration/project-reader.ts'
import { validate } from '../validation.ts'
import { ownMessage, withUiMessage, messageOf } from '../ui-message.ts'
import { diagnosticAccepted, diagnosticPublication, diagnosticOperation, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import { writeProjectText } from '../dsh-integration/file-write.ts'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type Subprocess from '@deepseek-ai/dsh-subprocess'
import { join } from 'node:path'
import { z } from 'zod'
import type { ProjectConfig } from '../dsh-integration/config.ts'
import type { ProjectView } from '../dsh-integration/types.ts'
import { assertProjectWritable } from '../task-management/queries.ts'
import { projectDirectory, readDirectory, readSourceText, targetFor } from '../work-materials/artifact-files.ts'
import { process } from './processes.ts'
import { migrateProjectRules,projectRulesFile } from './rules.ts'
import { processDraftSchema } from './schemas.ts'
import { defaultStepModel,processTemplate,templateRoleInstructions } from './templates.ts'
import type { InitializeProjectRequest,ProjectReadiness } from './types.ts'

const defaultProcess = {
  language: 'ru',
  name: 'Анализ → изменение файла → ревью',
  steps: [
    { id: 'analysis', title: 'Анализ', role: 'analyst', model: defaultStepModel() },
    { id: 'implementation', title: 'Изменение файла', role: 'developer', model: defaultStepModel() },
    { id: 'review', title: 'Ревью', role: 'reviewer', model: defaultStepModel() },
  ],
}

const defaults: Record<string, string> = {

  'project-rules.md': '## Общие правила\n\nРаботай только в пределах постановки задачи. При недостатке требований задай вопрос разработчику. Сохраняй результат в каталоге этапа. Не переводи и не закрывай задачу самостоятельно. Не создавай коммиты, не переключай ветки и не отправляй изменения без отдельного поручения.\n\n'
    + 'Если координатор потребовал остановиться, прекрати работу при первой возможности. Сообщи ему, что сделано и где ты остановился. Дождись нового поручения.\n',
  'request.md': '# Постановка задачи\n\n## Требования\n\n## Ожидаемый результат\n\n## Условия приёмки\n',
  'knowledge-base/.gitkeep': '',
  'tasks/.gitkeep': '',
}
/** Read a creation input from the verified project source.
 */
export async function text(fs: FileSystem, cwd: string, path: string, signal: AbortSignal): Promise<string> {
  return (await readSourceText(fs, cwd, `.aicraft/${path}`, signal)).text
}
export async function createText(fs: FileSystem, cwd: string, path: string, content: string, signal: AbortSignal): Promise<void> {
  const target = await targetFor(fs, cwd, `.aicraft/${path}`, signal)
  await diagnosticPublication(() => writeProjectText(fs, target, content, { kind: 'createIfAbsent' }, signal, { mode: 'workspace-write', workspaceRoot: cwd }), target, 'writeText')
}

/**
 * START_METHOD_hasAicraftProject
 * Check only the directory icon for the picker. A broken link has no directory target.
 * @param fs - DSH filesystem provider.
 * @param cwd - Registered project directory.
 * @param signal - Caller cancellation.
 * @returns Whether .aicraft exists as a directory.
 */
export async function hasAicraftProject(fs: FileSystem, cwd: string, signal: AbortSignal): Promise<boolean> {
  return diagnosticOperation({ path: 'src/project-settings/project.ts', method: 'hasAicraftProject' }, { projectPath: cwd }, async () => {
    return (await fs.stat(await targetFor(fs, cwd, '.aicraft/', signal), signal))?.type === 'directory'
  })
}
// END_METHOD_hasAicraftProject

/**
 * START_METHOD_readProjectReadiness
 * Read required settings without inspecting knowledge materials or their marker.
 */

export async function readProjectReadiness(fs: FileSystem, cwd: string, signal: AbortSignal,
  restriction?: OperationRefusal): Promise<{ readiness: ProjectReadiness; refusal?: OperationRefusal }> {
  return diagnosticOperation({ path: 'src/project-settings/project.ts', method: 'readProjectReadiness' }, { projectPath: cwd }, async () => {
    // Readiness must distinguish an absent directory from a broken path before any write.
    const prepared = await projectDirectory(fs, cwd, '.aicraft', signal).catch((error) => {
      signal.throwIfAborted()
      if (error instanceof OperationRefusal && error.code === 'dependency-unavailable') throw error
      throw creationFailureReason(error, '.aicraft')
    }) !== null
    const requiredFiles = await Promise.all(Object.keys(defaults).filter(path => path !== 'knowledge-base/.gitkeep').map(async (file) => {
      const path = `.aicraft/${file === 'project-rules.md' ? await projectRulesFile(fs, cwd, signal) : file}`
      try { return await fs.stat(await targetFor(fs, cwd, path, signal), signal) }
      catch (error) { throw creationFailureReason(error, path) }
    }))
    const needsPreparation = requiredFiles.some(info => info?.type !== 'file')
    const result: ProjectReadiness = { prepared, needsPreparation, creationIssue: null, processes: [], requestTemplate: '' }
    let refusal = restriction
    let readyProcess = false
    if (!prepared) refusal = withUiMessage(new OperationRefusal('state-conflict', 'Prepare AICraft project files first.'), ownMessage({ key: 'prepareFirst' }))
    else {
      let source: string | undefined = '.aicraft/request.md'
      try {
        result.requestTemplate = await text(fs, cwd, 'request.md', signal)
        source = '.aicraft/config/processes'
        const entries = await readDirectory(fs, cwd, source, undefined, signal)
        source = undefined
        for (const entry of entries) {
          if (entry.type !== 'file' || !entry.name.endsWith('.jsonc')) continue
          const id = entry.name.slice(0, -6)
          if (!settingsIdPattern.test(id)) throw diagnosticRejection(withUiMessage(
            new OperationRefusal('state-conflict', `${entry.name}: Process filenames must be lowercase identifiers`),
            ownMessage({ key: 'reasonProcessFilenamesMustBeLowercaseIdentifiers', details: [entry.name] })))
          const definition = await process(fs, cwd, id, signal)
          readyProcess ||= definition.steps.length > 0
          result.processes.push({ id, name: definition.name })
        }
        result.processes.sort((a, b) => a.id.localeCompare(b.id))
      } catch (error) {
        signal.throwIfAborted()
        refusal ??= creationFailureReason(error, source)
      }
    }
    if (refusal) {
      result.creationIssue = refusal.message
      result.creationIssueMessage = messageOf(refusal)
    } else if (result.processes.length === 0) {
      result.creationIssue = 'Add a process definition before creating a task.'
      result.creationIssueMessage = { key: 'addProcessFirst' }
    } else if (!readyProcess) {
      result.creationIssue = 'Add roles and at least one step in Project settings before creating a task.'
      result.creationIssueMessage = { key: 'addStepsFirst' }
    }
    return { readiness: result, refusal }

  })
}
// END_METHOD_readProjectReadiness

/**
 * START_METHOD_prepareProject
 * Create missing defaults without overwriting existing project materials.
 * @param fs - DSH filesystem.
 * @param subprocess - Git command provider.
 * @param cwd - Canonical local project directory.
 * @param config - Operation limits.
 * @param signal - Caller cancellation.
 * @returns Updated project readiness.
 */
export async function prepareProject(
  fs: FileSystem,
  subprocess: Subprocess,
  cwd: string,
  config: ProjectConfig,
  signal: AbortSignal,
  request: InitializeProjectRequest | null,
  readProject: ProjectReader,
): Promise<ProjectView> {
  return diagnosticOperation({ path: 'src/project-settings/project.ts', method: 'prepareProject' }, { projectPath: cwd }, async () => {
    const input = request === null ? null : validate(z.object({ template: z.enum(['ru', 'en', 'manual']), processId: z.string().regex(settingsIdPattern), definition: processDraftSchema.nullable() }), request)
    const language = input?.template === 'en' || input?.template === 'manual' ? 'en' : 'ru'
    const definition = input?.template === 'manual' ? input.definition : input ? processTemplate(language) : defaultProcess
    if (!definition || !definition.name.trim() || definition.steps.some(step => !step.title.trim())) throw diagnosticRejection(withUiMessage(new Error('Enter a process name and names for any steps.'), ownMessage({ key: 'reasonEnterAProcessNameAndNamesForAnySteps' })))
    const roles: Record<string, string> = input?.template === 'manual' ? {} : templateRoleInstructions(language)
    if (input?.template !== 'manual' && definition.steps.some(step => !roles[step.role])) throw diagnosticRejection(withUiMessage(new Error('Choose a supported role for each step.'), ownMessage({ key: 'reasonChooseASupportedRoleForEachStep' })))
    const processPath = `config/processes/${input?.processId ?? 'manual'}.jsonc`
    const files = { ...defaults, ...Object.fromEntries(Object.entries(roles).map(([id, text]) => [`config/roles/${id}.md`, text])) }
    if (language === 'en') {
      files['project-rules.md'] = '## Shared rules\n\nWork only within the task requirements. Ask the user if requirements are incomplete. Save results in the step directory. Do not advance or close the task yourself. Do not create commits, switch branches or push changes without a separate instruction.\n\n'
        + 'If the coordinator asks you to stop, stop working at the first opportunity. Tell the coordinator what you have done and where you stopped. Wait for a new assignment.\n'
      files['request.md'] = '# Task requirements\n\n## Requirements\n\n## Expected result\n\n## Acceptance criteria\n'
    }
    for (const path of [...Object.keys(files), processPath]) await targetFor(fs, cwd, `.aicraft/${path}`, signal)
    return withFileLock(join(cwd, '.aicraft'), async () => {
      signal.throwIfAborted()
      await assertProjectWritable(fs, cwd, signal)
      const target = await targetFor(fs, cwd, `.aicraft/${processPath}`, signal)
      if (input && await fs.stat(target, signal)) throw diagnosticRejection(withUiMessage(new Error('A process with this ID already exists. Choose another ID.'), ownMessage({ key: 'reasonAProcessWithThisIDAlreadyExistsChooseAnotherID' })))
      await migrateProjectRules(fs, cwd, signal)
      for (const path of Object.keys(files)) await targetFor(fs, cwd, `.aicraft/${path}`, signal)
      diagnosticAccepted({ input, language })
      for (const [path, content] of Object.entries(files)) {
        if (!await fs.stat(await targetFor(fs, cwd, `.aicraft/${path}`, signal), signal)) await createText(fs, cwd, path, content, signal)
      }
      if (!await fs.stat(target, signal)) await createText(fs, cwd, processPath, JSON.stringify(definition, null, 2) + '\n', signal)
      return readProject(fs, subprocess, cwd, config, signal)
    }, { waitMs: config.lockWaitMs })

  })
}
// END_METHOD_prepareProject
