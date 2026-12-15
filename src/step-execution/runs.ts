/**
 * FILE: plugin/src/step-execution/runs.ts
 * DESCRIPTION: Retain the execution controller facade while composing application ports in the integration module
 */
import { diagnosticOperation } from '../dsh-integration/diagnostics.ts'
import type { RunView } from './types.ts'

/** Await native activity providers before admitting a task mutation.
 * START_METHOD_hasActiveRun
 */
export async function hasActiveRun(runs: RunView[], isActive: (run: RunView) => boolean | Promise<boolean>): Promise<boolean> {
  return diagnosticOperation({ path: 'src/step-execution/runs.ts', method: 'hasActiveRun' }, {}, async () => {
    for (const run of runs) if (await isActive(run)) return true
    return false
  })
}
// END_METHOD_hasActiveRun

// Keep the existing entry point without threading native profile dependencies through execution rules.
export { ExecutionApplication as RunController } from '../dsh-integration/execution/compose.ts'
