/**
 * FILE: plugin/src/client/logic/tariff-model.ts
 * DESCRIPTION: Own current tariff reads, cancellation and the next tariff boundary
 */
import type { TariffStatus } from '../../types.ts'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { freeze } from './freeze.ts'

type VisibleTariff = Exclude<TariffStatus, { mode: 'disabled' }>

/** Read the tariff for the current profile.*/
export interface TariffPorts {
  readCostStatus(signal: AbortSignal): Promise<TariffStatus>
}

export interface TariffFacts {
  visible: boolean
  connected: boolean
  costEnabled: boolean
  documentVisible: boolean
  epoch: number
}

interface TariffSnapshot {
  readonly status: VisibleTariff | null
  readonly error: Readonly<Notice> | null
}

interface TariffClock {
  now(): number
  schedule(callback: () => void, delay: number): () => void
}

/** Use monotonic time and a single cancellable timer.*/
const systemClock: TariffClock = {
  now: () => performance.now(),
  schedule: (callback, delay) => {
    const timer = setTimeout(callback, delay)
    return () => clearTimeout(timer)
  },
}

/** Reconcile the profile tariff independently of the visible panel section.*/
export class TariffModel {
  private readonly listeners = new Set<() => void>()
  private snapshot: TariffSnapshot = Object.freeze({ status: null, error: null })
  private facts: TariffFacts | null = null
  private controller: AbortController | null = null
  private cancelTimer: (() => void) | null = null
  private disposed = false

  private readonly ports: TariffPorts
  private readonly clock: TariffClock

  /** Bind the profile operation and time source.*/
  constructor(ports: TariffPorts, clock: TariffClock = systemClock) {
    this.ports = ports
    this.clock = clock
  }

  /** Return the current tariff presentation.*/
  getSnapshot = (): TariffSnapshot => this.snapshot

  /** Observe changes to the immutable tariff snapshot.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Replace the current cycle for every changed tariff fact.*/
  update(facts: TariffFacts): void {
    if (this.disposed) return
    const previous = this.facts
    if (previous && previous.visible === facts.visible && previous.connected === facts.connected &&
      previous.costEnabled === facts.costEnabled &&
      previous.documentVisible === facts.documentVisible && previous.epoch === facts.epoch) return
    this.facts = { ...facts }
    this.stop()
    this.publish(null, null)
    if (facts.visible && facts.connected && facts.costEnabled && facts.documentVisible) void this.read()
  }

  /** Clear both resources before any replacement request.*/
  private stop(): void {
    this.controller?.abort()
    this.controller = null
    this.cancelTimer?.()
    this.cancelTimer = null
  }

  /** Publish only an unexpired result and schedule its next server boundary.*/
  private async read(): Promise<void> {
    this.stop()
    this.publish(null, null)
    const controller = new AbortController()
    this.controller = controller
    const start = this.clock.now()
    try {
      const status = await this.ports.readCostStatus(controller.signal)
      if (controller.signal.aborted || status.mode === 'disabled') return
      const delay = status.nextCheckAt - status.evaluatedAt - (this.clock.now() - start)
      if (delay > 0) this.publish(freeze(status), null)
      if (!controller.signal.aborted) this.cancelTimer = this.clock.schedule(() => { void this.read() }, Math.max(0, delay))
    } catch (error) {
      if (!controller.signal.aborted) this.publish(null, snapshotNotice(notice(error, { key: 'tariffReadError' })))
    }
  }

  /** Publish status and diagnosis as one transition.*/
  private publish(status: TariffSnapshot['status'], error: TariffSnapshot['error']): void {
    if (this.snapshot.status === status && this.snapshot.error === error) return
    this.snapshot = Object.freeze({ status, error })
    for (const listener of this.listeners) listener()
  }

  /** End the tariff lifetime and release its timer and request.*/
  dispose(): void {
    this.disposed = true
    this.stop()
    this.listeners.clear()
  }
}
