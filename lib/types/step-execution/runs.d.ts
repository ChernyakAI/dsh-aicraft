import type { RunView } from './types.ts';
/** Await native activity providers before admitting a task mutation.
 * START_METHOD_hasActiveRun
 */
export declare function hasActiveRun(runs: RunView[], isActive: (run: RunView) => boolean | Promise<boolean>): Promise<boolean>;
export { ExecutionApplication as RunController } from '../dsh-integration/execution/compose.ts';
