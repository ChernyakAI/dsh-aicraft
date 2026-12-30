/**
 * FILE: plugin/src/client/logic/assistant-entry.ts
 * DESCRIPTION: Coordinate one panel request and its independent creation and launch confirmations
 */
import type { AssistantReceipt } from '../../dsh-integration/assistant-delivery.ts'
import type { AssistantChange, AssistantCreated, AssistantOpenResult, ProjectView } from '../../types.ts'
import type { AssistantProfile, AssistantField } from '../../dsh-integration/assistant-profile.ts'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { modelChoice, type ModelCatalogPorts } from './model-catalog.ts'

export interface AssistantPorts extends ModelCatalogPorts {
  profile: AssistantProfile
  defaults(): string
  preset(): Promise<void>
  title(): string
  deliver(workspaceId: string, id: string, title: string, text: string, generation: number | undefined, signal: AbortSignal,
    accepted: (receipt: Extract<AssistantReceipt, { operationStatus: 'confirmed' }>, show: () => Promise<void>) => Promise<void>): Promise<AssistantReceipt>
  create(workspaceId: string, clientId: string, title: string, signal: AbortSignal): Promise<AssistantOpenResult & { generation?: number }>
  follow(clientId: string, signal: AbortSignal): AsyncIterable<AssistantChange>
  show(sessionId: string, signal: AbortSignal, from?: string): Promise<void>
}

interface Snapshot {
  phase: 'idle' | 'checking' | 'warning' | 'settings' | 'compose' | 'creating' | 'sending' | 'showing'
  missing: readonly AssistantField[]
  issue?: Notice
  observationIssue?: Notice
  launchIssue?: Notice
}
interface Entry {
  workspaceId: string
  registrationId: string
  choice: number
}

/** Keep panel selection independent from launch navigation and from the manual form.
 */
export class AssistantEntry {
  private snapshot: Snapshot = Object.freeze({ phase: 'idle', missing: [] })
  private readonly listeners = new Set<() => void>()
  private readonly lifetime = new AbortController()
  private readonly clientId = crypto.randomUUID()
  private readonly opened = new Map<string, Entry & { taskId?: string; selected?: boolean; launched?: boolean }>()
  private entry?: Entry
  private observing = false
  private choice = 0

  private readonly ports: AssistantPorts
  private readonly refresh: () => void

  constructor(ports: AssistantPorts, refresh: () => void) {
    this.ports = ports
    this.refresh = refresh
  }

  getSnapshot = () => this.snapshot
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(change: Partial<Snapshot>) {
    if (this.lifetime.signal.aborted) return
    this.snapshot = Object.freeze({ ...this.snapshot, ...change })
    for (const listener of this.listeners) listener()
  }

  /** Capture the choice at the original click, including time spent editing settings.
   */
  begin(workspaceId: string, registrationId: string) {
    if (this.entry || this.lifetime.signal.aborted) return
    this.entry = { workspaceId, registrationId, choice: this.choice }
    void this.check(this.entry, false)
  }

  /** Replace the warning while retaining the original entry.*/
  configure() {
    if (this.snapshot.phase === 'warning') this.publish({ phase: 'settings' })
  }

  /** Only the outer settings dialog can continue the original request.
   */
  close() {
    if (!this.entry) return
    if (this.snapshot.phase === 'warning' || this.snapshot.phase === 'compose') this.finish()
    else if (this.snapshot.phase === 'settings') void this.check(this.entry, true)
  }

  /** Release the current entry while retaining confirmed conversations for subsequent events.
   */
  private finish(issue?: Notice) {
    this.entry = undefined
    this.publish({ phase: 'idle', missing: [], issue: issue && snapshotNotice(issue) })
  }

  /** Check the saved profile, catalog and shared preset before offering the prompt.
   */
  private async check(entry: Entry, resumed: boolean) {
    this.publish({ phase: 'checking', issue: undefined })
    let context = 'assistantReadFailed'
    try {
      const { values } = await this.ports.profile.readAssistant()
      if (this.entry !== entry) return
      if (values.missing.length) {
        if (resumed) this.finish()
        else this.publish({ phase: 'warning', missing: values.missing })
        return
      }
      const route = values.assistantModel
      if (route.kind !== 'selected') throw new Error('assistantModel')
      context = 'uiModelCatalogUnavailable'
      const catalog = await this.ports.modelCatalog()
      if (this.entry !== entry) return
      const failed = catalog.failures.find(item => item.id === route.provider)
      if (failed) return this.finish(notice({ key: 'assistantProviderUnavailable', params: { provider: route.provider },
        details: [failed.message] }, { key: 'assistantSettingsHint' }))
      const { selected, unavailableEffort } = modelChoice(catalog, route, true)
      if (!selected || unavailableEffort) {
        return this.finish(notice({ key: selected ? 'assistantEffortUnavailable' : 'assistantModelUnavailable',
          details: [route.provider, route.model, ...(route.reasoningEffort ? [route.reasoningEffort] : [])] }, { key: 'assistantSettingsHint' }))
      }
      context = 'assistantPreset'
      await this.ports.preset()
      if (this.entry === entry) this.publish({ phase: 'compose' })
    } catch (error) { this.finish(notice(error, { key: context })) }
  }

