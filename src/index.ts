/**
 * FILE: plugin/src/index.ts
 * DESCRIPTION: Compose and install the plugin entry points
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
import { registerAgentTools } from './dsh-integration/agent-tools.ts'
import type { Config } from './dsh-integration/config.ts'
import { AicraftService } from './dsh-integration/service.ts'
import { installEdtMcpPreset } from './dsh-integration/edt-mcp-preset.ts'
export { Config } from './dsh-integration/config.ts'
export { AicraftService } from './dsh-integration/service.ts'
export type { CreateTaskRequest,TaskCreationConfirmation,TaskCreationCheck,ProcessView,ProjectView,StepView,TaskSnapshot,TaskView } from './types.ts'

// Loader's owner-scoped event is a host integration contract in DSH.
declare module '@deepseek-ai/cordis' {
  interface Events { 'loader/volatile-update'(paths: readonly (readonly string[])[]): void }
}

/** Stable AICraft server plugin name. */
export const name: string = 'dsh-aicraft'
/**
 * START_METHOD_apply
 * Install the AICraft server service.
 * @param ctx - Owning Cordis plugin context.
 * @param config - Validated deployment limits.
 */
export function apply(ctx: Context, config: Config): void {
  ctx.inject(['settings'], (owner) => {
    owner.effect(() => owner.settings.configure({ auto: false }), 'aicraft: custom settings page')
  })
  ctx.plugin(AicraftService, config)
  // Loader publishes the volatile change only on the configuration owner's fiber.
  ctx.on('loader/volatile-update', (paths) => {
    if (paths.some(path => path[0] === 'calculateDeepSeekCost')) {
      ctx.get('aicraft')?.applyCostPreference(config.calculateDeepSeekCost.get())
    }
  })
  ctx.inject(['agentPresets'], installEdtMcpPreset)
  ctx.inject(['tools', 'aicraft', 'sandboxPolicy'], registerAgentTools)
  console.log('[dsh-aicraft] plugin loaded')
}
// END_METHOD_apply

// Expose the same diagnostic channel used by the installed server bundle to in-process checking tools.
export { diagnosticContext, diagnosticRunSettlement, observeDiagnostics } from './dsh-integration/diagnostics.ts'
