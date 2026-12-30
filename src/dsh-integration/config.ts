/**
 * FILE: plugin/src/dsh-integration/config.ts
 * DESCRIPTION: Define profile appearance and deployment limits for Git reads and project writer locks
 */
import Schema from '@deepseek-ai/schemastery'
import type { AssistantModel } from './assistant-profile.ts'
import type { ProjectSelection } from './project-selection.ts'

/** Resolve old profiles without writing a migration.*/
const projectSelection: Schema<ProjectSelection> = Schema.union([
  Schema.object({ kind: Schema.const('unset') }),
  Schema.object({ kind: Schema.const('cleared') }),
  Schema.object({ kind: Schema.const('project'), workspaceId: Schema.string().required() }),
]).default({ kind: 'unset' })

/** Store a deliberate empty selection separately from model defaults.*/
const assistantModel: Schema<AssistantModel> = Schema.union([
  Schema.object({ kind: Schema.const('unset') }),
  Schema.object({ kind: Schema.const('selected'), provider: Schema.string().required(), model: Schema.string().required(),
    reasoningEffort: Schema.union([Schema.string(), Schema.const(null)]).default(null) }),
]).default({ kind: 'unset' })

/** Execution limits supplied by the plugin configuration. */
export interface ProjectConfig {
  gitTimeoutMs: number
  gitGraceMs: number
  lockWaitMs: number
}
/** Profile appearance and deployment limits.*/
export type Config = ReturnType<typeof Config>
/** Declare the profile preference and validate operation limits before plugin activation.*/
export const Config = Schema.object({
  /** Persist the live profile appearance preference.*/
  oneCDark: Schema.boolean().default(false).volatile(),
  /** Persist a single opt-in choice for the DSH profile.*/
  calculateDeepSeekCost: Schema.boolean().default(false).volatile(),
  /** Persist explicit panel selection in the profile.*/
  projectSelection: projectSelection.volatile(),
  assistantModel: assistantModel.volatile(),
  assistantInstruction: Schema.string().default('').volatile(),
  gitTimeoutMs: Schema.natural().min(1).max(2147483647).default(10000),
  gitGraceMs: Schema.natural().min(1).max(2147483647).default(1000),
  lockWaitMs: Schema.natural().min(1).max(2147483647).default(10000),
})
