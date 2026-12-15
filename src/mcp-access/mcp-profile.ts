/**
 * FILE: plugin/src/mcp-access/mcp-profile.ts
 * DESCRIPTION: Apply MCP changes from the current DSH profile with recovery
 */
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { Context } from '@deepseek-ai/cordis'
import { diagnosticAccepted, diagnosticCommitted, diagnosticEvent, diagnosticFailure, diagnosticOperation } from '../dsh-integration/diagnostics.ts'
import { actionIdSchema, connectionTypeSchema, effectiveConnectionType, nameSchema, noPackagedSkills, profileSchema, resultHistoryLimit, urlSchema } from './mcp-profile-data.ts'
import type { Connection, FinalMcpActionResult, McpActionReason, McpActionResult, McpPanelSnapshot, McpProfileAction,
  McpProfileView, PackagedSkillAvailability, Pending, Profile, Settings } from './mcp-profile-data.ts'
import { OperationRefusal } from '../operation-problem.ts'
import { ownMessage, withUiMessage } from '../ui-message.ts'
import type { EdtMcpAccess } from './edt-mcp-group.ts'

/** Explain unconfirmed permission at either launch check.*/
export function unavailableEdtPresetPermission(cause?: unknown): OperationRefusal {
  return withUiMessage(new OperationRefusal('dependency-unavailable', 'The EDT-MCP profile permission is unavailable', { cause }),
    ownMessage({ key: 'edtPresetPermissionUnavailable' }))
}

/** Report an unavailable profile owner without losing the original launch diagnostic.*/
export function unavailableEdtPresetProfile(): OperationRefusal {
  return withUiMessage(new OperationRefusal('dependency-unavailable', 'The EDT-MCP profile is unavailable'),
    ownMessage({ key: 'reasonEdtPresetProfileUnavailable' }))
}

interface DshMcpRow {
  name: string
  configured: boolean
  status: { state: string; reason?: string; toolCount?: number }
}
export interface McpManager {
  list(): DshMcpRow[]
  register(name: string, config: { transport: 'streamable-http'; url: string; headers?: Record<string, string> }): () => void
  watch(signal: AbortSignal): AsyncIterable<DshMcpRow[]>
}
interface Credentials {
  describe(ref: string): Promise<{ configured: boolean; writable: boolean }>
  set(ref: string, token: string): Promise<void>
  unset(ref: string): Promise<void>
}
class Refusal extends Error {
  constructor(readonly reason: McpActionReason, readonly subject?: string) { super(reason) }
}
const empty: Profile = { version: 1, mode: false, presetEnabled: false, revision: '', connections: [], retiredKeys: [] }
const unavailable: McpProfileView = {
  revision: '', mode: false, presetEnabled: false, edtPresetAllowed: null, connections: [], disableNames: [], outcome: 'unavailable', reason: 'profile',
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const selection = ({ mode, presetEnabled, connections }: Settings): Settings => ({ mode, presetEnabled, connections })
const enabledNames = (value: Settings) => value.connections.filter(row => row.enabled).map(row => row.name)
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)

/** Manage only the registrations whose disposers were returned to this instance.*/
export class McpProfile {
  private readonly transientResults = new Map<string, McpActionResult>()
  private lastReadResults: readonly FinalMcpActionResult[] = []
  private readonly retiring = new Set<string>()
  private readonly active = new Map<string, { row: Connection; stop: () => void }>()
  private readonly observers = new Set<() => void>()
  private readonly lifetime = new AbortController()
  private readonly path: string | undefined
  private readonly credentials: Credentials | undefined
  private initialized = false
  private availableSkills: PackagedSkillAvailability = noPackagedSkills
  private closed = false
  private startupRefusal: Refusal | undefined

  /** Capture the services provided by the current DSH profile.*/
  constructor(private readonly ctx: Context, private readonly manager: McpManager, private readonly ambient: McpManager,
    private readonly access: EdtMcpAccess, private readonly skillsAvailabilityChanged: () => void) {
    const dir: string | undefined = ctx.get('profileContext')?.dir
    this.path = dir ? join(dir, 'aicraft-edt-mcp-settings.json') : undefined
    this.credentials = ctx.get('credentials')
  }

  /** Expose confirmed material permission and types independently of connection status.
   */
  skillAvailability(): PackagedSkillAvailability { return this.closed ? noPackagedSkills : this.availableSkills }

