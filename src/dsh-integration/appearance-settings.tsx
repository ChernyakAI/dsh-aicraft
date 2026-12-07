/**
 * FILE: plugin/src/dsh-integration/appearance-settings.tsx
 * DESCRIPTION: Reconcile profile appearance with native settings revisions and connection generations
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-settings/types'
import type { ProjectSelection } from './project-selection.ts'
import { ownMessage, withUiMessage } from '../ui-message.ts'

export type NativePreference = 'light' | 'dark' | 'system'
/** Immutable profile facts; an unanswered read is never a false preference.*/
export interface AppearanceSnapshot {
  status: 'loading' | 'ready' | 'unavailable'
  oneCDark?: boolean
  nativePreference?: NativePreference
  revision?: number
  generation: number
  writable: boolean
  writeOutcome: 'idle' | 'pending' | 'confirmed' | 'rejected' | 'unknown'
  /** Keep the last write cause independent of subsequent profile reads. */
  reason?: unknown
  readReason?: unknown
  reconciled: boolean
  bridgeAvailable: boolean
}

type PreferenceKey = 'oneCDark' | 'calculateDeepSeekCost' | 'projectSelection'

export type { ProjectSelection } from './project-selection.ts'
/** Independent selection read and write facts on the shared namespace revision.*/
export interface ProjectSelectionSnapshot extends Omit<CostPreferenceSnapshot, 'enabled' | 'epoch'> {
  selection?: ProjectSelection
  attemptedSelection?: ProjectSelection
}

/** Validate native profile data without interpreting an error as a first visit.*/
function selectionValue(value: unknown): ProjectSelection | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value)) return undefined
  if (value.kind === 'unset' || value.kind === 'cleared') return Object.freeze({ kind: value.kind })
  if (value.kind === 'project' && 'workspaceId' in value && typeof value.workspaceId === 'string' && value.workspaceId.trim()) {
    return Object.freeze({ kind: 'project', workspaceId: value.workspaceId })
  }
  return undefined
}

function sameSelection(a: unknown, b: unknown): boolean {
  return JSON.stringify(selectionValue(a)) === JSON.stringify(selectionValue(b))
}

/** Cost has its own read and write outcomes, independent of the native theme namespace.*/
export interface CostPreferenceSnapshot extends Omit<AppearanceSnapshot, 'oneCDark' | 'nativePreference' | 'bridgeAvailable'> {
  enabled?: boolean
  epoch: number
}

const initialCostPreference: CostPreferenceSnapshot = Object.freeze({
  status: 'loading', generation: 0, epoch: 0, writable: false, writeOutcome: 'idle', reconciled: false,
})

/**
 * Own native profile observation independently of the settings page.
 */
export class AppearanceSettings {
  private state: AppearanceSnapshot = Object.freeze({ status: 'loading', generation: 0, writable: false,
    writeOutcome: 'idle', reconciled: false, bridgeAvailable: false })
  private cost = initialCostPreference
  private selection: ProjectSelectionSnapshot = Object.freeze({ status: 'loading', generation: 0, writable: false, writeOutcome: 'idle', reconciled: false })
  private listeners = new Set<() => void>()
  private alive = true
  private readonly mirror
  private readonly disposers: (() => void)[] = []
  private own?: SettingsNamespaceView
  private native?: SettingsNamespaceView
  private reading?: Promise<void>
  private reread = false
  private mirrorTrusted = true
  private costMirrorTrusted = true
  private selectionMirrorTrusted = true
  private readSequence = 0
  private unknownAfterRead: Record<PreferenceKey, number> = { oneCDark: 0, calculateDeepSeekCost: 0, projectSelection: 0 }

