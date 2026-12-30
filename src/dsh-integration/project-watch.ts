/**
 * FILE: plugin/src/dsh-integration/project-watch.ts
 * DESCRIPTION: Watch project files and native executor activity with owned cleanup
 */
import { ownMessage, withUiMessage } from '../ui-message.ts'
import { diagnosticRejection, diagnosticStream } from './diagnostics.ts'
import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { readHistory } from '../step-execution/history.ts'
import { readSavedTaskState } from '../task-management/queries.ts'
import { artifactSummary, isKnowledgeFile, KNOWLEDGE_ROOT } from '../work-materials/artifact-files.ts'
import type { ProjectConfig } from './config.ts'
import { currentBranch,gitDirectory } from './git.ts'
import type { ProjectChange,SessionActivity } from './types.ts'

/** One bounded invalidation queue and directory-watch tree per visible project. */
export class ProjectWatch {
  private readonly owners = new Map<AbortController, () => Promise<void>>()
  constructor(private readonly ctx: Context, private readonly config: ProjectConfig) {
    ctx.effect(() => async () => {
      const owners = [...this.owners]
      for (const [owner] of owners) owner.abort()
      await Promise.all(owners.map(([, close]) => close()))
    }, 'aicraft: project watches')
  }
  /**
   * START_METHOD_ProjectWatch.follow
   * follow operation.
   */