  /** Update from confirmed rows only, including when reconciling an interrupted operation.*/
  private observeConfirmedSkills(data: Settings): void {
    if (this.closed) return
    const available: Record<keyof PackagedSkillAvailability, boolean> = { ...noPackagedSkills }
    available.materials = data.mode && data.presetEnabled
    for (const row of data.connections) {
      const type = row.connectionType
      if (row.enabled && (type === 'edt-mcp' || type === 'vanessa-automation')) available[type] = true
    }
    if (same(available, this.availableSkills)) return
    this.availableSkills = available
    this.skillsAvailabilityChanged()
  }

  // START_METHOD_start
  /** Start saved registrations independently of opening any settings page.*/
  async start(): Promise<void> {
    await diagnosticOperation({ path: 'src/mcp-access/mcp-profile.ts', method: 'start' }, {}, async () => {
      diagnosticAccepted()
      await this.read()
    })
  }
  // END_METHOD_start

  /** Read the confirmed choice independently of individual connection status.*/
  async launchPermission(): Promise<boolean | null> {
    return (await this.read()).edtPresetAllowed
  }

  /** Wait for active profile writes before withdrawing owned registrations.*/
  async dispose(): Promise<void> {
    this.closed = true
    this.lifetime.abort()
    this.access.setServers([])
    if (!this.path) return
    try {
      await withFileLock(this.path, async () => this.withdraw(), { waitMs: 35_000 })
    } finally { this.withdraw() }
  }

  /** Withdraw only instances contributed by this profile.*/
  private withdraw(): void {
    for (const { stop } of this.active.values()) stop()
    this.active.clear()
  }

  /** Reconcile coalesced profile settlements and manager events after installing both observations.
   */
  async *follow(signal: AbortSignal): AsyncGenerator<McpPanelSnapshot> {
    const owner = new AbortController()
    const ended = AbortSignal.any([signal, this.lifetime.signal, owner.signal])
    if (ended.aborted) return
    if (!this.manager) {
      yield { state: 'unavailable' }
      if (!ended.aborted) await once(ended, 'abort')
      return
    }

    let wake = Promise.withResolvers<void>()
    let dirty = true
    let managerEnded = false
    /** Keep a change that arrives while reading the profile or delivering a snapshot.*/
    const notify = () => { dirty = true; wake.resolve() }
    this.observers.add(notify)
    ended.addEventListener('abort', notify, { once: true })
    /** Consume native snapshots as invalidations. Read current manager state under the profile lock.*/
    const observe = async () => {
      try {
        for await (const _ of this.manager!.watch(ended)) notify()
        if (!ended.aborted) await this.panelFailure('manager-ended')
      } catch (error) {
        if (!ended.aborted) await this.panelFailure('manager-failed', error)
      } finally {
        managerEnded = true
        notify()
      }
    }
    const observation = observe()
    try {
      let previous: McpPanelSnapshot | undefined
      while (!ended.aborted && !managerEnded) {
        if (!dirty) {
          await wake.promise
          continue
        }
        dirty = false
        wake = Promise.withResolvers<void>()
        const snapshot = await this.panelSnapshot(ended)
        if (ended.aborted || managerEnded) break
        if (same(previous, snapshot)) continue
        previous = snapshot
        yield snapshot
      }
    } finally {
      this.observers.delete(notify)
      ended.removeEventListener('abort', notify)
      owner.abort()
      await observation
    }
  }

  /**
   * START_METHOD_panelSnapshot
   * Keep confirmed settings and attributable counts even if releasing the profile lock fails.
   */
  private async panelSnapshot(signal: AbortSignal): Promise<McpPanelSnapshot> {
    if (!this.path) return { state: 'unavailable' }
    const path = this.path
    let snapshot: McpPanelSnapshot | undefined
    try {
      return await withFileLock(path, async () => {
        const { data } = await this.readDocument(path, signal)
        if (!data.mode) {
          snapshot = { state: 'available', mode: false, connections: [] }
          return snapshot
        }
        const rows = new Map(this.manager!.list().filter(row => row.configured).map(row => [row.name, row.status]))
        snapshot = { state: 'available', mode: true, connections: data.connections.map((row) => {
          const active = this.active.get(row.name)?.row
          const status = rows.get(row.name)
          const count = row.enabled && active?.url === row.url && active.tokenRef === row.tokenRef
            && status?.state === 'connected' ? status.toolCount : undefined
          return { name: row.name, enabled: row.enabled,
            toolCount: count !== undefined && Number.isInteger(count) && count >= 0 ? count : null }
        }) }
        return snapshot
      }, { waitMs: 35_000, signal })
    } catch (error) {
      if (!snapshot) {
        if (!signal.aborted) await this.panelFailure('profile-read-failed', error)
        return { state: 'unavailable' }
      }
      await diagnosticOperation({ path: 'src/mcp-access/mcp-profile.ts', method: 'panelSnapshot' }, {}, async () => {
        diagnosticEvent('mcp.panel-lock-release-failed', { error: diagnosticFailure(error) })
      })
      this.ctx.logger.warn(`AICraft could not release the EDT-MCP panel profile lock: ${String(error)}`)
      return snapshot
    }
  }
  // END_METHOD_panelSnapshot

