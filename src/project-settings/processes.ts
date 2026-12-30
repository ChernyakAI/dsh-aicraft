/**
 * FILE: plugin/src/project-settings/processes.ts
 * DESCRIPTION: Read and save project process definitions
 */
import { creationFailureReason, OperationRefusal } from '../operation-problem.ts'
import { settingsIdPattern } from './identifier.ts'
import { writeConfirmed, writeProjectText } from '../dsh-integration/file-write.ts'
import { validate } from '../validation.ts'
import { ownMessage, withUiMessage } from '../ui-message.ts'
import { diagnosticAccepted, diagnosticOperation, diagnosticPublication, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import type { FileSystem,FsTarget,FsVersion } from '@deepseek-ai/dsh-fs'
import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser'
import { join } from 'node:path'
import { z } from 'zod'
import { assertProjectWritable } from '../task-management/queries.ts'
import { readMaterial,targetFor,verifyMaterialWrite } from '../work-materials/materials.ts'
import { text } from './project.ts'
import { projectRulesFile } from './rules.ts'
import { processDraftSchema,processSchema } from './schemas.ts'
import { templateRoleInstructions } from './templates.ts'
import type { ProcessDefinition,ProcessDocument,ProcessTemplateLanguage } from './types.ts'

/**
 * Validate process identifiers before constructing project-relative paths.
 */
export function identifier(id: string): void {
  if (typeof id !== 'string' || id !== id.trim() || !settingsIdPattern.test(id)) throw diagnosticRejection(withUiMessage(new Error('Use a lowercase identifier with letters, digits and hyphens'), ownMessage({ key: 'reasonUseALowercaseIdentifierWithLettersDigitsAndHyphens' })))
}

/**
 * Parse a process draft and retain the violated schema constraint.
 */
export function definition(text: string) {
  const errors: ParseError[] = []
  const value = parse(text, errors, { allowTrailingComma: true })
  if (errors.length) throw diagnosticRejection(withUiMessage(new Error('Process definition is invalid'), ownMessage({ key: 'reasonProcessDefinitionIsInvalid' })))
  return validate(processDraftSchema, value)
}

/**
 * Read the original versioned process definition.
 */
export async function readProcess(fs: FileSystem, cwd: string, id: string, signal: AbortSignal): Promise<ProcessDocument> {
  identifier(id)
  const file = await readMaterial(fs, cwd, `.aicraft/config/processes/${id}.jsonc`, signal)
  return { id, definition: definition(file.text), version: file.version }
}
/**
 * START_METHOD_saveProcess
 * Save only a project template with version checks; never rewrite task snapshots.
 */
export async function saveProcess(
  fs: FileSystem,
  cwd: string,
  id: string,
  input: ProcessDefinition,
  version: string | null,
  waitMs: number,
  signal: AbortSignal,
  templateLanguage: ProcessTemplateLanguage | null = null,
): Promise<ProcessDocument> {
  return diagnosticOperation({ path: 'src/project-settings/processes.ts', method: 'saveProcess' }, { projectPath: cwd }, async () => {
    identifier(id)
    if (templateLanguage !== null && (version !== null || !['ru', 'en'].includes(templateLanguage))) throw diagnosticRejection(withUiMessage(new Error('Choose a bundled template only for a new process'), ownMessage({ key: 'reasonChooseABundledTemplateOnlyForANewProcess' })))
    const value = validate(processSchema, input)
    if (!value.name.trim() || value.steps.some(step => !step.title.trim())) throw diagnosticRejection(withUiMessage(new Error('Process and step names must not be empty'), ownMessage({ key: 'reasonProcessAndStepNamesMustNotBeEmpty' })))
    await targetFor(fs, cwd, `.aicraft/config/processes/${id}.jsonc`, signal)
    if ((await fs.stat(await fs.resolve('.aicraft', { cwd, signal }), signal))?.type !== 'directory') throw diagnosticRejection(withUiMessage(new Error('Initialize an AICraft project first'), ownMessage({ key: 'reasonInitializeAnAICraftProjectFirst' })))
    return withFileLock(join(cwd, '.aicraft'), async () => {
      await assertProjectWritable(fs, cwd, signal)
      signal.throwIfAborted()
      const root = await fs.resolve('.aicraft', { cwd, signal })
      if ((await fs.stat(root, signal))?.type !== 'directory') throw diagnosticRejection(withUiMessage(new Error('Initialize an AICraft project first'), ownMessage({ key: 'reasonInitializeAnAICraftProjectFirst' })))
      const path = `.aicraft/config/processes/${id}.jsonc`
      const target = await targetFor(fs, cwd, path, signal)
      const current = await fs.lstat(path, { cwd }, signal)
      if (current?.type === 'symlink' || (current && current.type !== 'file')) throw diagnosticRejection(withUiMessage(new Error('Process template must be a regular file'), ownMessage({ key: 'reasonProcessTemplateMustBeARegularFile' })))
      if (version === null ? Boolean(current) : !current || current.version !== version) throw diagnosticRejection(withUiMessage(new Error('Process changed outside the editor. Reload settings before saving.'), ownMessage({ key: 'reasonProcessChangedOutsideTheEditorReloadSettingsBeforeSaving' })))
      const instructions = templateLanguage ? templateRoleInstructions(templateLanguage) : {}
      const missing: { target: FsTarget; text: string }[] = []
      for (const role of new Set(value.steps.map(step => step.role))) {
        const rolePath = `.aicraft/config/roles/${role}.md`
        const roleTarget = await targetFor(fs, cwd, rolePath, signal)
        if (await fs.lstat(rolePath, { cwd }, signal)) await readMaterial(fs, cwd, rolePath, signal)
        else if (instructions[role]) missing.push({ target: roleTarget, text: instructions[role] })
        else throw diagnosticRejection(withUiMessage(new Error(`Create role "${role}" before saving this process.`), ownMessage({ key: 'reasonCreateRoleValue0BeforeSavingThisProcess', params: { value0: role } })))
      }
      const original = current ? definition((await readMaterial(fs, cwd, path, signal)).text) : undefined
      const merged = { ...original, ...value, steps: value.steps.map(step => ({ ...original?.steps.find(old =>
        old.id === step.id), ...step })) }
      const text = JSON.stringify(merged, null, 2) + '\n'
      if (new TextEncoder().encode(text).length > 2 * 1024 * 1024) throw diagnosticRejection(withUiMessage(new Error('Process template is too large'), ownMessage({ key: 'reasonProcessTemplateIsTooLarge' })))
      diagnosticAccepted(merged)
      for (const role of missing) await diagnosticPublication(() => writeProjectText(fs, role.target, role.text, { kind: 'createIfAbsent' }, signal, { mode: 'workspace-write', workspaceRoot: cwd }), role.target, 'writeText')
      const saved = await diagnosticPublication(() => writeConfirmed(fs, target, text, version === null
        ? { kind: 'createIfAbsent' } : { kind: 'replaceIfVersion', version: version as FsVersion }, signal,
      { mode: 'workspace-write', workspaceRoot: cwd }, { readSignal: signal,
        verify: read => verifyMaterialWrite(fs, cwd, path, target, signal, read),
      }), target, 'writeText')
      return { id, definition: definition(text), version: saved.version! }
    }, { waitMs: waitMs })

  })
}
// END_METHOD_saveProcess

/**
 * Read and validate the selected process without changing its contents.
 */
export async function process(fs: FileSystem, cwd: string, id: string, signal: AbortSignal): Promise<z.infer<typeof processSchema>> {
  const path = `config/processes/${id}.jsonc`
  const errors: ParseError[] = []
  const value: unknown = parse(await creationText(fs, cwd, path, signal), errors, { allowTrailingComma: true })
  if (errors.length) {
    const location = `.aicraft/${path} @ ${errors[0]!.offset} (${printParseErrorCode(errors[0]!.error)})`
    throw diagnosticRejection(withUiMessage(new OperationRefusal('state-conflict', `Process ${location} contains invalid JSONC`),
      ownMessage({ key: 'reasonProcessValue0ContainsInvalidJSONC', params: { value0: location } })))
  }
  try { return validate(processDraftSchema, value) }
  catch (error) {
    if (!(error instanceof z.ZodError)) throw error
    throw diagnosticRejection(creationFailureReason(new OperationRefusal('state-conflict', error.message, { cause: error }), `.aicraft/${path}`))
  }
}

/** Identify the unavailable settings source, including failures before the provider reads its contents.
 */
async function creationText(fs: FileSystem, cwd: string, path: string, signal: AbortSignal) {
  try { return await text(fs, cwd, path, signal) }
  catch (error) {
    signal.throwIfAborted()
    throw creationFailureReason(error, `.aicraft/${path}`)
  }
}
/**
 * START_METHOD_readProcessForTask
 * Validate the selected process and its current shared instructions.
 */
export async function readProcessForTask(fs: FileSystem, cwd: string, id: string, signal: AbortSignal) {
  return diagnosticOperation({ path: 'src/project-settings/processes.ts', method: 'readProcessForTask' }, { projectPath: cwd }, async () => {
    const route = await process(fs, cwd, id, signal)
    if (!route.steps.length) {
      const path = `.aicraft/config/processes/${id}.jsonc`
      throw diagnosticRejection(withUiMessage(new OperationRefusal('state-conflict', `${path}: Add at least one step before creating a task.`),
        ownMessage({ key: 'constraintAddAtLeastOneStepBeforeCreatingATask', details: [path] })))
    }
    for (const role of new Set(route.steps.map(step => step.role))) {
      const path = `config/roles/${role}.md`
      if (!(await creationText(fs, cwd, path, signal)).trim()) throw diagnosticRejection(withUiMessage(
        new OperationRefusal('state-conflict', `.aicraft/${path}: Role ${role} has no instructions`),
        ownMessage({ key: 'reasonRoleValue0HasNoInstructions', params: { value0: role }, details: [`.aicraft/${path}`] })))
    }
    const rules = await projectRulesFile(fs, cwd, signal)
    if (!(await creationText(fs, cwd, rules, signal)).trim()) throw diagnosticRejection(withUiMessage(
      new OperationRefusal('state-conflict', `.aicraft/${rules}: The project has no project rules`),
      ownMessage({ key: 'reasonTheProjectHasNoProjectRules', details: [`.aicraft/${rules}`] })))
    return route

  })
}
// END_METHOD_readProcessForTask