  /** Subscribe before the first read and keep the shared DSH mirror as the native settings source.
   */
  constructor(private readonly ctx: Context) {
    this.mirror = ctx.configForms.describe()
    this.disposers.push(this.mirror.subscribe(() => this.adoptMirror()),
      ctx.on('connection/reset', () => this.reset()),
      ctx.remote.$on('settings/document-updated', () => { void this.refresh() }))
    this.adoptMirror()
    void this.refresh()
  }
  /** Read the immutable accepted profile facts.*/
  getSnapshot = (): AppearanceSnapshot => this.state
  /** Return the accepted preference even if appearance is unavailable.*/
  getCostSnapshot = (): CostPreferenceSnapshot => this.cost
  /** Read selection facts independently of theme and cost.*/
  getProjectSelectionSnapshot = (): ProjectSelectionSnapshot => this.selection
  /** Observe changes until the caller releases its subscription.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(value: Partial<AppearanceSnapshot>): void {
    if (!this.alive || Object.entries(value).every(([key, item]) => this.state[key as keyof AppearanceSnapshot] === item)) return
    this.state = Object.freeze({ ...this.state, ...value })
    for (const listener of this.listeners) listener()
  }
  /** Update only the cost snapshot and notify its consumers through the shared subscription.*/
  private publishCost(value: Partial<CostPreferenceSnapshot>): void {
    if (!this.alive || Object.entries(value).every(([key, item]) => this.cost[key as keyof CostPreferenceSnapshot] === item)) return
    const next = { ...this.cost, ...value }
    if (next.status !== this.cost.status || next.revision !== this.cost.revision
      || next.generation !== this.cost.generation || next.enabled !== this.cost.enabled) next.epoch++
    this.cost = Object.freeze(next)
    for (const listener of this.listeners) listener()
  }

  /** Publish immutable selection facts through the existing profile subscription.*/
  private publishSelection(value: Partial<ProjectSelectionSnapshot>): void {
    if (!this.alive || Object.entries(value).every(([key, item]) => this.selection[key as keyof ProjectSelectionSnapshot] === item)) return
    this.selection = Object.freeze({ ...this.selection, ...value })
    for (const listener of this.listeners) listener()
  }

