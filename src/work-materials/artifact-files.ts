/**
 * FILE: plugin/src/work-materials/artifact-files.ts
 * DESCRIPTION: Resolve contained paths and scan bounded material trees
 */
import { ownMessage, withUiMessage, messageOf, externalMessage } from '../ui-message.ts'
import { OperationRefusal } from '../operation-problem.ts'
import { diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import type { FileSystem, FsTarget, FsVersion } from '@deepseek-ai/dsh-fs'
import { dirname } from 'node:path'
import { withSourceAccess, type SourceAccess } from '../dsh-integration/source-access.ts'

const MAX_FILES = 500

/** Internal knowledge selection shared by discovery and the watch snapshot.
 */
export const KNOWLEDGE_ROOT = '.aicraft/knowledge-base'
/**
 * Recognize ordinary Markdown files for knowledge selection.
 */
export function isKnowledgeFile(name: string, type: string | undefined): boolean {
  return /\.md$/i.test(name) && type === 'file'
}

/**
 * START_METHOD_targetFor
 * Resolve only AICraft materials inside the registered project, including link targets.
 */
export async function targetFor(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal) {
  if (!path.startsWith('.aicraft/') || path.includes('\\') || path.includes('\0') || path.split('/').some(part => part === '..' || part === '.')) {
    throw diagnosticRejection(withUiMessage(new OperationRefusal('access-denied', 'Artifact path must be inside .aicraft'), ownMessage({ key: 'reasonArtifactPathMustBeInsideAicraft' })))
  }
  const root = await fs.resolve(cwd, { signal })
  const target = await fs.resolve(path, { cwd, signal })
  if (!fs.contains(root, target)) throw diagnosticRejection(withUiMessage(new OperationRefusal('access-denied', 'Artifact is outside the selected project'), ownMessage({ key: 'reasonArtifactIsOutsideTheSelectedProject' })))
  const aicraft = await fs.resolve('.aicraft', { cwd, signal })
  if (!fs.contains(root, aicraft) || !fs.contains(aicraft, target)) throw diagnosticRejection(withUiMessage(new OperationRefusal('access-denied', 'Artifact is outside .aicraft'), ownMessage({ key: 'reasonArtifactIsOutsideAicraft' })))
  return target
}
// END_METHOD_targetFor

/** Capture the physical directory chain for one DSH read. Restoring a moved directory
 * can restore the file version too, even though the provider read a different copy.
 */
export async function guardSource(
  fs: FileSystem, cwd: string, path: string, target: FsTarget, signal?: AbortSignal,
  version?: FsVersion, changed: () => Error = () => withUiMessage(new OperationRefusal('version-conflict', 'The file changed while reading; reload it'),
    ownMessage({ key: 'reasonTheFileChangedWhileReadingReloadIt', details: [path] })),
) {
  const root = await fs.resolve(cwd, { signal })
  const ancestors = new Map<string, FsVersion>()
  const project = fs.processPath(root)
  if (!fs.contains(root, target)) throw changed()
  let current = fs.processPath(target)
  while (current !== project) {
    if (dirname(current) === current) throw changed()
    current = dirname(current)
    if (current === project) break
    const info = await fs.lstat(current, { cwd }, signal)
    if (info?.type !== 'directory') throw changed()
    ancestors.set(current, info.version)
  }
  const before = version ?? (await fs.stat(target, signal))?.version
  signal?.throwIfAborted()
  return async () => {
    signal?.throwIfAborted()
    const resolved = await fs.resolve(path, { cwd, signal })
    if (before === undefined || resolved.targetKey !== target.targetKey
      || (await fs.stat(target, signal))?.version !== before) throw changed()
    for (const [ancestor, original] of ancestors) {
      if ((await fs.lstat(ancestor, { cwd }, signal))?.version !== original) throw changed()
    }
    signal?.throwIfAborted()
    return before
  }
}

/** Confirm a negative lookup at the canonical parent without listing sibling tasks or templates.
 */
export async function confirmAbsent(fs: FileSystem, cwd: string, path: string, parent: FsTarget,
  signal?: AbortSignal, owner?: SourceAccess) {
  const split = path.lastIndexOf('/')
  const directory = split < 0 ? '.' : path.slice(0, split)
  const unavailable = () => withUiMessage(new Error(`Cannot access directory ${directory} reliably while checking ${path}`),
    ownMessage({ key: 'taskReadSourceUnavailable', details: [path] }))
  await withSourceAccess(fs, cwd, signal, async () => {
    const before = await fs.stat(parent, signal)
    signal?.throwIfAborted()
    if (before?.type !== 'directory') throw unavailable()
    const verify = await guardSource(fs, cwd, directory, parent, signal, before.version, unavailable)
    if (await fs.lstat(path.slice(split + 1), { cwd: fs.processPath(parent) }, signal)) throw unavailable()
    await verify()
  }, owner)
}

/** Return text only after checking its source, retaining the version for conditional writes.
 */
export async function readSourceText(
  fs: FileSystem, cwd: string, path: string, signal?: AbortSignal,
  source?: { target: FsTarget; version: FsVersion }, owner?: SourceAccess,
) {
  return withSourceAccess(fs, cwd, signal, async () => {
    const target = source?.target ?? await targetFor(fs, cwd, path, signal)
    return readObservedText(fs, cwd, path, target, signal, source?.version)
  }, owner)
}

/** Read an optional source from the same observation that establishes its write version.
 */
export async function readOptionalSourceText(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal, owner?: SourceAccess) {
  return withSourceAccess(fs, cwd, signal, async () => {
    const target = await targetFor(fs, cwd, path, signal)
    const info = await fs.stat(target, signal)
    if (!info) return { target, info, text: undefined }
    const { text } = await readObservedText(fs, cwd, path, target, signal, info.version)
    return { target, info, text }
  }, owner)
}

/** Read and verify the source within the caller's coordinated observation.
 */
async function readObservedText(fs: FileSystem, cwd: string, path: string, target: FsTarget,
  signal?: AbortSignal, version?: FsVersion) {
  const verify = await guardSource(fs, cwd, path, target, signal, version)
  const text = await fs.readText(target, signal)
  return { text, version: await verify() }
}

/** Check the directory itself even when DSH returns no children.
 */
export async function readDirectory(fs: FileSystem, cwd: string, path: string, target: FsTarget | undefined,
  signal: AbortSignal, version?: FsVersion, owner?: SourceAccess) {
  return withSourceAccess(fs, cwd, signal, async () => {
    target ??= await targetFor(fs, cwd, path, signal)
    const verify = await guardSource(fs, cwd, path, target, signal, version)
    const entries = await fs.listDir(target, signal)
    await verify()
    return entries
  }, owner)
}

/** A missing optional file is meaningful only inside an accessible task directory.
 */
export async function taskFileAbsent(fs: FileSystem, cwd: string, path: string, signal?: AbortSignal, owner?: SourceAccess) {
  return withSourceAccess(fs, cwd, signal, async (access) => {
    if (await fs.lstat(path, { cwd }, signal)) return false
    const directory = path.slice(0, path.lastIndexOf('/'))
    const parent = await targetFor(fs, cwd, directory, signal)
    await confirmAbsent(fs, cwd, path, parent, signal, access)
    return true
  }, owner)
}

/** Distinguish an absent component from an unavailable root, invalid parent or dangling link.
 */
export async function projectDirectory(fs: FileSystem, cwd: string, directory: string, signal: AbortSignal, owner?: SourceAccess) {
  return withSourceAccess(fs, cwd, signal, async (access) => {
    let parent = await fs.resolve(cwd, { signal })
    if ((await fs.stat(parent, signal))?.type !== 'directory') {
      throw withUiMessage(new OperationRefusal('dependency-unavailable', 'The project directory is unavailable'),
        ownMessage({ key: 'projectReadFailed' }))
    }
    let path = ''
    for (const segment of directory.split('/')) {
      path = path ? `${path}/${segment}` : segment
      const target = await targetFor(fs, cwd, path === '.aicraft' ? '.aicraft/' : path, signal)
      const entry = await fs.lstat(path, { cwd }, signal)
      if (!entry) {
        await confirmAbsent(fs, cwd, path, parent, signal, access)
        return null
      }
      if ((await fs.stat(target, signal))?.type !== 'directory') {
        throw withUiMessage(new OperationRefusal('dependency-unavailable', `Cannot access directory ${path}`),
          ownMessage({ key: 'projectReadFailed', details: [path] }))
      }
      parent = target
    }
    return parent
  }, owner)
}

/** Share bounded discovery: shallow knowledge selection, recursive stage materials.
 * Native DSH list failures propagate before selection.
 */
export function createArtifactScanner(fs: FileSystem, cwd: string, signal: AbortSignal, maxFiles = MAX_FILES, firstOnly = false) {
  let count = 0
  const scan = async (path: string, depth = 0): Promise<string[]> => {
    signal.throwIfAborted()
    if (depth > 20) throw diagnosticRejection(withUiMessage(new Error('Artifact directory nesting is too deep'), ownMessage({ key: 'reasonArtifactDirectoryNestingIsTooDeep' })))
    const info = await fs.lstat(path, { cwd }, signal)
    if (!info || info.type === 'symlink' || info.type === 'other') return []
    const target = await targetFor(fs, cwd, path, signal)
    if (path === KNOWLEDGE_ROOT) {
      if (info.type !== 'directory') return []
      const files: string[] = []
      for (const entry of await fs.listDir(target, signal)) {
        const child = `${path}/${entry.name}`
        const metadata = await fs.lstat(child, { cwd }, signal)
        if (!isKnowledgeFile(entry.name, metadata?.type)) continue
        await targetFor(fs, cwd, child, signal)
        if (++count > maxFiles) throw diagnosticRejection(withUiMessage(new Error('Too many artifacts to display (limit: 500 files)'), ownMessage({ key: 'reasonTooManyArtifactsToDisplayLimit500Files' })))
        files.push(child)
        if (firstOnly) return files
      }
      return files.sort((a, b) => a.localeCompare(b))
    }
    if (info.type === 'file') {
      if (++count > maxFiles) throw diagnosticRejection(withUiMessage(new Error('Too many artifacts to display (limit: 500 files)'), ownMessage({ key: 'reasonTooManyArtifactsToDisplayLimit500Files' })))
      return [path]
    }
    const files: string[] = []
    for (const entry of await fs.listDir(target, signal)) {
      if (entry.name === '.git' || entry.name === '.gitkeep' || entry.name.startsWith('.creating-')) continue
      // DSH resolves directory entries; reject escaped links before traversing them.
      const child = `${path}/${entry.name}`
      const childInfo = await fs.lstat(child, { cwd }, signal)
      if (childInfo?.type === 'symlink') continue
      files.push(...await scan(child, depth + 1))
      if (firstOnly && files.length) return files
    }
    return files.sort((a, b) => a.localeCompare(b))
  }
  return scan
}
/**
 * START_METHOD_artifactSummary
 * Artifact discovery failures must not invalidate otherwise valid task state.
 */
export async function artifactSummary(
  fs: FileSystem,
  cwd: string,
  path: string,
  signal: AbortSignal,
): Promise<{
  artifactCount: number | null
  artifactIssue: string | null
  artifactIssueMessage?: import('../ui-message.ts').UiMessage
}> {
  try {
    return { artifactCount: (await createArtifactScanner(fs, cwd, signal, Infinity)(path)).length, artifactIssue: null }
  } catch (error) {
    signal.throwIfAborted()
    return { artifactCount: null, artifactIssue: error instanceof Error ? error.message : String(error), artifactIssueMessage: messageOf(error) ?? externalMessage('materialsReadFailed', error) }
  }
}
// END_METHOD_artifactSummary

/**
 * START_METHOD_hasKnowledgeMaterials
 * Detect a first usable knowledge material without loading the corpus.
 */
export async function hasKnowledgeMaterials(fs: FileSystem, cwd: string, signal: AbortSignal): Promise<boolean> {
  return (await createArtifactScanner(fs, cwd, signal, Infinity, true)(KNOWLEDGE_ROOT)).length > 0
}
// END_METHOD_hasKnowledgeMaterials
