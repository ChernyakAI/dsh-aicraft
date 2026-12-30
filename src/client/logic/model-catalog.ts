/**
 * FILE: plugin/src/client/logic/model-catalog.ts
 * DESCRIPTION: Own catalog reads and admissibility of a stage model selection
 */
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { RunModel } from 'dsh-aicraft/types'
import { notice, snapshotNotice, type Notice } from '../notice.ts'
import { freeze } from './freeze.ts'

/** Read the platform catalog for the consumer's presentation.*/
export interface ModelCatalogPorts {
  modelCatalog(): Promise<ModelCatalog>
}

export interface CatalogSnapshot {
  readonly catalog: ModelCatalog | null
  readonly error: Readonly<Notice> | null
}

/** Determine the selected model, explicit effort availability and confirmation from the same catalog.
 */
export function modelChoice(catalog: ModelCatalog | null, draft: RunModel | null, allowed: boolean) {
  const selected = catalog?.groups.find(group => group.id === draft?.provider)?.models.find(model => model.id === draft?.model)
  const effort = draft?.reasoningEffort ?? null
  const unavailableEffort = effort !== null && !selected?.reasoning?.efforts.some(item => item.id === effort)
  return { selected, unavailableEffort, canConfirm: allowed && Boolean(selected) && !unavailableEffort }
}

/** One catalog request per mounted presentation, with late-result exclusion.*/
export class ModelCatalogModel {
  private readonly listeners = new Set<() => void>()
  private snapshot: CatalogSnapshot = Object.freeze({ catalog: null, error: null })
  private started = false
  private disposed = false

  private readonly ports: ModelCatalogPorts

  /** Bind the catalog port without issuing a request.*/
  constructor(ports: ModelCatalogPorts) { this.ports = ports }

  /** Return the stable current catalog or failure.*/
  getSnapshot = (): CatalogSnapshot => this.snapshot

  /** Subscribe for the lifetime of the consuming presentation.*/
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Read once after mounting and retain an original diagnostic on failure.*/
  async start(): Promise<void> {
    if (this.started || this.disposed) return
    this.started = true
    try {
      const catalog = await this.ports.modelCatalog()
      if (!this.disposed) this.publish({ catalog: freeze(catalog), error: null })
    } catch (error) {
      if (!this.disposed) this.publish({ catalog: null, error: snapshotNotice(notice(error, { key: 'uiModelCatalogUnavailable' })) })
    }
  }

  /** Publish one complete outcome.*/
  private publish(snapshot: CatalogSnapshot): void {
    this.snapshot = Object.freeze(snapshot)
    for (const listener of this.listeners) listener()
  }

  /** Exclude later responses from the closed presentation.*/
  dispose(): void {
    this.disposed = true
    this.listeners.clear()
  }
}
