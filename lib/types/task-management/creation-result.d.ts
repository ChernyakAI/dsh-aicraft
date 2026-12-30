/**
 * FILE: plugin/src/task-management/creation-result.ts
 * DESCRIPTION: Identify a proven refusal before task publication
 */
import { OperationRefusal } from '../operation-problem.ts';
/** Retain the presence of open tasks independently of the primary issue and its translation.
 */
export declare class OpenTaskConflict extends OperationRefusal {
    constructor(reason: OperationRefusal);
}
/** A refusal of this attempt preserves the established reason even when another writer owns the ID.
 */
export declare class TaskCreationRefusal extends OperationRefusal {
    readonly taskIdentifier: string;
    readonly blockedByOpenTasks: boolean;
    readonly outcome = "not-created";
    constructor(taskIdentifier: string, cause: OperationRefusal, blockedByOpenTasks: boolean);
}
