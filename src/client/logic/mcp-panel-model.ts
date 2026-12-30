/**
 * FILE: plugin/src/client/logic/mcp-panel-model.ts
 * DESCRIPTION: Own the profile observation for the open task presentation
 */
import type { McpPanelSnapshot } from 'dsh-aicraft/types'
import { freeze } from './freeze.ts'

/** Follow the profile independently of any project or selected task address.*/
export interface McpPorts {
  followMcpPanel(signal: AbortSignal): AsyncIterable<McpPanelSnapshot>
}

export interface McpFacts {
  visible: boolean
  taskOpen: boolean
  taskSelected: boolean
}

export interface McpSnapshot {
  readonly active: boolean
  readonly mode: 'enabled' | 'disabled' | 'unknown'
  readonly unavailable: boolean
  readonly rows: ReadonlyArray<Extract<McpPanelSnapshot, { state: 'available' }>['connections'][number]>
}

/** Keep one logical observation alive even while its list is hidden.*/
export class McpPanelModel {
  private readonly listeners = new Set<() => void>()
  private snapshot: McpSnapshot = freeze({ active: false, mode: 'unknown', unavailable: false, rows: [] })
  private controller: AbortController | null = null
  private disposed = false

  private readonly ports: McpPorts

  /** Bind one profile observation port to the presentation.*/
  constructor(ports: McpPorts) { this.ports = ports }

  /** Return the semantic profile state for layout and display.*/
  getSnapshot = (): McpSnapshot => this.snapshot

  /** Observe changes to the complete current presentation.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Start or cancel observation only when the task presentation's activity changes.*/
  update(facts: McpFacts): void {
    if (this.disposed) return
    const active = facts.visible && facts.taskOpen && facts.taskSelected
    if (this.snapshot.active === active) return
    this.controller?.abort()
    this.controller = null
    this.publish({ active, mode: 'unknown', unavailable: false, rows: [] })
    if (!active) return
    const controller = new AbortController()
    this.controller = controller
    void this.follow(controller)
  }

  /** Apply full current snapshots; the integration adapter owns all recovery.*/
  private async follow(controller: AbortController): Promise<void> {
    try {
      for await (const next of this.ports.followMcpPanel(controller.signal)) {
        if (controller.signal.aborted) return
        this.publish({ active: true, mode: next.state === 'available' ? (next.mode ? 'enabled' : 'disabled') : 'unknown',
          unavailable: next.state === 'unavailable', rows: next.state === 'available' && next.mode ? next.connections : [] })
      }
    } catch {
      // Preserve the last snapshot on cessation of delivery; the adapter owns diagnostics and recovery.
    }
  }

  /** Commit each changed complete snapshot once.*/
  private publish(snapshot: McpSnapshot): void {
    if (JSON.stringify(this.snapshot) === JSON.stringify(snapshot)) return
    this.snapshot = freeze(snapshot)
    for (const listener of this.listeners) listener()
  }

  /** Cancel observation at the end of the footer's lifetime.*/
  dispose(): void {
    this.disposed = true
    this.controller?.abort()
    this.listeners.clear()
  }
}