  /** Retain a safe failure category and fingerprint without profile contents or native payloads.
   */
  private async panelFailure(reason: string, error?: unknown): Promise<void> {
    const code = error instanceof Refusal ? error.reason : (error as NodeJS.ErrnoException)?.code
    const known = ['invalidDocument', 'EACCES', 'EPERM', 'ENOENT', 'EIO', 'ETIMEDOUT', 'LOCK_TIMEOUT']
    await diagnosticOperation({ path: 'src/mcp-access/mcp-profile.ts' }, {}, async () => {
      diagnosticEvent('mcp.panel-observation-failed', {
        reason,
        ...(typeof code === 'string' && known.includes(code) ? { code } : {}),
        ...(error === undefined ? {} : { fingerprint: hash(error instanceof Error ? error.message : String(error)) }),
      })
    })
    this.ctx.logger.warn(`AICraft MCP panel observation: ${reason}`)
  }

  /** Hold the profile writer lock through native dispatch without waiting for native completion.*/
  async fenceLaunch<T>(signal: AbortSignal, expected: boolean, dispatch: (verify: () => Promise<void>) => Promise<T>): Promise<T> {
    const path = this.path
    if (!path || !this.initialized || this.closed) throw unavailableEdtPresetProfile()
    let submitted: { value: T } | undefined
    try {
      return await withFileLock(path, async () => {
        const permission = async () => {
          try {
            if (this.closed) throw new Error('The active profile closed')
            const { data } = await this.readDocument(path, signal)
            const allowed = this.edtPresetAllowed(data)
            if (allowed === null) throw new Error('Profile permission has an unresolved change')
            return allowed
          } catch (error) {
            signal.throwIfAborted()
            throw unavailableEdtPresetPermission(error)
          }
        }
        const verify = async () => {
          if (await permission() !== expected) {
            throw withUiMessage(new OperationRefusal('version-conflict', 'The profile permission for EDT-MCP changed during launch preparation'),
              ownMessage({ key: 'reasonEdtPresetPermissionChangedDuringLaunch' }))
          }
        }
        await verify()
        const value = await dispatch(verify)
        submitted = { value }
        return value
      }, { waitMs: 35_000, signal })
    } catch (error) {
      if (!submitted) throw error
      this.ctx.logger.warn(`AICraft could not release the EDT-MCP launch profile lock: ${String(error)}`)
      return submitted.value
    }
  }

  /** Read the snapshot and the addressed outcome independently, even when the snapshot fails.*/
  async read(actionId?: string): Promise<McpProfileView> {
    const id = actionIdSchema.safeParse(actionId).data
    let observed: McpActionResult | undefined
    const snapshot = await this.lock(async (path) => {
      const loaded = await this.load(path)
      if (id) observed = this.resultFor(loaded.data, id)
      const current = await this.open(path, loaded)
      if (id) observed = this.resultFor(current.data, id) ?? observed
      return this.view(current)
    })
    if (!id) return snapshot
    const known = snapshot.outcome === 'unavailable' && !this.closed ? this.rememberedResult(id) : undefined
    return { ...snapshot, actionResult: observed ?? known ?? { id, outcome: 'unknown' } }
  }

