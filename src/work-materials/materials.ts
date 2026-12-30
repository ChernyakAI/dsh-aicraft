/**
 * FILE: plugin/src/work-materials/materials.ts
 * DESCRIPTION: List, read and version-save permitted project documents
 */
import { withSourceAccess, type SourceAccess } from '../dsh-integration/source-access.ts'
import { writeConfirmed } from '../dsh-integration/file-write.ts'
import { ownMessage, withUiMessage, messageOf, externalMessage } from '../ui-message.ts'
import {
  diagnosticAccepted, diagnosticEvent, diagnosticFailure, diagnosticOperation, diagnosticPublication, diagnosticRejection,
} from '../dsh-integration/diagnostics.ts'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import type { FileSystem,FsVersion,FsTarget } from '@deepseek-ai/dsh-fs'
import { join } from 'node:path'
import { assertProjectWritable,readSavedTaskState,readTaskProcess } from '../task-management/queries.ts'
import type { MaterialDocument,MaterialFile,MaterialGroup } from '../types.ts'
import type { MutationProgress } from '../step-execution/types.ts'
import { OperationRefusal } from '../operation-problem.ts'
import { createArtifactScanner,guardSource,KNOWLEDGE_ROOT,targetFor } from '../work-materials/artifact-files.ts'
export { targetFor } from '../work-materials/artifact-files.ts'

const MAX_BYTES = 2 * 1024 * 1024

/**
 * START_METHOD_listMaterials
 * List the request and project knowledge independently of the process used for step groups.
 */
export async function listMaterials(fs: FileSystem, cwd: string, taskId: string | null, signal: AbortSignal): Promise<MaterialGroup[]> {
  return diagnosticOperation({ path: 'src/work-materials/materials.ts', method: 'listMaterials' }, { projectPath: cwd, taskId: taskId }, async () => {
    const groups: MaterialGroup[] = []
    const scan = createArtifactScanner(fs, cwd, signal)
    const group = async (id: string, title: string, path: string, base: string) => {
      try {
        const files: MaterialFile[] = (await scan(path)).map(path => ({ path, name: path.slice(base.length + 1) }))
        groups.push({ id, title, files, issue: null, ...(id === 'request' ? { titleMessage: { key: 'requestGroup' as const } } : id === 'knowledge' ? { titleMessage: { key: 'knowledgeGroup' as const } } : {}) })
      } catch (error) {
        signal.throwIfAborted()
        groups.push({ id, title, files: [], issue: error instanceof Error ? error.message : String(error), issueMessage: messageOf(error) ?? externalMessage('materialsReadFailed', error), ...(id === 'request' ? { titleMessage: { key: 'requestGroup' as const } } : id === 'knowledge' ? { titleMessage: { key: 'knowledgeGroup' as const } } : {}) })
      }
    }
    if (taskId !== null) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId)) throw diagnosticRejection(withUiMessage(new Error('Invalid task identifier'), ownMessage({ key: 'reasonInvalidTaskIdentifier' })))
      const base = `.aicraft/tasks/${taskId}`
      await targetFor(fs, cwd, base, signal)
      const state = await readSavedTaskState(fs, cwd, taskId, signal)
      await group('request', 'Постановка', `${base}/request.md`, base)
      let process
      try {
        process = await readTaskProcess(fs, cwd, state, signal)
      } catch (error) {
        signal.throwIfAborted()
        if (state.status !== 'open') throw error
        groups.push({ id: 'steps', title: 'Артефакты этапа', titleMessage: { key: 'stageMaterials' }, files: [],
          issue: error instanceof Error ? error.message : String(error),
          issueMessage: messageOf(error) ?? externalMessage('materialsReadFailed', error) })
      }
      for (const step of process?.steps ?? []) {
        const prefix = `${base}/${step.id}`
        await group(`step:${step.id}`, step.title, prefix, prefix)
      }
    }
    await group('knowledge', 'Знания проекта', KNOWLEDGE_ROOT, KNOWLEDGE_ROOT)
    return groups

  })
}
// END_METHOD_listMaterials

/** Preserve the public refusal while distinguishing document facts from native provider errors.
 */
export class MaterialReadRefusal extends OperationRefusal {
  constructor(readonly reason: 'missing' | 'disappeared' | 'not-file' | 'content' | 'size' | 'changed', message: string) {
    super(reason === 'changed' ? 'version-conflict' : 'invalid-input', message)
  }
}

