/**
 * FILE: plugin/src/dsh-integration/config.ts
 * DESCRIPTION: Define profile appearance and deployment limits for Git reads and project writer locks
 */
import Schema from '@deepseek-ai/schemastery'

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
  gitTimeoutMs: Schema.natural().min(1).max(2147483647).default(10000),
  gitGraceMs: Schema.natural().min(1).max(2147483647).default(1000),
  lockWaitMs: Schema.natural().min(1).max(2147483647).default(10000),
})