  /** Fence an explicit profile write, then reconcile and persist its observed result.*/
  async change(action: McpProfileAction): Promise<McpProfileView> {
    if (!actionIdSchema.safeParse(action.id).success) return { ...unavailable, reason: 'operation' }
    const id = action.id
    const progress: { status: 'refused' | 'replayed' | 'processed'; observed?: McpActionResult } = { status: 'refused' }
    const result = await this.lock(async (path) => {
      const loaded = await this.load(path)
      const known = this.resultFor(loaded.data, id)
      if (known) {
        progress.status = 'replayed'
        progress.observed = this.replay(known)
        return this.view(loaded, progress.observed)
      }
      const source = await this.open(path, loaded)
      const recovered = this.resultFor(source.data, id)
      if (recovered) {
        progress.status = 'replayed'
        progress.observed = this.replay(recovered)
        return this.view(source, progress.observed)
      }
      progress.status = 'processed'
      let current = source
      /** Save a profile-local result when the final profile write cannot carry it.*/
      const report = (outcome: McpActionResult['outcome'], reason?: McpActionReason, subject?: string) => {
        const affected = current.data.pending?.id === id ? current.data.pending.affected : undefined
        const result: McpActionResult = { id, outcome, reason, subject, affected }
        progress.observed = result
        this.remember(result)
        return this.view(current, result)
      }
      if (action.revision !== source.revision) {
        return report('rejected', this.pendingConflict(source.data) ? 'pendingConflict' : 'stale')
      }
      const beforeModeChange = action.kind === 'mode' ? new Map(this.active) : undefined
      try {
        const resumed = source.data.pending?.phase === 'applying' ? source.data.pending : undefined
        const pending = await this.plan(source.data, source.revision, action)
        const settled = this.discardPrepared(source.data)
        diagnosticAccepted({ actionId: id, kind: pending.kind, affected: pending.affected })
        const retiredKeys = [...source.data.retiredKeys]
        let unverifiedKeys = source.data.unverifiedKeys
        if (resumed?.proposedKey) {
          if (resumed.keyStored) retiredKeys.push(resumed.proposedKey)
          else unverifiedKeys = [...new Set([...(unverifiedKeys ?? []), resumed.proposedKey])]
        }
        if (!resumed) current = await this.publish(path, current, { ...settled, pending })
        const applying: Profile = { ...settled, retiredKeys, unverifiedKeys, pending: { ...pending, phase: 'applying' } }
        current = await this.publish(path, current, applying)
        this.syncAccess(current.data)
        if (pending.proposedKey) {
          await this.credentials!.set(pending.proposedKey, action.token!)
          pending.keyStored = true
          current = await this.publish(path, current, { ...applying, pending: { ...pending, phase: 'applying' } })
        }
        await this.apply(pending.target, pending.affected)
        const retained = new Set(pending.target.connections.map(row => row.tokenRef))
        const oldKeys = source.data.connections.map(row => row.tokenRef)
          .filter((ref): ref is string => !!ref && !retained.has(ref))
        const confirmed: FinalMcpActionResult = { id, outcome: 'confirmed', affected: pending.affected }
        current = await this.publish(path, current, {
          ...pending.target, version: 1, revision: randomUUID(), unverifiedKeys,
          retiredKeys: [...new Set([...retiredKeys, ...oldKeys])],
          recentResults: this.appendResult(current.data, confirmed),
        })
        progress.observed = confirmed
        this.syncAccess(current.data)
        diagnosticCommitted({ document: 'mcp-profile', phase: 'confirmed', actionId: id })
        this.startupRefusal = undefined
        current = await this.collectKeys(path, current)
        return this.view(current, confirmed)
      } catch (error) {
        if (progress.observed) return { ...unavailable, actionResult: progress.observed }
        const actual = await this.load(path).catch(() => undefined)
        if (!actual) {
          const result: McpActionResult = { id, outcome: 'unknown', reason: 'external' }
          progress.observed = result
          this.remember(result)
          return { ...unavailable, actionResult: result }
        }
        const published = actual.data.recentResults?.find(result => result.id === id)
        if (published) {
          progress.observed = published
          return this.view(actual, published)
        }
        if (actual.revision !== current.revision) {
          current = actual
          return report('unknown', this.pendingConflict(actual.data) ? 'pendingConflict' : 'external')
        }
        const refusal = error instanceof Refusal ? error : undefined
        const noModeChange = !beforeModeChange || (this.active.size === beforeModeChange.size
          && [...beforeModeChange].every(([name, registration]) => this.active.get(name) === registration))
        if (refusal && actual.data.pending?.id === id && actual.data.pending.phase === 'applying' && noModeChange
          && ['registration', 'occupied'].includes(refusal.reason) && source.data.pending?.phase !== 'applying') {
          try {
            if (!beforeModeChange) await this.apply(selection(source.data), actual.data.pending.affected, { restoring: true })
            const retiredKeys = [...source.data.retiredKeys]
            if (actual.data.pending.keyStored && actual.data.pending.proposedKey) retiredKeys.push(actual.data.pending.proposedKey)
            const rejected: FinalMcpActionResult = { id, outcome: 'rejected', reason: refusal.reason,
              subject: refusal.subject, affected: actual.data.pending.affected }
            current = await this.publish(path, actual, { ...source.data, pending: undefined, retiredKeys,
              revision: randomUUID(), recentResults: this.appendResult(actual.data, rejected) })
            progress.observed = rejected
            this.syncAccess(current.data)
            current = await this.collectKeys(path, current)
            return this.view(current, rejected)
          } catch {
            if (progress.observed) return { ...unavailable, actionResult: progress.observed }
            current = await this.load(path)
            const published = current.data.recentResults?.find(result => result.id === id)
            if (!published) return report('partial', 'restore', refusal.subject)
            progress.observed = published
            return this.view(current, published)
          }
        }
        const outcome = actual.data.pending?.id === id && actual.data.pending.phase === 'applying'
          ? refusal && refusal.reason !== 'removalUnknown' ? 'partial' : 'unknown'
          : 'rejected'
        return report(outcome, refusal?.reason ?? 'operation', refusal?.subject)
      }
    })
    const known = result.actionResult ?? progress.observed ?? this.rememberedResult(id)
    const delivery = progress.status === 'refused'
      ? { id, status: 'refused' as const, reason: result.reason ?? 'profile' }
      : { id, status: progress.status }
    if (delivery.status === 'refused' && known) {
      diagnosticEvent('mcp.result.replayed', { actionId: id, outcome: known.outcome })
    }
    return { ...result, delivery, actionResult: known ?? { id, outcome: 'unknown',
      reason: delivery.status === 'processed' ? 'operation' : undefined } }
  }