/** Preserve cancellation and classify only established provider facts, including during a version check.
 */
export function materialReadFailure(error: unknown, signal: AbortSignal) {
  signal.throwIfAborted()
  const code = (error as { code?: string })?.code
  if (code === 'FS_ABORTED' || error instanceof Error && error.name === 'AbortError') throw error
  if (code === 'FS_PERMISSION_DENIED' || code === 'FS_SANDBOX_DENIED') return 'access-denied'
  if (code === 'FS_STALE_VERSION') return 'version-conflict'
  return 'dependency-unavailable'
}

/**
 * START_METHOD_readMaterial
 * Read bounded UTF-8 content; unsupported or binary files never render as HTML.
 */
export async function readMaterial(fs: FileSystem, cwd: string, path: string, signal: AbortSignal,
  observation?: { version?: FsVersion }, owner?: SourceAccess): Promise<MaterialDocument> {
  return diagnosticOperation({ path: 'src/work-materials/materials.ts', method: 'readMaterial' }, { projectPath: cwd }, async () => {
    return withSourceAccess(fs, cwd, signal, async () => {
      const target = await targetFor(fs, cwd, path, signal)
      const info = await fs.lstat(path, { cwd }, signal)
      const changed = () => diagnosticRejection(withUiMessage(
        new MaterialReadRefusal('changed', 'The file changed while reading; reload it'),
        ownMessage({ key: 'reasonTheFileChangedWhileReadingReloadIt' })))
      if (observation?.version !== undefined && info?.version !== observation.version) throw changed()
      if (info?.type !== 'file') throw diagnosticRejection(withUiMessage(new MaterialReadRefusal(info ? 'not-file' : 'missing', 'Artifact must be a regular file'), ownMessage({ key: 'reasonArtifactMustBeARegularFile' })))
      if (info.size !== undefined && info.size > MAX_BYTES) throw diagnosticRejection(withUiMessage(new MaterialReadRefusal('size', 'Artifact is too large (limit: 2 MiB)'), ownMessage({ key: 'reasonArtifactIsTooLargeLimit2MiB' })))
      const before = await fs.stat(target, signal)
      if (observation && before?.version !== info.version) throw changed()
      if (before?.type !== 'file') throw diagnosticRejection(withUiMessage(new MaterialReadRefusal(before ? 'not-file' : 'disappeared', 'Artifact must be a regular file'), ownMessage({ key: 'reasonArtifactMustBeARegularFile' })))
      const verify = await guardSource(fs, cwd, path, target, signal, before.version, changed)
      let bytes: Uint8Array
      try { bytes = await fs.readBytes(target, signal, MAX_BYTES) }
      catch (error) {
        // A failed byte read can also race a replacement. Check the entry once without following a new link.
        if (!observation || materialReadFailure(error, signal) !== 'dependency-unavailable') throw error
        let current
        try { current = await fs.lstat(path, { cwd }, signal) }
        catch (checkError) {
          const code = materialReadFailure(checkError, signal)
          diagnosticEvent('document.recheck-failed', { error: diagnosticFailure(checkError) })
          const detail = checkError instanceof Error ? checkError.message : String(checkError)
          throw diagnosticRejection(new OperationRefusal(code, `Cannot read ${path}. Version check also failed: ${detail}`, { cause: error }))
        }
        if (current?.type !== 'file' || current.version !== before.version) {
          throw diagnosticRejection(new OperationRefusal('version-conflict', 'The document disappeared or changed during the read', { cause: error }))
        }
        throw error
      }
      await verify()
      if (bytes.length > MAX_BYTES) throw diagnosticRejection(withUiMessage(new MaterialReadRefusal('size', 'Artifact is too large (limit: 2 MiB)'), ownMessage({ key: 'reasonArtifactIsTooLargeLimit2MiB' })))
      let text: string
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
      catch { throw diagnosticRejection(withUiMessage(new MaterialReadRefusal('content', 'This file cannot be displayed as UTF-8 text'), ownMessage({ key: 'reasonThisFileCannotBeDisplayedAsUTF8Text' }))) }
      if (text.includes('\0')) throw diagnosticRejection(withUiMessage(new MaterialReadRefusal('content', 'Binary files are not supported by this viewer'), ownMessage({ key: 'reasonBinaryFilesAreNotSupportedByThisViewer' })))
      return { path, text, version: before.version, format: /\.(md|markdown)$/i.test(path) ? 'markdown' : 'text' }
    }, owner)

  })
}
// END_METHOD_readMaterial

