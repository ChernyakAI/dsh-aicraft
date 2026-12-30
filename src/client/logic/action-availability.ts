/**
 * FILE: plugin/src/client/logic/action-availability.ts
 * DESCRIPTION: Decide which panel actions are available and admit commands by the same rules
 */
import type { ProjectView, RunView, SessionActivity, StepView, TaskView } from 'dsh-aicraft/types'

/** Facts of one rendered panel state. Open sections, tabs and dialogs belong to the composition.
 */
export interface PanelState {
  workspaceId: string | null
  /** The retained snapshot of the selected project, if it has been read. */
  project: ProjectView | null
  reading: boolean
  viewedTask: TaskView | undefined
  sessionActivity: Readonly<Record<string, Pick<SessionActivity, 'running'>>>
  commandRunning: boolean
  settingsDirty: boolean
  pendingCreation: boolean
  blockedByOpenTasks: boolean
  selectionWrite: { outcome: string; reconciled: boolean }
}

type StepCommand = 'prompt' | 'set-model' | 'start' | 'complete' | 'skip' | 'goto' | 'delete-materials'
/** A command carries its whole task and stage address; the project address comes from the checked state.
 */
export type PanelCommand =
  | { kind: 'prepare' | 'create' }
  | { kind: 'close' | 'reopen'; taskId: string }
  | { kind: StepCommand; taskId: string; stepId: string }
  | { kind: 'return'; taskId: string; stepId: string; targetId: string }

/** Prefer native session activity to the saved run status.*/
export const isRunning = (activity: PanelState['sessionActivity'], run: RunView): boolean =>
  activity[run.sessionId]?.running ?? ['starting', 'running'].includes(run.status)
const hasRunning = (state: PanelState, task: TaskView | undefined): boolean =>
  task?.runs?.some(run => isRunning(state.sessionActivity, run)) ?? false

/** The single open task can change only while its own executor is idle. A running panel command is separate.
 */
const taskManageable = (state: PanelState): boolean => {
  const tasks = state.project?.task
  return tasks?.kind === 'task' && state.viewedTask !== undefined && state.viewedTask.id === tasks.tasks[0]?.id
    && !hasRunning(state, state.viewedTask)
}

/** Skipped and cancelled stages keep their assignment and materials.*/
const isChangeable = (step: StepView): boolean => step.status !== 'skipped' && step.status !== 'cancelled'

/** A configured project can be edited even if its first process has no steps yet.
 */
export function hasProjectProcess(project: ProjectView): boolean {
  return project.prepared && project.processes.length > 0
}

/** The menu does not require existing tasks. Only the manual entry requires a free project.
 */
export function taskMenuActions(state: PanelState) {
  const available = !state.commandRunning && !state.settingsDirty && state.workspaceId !== null
    && !state.reading && Boolean(state.project?.prepared)
  return { menu: available, assistant: available && !state.pendingCreation && state.project?.task.kind !== 'invalid' }
}

/** Return the availability of project and task actions.
 */
export function panelActions(state: PanelState) {
  const { project } = state, tasks = project?.task
  const idle = !state.commandRunning
  const settled = idle && !state.settingsDirty
  const manageable = taskManageable(state)
  const unambiguous = !(tasks?.ambiguous ?? false)
  const canCreate = unambiguous && tasks?.kind === 'empty' && !project?.creationIssue && !state.pendingCreation && !state.blockedByOpenTasks
  return {
    selectProject: settled && state.selectionWrite.outcome !== 'pending'
      && (state.selectionWrite.outcome !== 'unknown' || state.selectionWrite.reconciled),
    openSettings: idle && state.workspaceId !== null && !state.reading && unambiguous
      && project !== null && hasProjectProcess(project),
    leaveSettings: settled && !(tasks?.allTasks.length === 0 && project?.creationIssue),
    switchView: settled,
    refresh: settled && state.workspaceId !== null,
    prepare: idle && state.workspaceId !== null,
    selectTask: settled && state.workspaceId !== null && !state.reading && Boolean(project?.prepared && project.task.allTasks.length > 0),
    openCreation: canCreate,
    create: canCreate && idle && state.workspaceId !== null,
    checkCreation: idle,
    openRequest: settled && state.workspaceId !== null && state.viewedTask !== undefined && !state.reading && unambiguous,
    close: idle && manageable && !state.pendingCreation,
    reopen: idle && !state.pendingCreation && !state.blockedByOpenTasks && tasks?.kind === 'empty'
      && state.viewedTask !== undefined && state.viewedTask.status !== 'open'
      && !tasks.allTasks.some(task => hasRunning(state, task)),
    /** The materials block receives command progress separately. */
    deleteMaterials: manageable,
  }
}

/** Return the availability of one stage's actions, shared by its menu, dialogs and commands.
 */
export function stepActions(state: PanelState, step: StepView) {
  const { viewedTask } = state, tasks = state.project?.task
  const usable = !state.commandRunning && !state.pendingCreation && !(tasks?.ambiguous ?? false) && tasks?.kind !== 'invalid'
  const manageable = usable && taskManageable(state)
  const changeable = manageable && isChangeable(step)
  const current = viewedTask?.currentStep === step.id && step.status === 'current'
  const index = viewedTask?.steps.findIndex(item => item.id === step.id) ?? -1
  const returnTargets = viewedTask?.steps.slice(0, Math.max(index, 0)).filter(item => item.status !== 'cancelled') ?? []
  return {
    current,
    returnTargets,
    menu: usable,
    'prompt': usable,
    'set-model': changeable,
    'start': changeable && current && !viewedTask?.preparationIssue,
    'complete': changeable && current,
    'skip': changeable && current,
    'goto': manageable && step.status !== 'cancelled' && !current,
    'return': changeable && current && returnTargets.length > 0,
  }
}
export type StepAvailability = ReturnType<typeof stepActions>

/** Apply the displayed rule to the exact task, stage and return target named by a command.
 */
export function admits(state: PanelState, command: PanelCommand): boolean {
  if (state.workspaceId === null) return false
  if (!('taskId' in command)) return panelActions(state)[command.kind]
  const { viewedTask } = state
  if (!viewedTask || viewedTask.id !== command.taskId) return false
  if (!('stepId' in command)) return panelActions(state)[command.kind]
  const step = viewedTask.steps.find(item => item.id === command.stepId)
  if (!step) return false
  if (command.kind === 'delete-materials') return !state.commandRunning && panelActions(state).deleteMaterials && isChangeable(step)
  const actions = stepActions(state, step)
  return actions[command.kind] && (command.kind !== 'return' || actions.returnTargets.some(item => item.id === command.targetId))
}

/** Send an admitted command once, passing on the very address that was checked.
 * A refused command never reaches its operation.
 */
export async function dispatch<Command extends PanelCommand>(state: PanelState, command: Command,
  send: (workspaceId: string, command: Command) => Promise<void>): Promise<void> {
  if (state.workspaceId !== null && admits(state, command)) await send(state.workspaceId, command)
}

/** Change the project only while its control is available; it needs no previously selected project.
 */
export function changeProject(state: PanelState, workspaceId: string | null, change: (workspaceId: string | null) => void): void {
  if (panelActions(state).selectProject) change(workspaceId)
}
