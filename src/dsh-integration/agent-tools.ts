/**
 * FILE: plugin/src/dsh-integration/agent-tools.ts
 * DESCRIPTION: Authorize agent calls before invoking shared server operations
 */
import type { Context } from '@deepseek-ai/cordis'
import { approveEscalation,type SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import type { } from '@deepseek-ai/dsh-sandbox-policy'
import { defineTool, projectToolSchema, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { } from '@deepseek-ai/dsh-user-approval'
import { resolve } from 'node:path'
import type { } from './service.ts'
import { operationStatusDescription, compactAgentResult, compactRunObservation } from './agent-help.ts'
import type { CallContext } from '../step-execution/types.ts'

const output = {
  schema: { type: 'string' as const },
  render: (_args: unknown, value: string) => [{ type: 'text' as const, text: value }],
}

/**
 * START_METHOD_registerAgentTools
 * Expose the same operations used by the panel to agents in their own project.
 * @param ctx - Context with AICraft and tool registry dependencies.
 */
export function registerAgentTools(ctx: Context): void {
  const own = new Map<ToolDefinition, string>()
  /**
   * Retain the exact definitions from these registrations for the caller-specific help catalog.
   */
  const register = (tool: ToolDefinition): void => {
    tool.parameters.additionalProperties = false
    own.set(tool, tool.description)
    tool.description += ' ' + operationStatusDescription
    ctx.tools.register(tool)
  }
  /**
   * Resolve the registered project from the actual calling agent's working directory.
   */
  const workspace = (exec: ToolRunContext): Promise<string> => {
    const cwd = exec.agent?.session.header.cwd
    if (!cwd) throw new Error('AICraft tools require an agent with a project working directory')
    return ctx.aicraft.workspaceForAgent(exec.agent!)
  }
  /**
   * Read the actual caller's standing sandbox policy without promoting a one-call grant.
   */
  const standingPolicy = (exec: ToolRunContext): SandboxExecutionPolicy => {
    const policy = ctx.get('sandboxPolicy')
    if (!policy || !exec.agent) throw new Error('AICraft requires the actual agent sandbox policy')
    return policy.resolve({ session: exec.agent.session })
  }
  const callContext = (exec: ToolRunContext, workspaceId: string, standing = standingPolicy(exec)): CallContext =>
    ctx.aicraft.contextForAgent(workspaceId, exec.agent!, exec.callId, standing)
  /**
   * Check the original workspace and obtain any required one-operation write approval.
   */
  const authorizeWrite = async (exec: ToolRunContext, name: string, standing: SandboxExecutionPolicy, justification = `${name} changes AICraft data in the current project.`): Promise<void> => {
    exec.signal.throwIfAborted()
    if (resolve(standing.workspaceRoot) !== resolve(exec.agent!.session.header.cwd!)) throw new Error('AICraft project must match the session workspace')
    if (standing.mode === 'read-only') {
      await approveEscalation({ requestedMode: 'workspace-write', effectiveMode: standing.mode,
        justification, subject: 'AICraft operation' },
      { approver: ctx.get('approval'), agent: exec.agent, callId: exec.callId, toolName: name, signal: exec.signal })
    } else if (standing.mode !== 'workspace-write' && standing.mode !== 'danger-full-access') throw new Error('Unknown DSH sandbox permission mode')
    exec.signal.throwIfAborted()
  }
  /**
   * Apply trusted caller context and write authorization before invoking a shared mutation.
   * Return the compact response prepared by the authorized handler.
   */
  const mutate = async (exec: ToolRunContext, name: string,
    call: (context: CallContext) => Promise<string>, justification?: string): Promise<string> => {
    exec.signal.throwIfAborted()
    const workspaceId = await workspace(exec), standing = standingPolicy(exec)
    const context = callContext(exec, workspaceId, standing)
    await authorizeWrite(exec, name, standing, justification)
    if (standing.mode === 'read-only') {
      // The registry can change while the user is deciding on the single write.
      const current = callContext(exec, await workspace(exec))
      if (current.workspaceId !== context.workspaceId || current.projectRoot !== context.projectRoot) {
        throw new Error('The original project changed while waiting for permission')
      }
    }
    return call(context)
  }
  /**
   * Read caller-specific help from the actual registry definitions.
   */
  register(defineTool({
    name: 'aicraft_help', description: 'Read the AICraft framework description and other AICraft commands available to this agent. Independent of tasks and assignments; read-only, without starting or continuing work.',
    parameters: {}, output,
    /**
     * Read the actual caller catalog without task work or write authority.
     */
    async execute(_args, exec) {
      exec.signal.throwIfAborted()
      const context = callContext(exec, await workspace(exec))
      return compactAgentResult(await ctx.aicraft.helpForAgent(context, (agent) => {
        // DSH wraps direct commands. Only the base program registry owns step bindings.
        type Caller = typeof agent
        type ProgramTools = { selectBaseRoot(scope: Caller): {
          bindings(scope: Caller, step?: typeof exec.toolStep): readonly ToolDefinition[]
        } }
        let available: readonly ToolDefinition[]
        if (exec.parent === undefined) available = ctx.tools.getAll(agent)
        else {
          const registry = (ctx.tools as unknown as ProgramTools).selectBaseRoot(agent)
          const active = new Set(registry.bindings(agent))
          available = registry.bindings(agent, exec.toolStep).filter(tool => active.has(tool))
        }
        const descriptionOf = (tool: ToolDefinition) => {
          const seen = new Set<ToolDefinition>()
          let source: ToolDefinition | undefined = tool
          while (source && source.name === tool.name && !seen.has(source)) {
            if (own.has(source)) return own.get(source)
            seen.add(source)
            source = source.origin
          }
          return undefined
        }
        if (!available.some(tool => tool.name === 'aicraft_help' && descriptionOf(tool) !== undefined)) {
          throw new Error('The active registry does not expose this AICraft help registration')
        }
        return available.flatMap((tool) => {
          const description = descriptionOf(tool)
          return tool.name !== 'aicraft_help' && description !== undefined
            ? [{ ...projectToolSchema(tool, true), description }] : []
        })
      }, exec.signal), value => value)
    },
  }))
  /**
   * Read the open task ID and its ordered stages in this conversation's project.
   */
  register(defineTool({
    name: 'aicraft_project', description: "Read the open task ID and its ordered stages in this conversation's project. Use this command as the authoritative source of the current task's route and stage states. Shared process templates are for creating new tasks and do not describe an existing task's current state. Returns openTaskId and every stage in saved process order, each with only id, a short English description, and status: pending (waiting), current (selected for work), done (accepted completion), skipped (skipped), or cancelled (cancelled). Stage status is separate from operationStatus and executor state; finishing an executor does not accept a stage. Returns the full route even without a current stage. If no task is open, returns openTaskId=null and steps=[]. Known read failures return rejected/problem without a successful value. Each call reads fresh data without changing files, preparing assignments, starting or continuing work. Does not return task history or execution details.",
    parameters: {}, output,
    /**
     * Return the shared reader result for the caller original project.
     */
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      const context = callContext(exec, await workspace(exec))
      return compactAgentResult(await ctx.aicraft.projectForAgent(context, exec.signal), value => value)
    },
  }))
  /** List saved templates without checking task readiness.
   */
  register(defineTool({
    name: 'aicraft_list_process_templates',
    description: "List the saved process templates in this conversation's project. Returns an array of id and name pairs, or [] if there are no templates. A read failure returns rejected with a reason and no partial list. Read-only. No open task is required. Listing a template does not confirm that a task can be created.",
    parameters: {}, output,
    /** Use the actual caller's read authority and original project.
     */
    async execute(_args, exec) {
      exec.signal.throwIfAborted()
      const context = callContext(exec, await workspace(exec))
      return compactAgentResult(await ctx.aicraft.listTemplatesForAgent(context, exec.signal), value => value)
    },
  }))
  /** Request one saved definition by ID.
   */
  register(defineTool({
    name: 'aicraft_read_process_template',
    description: "Read one saved process template in this conversation's project by ID. Start the ID with a lowercase ASCII letter and use only lowercase ASCII letters, digits and hyphens. Returns id, name, language and ordered steps with id, title, description when present, role ID and model assignment (provider, model and reasoningEffort, null for default effort). An empty template has steps=[]. A missing template returns rejected with not-found. Invalid IDs and read failures return rejected with their own reason. Read-only. No prior list or open task is required. This does not check readiness to create a task. Use aicraft_project for the open task's route and stage states.",
    parameters: { processId: { type: 'string', required: true } }, output,
    /** Use the actual caller's read authority and original project.
     */
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      const context = callContext(exec, await workspace(exec))
      return compactAgentResult(await ctx.aicraft.readTemplateForAgent(context, args.processId, exec.signal), value => value)
    },
  }))
  /** Create in the calling project under the shared write policy.
   */
  register(defineTool({
    name: 'aicraft_create_task',
    description: "Create a task at the user's request in this conversation's project with DSH write access. No prior call required. Use taskId ^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$ (exclude Windows device names) and a saved processId ^[a-z][a-z0-9-]*$. Provide a nonblank title and full nonblank requestText, guided by .aicraft/request.md. A confirmed call returns taskId, title and initialState (status open, ordered stepStates with id and status). A rejected call explains why it created no task. On unknown or a lost reply, check aicraft_get_task(taskId) in the original project. Even after not-found, creation may still be pending. If you are the task creation assistant, stop on refusal, an unknown outcome or a lost reply. In the last two cases, look up the task by ID only to inform the user. Even if you find the task, do not retry creation or launch an executor.\n\nOther agents may retry creation only on explicit user request with the same taskId. No Git changes or executor launch.",
    parameters: {
      taskId: { type: 'string', required: true }, title: { type: 'string', required: true },
      requestText: { type: 'string', required: true }, processId: { type: 'string', required: true },
    }, output,
    /** Map the public identifier at the boundary.*/
    async execute({ taskId, title, requestText, processId }, exec) {
      return mutate(exec, 'aicraft_create_task', async context =>
        compactAgentResult(await ctx.aicraft.createTaskForAgent(context, { taskIdentifier: taskId, title, requestText, processId },
          exec.signal), value => ({ taskId: value.taskIdentifier, title: value.title, initialState: value.initialState })))
    },
  }))
  /** Read an individual task under the caller's standing permissions.
   */
  register(defineTool({
    name: 'aicraft_get_task',
    description: "Read one open or closed task by its exact ID in this conversation's project. Use 1–128 ASCII letters, digits, underscores or hyphens, starting with a letter or digit. No prior command is required. A confirmed result returns taskId, title, status (open, completed or cancelled) and stepStates in task process order, each with id and status (pending, current, done, skipped or cancelled). The not-found code means the task directory was absent at the time of this read. Other open tasks and errors in other tasks do not affect this lookup. An invalid ID, inconsistent data in the requested task or a failure to access or read required data returns rejected with a specific reason. A read failure never establishes absence. Read-only. Does not select, reopen or change a task, start an executor or check who created the task.",
    parameters: { taskId: { type: 'string', required: true } }, output,
    /** Preserve the original project and exact ID.*/
    async execute({ taskId }, exec) {
      exec.signal.throwIfAborted()
      const context = callContext(exec, await workspace(exec))
      return compactAgentResult(await ctx.aicraft.getTaskForAgent(context, taskId, exec.signal), value => value)
    },
  }))
  /**
   * Read the current stage of the open task in this conversation's project.
   */
  register(defineTool({
    name: 'aicraft_step', description: "Read the current stage of the open task in this conversation's project. Returns its stage ID, or null only when the single valid open task has no current stage. Does not substitute the last completed stage. If there is no open task, several open tasks, invalid state, or unavailable state, returns operationStatus=rejected with the concrete reason; these cases are not a successful null result.",
    parameters: {}, output,
    /**
     * Return only the actual current stage from the shared task reader.
     */
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      const context = callContext(exec, await workspace(exec))
      return compactAgentResult(await ctx.aicraft.stepForAgent(context, exec.signal), value => value)
    },
  }))
  /**
   * Change stages of the current task.
   */
  register(defineTool({
    name: 'aicraft_move_step', description: 'Change stages of the current task. complete accepts the current stage; skip marks it skipped; both select the next pending stage. goto selects targetStep and preserves other outcomes. return selects an earlier targetStep and resets later ordinary stages to pending, preserving other skipped and cancelled stages. expectedStep must match the actual current stage; null is allowed only for goto when no stage is current. targetStep is required only for goto and return; use an ID from aicraft_project.steps. Returns the new current stage ID or null. Does not close the task.',
    parameters: {
      action: { type: 'string', enum: ['complete', 'skip', 'goto', 'return'], required: true },
      expectedStep: { oneOf: [{ type: 'string' }, { type: 'null' }], required: true },
      targetStep: { type: 'string' },
    }, output,
    /**
     * Authorize one guarded transition and select its publication-time current stage.
     */
    async execute(args, exec) {
      return mutate(exec, 'aicraft_move_step', async context =>
        compactAgentResult(await ctx.aicraft.moveStepForAgent(context, args.action, args.expectedStep,
          args.targetStep, exec.signal), value => value.stepStates.find(step => step.status === 'current')?.id ?? null))
    },
  }))
  /**
   * Close the current open task in this conversation's project.
   */
  register(defineTool({
    name: 'aicraft_close_task', description: "Close the current open task in this conversation's project. Preserve materials, execution links and conversations. Returns confirmed only after the change is established; no task or stage details are returned.",
    parameters: {}, output,
    /**
     * Authorize closure of the selected open task and return its bare confirmation.
     */
    async execute(args, exec) {
      return mutate(exec, 'aicraft_close_task', async context =>
        compactAgentResult(await ctx.aicraft.closeTaskForAgent(context, exec.signal), () => undefined))
    },
  }))
  /**
   * Reopen the specified closed task without resetting its stages or materials.
   */
  register(defineTool({
    name: 'aicraft_reopen_task', description: 'Reopen the specified closed task without resetting its stages or materials. Use the task ID retained from the earlier project response or conversation. Returns confirmed without task or stage details. Does not choose an arbitrary closed task.',
    parameters: { taskId: { type: 'string', required: true } }, output,
    /**
     * Authorize reopening the explicit saved task without changing its stage data.
     */
    async execute(args, exec) {
      return mutate(exec, 'aicraft_reopen_task', async context =>
        compactAgentResult(await ctx.aicraft.changeTask(context, args.taskId, 'reopen', null, exec.signal), () => undefined))
    },
  }))
  /**
   * Check one execution of the current task without starting work.
   */
  register(defineTool({
    name: 'aicraft_check_run', description: 'Check one execution of the current task without starting work. Supply exactly one identifier: runId returned by aicraft_start_step, or the attemptId supplied before that start if its reply was lost. Returns runId (saved execution ID), stepId (its task stage), sessionId (its executor conversation), initialAssignmentStatus (completed, failed, interrupted, or unknown for the initial assignment), and conversationActivity (active, inactive, or unknown now). initialAssignmentError is the exact known reason only for a confirmed failed initial assignment; otherwise the field is absent. Later conversation activity changes neither the initial assignment status nor its error. A successful read returns operationStatus=confirmed even when the assignment failed; an unavailable read returns unknown with its concrete problem. After a native DSH failure notification, explicitly call aicraft_check_run to obtain the reason; the same check works if the notification was lost. No automatic polling or custom notifications are added. Inactive does not mean successful completion. No result content, events, or full run record are returned.',
    parameters: { runId: { type: 'string' }, attemptId: { type: 'string' } }, output,
    /**
     * Select the original attempt and expose only its short observation.
     */
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      const context = callContext(exec, await workspace(exec))
      return compactAgentResult(await ctx.aicraft.checkRunForAgent(context, args.runId, args.attemptId, exec.signal),
        compactRunObservation)
    },
  }))
  /**
   * Start the current stage with the plugin's exact saved assignment and assigned model in a fresh executor conversation.
   */
  register(defineTool({
    name: 'aicraft_start_step', description: 'Start the open task’s current stage in a fresh conversation without copying history. Use the current stage ID as expectedStep for new attempts. AICraft uses the assigned model and exact saved assignment, creating it only if missing.\n\nOmit standalone or pass false for a child with your standing sandbox mode and no approval prompts. DSH normally delivers its result or failure to you. If only waiting, end your turn with a brief update and resume on notification. Do not sleep or poll. Review the result before accepting the stage.\n\nPass standalone=true for an independent executor. It uses the DSH profile’s default sandbox mode and approval policy for new conversations. Its permissions may be broader than yours. If your mode is workspace-write and the profile grants danger-full-access, the executor gets full access without an additional approval prompt. It can continue after your turn ends, with no parent or automatic notification. Neither mode transfers one-time permissions.\n\nChoose a unique attemptId per task (1–128 ASCII letters, digits, _ or -). Do not retry automatically. Once an attempt is registered, a matching request checks that attempt without starting another executor. Changing the calling conversation, expectedStep or launch mode with that registered ID causes a conflict.\n\nAfter acceptance and recording, you get runId and sessionId without waiting for completion. Launching does not accept or advance the stage.\n\nIf you are the task creation assistant, call this command only once, immediately after confirmed task creation. Pass the current stage ID from the creation reply as expectedStep, a fresh attemptId and standalone=true. AICraft rejects the launch before registration if a different task is open. End preparation after this call. On refusal, an unknown outcome or a lost reply, report what is known and stop, even if the attempt was never registered. Warn the user if the assignment may have reached the executor. Do not retry or call aicraft_check_run.\n\nOther agents should keep the attemptId if the reply is lost. They can use aicraft_check_run to check the initial outcome and current activity, including if delivery is uncertain. If the attempt was never registered, they can make another explicit call with the same ID to start an executor.',
    parameters: { expectedStep: { type: 'string', required: true }, attemptId: { type: 'string', required: true }, standalone: { type: 'boolean' } }, output,
    /**
     * Authorize the original guarded launch while selecting the agreed permission policy.
     */
    async execute(args, exec) {
      const kind = args.standalone === true ? 'standalone' : 'spawn-in-process'
      return mutate(exec, 'aicraft_start_step', async context =>
        compactAgentResult(await ctx.aicraft.startStepForAgent(context, args.expectedStep, args.attemptId,
          exec.signal, kind), value => ({ runId: value.link.id, sessionId: value.link.sessionId })),
      kind === 'standalone' ? 'aicraft_start_step changes AICraft data in the current project and starts an independent executor with the DSH profile’s default permissions. These permissions may be broader than those of the calling conversation.' : undefined)
    },
  }))
}
