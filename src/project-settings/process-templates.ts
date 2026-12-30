/**
 * FILE: plugin/src/project-settings/process-templates.ts
 * DESCRIPTION: Read saved templates independently of task creation and editor state
 */
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import { join } from 'node:path'
import { withSourceAccess, type SourceAccess } from '../dsh-integration/source-access.ts'
import { diagnosticAccepted, diagnosticOperation, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import { OperationRefusal } from '../operation-problem.ts'
import { materialReadFailure, MaterialReadRefusal, readMaterial } from '../work-materials/materials.ts'
import { confirmAbsent, guardSource, projectDirectory } from '../work-materials/artifact-files.ts'
import { definition, identifier } from './processes.ts'
import type { ProcessView, ProcessTemplateLanguage } from './types.ts'

const directory = '.aicraft/config/processes'
const extension = '.jsonc'

/** Keep the filename identity separate from arbitrary metadata in the definition.
 */
export interface SavedTemplate {
  id: string
  definition: ReturnType<typeof definition> & { language: ProcessTemplateLanguage }
}

const missing = (id: string) => new OperationRefusal('not-found', `Process template "${id}" was not found`)

/** Read one bounded document and apply the same draft normalization as the editor.
 */
async function loadTemplate(fs: FileSystem, cwd: string, signal: AbortSignal, id: string,
  version?: FsVersion, owner?: SourceAccess): Promise<SavedTemplate> {
  const path = `${directory}/${id}${extension}`
  let text: string
  try {
    text = (await readMaterial(fs, cwd, path, signal, { version }, owner)).text
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof MaterialReadRefusal)) throw error
    if (error.reason === 'missing') {
      const parent = await projectDirectory(fs, cwd, directory, signal, owner)
      if (!parent) throw new OperationRefusal('version-conflict', 'The process directory disappeared during the request')
      await confirmAbsent(fs, cwd, path, parent, signal, owner)
      throw missing(id)
    }
    const code = error.reason === 'not-file' ? 'dependency-unavailable'
      : error.reason === 'changed' || error.reason === 'disappeared' ? 'version-conflict' : 'state-conflict'
    throw new OperationRefusal(code, `Cannot read ${path}: ${error.message}`, { cause: error })
  }
  try {
    const parsed = definition(text)
    return { id, definition: { ...parsed, language: parsed.language ?? 'en' } }
  } catch (error) {
    throw new OperationRefusal('state-conflict', `Invalid process definition in ${path}`, { cause: error })
  }
}

/** Translate established provider facts at the settings boundary, preserving cancellation.
 */
function query<T>(cwd: string, signal: AbortSignal, read: () => Promise<T>): Promise<T> {
  return diagnosticOperation({ path: 'src/project-settings/process-templates.ts' }, { projectPath: cwd }, async () => {
    try {
      signal.throwIfAborted()
      const result = await read()
      signal.throwIfAborted()
      return result
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof OperationRefusal) throw diagnosticRejection(error)
      const code = materialReadFailure(error, signal)
      throw diagnosticRejection(new OperationRefusal(code, 'Cannot read saved process templates', { cause: error }))
    }
  })
}

/** Return a complete catalog of ordinary files or reject the entire request.
 */
export function listProcessTemplates(fs: FileSystem, cwd: string, signal: AbortSignal): Promise<ProcessView[]> {
  return query(cwd, signal, async () => {
    diagnosticAccepted({ request: 'list' })
    return withSourceAccess(fs, cwd, signal, async (access) => {
      const target = await projectDirectory(fs, cwd, directory, signal, access)
      if (!target) return []
      const verify = await guardSource(fs, cwd, directory, target, signal, undefined,
        () => new OperationRefusal('version-conflict', `${directory} changed during enumeration`))
      const files: { name: string; version: FsVersion }[] = []
      for (const entry of await fs.listDir(target, signal)) {
        if (!entry.name.endsWith(extension)) continue
        const path = `${directory}/${entry.name}`
        const info = await fs.lstat(path, { cwd }, signal)
        // listDir describes the resolved target. An existing link was already pointing away from this child.
        if (info?.type === 'symlink' && (entry.type !== 'file'
          || fs.processPath(entry.target) !== join(fs.processPath(target), entry.name))) continue
        if (!info || entry.type !== info.type || entry.version !== undefined && entry.version !== info.version) {
          throw new OperationRefusal('version-conflict', `${path} changed during enumeration`)
        }
        if (info.type === 'file') files.push({ name: entry.name, version: info.version })
      }
      // Report a changed child by name before rejecting a changed directory, including an empty one.
      await verify()
      const templates: ProcessView[] = []
      for (const { name, version } of files) {
        const id = name.slice(0, -extension.length)
        try { identifier(id) }
        catch (error) { throw new OperationRefusal('state-conflict', `Invalid process template filename: ${name}`, { cause: error }) }
        const saved = await loadTemplate(fs, cwd, signal, id, version, access)
        templates.push({ id, name: saved.definition.name })
      }
      return templates
    })
  })
}

/** Validate the supplied ID before constructing any path, without enumerating sibling definitions.
 */
export function readProcessTemplate(fs: FileSystem, cwd: string, id: string, signal: AbortSignal): Promise<SavedTemplate> {
  return query(cwd, signal, async () => {
    try { identifier(id) }
    catch (error) { throw new OperationRefusal('invalid-input', 'Invalid process template ID', { cause: error }) }
    diagnosticAccepted({ request: 'read', processId: id })
    return withSourceAccess(fs, cwd, signal, async (access) => {
      if (!await projectDirectory(fs, cwd, directory, signal, access)) throw missing(id)
      return loadTemplate(fs, cwd, signal, id, undefined, access)
    })
  })
}