/**
 * START_METHOD_saveMaterial
 * Save versioned Markdown and reconcile a lost receipt once under the original lock.
 */
export async function saveMaterial(
  fs: FileSystem,
  cwd: string,
  path: string,
  text: string,
  version: string,
  lockWaitMs: number,
  signal: AbortSignal,
  progress?: MutationProgress<MaterialDocument>,
): Promise<MaterialDocument> {
  return diagnosticOperation({ path: 'src/work-materials/materials.ts', method: 'saveMaterial' }, { projectPath: cwd }, async () => {
    if (!/\.md$/i.test(path)) throw diagnosticRejection(withUiMessage(new OperationRefusal('invalid-input', 'Only .md files can be edited'), ownMessage({ key: 'reasonOnlyMdFilesCanBeEdited' })))
    if (!version) throw diagnosticRejection(withUiMessage(new OperationRefusal('invalid-input', 'The original file version is required'), ownMessage({ key: 'reasonTheOriginalFileVersionIsRequired' })))
    if (text.includes('\0')) throw diagnosticRejection(withUiMessage(new OperationRefusal('invalid-input', 'Markdown must not contain NUL bytes'), ownMessage({ key: 'reasonMarkdownMustNotContainNULBytes' })))
    const prepared = new TextEncoder().encode(text)
    if (prepared.length > MAX_BYTES) throw diagnosticRejection(withUiMessage(new OperationRefusal('invalid-input', 'Artifact is too large (limit: 2 MiB)'), ownMessage({ key: 'reasonArtifactIsTooLargeLimit2MiB' })))
    return withFileLock(join(cwd, '.aicraft'), async () => {
      const target = await targetFor(fs, cwd, path, signal)
      await assertProjectWritable(fs, cwd, signal)
      const current = await fs.lstat(path, { cwd }, signal)
      if (current?.type !== 'file') throw diagnosticRejection(withUiMessage(new OperationRefusal(current ? 'invalid-input' : 'not-found', 'Artifact must be an existing regular file'), ownMessage({ key: 'reasonArtifactMustBeAnExistingRegularFile' })))
      if (current.version !== version) throw diagnosticRejection(withUiMessage(new OperationRefusal('version-conflict', 'The file changed outside the editor. Your changes have not been saved; reload the file to continue.'), ownMessage({ key: 'reasonTheFileChangedOutsideTheEditorYourChangesHaveNotBeenSavedReloa' })))
      diagnosticAccepted({ path, text, version })
      progress?.submitting()
      const document = await diagnosticPublication(async (): Promise<MaterialDocument> => {
        const outcome = await writeConfirmed(fs, target, text, { kind: 'replaceIfVersion', version: version as FsVersion }, signal,
          { mode: 'workspace-write', workspaceRoot: cwd }, { readSignal: signal,
            verify: read => verifyMaterialWrite(fs, cwd, path, target, signal, read),
          })
        return { path, text, version: outcome.version!, format: 'markdown' }
      }, target, 'writeText')
      progress?.confirmed(document)
      return document
    }, { waitMs: lockWaitMs })

  })
}
// END_METHOD_saveMaterial

/** Keep document identity and version stable around the caller's exact-byte check.
 */
export async function verifyMaterialWrite(fs: FileSystem, cwd: string, path: string, target: FsTarget,
  signal: AbortSignal, read: (limit?: number) => Promise<void>): Promise<FsVersion> {
  signal.throwIfAborted()
  const resolved = await targetFor(fs, cwd, path, signal)
  const entry = await fs.lstat(path, { cwd }, signal)
  const before = await fs.stat(target, signal)
  if (resolved.targetKey !== target.targetKey || entry?.type !== 'file' || before?.type !== 'file'
    || !before.version || (before.size !== undefined && before.size > MAX_BYTES)) throw new Error('Document target is not stable')
  await read(MAX_BYTES)
  const after = await fs.stat(target, signal)
  const finalTarget = await targetFor(fs, cwd, path, signal)
  const finalEntry = await fs.lstat(path, { cwd }, signal)
  signal.throwIfAborted()
  if (after?.type !== 'file' || after.version !== before.version || finalTarget.targetKey !== target.targetKey
    || finalEntry?.type !== 'file' || finalEntry.version !== after.version) throw new Error('Document target changed during verification')
  return after.version
}
