/**
 * FILE: plugin/src/execution-accounting/session-source.ts
 * DESCRIPTION: Read version-guarded project-local session folds without retaining cold logs
 */
import { ownMessage, withUiMessage } from '../ui-message.ts'
import { symbols, type Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { checkSessionLog, interruptedTurnClosers, SessionLogOffset } from '@deepseek-ai/dsh-session'
import { ReadonlyArraySessionData, type ReadonlySessionData } from '@deepseek-ai/dsh-session-data'
import { validateSessionLog } from '@deepseek-ai/dsh-session-store'
import type { SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session/types'
import { readdir, realpath, stat } from 'node:fs/promises'
import type { BigIntStats } from 'node:fs'
import { isAbsolute, join, normalize, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { diagnosticContext, diagnosticEvent, diagnosticFailure, diagnosticOperation } from '../dsh-integration/diagnostics.ts'
import { accountingSchema, costSchema, record, type AccountingState, type CostState } from './accounting.ts'

export interface StatisticsPacket { state: AccountingState; cost?: CostState; catalog: unknown; live: boolean }
interface Stamp { dataOwner: object; owner: object | symbol; revision: string | number; key: string }
export interface CachedPacket { stamp: Stamp; packet: StatisticsPacket }
interface Backend {
  identity: object | symbol
  name: string
  root: string
  compression: 'none' | 'zstd'
  readStoredLog(path: string, id: SessionId, signal?: AbortSignal): Promise<unknown>
}
interface Selection {
  service: Context['sessionData']
  dataOwner: object
  mode: 'direct' | 'ordinary' | 'live'
  backend?: Backend
  live?: object
  path?: string
  stamp?: Stamp
  address?: string
}
class SourceChanged extends Error {}
const version = '0.3.0-rc.2'
const providerName = '@deepseek-ai/dsh-session-persistence-jsonl'
const absent = (error: unknown) => record(error).code === 'ENOENT'
const physicalRevision = (info: BigIntStats) =>
  [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':')

/**
 * Encode UTF-16 units as the pinned JSONL layout does, including isolated surrogates.
 */
export function encodeSessionSegment(value: string): string {
  if (!value) throw withUiMessage(new Error('Empty session path segment'), ownMessage({ key: 'reasonEmptySessionPathSegment' }))
  if (value === '.' || value === '..') return '~002E'.repeat(value.length)
  let output = ''
  for (let i = 0; i < value.length; i++) {
    const char = value[i]!
    output += /^[A-Za-z0-9._-]$/.test(char) ? char : '~' + value.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')
  }
  return output
}

/**
 * The readable project key is lossy; it must never replace header cwd validation.
 */
export function sessionProjectKey(cwd: string): string {
  if (!cwd) throw withUiMessage(new Error('Empty session project path'), ownMessage({ key: 'reasonEmptySessionProjectPath' }))
  const slug = encodeSessionSegment(cwd.replace(/[\\/:]+/g, '-')).replace(/^-+/, '') || 'root'
  return `--${slug.slice(0, 251)}--`
}
const sameStamp = (a?: Stamp, b?: Stamp) => !!a && !!b && a.dataOwner === b.dataOwner
  && a.owner === b.owner && a.revision === b.revision && a.key === b.key
const dataOwnerOf = (service: Context['sessionData']): object => Reflect.get(service, symbols.original) ?? service
const asBackend = (value: unknown) => value as Backend | undefined

/** One-shot source; the controller owns the only LRU and admission queue. */
export class SessionSource {
  constructor(private readonly ctx: Context) {}

  private backend() { return asBackend(this.ctx.get('sessionPersistence')) }
  private live(id: SessionId) { return this.ctx.get('sessions')?.get(id) }
  /** After each wait, honor cancellation and reject changes to the live session, data owner or storage backend. */
  private check(id: SessionId, selected: Selection, signal: AbortSignal) {
    signal.throwIfAborted()
    const live = this.live(id), backend = this.backend()
    const service = this.ctx.get('sessionData')
    if (!service || dataOwnerOf(service) !== selected.dataOwner || live !== selected.live
      || backend?.identity !== selected.backend?.identity
      || JSON.stringify([backend?.root, backend?.compression]) !== selected.address) throw new SourceChanged()
  }

  /** Resolve metadata from the provider's own Loader tree and verify the loaded module identity. */
  private async compatible(storage: Backend): Promise<boolean> {
    try {
      if (storage.name !== 'sessionPersistence' || typeof storage.readStoredLog !== 'function'
        || typeof storage.root !== 'string' || !isAbsolute(storage.root)
        || !['none', 'zstd'].includes(storage.compression)) return false
      // Cordis service proxies overlay .ctx with the caller. Its own descriptor retains the provider context.
      const origin = Object.getOwnPropertyDescriptor(storage, 'ctx')?.value as { fiber?: { entry?: unknown } } | undefined
      const entry = record(origin?.fiber?.entry), options = record(entry.options)
      const anchor = record(record(record(entry.parent).tree).ctx).baseUrl
      const resolver = this.ctx.get('pluginPackages' as never) as unknown as {
        packageOf(specifier: string, parent: string): {
          name: string
          version?: string
          dir: string
          manifestPath: string
          manifest: Record<string, unknown>
        } | undefined
      } | undefined
      if (!resolver || options.name !== providerName || typeof anchor !== 'string' || !entry.moduleNamespace) return false
      const pkg = resolver.packageOf(providerName, anchor)
      if (pkg?.name !== providerName || pkg.version !== version) return false
      const core = resolver.packageOf('@deepseek-ai/dsh-session', pathToFileURL(pkg.manifestPath).href)
      if (core?.name !== '@deepseek-ai/dsh-session' || core.version !== version) return false
      const main = pkg.manifest.main
      if (typeof main !== 'string' || !main.startsWith('lib/')) return false
      const loaded = await import(pathToFileURL(join(pkg.dir, main)).href) as unknown
      // A refreshed resolver can point at a different installation while the old provider is still mounted.
      return loaded === entry.moduleNamespace
    } catch { return false }
  }

  /** Prefer live data, then an eligible stored log, otherwise Session Query. Capture the selected source's revision for reuse. */
  private async select(cwd: string, id: SessionId, signal: AbortSignal, direct: boolean): Promise<Selection> {
    signal.throwIfAborted()
    const backend = this.backend(), live = this.live(id)
    const service = this.ctx.get('sessionData')
    if (!service) throw new SourceChanged()
    const selected: Selection = { service, dataOwner: dataOwnerOf(service), mode: live ? 'live' : 'ordinary', backend, live,
      address: JSON.stringify([backend?.root, backend?.compression]) }
    const checked = async <T>(work: Promise<T>): Promise<T> => {
      try { return await work }
      // Selection can fail before read receives it; recheck live/backend and cancellation on rejection too.
      finally { this.check(id, selected, signal) }
    }
    if (live) {
      selected.stamp = { dataOwner: selected.dataOwner, owner: live, revision: live.seq, key: JSON.stringify(['live', cwd, id]) }
      return selected
    }
    if (backend && direct && await checked(this.compatible(backend))) {
      const root = normalize(backend.root), project = join(root, sessionProjectKey(cwd))
      const directory = join(project, encodeSessionSegment(id))
      const suffix = backend.compression === 'zstd' ? '.zstd' : ''
      const path = join(directory, `session.v4.jsonl${suffix}`)
      const rel = relative(root, path)
      if (rel && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/'))) {
        try {
          const legacy = await checked(readdir(project))
          const encoded = encodeSessionSegment(id)
          if (!legacy.includes(encoded + '.jsonl') && !legacy.includes(encoded + '.jsonl.zstd')) {
            const names = await checked(readdir(directory))
            const generations = names.filter(name => name === 'session.jsonl' || name === 'session.jsonl.zstd'
              || /^session\.v[1-9][0-9]*\.jsonl(?:\.zstd)?$/.test(name))
            // Any opposite encoding conflicts. Lower generations may coexist; the highest is authoritative.
            const opposite = generations.some(name => name.endsWith('.zstd') !== (suffix === '.zstd'))
            const highest = Math.max(...generations.map(name => Number(/^session\.v([1-9][0-9]*)\./.exec(name)?.[1] ?? 0)))
            if (!opposite && highest === 4 && names.includes(`session.v4.jsonl${suffix}`)) {
              const realRoot = await checked(realpath(root)), realFile = await checked(realpath(path))
              if (realRoot === root && realFile === path) {
                const info = await checked(stat(path, { bigint: true }))
                if (info.isFile()) return { ...selected, mode: 'direct', path, stamp: { dataOwner: selected.dataOwner, owner: backend.identity,
                  revision: physicalRevision(info), key: JSON.stringify(['direct', cwd, id, root, backend.compression, path]) } }
              }
            }
          }
        } catch (error) { if (!absent(error)) throw error }
      }
    }
    if (backend) {
      const info = await checked((this.ctx.get('sessionPersistence')!).stat(id, { signal }))
      if (info?.revision !== undefined) selected.stamp = { dataOwner: selected.dataOwner, owner: backend.identity, revision: info.revision,
        key: JSON.stringify(['ordinary', cwd, id]) }
    }
    return selected
  }

  /**
   * START_METHOD_SessionSource.packet
   * Read detached values synchronously from one data view; a stopped key can still expose a valid prefix.
   */
  private packet(data: ReadonlySessionData, live: boolean, includeCost: () => boolean): StatisticsPacket | null {
    const base = this.ctx.sessionProjections.getProjections(data, ['aicraftAccounting', 'subagentCatalog'])
    if (base.asOfSeq !== data.seq - 1) throw new SourceChanged()
    const complete = (snapshot: typeof base, key: string) => {
      const row = snapshot.meta[key]
      return row?.registered === true && row.error === false && row.seq === snapshot.asOfSeq
    }
    if (!complete(base, 'aicraftAccounting')) return null
    const value = record(base.values), parsed = accountingSchema.safeParse(value.aicraftAccounting)
    if (!parsed.success) return null
    let cost: CostState | undefined
    if (includeCost()) {
      try {
        const money = this.ctx.sessionProjections.getProjections(data, ['aicraftCost'])
        if (money.asOfSeq !== base.asOfSeq) throw new SourceChanged()
        if (!complete(money, 'aicraftCost')) {
          if (money.meta.aicraftCost?.error && 'error' in money) throw money.error
          throw new Error('Incomplete cost projection')
        }
        cost = costSchema.parse(money.values.aicraftCost)
      } catch (error) {
        if (error instanceof SourceChanged) throw error
        // Preserve the failed money boundary under its reading operation without losing the base snapshot.
        diagnosticContext({ sessionId: data.header.id }, () => diagnosticEvent('accounting.cost.failed',
          { error: diagnosticFailure(error) }, { path: 'src/execution-accounting/session-source.ts', method: 'SessionSource.packet' }))
      }
    }
    if (base.asOfSeq !== data.seq - 1) throw new SourceChanged()
    const catalog = complete(base, 'subagentCatalog') ? value.subagentCatalog : undefined
    return structuredClone({ state: parsed.data, ...(cost && { cost }), catalog, live })
  }
  // END_METHOD_SessionSource.packet

  /**
   * Prepare a file revision and read selected folds without persistent checkpoints.
   */
  private async direct(cwd: string, id: SessionId, selected: Selection, signal: AbortSignal, includeCost: () => boolean)
    : Promise<StatisticsPacket | null> {
    return diagnosticOperation({ path: 'src/execution-accounting/session-source.ts' }, { sessionId: id }, async () => {
      const raw = record(await selected.backend!.readStoredLog(selected.path!, id, signal))
      this.check(id, selected, signal)
      const meta = record(raw.meta), events = raw.events
      const boundary = raw.inheritedEventCount
      if (raw.status !== 'current' || meta.id !== id || meta.version !== 4 || !Array.isArray(events)
        || raw.eventState !== 'shared-frozen' || !Number.isSafeInteger(boundary) || (boundary as number) < 0
        || (boundary as number) > events.length || (!meta.isSeeded && boundary !== 0)) throw withUiMessage(new Error('Invalid stored session snapshot'), ownMessage({ key: 'reasonInvalidStoredSessionSnapshot' }))
      if (raw.revision !== selected.stamp?.revision) throw new SourceChanged()
      if (typeof meta.cwd !== 'string' || !isAbsolute(meta.cwd)) throw withUiMessage(new Error('Stored session has no valid project'), ownMessage({ key: 'reasonStoredSessionHasNoValidProject' }))
      if (normalize(meta.cwd) !== normalize(cwd)) {
        const actual = await realpath(meta.cwd), expected = await realpath(cwd)
        this.check(id, selected, signal)
        if (actual !== expected) throw withUiMessage(new Error('Stored session belongs to another project'), ownMessage({ key: 'reasonStoredSessionBelongsToAnotherProject' }))
      }
      const balanced = [...events as SessionEvent[], ...interruptedTurnClosers(events as SessionEvent[])]
      const log = checkSessionLog(id, structuredClone(meta) as unknown as SessionHeader, balanced,
        SessionLogOffset(boundary as number), raw.eventState)
      validateSessionLog(log.header, log.events, log.inheritedEventCount, raw.eventState,
        this.ctx.get('sessions')!.messageProjections)
      const packet = this.packet(new ReadonlyArraySessionData(log, selected.service), false, includeCost)
      this.check(id, selected, signal)
      return packet
    })
  }

  /**
   * Read or validate a compact packet with one shared retry budget for source and physical changes.
   */
  async read(cwd: string, value: string, signal: AbortSignal, cached?: CachedPacket, includeCost: () => boolean = () => false)
    : Promise<{ packet: StatisticsPacket | null; stamp?: Stamp }> {
    const id = brandString<SessionId>(value)
    cwd = normalize(cwd)
    let allowDirect = true
    for (let attempt = 0; attempt < 2; attempt++) {
      let selected: Selection | undefined
      try {
        selected = await this.select(cwd, id, signal, allowDirect)
        let packet: StatisticsPacket | null
        let stamp = selected.stamp
        if (sameStamp(stamp, cached?.stamp)) packet = cached!.packet
        else if (selected.mode === 'direct') packet = await this.direct(cwd, id, selected, signal, includeCost)
        else {
          using observation = await this.ctx.sessionQuery.observeSession(id, { signal, projectionMode: 'none' })
          this.check(id, selected, signal)
          const current = this.live(id)
          const { data, cursor } = observation
          if (data.seq - 1 !== cursor || data.header.id !== id) throw new SourceChanged()
          if (observation.source === 'live') {
            if (!current || current !== selected.live || current.header !== observation.header
              || current.readonlyView() !== data || current.seq - 1 !== cursor) throw new SourceChanged()
            stamp = { dataOwner: selected.dataOwner, owner: current, revision: current.seq, key: JSON.stringify(['live', cwd, id]) }
          } else {
            if (current) throw new SourceChanged()
            stamp = selected.backend && observation.revision
              ? { dataOwner: selected.dataOwner, owner: selected.backend.identity, revision: observation.revision, key: JSON.stringify(['ordinary', cwd, id]) } : undefined
          }
          packet = this.packet(data, !!current, includeCost)
          if (data.seq - 1 !== cursor) throw new SourceChanged()
        }
        const after = await this.select(cwd, id, signal, allowDirect)
        this.check(id, selected, signal)
        if (stamp && !sameStamp(stamp, after.stamp)) throw new SourceChanged()
        signal.throwIfAborted()
        return { packet, stamp: Array.isArray(packet?.catalog) ? stamp : undefined }
      } catch (error) {
        signal.throwIfAborted()
        let changed = error instanceof SourceChanged || absent(error)
        if (selected) {
          try { this.check(id, selected, signal) } catch { changed = true }
        }
        if (!changed && selected?.mode === 'direct' && record(error).name === 'SessionFormatUnsupportedError') {
          allowDirect = false
          changed = true
        }
        if (!changed || attempt === 1) throw error
      }
    }
    throw withUiMessage(new Error('Session source remained unstable'), ownMessage({ key: 'reasonSessionSourceRemainedUnstable' }))
  }
}