  /** Record reuse of a known action without reporting another publication.*/
  private replay(result: McpActionResult): McpActionResult {
    diagnosticAccepted({ actionId: result.id })
    diagnosticEvent('mcp.result.replayed', { actionId: result.id, outcome: result.outcome })
    return result
  }

  /** Prefer final publications and otherwise report only evidence for the requested action.*/
  private resultFor(data: Profile, id: string): McpActionResult | undefined {
    return data.recentResults?.find(result => result.id === id) ?? this.transientResults.get(id)
      ?? (data.pending?.id === id ? { id, outcome: data.pending.phase === 'prepared' ? 'rejected' : 'unknown',
        reason: data.pending.phase === 'prepared' ? 'operation' : 'pending', affected: data.pending.affected } : undefined)
  }

  /** Use profile-local history when the current file cannot establish the outcome.*/
  private rememberedResult(id: string): McpActionResult | undefined {
    return this.lastReadResults.find(result => result.id === id) ?? this.transientResults.get(id)
  }

  /** Retain recent outcomes that could not be published with the file.*/
  private remember(result: McpActionResult): void {
    this.transientResults.set(result.id, result)
    if (this.transientResults.size > resultHistoryLimit) {
      this.transientResults.delete(this.transientResults.keys().next().value!)
    }
  }

  /** Bound final outcomes while carrying them across subsequent profile writes.*/
  private appendResult(data: Profile, result: FinalMcpActionResult): FinalMcpActionResult[] {
    return [...(data.recentResults ?? []), result].slice(-resultHistoryLimit)
  }

  /** Keep the refusal when a prepared intent is discarded without applying it.*/
  private discardPrepared(data: Profile): Profile {
    if (data.pending?.phase !== 'prepared') return data
    const { id, affected } = data.pending
    const recentResults = this.appendResult(data, { id, affected, outcome: 'rejected', reason: 'operation' })
    return { ...data, pending: undefined, recentResults }
  }

  /** Preserve the established profile view if only lock release fails.
   */
  private async lock<T extends McpProfileView>(run: (path: string) => Promise<T>): Promise<T | McpProfileView> {
    if (!this.path || !this.manager || !this.credentials || this.closed) return unavailable
    const path = this.path
    let settled: T | McpProfileView | undefined
    try {
      return await withFileLock(path, async () => {
        settled = this.closed ? unavailable : await run(path)
        return settled
      }, { waitMs: 35_000 })
    } catch (error) {
      if (settled) {
        diagnosticEvent('mcp.profile-lock-release-failed', { error: diagnosticFailure(error) })
        this.ctx.logger.warn(`AICraft could not release the EDT-MCP settings profile lock: ${String(error)}`)
        return this.closed ? unavailable : settled
      }
      this.access.setServers([])
      return error instanceof Refusal ? { ...unavailable, reason: error.reason } : unavailable
    } finally {
      for (const notify of this.observers) notify()
    }
  }

  /** Read an intact document and version even when the file has been edited outside AICraft.*/
  private async load(path: string) {
    const loaded = await this.readDocument(path)
    this.lastReadResults = loaded.data.recentResults ?? []
    return loaded
  }

