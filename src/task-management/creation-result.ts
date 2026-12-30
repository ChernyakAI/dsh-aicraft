/**
 * FILE: plugin/src/task-management/creation-result.ts
 * DESCRIPTION: Identify a proven refusal before task publication
 */
import { OperationRefusal } from '../operation-problem.ts'

/** Retain the presence of open tasks independently of the primary issue and its translation.
 */
export class OpenTaskConflict extends OperationRefusal {
  constructor(reason: OperationRefusal) {
    super(reason.code, reason.message, { cause: reason })
  }
}

/** A refusal of this attempt preserves the established reason even when another writer owns the ID.
 */
export class TaskCreationRefusal extends OperationRefusal {
  readonly outcome = 'not-created'
  constructor(readonly taskIdentifier: string, cause: OperationRefusal, readonly blockedByOpenTasks: boolean) {
    super(cause.code, cause.message, { cause })
    this.name = 'TaskCreationRefusal'
  }
}