  async *follow(cwd: string, taskId: string | null, caller: AbortSignal): AsyncIterable<ProjectChange> {
    yield* diagnosticStream<ProjectChange>({ path: 'src/dsh-integration/project-watch.ts', method: 'ProjectWatch.follow' }, { projectPath: cwd, taskId: taskId }, async function* (this: ProjectWatch): AsyncGenerator<ProjectChange> {
      if (taskId !== null && !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId)) throw diagnosticRejection(withUiMessage(new Error('Invalid task identifier'), ownMessage({ key: 'reasonInvalidTaskIdentifier' })))
      const owner = new AbortController(), signal = AbortSignal.any([caller, owner.signal])
      const watches = new Map<string, { close(): Promise<void>; entries: Map<string, string> }>()
      const previousEntries = new Map<string, Map<string, string>>()
      const dirty = new Set<string>(), paths = new Set<string>(), sessions = new Map<string, SessionActivity>()
      const completed = new Map<string, SessionActivity>()
      const nativeActivity = new Map<string, SessionActivity>()
      let initializing = true
      let knownSessions = new Set<string>(), failure: unknown, wake: (() => void) | undefined
      let timer: ReturnType<typeof setTimeout> | undefined, gitRoot: string | null = null
      let cleanup: Promise<void> | undefined
      const finish = () => cleanup ??= (async () => {
        clearTimeout(timer); wake?.()
        await Promise.all([...watches.values()].map(watch => watch.close()))
        watches.clear()
      })()
      this.owners.set(owner, finish)
      const cancel = () => { void finish().catch((error) => { failure = error }) }
      signal.addEventListener('abort', cancel, { once: true })
      const notify = () => {
        // Flush from the first event; continuous writes must not postpone chat updates.
        if (timer === undefined) timer = setTimeout(() => { timer = undefined; wake?.(); wake = undefined }, 200)
      }
      const changed = (directory: string, error?: Error) => {
        if (signal.aborted) return
        if (error) failure = error
        dirty.add(directory); notify()
      }
      const relevant = (path: string) => path === '.aicraft' || path.startsWith('.aicraft/') || path === '.git' || path === '$git/HEAD' || path === '$git/commondir'
      const descend = (path: string) => path === '.aicraft' || path === '.aicraft/config' || path.startsWith('.aicraft/config/')
        || path === '.aicraft/tasks' || /^\.aicraft\/tasks\/[^/]+$/.test(path)
        || (taskId !== null && path.startsWith(`.aicraft/tasks/${taskId}/`))
        || path === KNOWLEDGE_ROOT
      const drop = async (path: string, remember = false) => {
        if (!remember) for (const name of previousEntries.keys()) if (name === path || name.startsWith(path + '/')) previousEntries.delete(name)
        // Snapshot membership while asynchronous cleanup changes the live watch map.
        // oxlint-disable-next-line unicorn/no-useless-spread
        for (const [name, watch] of [...watches]) if (name === path || name.startsWith(path + '/')) {
          if (remember) previousEntries.set(name, watch.entries)
          else previousEntries.delete(name)
          watches.delete(name); await watch.close()
        }
      }
      const sync = async (directory: string, initial = false, depth = 0): Promise<void> => {
        signal.throwIfAborted()
        if (depth > 24) return // Deeper artifacts have an unavailable count; keep other subscriptions alive.
        const path = directory === '$git' ? gitRoot! : directory || '.'
        const info = await this.ctx.fs.lstat(path, { cwd }, signal)
        if (info?.type !== 'directory') { await drop(directory); return }
        const target = await this.ctx.fs.resolve(path, { cwd, signal })
        if (directory !== '$git') {
          const root = await this.ctx.fs.resolve(cwd, { signal })
          if (!this.ctx.fs.contains(root, target)) throw diagnosticRejection(withUiMessage(new Error('AICraft watch directory is outside the project'), ownMessage({ key: 'reasonAICraftWatchDirectoryIsOutsideTheProject' })))
        }
        let watch = watches.get(directory)
        if (!watch) {
          const close = await this.ctx.fs.watch(target, error => changed(directory, error), signal)
          if (signal.aborted) { await close(); return }
          watch = { close, entries: previousEntries.get(directory) ?? new Map() }; previousEntries.delete(directory)
          watches.set(directory, watch)
        }
        const entries = new Map<string, string>(), children: string[] = []
        for (const entry of await this.ctx.fs.listDir(target, signal)) {
          // Knowledge has its own selection, including ordinary .creating-*.md files.
          if (directory === KNOWLEDGE_ROOT) {
            const child = `${directory}/${entry.name}`
            const metadata = await this.ctx.fs.lstat(child, { cwd }, signal)
            if (isKnowledgeFile(entry.name, metadata?.type)) entries.set(child, String(metadata!.version))
            continue
          }
          if (entry.name.startsWith('.creating-') || entry.name.endsWith('.lock') || entry.name === '.gitkeep') continue
          const child = directory ? `${directory}/${entry.name}` : entry.name
          if (!relevant(child) || (directory === '$git' && !['HEAD', 'commondir'].includes(entry.name))) continue
          const metadata = await this.ctx.fs.lstat(directory === '$git' ? `${gitRoot}/${entry.name}` : child, { cwd }, signal)
          if (!metadata || metadata.type === 'symlink' || metadata.type === 'other') continue
          entries.set(child, metadata.type === 'directory' ? `directory:${metadata.version}` : String(metadata.version))
          if (metadata.type === 'directory' && descend(child)) children.push(child)
        }
        if (!initial) for (const name of new Set([...watch.entries.keys(), ...entries.keys()])) {
          if (watch.entries.get(name) !== entries.get(name)) {
            const wasDirectory = watch.entries.get(name)?.startsWith('directory:')
            const isDirectory = entries.get(name)?.startsWith('directory:')
            // Rebind replaced directories while retaining snapshots for precise diffs.
            if (wasDirectory && isDirectory) {
              await drop(name, true)
              if (name === KNOWLEDGE_ROOT) paths.add(name)
            }
            else { paths.add(name); if (wasDirectory) await drop(name) }
          }
        }
        watch.entries = entries
        for (const child of children) if (!watches.has(child)) await sync(child, initial, depth + 1)
      }
      /**
       * Resolve activity from validated task state and history, independently of the route and title.
       */
      const activities = async () => {
        initializing = true
        let runs: { sessionId: string; startedAt: string; status?: string; finishedAt?: string | null }[] = []
        try {
          if (taskId !== null) {
            const info = await this.ctx.fs.lstat(`.aicraft/tasks/${taskId}/state.json`, { cwd }, signal)
            if (info) {
              await readSavedTaskState(this.ctx.fs, cwd, taskId, signal)
              const history = await readHistory(this.ctx.fs, cwd, taskId, signal)
              runs = history.preparation ? [...history.runs, history.preparation] : history.runs
            }
          }
        } catch {
          signal.throwIfAborted()
        } finally {
          initializing = false
        }
        knownSessions = new Set(runs.map(run => run.sessionId))
        return runs.map((run) => {
          const agent = this.ctx.agents.get(brandString<SessionId>(run.sessionId))
          return nativeActivity.get(run.sessionId) ?? { id: run.sessionId, running: agent ? agent.status !== 'idle' : run.status === 'starting' || run.status === 'running', revision: String(agent?.session.seq ?? run.finishedAt ?? run.startedAt) }
        })
      }
      const off = this.ctx.on('session/event', (session, event) => {
        if (taskId === null || (!knownSessions.has(session.id) && !nativeActivity.has(session.id) && !(initializing && session.header.cwd === cwd)) || !['turn/start', 'turn/end'].includes(event.type)) return
        const activity = { id: session.id, running: event.type === 'turn/start', revision: String(event.seq + 1) }
        if (!activity.running) completed.set(session.id, activity)
        nativeActivity.set(session.id, activity); sessions.set(session.id, activity); notify()
      })
      signal.addEventListener('abort', off, { once: true })
      try {
        await sync('', true)
        gitRoot = await gitDirectory(this.ctx.subprocess, cwd, this.config, signal)
        if (gitRoot) await sync('$git', true)
        yield { kind: 'ready', paths: [], counts: [], sessions: await activities() }
        while (!signal.aborted) {
          // Events collected during setup/read are drained before sleeping.
          if (timer !== undefined || (!dirty.size && !sessions.size && !failure)) await new Promise<void>((resolve) => { wake =
            resolve; if (signal.aborted) resolve() })
          signal.throwIfAborted()
          if (failure) throw failure
          const directories = [...dirty].sort((a, b) => a.length - b.length); dirty.clear()
          // Parents may remove/rebind a child in the same batch; stale callbacks
          // must not resurrect watches for removed or excluded directories.
          for (const directory of directories) if (watches.has(directory)) await sync(directory)
          if ([...paths].some(path => path === '.git' || path.startsWith('.git/'))) {
            await drop('$git'); gitRoot = await gitDirectory(this.ctx.subprocess, cwd, this.config, signal)
            if (gitRoot) await sync('$git', true)
            paths.add('$git/HEAD')
          }
          const changedPaths = [...paths]; paths.clear()
          const taskPath = `.aicraft/tasks/${taskId}`
          // Legacy tasks resolve their routes from shared process templates.
          if (taskId !== null && changedPaths.some(path => path === taskPath || path === `${taskPath}/runs.json`
            || path === `${taskPath}/state.json` || path === `${taskPath}/process.json`
            || path === '.aicraft/config' || path === '.aicraft/config/processes'
            || /^\.aicraft\/config\/processes\/[^/]+\.jsonc$/.test(path))) {
            for (const activity of await activities()) if (!sessions.has(activity.id)) sessions.set(activity.id, activity)
          }
          const counts: ProjectChange['counts'] = []
          const stepIds = new Set(changedPaths.map(path => path.match(/^\.aicraft\/tasks\/([^/]+)\/([^/]+)(?:\/|$)/)).filter(match => match && match[1] === taskId && !match[2]!.includes('.')).map(match => match![2]!))
          for (const stepId of stepIds) {
            const summary = await artifactSummary(this.ctx.fs, cwd, `.aicraft/tasks/${taskId}/${stepId}`, signal)
            counts.push({ taskId: taskId!, stepId, count: summary.artifactCount, issue: summary.artifactIssue,
              ...(summary.artifactIssueMessage ? { issueMessage: summary.artifactIssueMessage } : {}) })
          }
          const activity = [...sessions.values()].filter(item => knownSessions.has(item.id)).flatMap((item) => {
            const end = completed.get(item.id)
            return end && item.running ? [end, item] : [item]
          })
          sessions.clear()
          completed.clear()
          if (changedPaths.length || activity.length) yield { kind: 'change', paths: changedPaths, counts, sessions: activity, ...(changedPaths.some(path => path.startsWith('$git/')) ? { branch: await currentBranch(this.ctx.subprocess, cwd, this.config, signal) } : {}) }
        }
      } finally {
        owner.abort()
        off(); signal.removeEventListener('abort', off); signal.removeEventListener('abort', cancel)
        try { await finish() } finally { this.owners.delete(owner) }
      }

    }.bind(this))
  }
  // END_METHOD_ProjectWatch.follow

}