  setBridgeAvailable(value: boolean): void { this.publish({ bridgeAvailable: value }) }
  /** Start a new connection generation without comparing its revisions to the previous server.
   */
  private reset(): void {
    this.own = this.native = undefined
    this.mirrorTrusted = false
    this.costMirrorTrusted = false
    this.selectionMirrorTrusted = false
    this.publish({ generation: this.state.generation + 1, revision: undefined, status: 'loading', writable: false })
    this.publishCost({ generation: this.state.generation, revision: undefined, enabled: undefined, status: 'loading', writable: false })
    this.publishSelection({ generation: this.state.generation, revision: undefined, selection: undefined, status: 'loading', writable: false })
    void this.refresh()
  }
  /** Discard stale namespace answers before folding them into the shared mirror.
   */
  private accept(view: SettingsNamespaceView): boolean {
    const before = view.ns === 'aicraft' ? this.own : view.ns === 'ui-theme' ? this.native : undefined
    if (before && view.revision < before.revision) return false
    if (before && view.ns === 'aicraft' && view.revision === before.revision) {
      const previous = before.value as { oneCDark?: unknown; calculateDeepSeekCost?: unknown; projectSelection?: unknown }
      const current = view.value as typeof previous
      if (['oneCDark', 'calculateDeepSeekCost'].some(key => typeof previous[key as keyof typeof previous] === 'boolean'
        && previous[key as keyof typeof previous] !== current[key as keyof typeof previous])) return false
      if (selectionValue(previous.projectSelection) && !sameSelection(previous.projectSelection, current.projectSelection)) return false
    }
    if (view.ns === 'aicraft') this.own = view
    else if (view.ns === 'ui-theme') this.native = view
    return true
  }
  /** Publish only complete, valid profile facts; a missing namespace is not a default false.
   */
  private derive(writable: boolean): void {
    const own = this.own?.value as { oneCDark?: unknown; calculateDeepSeekCost?: unknown; projectSelection?: unknown } | undefined
    if (this.costMirrorTrusted) {
      if (typeof own?.calculateDeepSeekCost === 'boolean') {
        this.publishCost({ status: 'ready', enabled: own.calculateDeepSeekCost, revision: this.own!.revision, writable, readReason: undefined })
      } else this.publishCost({ status: 'unavailable', enabled: undefined, writable: false, readReason: undefined })
    }
    if (this.selectionMirrorTrusted) {
      const selection = selectionValue(own?.projectSelection)
      if (selection) {
        const accepted = sameSelection(this.selection.selection, selection) ? this.selection.selection : selection
        this.publishSelection({ status: 'ready', selection: accepted, revision: this.own!.revision, writable, readReason: undefined })
      } else this.publishSelection({ status: 'unavailable', selection: undefined, writable: false,
        readReason: withUiMessage(new Error('Project selection settings are unavailable or invalid'), ownMessage({ key: 'projectSelectionUnavailable' })) })
    }
    const native = this.native?.value as { preference?: unknown } | undefined
    const preference = native?.preference
    if (typeof own?.oneCDark !== 'boolean' || !['light', 'dark', 'system'].includes(String(preference))) {
      this.publish({ status: 'unavailable', writable: false, readReason: withUiMessage(new Error('Appearance settings namespaces are unavailable'),
        ownMessage({ key: 'themeNamespacesUnavailable' })) })
      return
    }
    this.publish({ status: 'ready', oneCDark: own.oneCDark, revision: this.own!.revision,
      nativePreference: preference as NativePreference, writable, readReason: undefined })
  }
  /** Reconcile ordinary native updates while preserving the connection-generation fence.
   */
  private adoptMirror(): void {
    // A reset invalidates old held mirror revisions until our fresh read settles.
    if (!this.mirrorTrusted) return
    const snapshot = this.mirror.getSnapshot()
    if (snapshot.error) {
      this.publish({ status: 'unavailable', writable: false, readReason: snapshot.error })
      this.selectionMirrorTrusted = false
      this.publishSelection({ status: 'unavailable', writable: false, readReason: snapshot.error })
      this.costMirrorTrusted = false
      this.publishCost({ status: 'unavailable', enabled: undefined, writable: false, readReason: snapshot.error })
      return
    }
    if (snapshot.status !== 'ready' || !snapshot.view) return
    for (const row of snapshot.view.namespaces) if (['aicraft', 'ui-theme'].includes(row.ns)) this.accept(row)
    this.derive(snapshot.view.writable)
  }
  /** Read fresh Host facts, without repeating a mutation after an uncertain settlement.
   */
  refresh = (): Promise<void> => {
    if (!this.alive) return Promise.resolve()
    if (this.reading) { this.reread = true; return this.reading }
    this.reading = Promise.resolve().then(async () => {
      do {
        this.reread = false
        const generation = this.state.generation
        const readSequence = ++this.readSequence
        try {
          const result = await this.ctx.remote.settings.describe()
          if (!this.alive || generation !== this.state.generation) continue
          if (!result.ok) throw result.error
          const rows = result.value.namespaces.filter(row => ['aicraft', 'ui-theme'].includes(row.ns))
          this.mirrorTrusted = false
          if (!rows.some(row => row.ns === 'aicraft')) this.own = undefined
          if (!rows.some(row => row.ns === 'ui-theme')) this.native = undefined
          for (const row of rows) if (this.accept(row)) this.mirror.acceptView(row)
          this.mirrorTrusted = this.costMirrorTrusted = this.selectionMirrorTrusted = true
          this.derive(result.value.writable)
          if (this.state.status === 'ready' && this.state.writeOutcome === 'unknown'
            && readSequence > this.unknownAfterRead.oneCDark) this.publish({ reconciled: true })
          if (this.cost.status === 'ready' && this.cost.writeOutcome === 'unknown'
            && readSequence > this.unknownAfterRead.calculateDeepSeekCost) this.publishCost({ reconciled: true })
          if (this.selection.status === 'ready' && this.selection.writeOutcome === 'unknown'
            && readSequence > this.unknownAfterRead.projectSelection) this.publishSelection({ reconciled: true })
        } catch (reason) {
          if (this.alive && generation === this.state.generation) {
            this.publish({ status: 'unavailable', writable: false, readReason: reason })
            this.selectionMirrorTrusted = false
            this.publishSelection({ status: 'unavailable', writable: false, readReason: reason })
            this.costMirrorTrusted = false
            this.publishCost({ status: 'unavailable', enabled: undefined, writable: false, readReason: reason })
          }
        }
      } while (this.alive && this.reread)
    }).finally(() => { this.reading = undefined })
    return this.reading
  }
  /** Save only the appearance field at the observed revision.*/
  setOneCDark(value: boolean): Promise<boolean> { return this.write('oneCDark', value) }

