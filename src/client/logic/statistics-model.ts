/**
 * FILE: plugin/src/client/logic/statistics-model.ts
 * DESCRIPTION: Own task statistics reads and monetary result admission
 */
import type { ExecutionStatistics, RunView, SessionActivity } from 'dsh-aicraft/types'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { freeze } from './freeze.ts'

/** Read statistics for one original task address.*/
export interface StatisticsPorts {
  statistics(workspaceId: string, taskId: string, sessionId: string | null,
    signal: AbortSignal, includeCost: boolean): Promise<ExecutionStatistics>
}

export interface StatisticsFacts {
  visible: boolean
  statisticsVisible: boolean
  watchReady: boolean
  preparation: string | null | false
  runs: readonly RunView[]
  sessionActivity: Readonly<Record<string, SessionActivity & { completed: string }>>
  includeCost: boolean
  costEpoch: number
}

interface StatisticsSnapshot {
  readonly data: ExecutionStatistics | null
  readonly error: Readonly<Notice> | null
  readonly showCost: boolean
}

/** Read only while the statistics block is visible with established project observation.
 */
export class StatisticsModel {
  private snapshot: StatisticsSnapshot = Object.freeze({ data: null, error: null, showCost: false })
  private readonly listeners = new Set<() => void>()
  private controller: AbortController | null = null
  private facts: { active: boolean; revision: string; includeCost: boolean; costEpoch: number } | null = null
  private acceptedEpoch: number | null = null
  private disposed = false

  private readonly workspaceId: string
  private readonly taskId: string
  private readonly ports: StatisticsPorts

  /** Bind the model to its original address and port.*/
  constructor(workspaceId: string, taskId: string, ports: StatisticsPorts) {
    this.workspaceId = workspaceId
    this.taskId = taskId
    this.ports = ports
  }

  /** Return the current immutable result.*/
  getSnapshot = (): StatisticsSnapshot => this.snapshot

  /** Observe the current task's statistics.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Reconcile actual activity and completed work, independent of render and translation.
   */
  update(facts: StatisticsFacts): void {
    if (this.disposed) return
    const active = facts.visible && facts.statisticsVisible && facts.watchReady
    const revision = JSON.stringify([
      facts.preparation, facts.runs.map(run => run.sessionId),
      facts.runs.filter(run => !['starting', 'running'].includes(run.status)).map(run => [run.id, run.finishedAt]),
      Object.values(facts.sessionActivity).filter(item => item.completed).map(item => [item.id, item.completed]),
    ])
    const { includeCost, costEpoch } = facts
    const previous = this.facts
    if (previous && previous.active === active && previous.revision === revision &&
      previous.includeCost === includeCost && previous.costEpoch === costEpoch) return
    this.facts = { active, revision, includeCost, costEpoch }
    this.controller?.abort()
    this.controller = null
    const unusable = facts.preparation === false && !facts.runs.length
    this.publish(unusable ? null : this.snapshot.data, unusable ? null : this.snapshot.error)
    if (!active) return
    const controller = new AbortController()
    this.controller = controller
    void this.read(controller, includeCost, costEpoch)
  }

  /** Only the uncancelled read can replace data or publish a diagnostic.*/
  private async read(controller: AbortController, includeCost: boolean, costEpoch: number): Promise<void> {
    try {
      const data = await this.ports.statistics(this.workspaceId, this.taskId, null, controller.signal, includeCost)
      if (controller.signal.aborted) return
      this.acceptedEpoch = costEpoch
      this.publish(freeze(data), null)
    } catch (error) {
      if (!controller.signal.aborted) this.publish(this.snapshot.data, snapshotNotice(notice(error, { key: 'uiStatisticsTemporarilyUnavailable' })))
    }
  }

  /** Admit monetary surfaces only for the current confirmed choice and accepted epoch.*/
  private publish(data: StatisticsSnapshot['data'], error: StatisticsSnapshot['error']): void {
    const showCost = Boolean(data && this.facts?.includeCost && this.acceptedEpoch === this.facts.costEpoch && data.costState !== 'disabled')
    if (this.snapshot.data === data && this.snapshot.error === error && this.snapshot.showCost === showCost) return
    this.snapshot = Object.freeze({ data, error, showCost })
    for (const listener of this.listeners) listener()
  }

  /** Cancel the original task's read when its presentation ends.*/
  dispose(): void {
    this.disposed = true
    this.controller?.abort()
    this.listeners.clear()
  }
}
