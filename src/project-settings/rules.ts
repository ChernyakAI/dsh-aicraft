/**
 * FILE: plugin/src/project-settings/rules.ts
 * DESCRIPTION: Read and explicitly migrate shared project rules
 */
import { withSourceAccess, type SourceAccess } from '../dsh-integration/source-access.ts'
import { ownMessage, withUiMessage } from '../ui-message.ts'
import { creationFailureReason } from '../operation-problem.ts'
import { diagnosticPublication, diagnosticOperation, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import type { MaterialDocument } from '../work-materials/types.ts'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { rename } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertProjectWritable } from '../task-management/queries.ts'
import { confirmAbsent, projectDirectory, readSourceText } from '../work-materials/artifact-files.ts'
import { readMaterial,targetFor } from '../work-materials/materials.ts'

/** Prefer project rules and identify the actual candidate on access failure.
 */
export async function projectRulesFile(fs: FileSystem, cwd: string, signal: AbortSignal, owner?: SourceAccess): Promise<string> {
  return withSourceAccess(fs, cwd, signal, async (access) => {
    for (const file of ['project-rules.md', 'agent-rules.md']) {
      const path = `.aicraft/${file}`
      try {
        await targetFor(fs, cwd, path, signal)
        if (await fs.lstat(path, { cwd }, signal)) return file
        const parent = await projectDirectory(fs, cwd, '.aicraft', signal, access)
        if (!parent) break
        await confirmAbsent(fs, cwd, path, parent, signal, access)
      } catch (error) { throw creationFailureReason(error, path) }
    }
    return 'project-rules.md'
  }, owner)
}
/**
 * Called only under the project writer lock by explicit open/prepare operations.
 */
export async function migrateProjectRules(fs: FileSystem, cwd: string, signal: AbortSignal): Promise<void> {
  if (await projectRulesFile(fs, cwd, signal) !== 'agent-rules.md') return
  const source = await targetFor(fs, cwd, '.aicraft/agent-rules.md', signal)
  const target = await targetFor(fs, cwd, '.aicraft/project-rules.md', signal)
  const document = await readMaterial(fs, cwd, '.aicraft/agent-rules.md', signal)
  const from = fileURLToPath(fs.fileUrl(source)), to = fileURLToPath(fs.fileUrl(target))
  if (fs.processPathFromHostPath(from) !== fs.processPath(source) || fs.processPathFromHostPath(to) !== fs.processPath(target)) throw diagnosticRejection(withUiMessage(new Error('This filesystem does not support local rules renaming'), ownMessage({ key: 'reasonThisFilesystemDoesNotSupportLocalRulesRenaming' })))
  await withSourceAccess(fs, cwd, signal, async () => {
    if ((await fs.lstat('.aicraft/agent-rules.md', { cwd }, signal))?.version !== document.version) throw diagnosticRejection(withUiMessage(new Error('Project rules changed before renaming. Try again.'), ownMessage({ key: 'reasonProjectRulesChangedBeforeRenamingTryAgain' })))
    if (await fs.lstat('.aicraft/project-rules.md', { cwd }, signal)) return
    signal.throwIfAborted()
    await diagnosticPublication(() => rename(from, to), to, 'rename')
  })
}

/**
 * START_METHOD_openProjectRules
 * Explicit Project rules action; preserve existing instructions when adopting the new name.
 */
export async function openProjectRules(fs: FileSystem, cwd: string, waitMs: number, signal: AbortSignal): Promise<MaterialDocument> {
  return diagnosticOperation({ path: 'src/project-settings/rules.ts', method: 'openProjectRules' }, { projectPath: cwd }, async () => {
    return withFileLock(join(cwd, '.aicraft'), async () => {
      await assertProjectWritable(fs, cwd, signal)
      await migrateProjectRules(fs, cwd, signal)
      return readMaterial(fs, cwd, '.aicraft/project-rules.md', signal)
    }, { waitMs })

  })
}
// END_METHOD_openProjectRules

/**
 * START_METHOD_readRulesAndRole
 * Read current shared rules and the selected role without changing project files.
 * @param fs - DSH filesystem provider.
 * @param cwd - Registered project directory.
 * @param roleId - Role identity from the saved process.
 * @param signal - Caller cancellation.
 * @returns Current shared rules and the selected role instructions.
 */
export async function readRulesAndRole(fs: FileSystem, cwd: string, roleId: string, signal: AbortSignal) {
  return diagnosticOperation({ path: 'src/project-settings/rules.ts', method: 'readRulesAndRole' }, { projectPath: cwd }, async () => {
    return withSourceAccess(fs, cwd, signal, async (access) => {
      const read = async (path: string, missing: string): Promise<string> => {
        const target = await targetFor(fs, cwd, path, signal)
        const info = await fs.stat(target, signal)
        if (!info) throw diagnosticRejection(withUiMessage(new Error(missing), ownMessage({ key: 'missingInput', params: { path } })))
        if (info.type !== 'file') throw diagnosticRejection(withUiMessage(new Error(`Executor input must be a file: ${path}`), ownMessage({ key: 'reasonExecutorInputMustBeAFileValue0', params: { value0: path } })))
        const { text: content } = await readSourceText(fs, cwd, path, signal, { target, version: info.version }, access)
        if (!content.trim()) throw diagnosticRejection(withUiMessage(new Error(`Executor input must not be empty: ${path}`), ownMessage({ key: 'reasonExecutorInputMustNotBeEmptyValue0', params: { value0: path } })))
        return content
      }
      const rules = await read(`.aicraft/${await projectRulesFile(fs, cwd, signal, access)}`, 'Missing .aicraft/project-rules.md. Prepare or restore the project rules before starting an executor.')
      const rolePath = `.aicraft/config/roles/${roleId}.md`
      const role = await read(rolePath, `Add the role instruction in ${rolePath} before starting an executor.`)
      return { rules, role }
    })

  })
}
// END_METHOD_readRulesAndRole