  /** Save only the cost field at the observed revision.*/
  setCalculateCost(value: boolean): Promise<boolean> { return this.write('calculateDeepSeekCost', value) }

  /** Save one explicit selection, retaining a local refusal when no write can be sent.*/
  setProjectSelection(value: Exclude<ProjectSelection, { kind: 'unset' }>): Promise<boolean> {
    if (this.selection.writeOutcome === 'pending' || this.selection.writeOutcome === 'unknown' && !this.selection.reconciled) return Promise.resolve(false)
    this.publishSelection({ attemptedSelection: Object.freeze({ ...value }) })
    if (!this.alive || this.selection.status !== 'ready' || !this.selection.writable || this.selection.revision === undefined) {
      this.publishSelection({ writeOutcome: 'rejected', reconciled: false,
        reason: this.selection.readReason ?? withUiMessage(new Error('No current writable profile selection'), ownMessage({ key: 'projectSelectionNotWritable' })) })
      void this.refresh()
      return Promise.resolve(false)
    }
    return this.write('projectSelection', value)
  }

  /** Submit one native mutation and read after any unconfirmed outcome.
   */
  private async write(key: PreferenceKey, value: boolean | ProjectSelection): Promise<boolean> {
    const state = key === 'oneCDark' ? this.state : key === 'calculateDeepSeekCost' ? this.cost : this.selection
    const publish = key === 'oneCDark' ? this.publish.bind(this) : key === 'calculateDeepSeekCost' ? this.publishCost.bind(this) : this.publishSelection.bind(this)
    if (!this.alive || state.status !== 'ready' || !state.writable || state.writeOutcome === 'pending'
      || state.writeOutcome === 'unknown' && !state.reconciled || state.revision === undefined) return false
    const { generation, revision } = state
    publish({ writeOutcome: 'pending', reason: undefined, reconciled: false })
    try {
      const result = await this.ctx.remote.settings.mutate('aicraft', [{ op: 'set', path: [key], value }], revision)
      if (!this.alive) return false
      if (generation !== this.state.generation) throw withUiMessage(new Error('Connection changed before the write was confirmed'),
        ownMessage({ key: key === 'oneCDark' ? 'themeConnectionChanged' : key === 'calculateDeepSeekCost' ? 'costConnectionChanged' : 'projectSelectionConnectionChanged' }))
      if (!result.ok) {
        // Only the native conflict establishes refusal BEFORE persistence. Generic rejection may follow a write.
        if (result.error.code === 'settings/conflict') {
          publish({ writeOutcome: 'rejected', reason: result.error })
          if (key !== 'oneCDark') void this.refresh()
          return false
        }
        throw result.error
      }
      if (this.accept(result.value)) this.mirror.acceptView(result.value)
      if (key === 'calculateDeepSeekCost') this.costMirrorTrusted = true
      if (key === 'projectSelection') this.selectionMirrorTrusted = true
      this.derive(this.mirror.getSnapshot().view?.writable ?? this.state.writable)
      publish({ writeOutcome: 'confirmed', reason: undefined })
      return true
    } catch (reason) {
      if (this.alive) {
        this.unknownAfterRead[key] = this.readSequence
        publish({ writeOutcome: 'unknown', reason, reconciled: false })
        void this.refresh()
      }
      return false
    }
  }
  /** End observation without deleting the saved profile preference.*/
  dispose(): void {
    this.alive = false
    for (const off of this.disposers.splice(0)) off()
    this.listeners.clear()
  }
}