  /** Share the admission rule with the send button.*/
  canSubmit(text: string) {
    return this.snapshot.phase === 'compose' && Boolean(text.trim())
  }

  /** Claim this entry before any asynchronous work and preserve the original untrimmed text.
   */
  async submit(text: string) {
    const entry = this.entry
    if (!entry || !this.canSubmit(text)) return
    const { workspaceId } = entry
    const { signal } = this.lifetime
    const title = this.ports.title()
    this.publish({ phase: 'creating' })
    if (!this.observing) void this.observe()
    try {
      const result = await this.ports.create(workspaceId, this.clientId, title, signal)
      if (this.entry !== entry) return
      if (result.operationStatus !== 'confirmed') {
        return this.finish(notice(result.problem, { key: result.operationStatus === 'unknown' ? 'assistantUnknown' : 'assistantRejected' }))
      }
      const id = result.value.assistantSessionId
      if (result.value.workspaceId !== entry.registrationId || !id.trim()) throw new Error('Invalid assistant identity')
      this.opened.set(id, entry)
      this.publish({ phase: 'sending' })
      let issue: Notice | undefined
      const receipt = await this.ports.deliver(workspaceId, id, title, text, result.generation, signal, async ({ value }, show) => {
        if (this.entry !== entry || value.assistantSessionId !== id) return
        this.publish({ phase: 'showing' })
        try { await show() }
        catch (error) { issue = notice(error, { key: 'assistantNotShown', params: { id } }) }
      })
      if (receipt.operationStatus !== 'confirmed') {
        if (receipt.operationStatus === 'rejected') this.opened.delete(id)
        const key = receipt.phase === 'preparation' ? 'assistantNotSent'
          : receipt.operationStatus === 'rejected' ? 'assistantDeclined' : 'assistantUnconfirmed'
        issue = notice(receipt.problem, { key, params: { id } })
      }
      this.finish(issue)
    } catch (error) { this.finish(notice(error, { key: 'assistantUnknown' })) }
  }

  /** A ready frame repeats only the task address. It never authorizes chat navigation.
   */
  private async observe() {
    this.observing = true
    const { signal } = this.lifetime
    try {
      for await (const event of this.ports.follow(this.clientId, signal)) {
        if (signal.aborted) return
        if (event.kind === 'ready') {
          for (const created of event.created) this.created(created)
        } else if (event.kind === 'created') this.created(event)
        else {
          const entry = this.opened.get(event.assistantSessionId)
          if (entry?.registrationId !== event.workspaceId || entry.taskId !== event.taskId || entry.launched) continue
          entry.launched = true
          if (entry.selected || entry.choice !== this.choice) this.opened.delete(event.assistantSessionId)
          this.publish({ launchIssue: undefined })
          void this.ports.show(event.sessionId, signal, event.assistantSessionId).catch(error =>
            this.publish({ launchIssue: snapshotNotice(notice(error, { key: 'assistantLaunchNotShown', params: { id: event.sessionId } })) }))
        }
      }
      if (!signal.aborted) throw new Error('taskAssistantChanges')
    } catch (error) {
      this.publish({ observationIssue: snapshotNotice(notice(error, { key: 'assistantUpdatesFailed' })) })
    }
  }

  /** Refresh only the first matching creation unless a manual choice superseded it.
   */
  private created(event: AssistantCreated) {
    const entry = this.opened.get(event.assistantSessionId)
    if (!entry || entry.registrationId !== event.workspaceId || entry.taskId) return
    entry.taskId = event.taskId
    if (entry.choice === this.choice) this.refresh()
  }

  /** Manual selection permanently retires the corresponding selection intent.
   */
  changedChoice() {
    this.choice++
    for (const [id, entry] of this.opened) if (entry.launched) this.opened.delete(id)
  }

  /** Wait for a matching detailed snapshot; do not infer success from disk alone.
   */
  selection(workspaceId: string, value: ProjectView) {
    if (value.task.kind === 'invalid' || value.task.kind === 'ambiguous') return
    for (const [id, entry] of this.opened) {
      if (entry.workspaceId !== workspaceId || entry.selected || entry.choice !== this.choice || !entry.taskId) continue
      if (value.task.allTasks.some(task => task.id === entry.taskId && task.preparation?.sessionId === id)) {
        entry.selected = true
        if (entry.launched) this.opened.delete(id)
        return entry.taskId
      }
    }
  }

  /** Cancel the panel subscription and release its local selection intents.
   */
  dispose() {
    this.entry = undefined
    this.lifetime.abort()
    this.opened.clear()
    this.listeners.clear()
  }
}