  /** Read saved settings and reconcile chat access, without changing cached action outcomes.
   */
  private async readDocument(path: string, signal?: AbortSignal) {
    try {
      const raw = await readFile(path, { encoding: 'utf8', signal }).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      })
      let data = empty
      if (raw !== undefined) {
        try { data = profileSchema.parse(JSON.parse(raw)) }
        catch { throw new Refusal('invalidDocument') }
      }
      signal?.throwIfAborted()
      this.observeConfirmedSkills(data)
      this.syncAccess(data)
      return { data, revision: hash(raw ?? '') }
    } catch (error) {
      if (!signal?.aborted) this.access.setServers([])
      throw error
    }
  }

  /** Fence profile replacements and report stored intents without marking a result as published.*/
  private async publish(path: string, expected: Awaited<ReturnType<McpProfile['load']>>, data: Profile) {
    if ((await this.load(path)).revision !== expected.revision) throw new Refusal('external')
    const raw = JSON.stringify(data, null, 2) + '\n'
    await writeFileAtomic(path, raw, { mode: 0o600 })
    this.observeConfirmedSkills(data)
    this.lastReadResults = data.recentResults ?? []
    if (data.pending) diagnosticEvent('mcp.intent.persisted', {
      document: 'mcp-profile', phase: data.pending.phase, actionId: data.pending.id,
    })
    return { data, revision: hash(raw) }
  }

  /** At start, only confirmed records outside the interrupted action are eligible for restoration.*/
  private async open(path: string, loaded?: Awaited<ReturnType<McpProfile['load']>>) {
    let current = loaded ?? await this.load(path)
    if (this.initialized) return current
    if (current.data.pending?.phase === 'prepared') {
      current = await this.publish(path, current, this.discardPrepared(current.data))
    }
    const blocked = new Set(current.data.pending?.affected)
    const allowed = current.data.mode ? current.data.connections.filter(row => row.enabled && !blocked.has(row.name)) : []
    for (const row of allowed) {
      try { this.register(row, { restoring: true }) }
      catch (error) { this.startupRefusal = error instanceof Refusal ? error : new Refusal('operation', row.name) }
    }
    this.initialized = true
    this.syncAccess(current.data)
    return this.collectKeys(path, current)
  }

  /** Publish only owned registrations matching the confirmed enabled rows.*/
  private syncAccess(data: Profile): void {
    const applying = data.pending?.phase === 'applying' ? data.pending : undefined
    const allowed = this.initialized && !this.closed && data.mode
      && applying?.kind !== 'mode' && (!applying || data.mode === applying.before.mode)
    const blocked = new Set(applying?.affected)
    const servers = allowed ? data.connections.filter((row) => {
      const active = this.active.get(row.name)?.row
      return row.enabled && !blocked.has(row.name) && active?.url === row.url && active.tokenRef === row.tokenRef
    }).map(row => row.name) : []
    this.access.setServers(servers)
  }

  /** Include owned runtime registrations even if the current file no longer lists them as enabled.*/
  private disableNames(data: Profile): string[] {
    const pendingDisable = data.pending?.phase === 'applying' && data.pending.kind === 'mode' && !data.pending.target.mode
      ? data.pending.affected : []
    return [...new Set([...enabledNames(data), ...this.active.keys(), ...this.retiring, ...pendingDisable])].sort()
  }

  /** Separate confirmed launch permission from the state of individual connections.*/
  private edtPresetAllowed(data: Profile): boolean | null {
    const pending = data.pending
    if (pending?.phase === 'applying' && (pending.kind === 'mode' || pending.kind === 'preset'
      || data.mode !== pending.before.mode || data.presetEnabled !== pending.before.presetEnabled)) return null
    return data.mode && data.presetEnabled
  }

  /** Detect when the current file supersedes the interrupted action's input.*/
  private pendingConflict(data: Profile): boolean {
    if (data.pending?.phase !== 'applying') return false
    const normalize = (settings: Settings) => ({
      ...selection(settings),
      connections: settings.connections.map(row => ({ ...row, connectionType: row.connectionType ?? 'custom' })),
    })
    return !same(normalize(data.pending.before), normalize(data))
  }

  /** Validate names, including replacements of active connections, before writing an intent.
   */
  private async plan(data: Profile, revision: string, action: McpProfileAction): Promise<Pending> {
    const before = selection(data)
    const target = { ...before, connections: [...before.connections] }
    let affected: string[]
    let proposedKey: string | undefined
    if (action.kind === 'mode') {
      if (typeof action.enabled !== 'boolean') throw new Refusal('operation')
      target.mode = action.enabled
      affected = target.mode ? enabledNames(before).sort() : this.disableNames(data)
      if (!target.mode && !same([...(action.confirmed ?? [])].sort(), affected)) throw new Refusal('stale')
    } else if (action.kind === 'preset') {
      if (!before.mode) throw new Refusal('mode')
      if (typeof action.enabled !== 'boolean') throw new Refusal('operation')
      target.presetEnabled = action.enabled
      affected = []
    } else {
      if (!before.mode) throw new Refusal('mode')
      const original = action.kind === 'save' ? action.previousName : action.name
      const previous = before.connections.find(row => row.name === original)
      if (original !== undefined && !previous) throw new Refusal('stale')
      if (action.kind === 'save') {
        if (!nameSchema.safeParse(action.name).success) throw new Refusal('name')
        if (!urlSchema.safeParse(action.url).success) throw new Refusal('url')
        const connectionType = previous
          ? previous.connectionType ?? 'custom'
          : connectionTypeSchema.safeParse(action.connectionType).data
        if (connectionType === undefined) throw new Refusal('operation')
        const name = action.name!
        const replacesConnection = previous?.enabled && (previous.url !== action.url
          || action.tokenMode === 'replace' || (action.tokenMode === 'clear' && previous.tokenRef !== undefined))
        if (name !== original && (before.connections.some(row => row.name === name) ||
          this.ambient.list().some(row => row.name === name) ||
          this.manager.list().some(row => row.name === name && !this.active.has(name)))) throw new Refusal('occupied', name)
        if (name === original && replacesConnection) this.assertAmbientNameFree(name)
        if (action.tokenMode === 'replace') {
          if (!action.token || !/^[\x21-\x7e]+$/.test(action.token)) throw new Refusal('token')
          proposedKey = await this.freeKey()
        }
        const next: Connection = { name, url: action.url!, connectionType, enabled: previous?.enabled ?? true,
          tokenRef: proposedKey ?? (action.tokenMode === 'clear' ? undefined : previous?.tokenRef) }
        if (previous) target.connections[target.connections.indexOf(previous)] = next
        else target.connections.push(next)
        affected = [...new Set(previous ? [previous.name, name] : [name])]
      } else {
        if (!previous) throw new Refusal('stale')
        if (action.kind === 'remove' && same(action.confirmed, [previous.name])) {
          target.connections.splice(target.connections.indexOf(previous), 1)
        } else if (action.kind === 'toggle' && typeof action.enabled === 'boolean') {
          target.connections[target.connections.indexOf(previous)] = { ...previous, enabled: action.enabled }
        } else throw new Refusal('operation')
        affected = [previous.name]
      }
    }
    const pending = data.pending?.phase === 'applying' ? data.pending : undefined
    if (pending) {
      if (!this.pendingConflict(data) && (pending.kind !== action.kind
        || !affected.every(name => pending.affected.includes(name))
        || pending.target.mode !== target.mode)) throw new Refusal('pending')
      // Apply the newly selected target to both scopes, including registrations left by the interruption.
      affected = [...new Set([...affected, ...pending.affected])]
    }
    if (action.kind === 'mode' && target.mode) {
      affected = [...new Set([...affected, ...this.active.keys(), ...this.retiring])]
    }
    return { id: action.id, phase: 'prepared', kind: action.kind, source: revision, before, target, affected,
      proposedKey, keyStored: false }
  }

  /** Allocate only a reference DSH currently reports as free and writable.*/
  private async freeKey(): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const ref = 'AICRAFT_MCP_' + randomUUID().replaceAll('-', '')
      const info = await this.credentials!.describe(ref)
      if (!info.configured && info.writable) return ref
      if (!info.writable) break
    }
    throw new Refusal('credentials')
  }

  /** Recheck names before replacing connections and restore confirmed rows in the private manager on rollback.
   */
  private async apply(target: Settings, affected: string[], { restoring = false } = {}): Promise<void> {
    const desired = new Map(target.connections.filter(row => target.mode && row.enabled).map(row => [row.name, row]))
    for (const name of affected) {
      const row = desired.get(name)
      if (this.retiring.has(name)) await this.removed(name)
      if (row && !this.active.has(name)) this.register(row, { restoring })
    }
    for (const name of affected) {
      const existing = this.active.get(name)
      const row = desired.get(name)
      if (existing && (!row || row.url !== existing.row.url || row.tokenRef !== existing.row.tokenRef)) {
        if (row && !restoring) this.assertAmbientNameFree(name)
        this.retiring.add(name)
        existing.stop()
        this.active.delete(name)
        await this.removed(name)
        if (row) this.register(row, { restoring })
      }
    }
  }

  /** Refuse a proposed registration while the name belongs to an ambient server.*/
  private assertAmbientNameFree(name: string): void {
    if (this.ambient.list().some(item => item.name === name)) throw new Refusal('occupied', name)
  }

  /** Restore confirmed rows in the private manager despite a late ambient collision.*/
  private register(row: Connection, { restoring = false } = {}): void {
    if (!restoring) this.assertAmbientNameFree(row.name)
    try {
      const headers = row.tokenRef ? { Authorization: 'Bearer ${credential:' + row.tokenRef + '}' } : undefined
      const stop = this.manager!.register(row.name, { transport: 'streamable-http', url: row.url, headers })
      this.active.set(row.name, { row, stop })
      diagnosticEvent('mcp.registration.accepted', { name: row.name })
    } catch {
      const occupied = this.manager!.list().some(item => item.name === row.name && item.configured)
      throw new Refusal(occupied ? 'occupied' : 'registration', row.name)
    }
  }

  /** Wait for observed removal and distinguish retained cleanup or a new owner's registration.*/
  private async removed(name: string): Promise<void> {
    const deadline = AbortSignal.timeout(30_000)
    for await (const rows of this.manager!.watch(deadline)) {
      const row = rows.find(item => item.name === name)
      if (!row) {
        this.retiring.delete(name)
        diagnosticEvent('mcp.registration.removed', { name })
        return
      }
      if (row.configured) throw new Refusal('removalUnknown', name)
      if (row.status.reason === 'cleanup') throw new Refusal('cleanup', name)
    }
    throw new Refusal('removalUnknown', name)
  }

  /** Release only confirmed retired keys whose registrations and profile references are gone.*/
  private async collectKeys(path: string, current: Awaited<ReturnType<McpProfile['load']>>) {
    const data = current.data
    const inUse = new Set([...data.connections, ...(data.pending?.target.connections ?? []),
      ...[...this.active.values()].map(item => item.row)].map(row => row.tokenRef))
    for (const ref of data.unverifiedKeys ?? []) inUse.add(ref)
    const remaining = []
    for (const ref of data.retiredKeys) {
      if (inUse.has(ref)) { remaining.push(ref); continue }
      try {
        if ((await this.load(path)).revision !== current.revision) return this.load(path)
        await this.credentials!.unset(ref)
      } catch { remaining.push(ref) }
    }
    if (same(data.retiredKeys, remaining)) return current
    try { return await this.publish(path, current, { ...data, retiredKeys: remaining }) }
    catch { return this.load(path) }
  }

  /** Report conflicts in both chat modes independently of the owned connection's native status.
   */
  private view(current: Awaited<ReturnType<McpProfile['load']>>, actionResult?: McpActionResult): McpProfileView {
    const { data, revision } = current
    const applying = data.pending?.phase === 'applying' ? data.pending : undefined
    const prepared = data.pending?.phase === 'prepared'
    const rows = this.manager!.list()
    const ambientNames = new Set(this.ambient.list().filter(row => row.configured).map(row => row.name))
    return {
      revision, mode: data.mode, presetEnabled: data.presetEnabled, edtPresetAllowed: this.edtPresetAllowed(data),
      outcome: applying ? 'unknown' : prepared ? 'rejected' : this.startupRefusal ? 'partial' : 'ready',
      reason: this.pendingConflict(data) ? 'pendingConflict' : applying ? 'pending' : prepared ? 'operation' : this.startupRefusal?.reason,
      subject: applying || prepared ? undefined : this.startupRefusal?.subject, affected: applying?.affected,
      actionResult,
      presetToolConflicts: data.mode ? this.access.toolConflicts() : undefined,
      disableNames: this.disableNames(data),
      connections: data.connections.map((row) => {
        const active = this.active.get(row.name)
        const configured = data.mode && row.enabled
        let status: McpProfileView['connections'][number]['status']
        const matches = active && configured && active.row.url === row.url && active.row.tokenRef === row.tokenRef
        if (matches) {
          const observed = rows.find(item => item.name === row.name && item.configured)?.status.state
          status = observed === 'connected' || observed === 'connecting' ? observed : 'unavailable'
        } else if (active || this.retiring.has(row.name) || applying?.affected.includes(row.name)) {
          status = 'unknown'
        } else {
          status = configured ? 'unavailable' : 'inactive'
        }
        const presetNameConflict = matches && ambientNames?.has(row.name)
        return { name: row.name, url: row.url, connectionType: effectiveConnectionType(row), enabled: row.enabled,
          hasToken: !!row.tokenRef, status,
          ...(presetNameConflict ? { presetNameConflict: true as const } : {}) }
      }),
    }
  }
}
