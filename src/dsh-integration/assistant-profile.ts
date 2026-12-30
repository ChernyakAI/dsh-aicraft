/**
 * FILE: plugin/src/dsh-integration/assistant-profile.ts
 * DESCRIPTION: Validate the two profile fields independently of the catalog
 */
import type { RunModel } from '../step-execution/types.ts'

export type AssistantModel = { kind: 'unset' } | ({ kind: 'selected' } & RunModel)
export type AssistantField = 'assistantModel' | 'assistantInstruction'

/** Only a readable profile can establish which settings are missing.
 */
export function assistantValues(source: unknown) {
  if (!source || typeof source !== 'object') return
  const { assistantModel: route, assistantInstruction } = source as Record<string, unknown>
  if (typeof assistantInstruction !== 'string' || !route || typeof route !== 'object') return
  const { kind, provider, model, reasoningEffort } = route as Record<string, unknown>
  const missing: AssistantField[] = []
  let assistantModel: AssistantModel
  if (kind === 'unset') {
    assistantModel = { kind }
    missing.push('assistantModel')
  } else {
    if (kind !== 'selected' || typeof provider !== 'string' || !provider.trim() || typeof model !== 'string' || !model.trim()
      || (reasoningEffort !== null && (typeof reasoningEffort !== 'string' || !reasoningEffort.trim()))) return
    assistantModel = { kind, provider, model, reasoningEffort }
  }
  if (!assistantInstruction.trim()) missing.push('assistantInstruction')
  return Object.freeze({ assistantModel: Object.freeze(assistantModel), assistantInstruction, missing: Object.freeze(missing) })
}

export type AssistantValues = NonNullable<ReturnType<typeof assistantValues>>

export interface AssistantSnapshot {
  status: 'loading' | 'ready' | 'unavailable'
  generation: number
  revision?: number
  writable: boolean
  values?: AssistantValues
  readReason?: unknown
  reset?: 'pending' | Exclude<AssistantWrite, { operationStatus: 'confirmed' }>
}
export type AssistantVersion = { generation: number; revision: number }
export type AssistantWrite = { operationStatus: 'confirmed'; version: AssistantVersion } |
  { operationStatus: 'rejected' | 'unknown'; reason: unknown }

export type AssistantMutation = ['assistantModel', AssistantModel] | ['assistantInstruction', string] | ['reset']

export interface AssistantProfile {
  getAssistantSnapshot(): AssistantSnapshot
  subscribe(listener: () => void): () => void
  readAssistant(): Promise<AssistantVersion & { values: AssistantValues; writable: boolean }>
  writeAssistant(version: AssistantVersion, ...action: AssistantMutation): Promise<AssistantWrite>
}
