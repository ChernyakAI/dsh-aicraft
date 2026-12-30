/**
 * FILE: plugin/src/step-execution/domain/conversations.ts
 * DESCRIPTION: Project a history into the common order for the journal and usage breakdown
 */
import type { RunView, TaskPreparation } from '../types.ts'

type Conversation = { sessionId: string; startedAt: string } & (
  { run: RunView; number: number } | { preparation: TaskPreparation }
)

/** Assign numbers before sorting or filtering. Preparation follows equal-time launches.
 */
export function conversations(runs: readonly RunView[], preparation: TaskPreparation | null): Conversation[] {
  const entries: Conversation[] = runs.map((run, index) =>
    ({ run, number: index + 1, sessionId: run.sessionId, startedAt: run.startedAt }))
  if (preparation) entries.push({ preparation, sessionId: preparation.sessionId, startedAt: preparation.startedAt })
  return entries.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)
    || ('number' in b ? b.number : 0) - ('number' in a ? a.number : 0))
}
