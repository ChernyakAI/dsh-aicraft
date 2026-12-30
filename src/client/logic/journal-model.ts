/**
 * FILE: plugin/src/client/logic/journal-model.ts
 * DESCRIPTION: Own conversation navigation, native commands and journal outcomes
 */
import type { RunView, SessionActivity, TaskPreparation } from 'dsh-aicraft/types'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { isRunning } from './action-availability.ts'
import type { ExecutorCheckPorts } from './executor-launch.ts'

/** Native conversation operations share the existing run observation port.*/
export interface JournalPorts extends Pick<ExecutorCheckPorts, 'observeRun'> {
  openExecutor(sessionId: string): Promise<void>
  openPreparation(sessionId: string, workspaceId: string): Promise<void>
  stopGenerating(sessionId: string): Promise<void>
  archiveChat(sessionId: string): Promise<void>
}

interface JournalFacts {
  readOnly: boolean
  sessionActivity: Readonly<Record<string, Pick<SessionActivity, 'running'>>>
}

type CommandKind = 'stop' | 'archive'
type Confirmation = Readonly<{ kind: CommandKind; run: Readonly<Pick<RunView, 'id' | 'sessionId' | 'stepId' | 'startedAt'>> }>
  | Readonly<{ kind: 'archive'; preparation: TaskPreparation }>
interface JournalSnapshot {
  readonly confirmation: Confirmation | null
  readonly busy: boolean
  readonly error: Readonly<Notice> | null
  readonly conversationIssue: Readonly<{ runId?: string; preparationId?: string; message: Readonly<Notice> }> | null
}

/** The same admission rules serve a rendered row, its confirmation dialog and the command.
 */
export function journalActions(readOnly: boolean, running: boolean, busy: boolean) {
  const writable = !readOnly && !busy
  return { stop: writable && running, archive: writable, confirm: writable, cancel: !busy }
}

/** Retain the journal action state for one project and task, independently of visibility.
 */
export class JournalModel {
  private readonly workspaceId: string
  private readonly taskId: string
  private facts: JournalFacts
  private ports: JournalPorts
  private readonly listeners = new Set<() => void>()
  private snapshot: JournalSnapshot = Object.freeze({ confirmation: null, busy: false, error: null, conversationIssue: null })

  /** Initialize admission with the same facts used for the first rendering.*/
  constructor(workspaceId: string, taskId: string, facts: JournalFacts, ports: JournalPorts) {
    this.workspaceId = workspaceId
    this.taskId = taskId
    this.facts = facts
    this.ports = ports
  }

  /** Return the same immutable snapshot until a state transition.*/
  getSnapshot = (): JournalSnapshot => this.snapshot

  /** Observe changes for the lifetime of the reader.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Refresh admission facts and native operations without publishing unrelated state.*/
  update(facts: JournalFacts, ports: JournalPorts): void {
    this.facts = facts
    this.ports = ports
  }

  /** Check the original conversation before opening it, retaining its original diagnostic.
   */
  async openConversation(run: RunView, caller = false): Promise<void> {
    this.publish({ conversationIssue: null })
    const { observeRun, openExecutor } = this.ports
    const id = caller ? run.callerSessionId : run.sessionId
    try {
      const observed = await observeRun(this.workspaceId, this.taskId, run.id, null)
      const availability = caller ? observed.availability.caller : observed.availability.executor
      if (!id || availability?.state !== 'available') throw { uiMessage: availability?.reasonMessage, message: availability?.reason ?? '', cause: { key: 'sourceUnavailable' } }
      await openExecutor(id)
    } catch (error) {
      const message = snapshotNotice(notice(error, { key: 'conversationUnavailable', params: { id: id ?? '' } }))
      this.publish({ conversationIssue: Object.freeze({ runId: run.id, message }) })
    }
  }

  /** Preparation has no run to observe. Verify its session against the original project.
   */
  async openPreparation(id: string): Promise<void> {
    this.publish({ conversationIssue: null })
    try { await this.ports.openPreparation(id, this.workspaceId) }
    catch (error) {
      const message = snapshotNotice(notice(error, { key: 'conversationUnavailable', params: { id } }))
      this.publish({ conversationIssue: Object.freeze({ preparationId: id, message }) })
    }
  }

  /** Archive only the confirmed session, independently of executor activity.
   */
  archivePreparation(preparation: TaskPreparation): void {
    if (!journalActions(this.facts.readOnly, false, this.snapshot.busy).archive) return
    this.publish({ error: null, confirmation: Object.freeze({ kind: 'archive', preparation }) })
  }

  /** Retain the selected native session and clear any previous command failure together.
   */
  requestConfirmation(kind: CommandKind, run: RunView): void {
    if (!journalActions(this.facts.readOnly, isRunning(this.facts.sessionActivity, run), this.snapshot.busy)[kind]) return
    const { id, sessionId, stepId, startedAt } = run
    this.publish({ error: null, confirmation: Object.freeze({ kind, run: Object.freeze({ id, sessionId, stepId, startedAt }) }) })
  }

  /** Cancel only while no native command is pending.*/
  cancelConfirmation(): void {
    if (journalActions(this.facts.readOnly, false, this.snapshot.busy).cancel) this.publish({ confirmation: null })
  }

  /** Occupy the confirmation synchronously and submit its original address exactly once.
   */
  async confirm(): Promise<void> {
    const { confirmation, busy } = this.snapshot
    if (!confirmation || !journalActions(this.facts.readOnly, false, busy).confirm) return
    this.publish({ busy: true, error: null })
    try {
      const sessionId = 'run' in confirmation ? confirmation.run.sessionId : confirmation.preparation.sessionId
      await (confirmation.kind === 'stop' ? this.ports.stopGenerating(sessionId) : this.ports.archiveChat(sessionId))
      this.publish({ busy: false, confirmation: null })
    } catch (error) {
      this.publish({ busy: false, error: snapshotNotice(error) })
    }
  }

  /** Publish each changed state as a single immutable snapshot.*/
  private publish(change: Partial<JournalSnapshot>): void {
    if (Object.entries(change).every(([key, value]) => this.snapshot[key as keyof JournalSnapshot] === value)) return
    this.snapshot = Object.freeze({ ...this.snapshot, ...change })
    for (const listener of this.listeners) listener()
  }
}
