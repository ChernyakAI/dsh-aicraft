import type { Agent } from '@deepseek-ai/dsh-agent';
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox';
import type { CallContext, LaunchKind, MessageRef, OperationResult, RunObservation } from '../step-execution/types.ts';
import type { StepData, TaskChangeConfirmation } from '../task-management/types.ts';
import { Service, type Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { TariffStatus } from '../types.ts';
import type { ProcessView } from '../project-settings/types.ts';
import type { ToolSchema } from '@deepseek-ai/dsh-llm';
import type { CreateTaskRequest, TaskCreationConfirmation, ExecutionStatistics, InitializeProjectRequest, MaterialDocument, MaterialGroup, ProcessDefinition, ProcessDocument, ProcessTemplateLanguage, ProjectChange, ProjectPresence, ProjectSettings, ProjectView, RoleDocument, RunModel, TaskSnapshot } from '../types.ts';
import type { Config } from './config.ts';
import type { AgentHelp } from './types.ts';
import type { AssistantChange, AssistantOpenResult } from './types.ts';
import type { BundledEdtMcpSkill, McpPanelSnapshot, McpProfileAction, McpProfileView, PackagedSkillAvailability } from '../mcp-access/mcp-profile-data.ts';
declare module '@deepseek-ai/cordis' {
    interface Context {
        /** AICraft operations shared by the panel and future agent tools. */
        aicraft: AicraftService;
    }
}
/**
 * Server operations shared by the AICraft panel and actual agent callers.
 */
export declare class AicraftService extends TypertRemoteService {
    private readonly config;
    /** Project identity and filesystem operations are provided by DSH. */
    static inject: string[];
    private readonly mcp;
    /** Route settings and launch admission to the same group.*/
    private get mcpProfile();
    private readonly runs;
    private readonly statisticsController;
    private readonly projectWatch;
    private readonly assistants;
    private readonly callers;
    /**
     * @param ctx - Owning Cordis plugin context.
     * @param config - Validated operation limits.
     */
    constructor(ctx: Context, config: Config);
    /** Publish operations only after the owned accounting registration is ready.
     */
    protected [Service.init](): Promise<void>;
    /** Wait for the bound group before preparing a chat.*/
    waitForSkillProfile(): Promise<void>;
    /** Read the confirmed selection synchronously at a native turn boundary.*/
    packagedSkillAvailability(): PackagedSkillAvailability;
    /** Invalidate cached skill discovery after the confirmed selection changes.*/
    observeSkillAvailability(notify: () => void): () => void;
    /**
     * START_METHOD_readMcpProfile
     * Read the active DSH profile and optionally reconcile one of its actions.
     */
    readMcpProfile(actionId?: string): Promise<McpProfileView>;
    /**
     * START_METHOD_readEdtMcpSkills
     * Report the packaged skill catalog regardless of the current permission.
     */
    readEdtMcpSkills(): Promise<BundledEdtMcpSkill[]>;
    /**
     * START_METHOD_changeMcpProfile
     * Apply one revision-fenced profile setting.
     */
    changeMcpProfile(action: McpProfileAction): Promise<McpProfileView>;
    /** Stream the current profile's display snapshot without accepting a project or profile path.
     */
    mcpPanelChanges(signal: AbortSignal): AsyncIterable<McpPanelSnapshot>;
    /** Create one named assistant chat for this panel.*/
    openTaskAssistant(workspaceId: string, mainDirectory: string, clientId: string, title: string, signal: AbortSignal): Promise<AssistantOpenResult>;
    /** Observe confirmations independently of the visible project.*/
    taskAssistantChanges(clientId: string, signal: AbortSignal): AsyncIterable<AssistantChange>;
    /**
     * START_METHOD_AicraftService.changes
     * One event-driven project subscription, independent of the selected chat.
     */
    changes(workspaceId: string, mainDirectory: string, taskId: string | null, signal: AbortSignal): AsyncIterable<ProjectChange>;
    /**
     * START_METHOD_AicraftService.status
     * Confirm that the AICraft server service is reachable.
     * @returns The stable connection status.
     */
    status(): string;
    /**
     * START_METHOD_AicraftService.projects
     * Inspect project directories for icons in the workspace picker.
     * @param signal - Caller cancellation.
     * @returns Presence information for every registered workspace.
     */
    projects(signal: AbortSignal): Promise<(ProjectPresence & {
        mainDirectory: string;
    })[]>;
    /**
     * START_METHOD_AicraftService.task
     * Read task state for an explicitly selected DSH project.
     * @param workspaceId - Registered DSH Workspace identity, never an arbitrary path.
     * @param signal - Caller cancellation injected by Remote API.
     * @returns The project's current task snapshot.
     */
    task(workspaceId: string, mainDirectory: string, signal: AbortSignal): Promise<TaskSnapshot>;
    /**
     * START_METHOD_AicraftService.statistics
     * Fetch derived task or executor-tree statistics separately from project/UI loading.
     */
    statistics(workspaceId: string, mainDirectory: string, taskId: string, sessionId: string | null, includeCost: boolean | undefined, signal: AbortSignal): Promise<ExecutionStatistics>;
    /** Apply the confirmed choice published by the configuration owner.*/
    applyCostPreference(enabled: boolean): void;
    /**
     * START_METHOD_AicraftService.costStatus
     * Read the current tariff for this profile using the server clock.
     */
    costStatus(signal: AbortSignal): Promise<TariffStatus>;
    private projectPath;
    /**
     * Keep actual caller identity and the common outcome in the existing diagnostic channel.
     */
    private forCall;
    /** Build trusted references from the actual tool execution, never model parameters.
     */
    contextForAgent(workspaceId: string, agent: Agent, callId: string, standing: SandboxExecutionPolicy): CallContext;
    /**
     * Build trusted panel context for the registered project without inventing a caller session.
     */
    private panelContext;
    /** Return an established address refusal before invoking the owner of the mutation.
     */
    private panelOperation;
    /**
     * Select only a fully read, unambiguous open task without history or material projections.
     */
    private openTaskForAgent;
    /** Expose only established query outcomes. DSH retains cancellation and delivery failures.
     */
    private agentReadResult;
    /** Request a complete catalog in the caller's registered project.
     */
    listTemplatesForAgent(context: CallContext, signal: AbortSignal): Promise<OperationResult<ProcessView[]>>;
    /** Project only the agreed definition fields, preserving stage order and optional description.
     */
    readTemplateForAgent(context: CallContext, processId: string, signal: AbortSignal): Promise<OperationResult<{
        id: string;
        name: string;
        language: ProcessTemplateLanguage;
        steps: {
            id: string;
            title: string;
            description?: string;
            role: string;
            model: RunModel;
        }[];
    }>>;
    /** Return the shared publication outcome before any independent project refresh.
     */
    createTaskForAgent(context: CallContext, request: CreateTaskRequest, signal: AbortSignal): Promise<OperationResult<TaskCreationConfirmation>>;
    /** Select only the requested task's public fields without reconciling runs.
     */
    getTaskForAgent(context: CallContext, taskId: string, signal: AbortSignal): Promise<OperationResult<{
        taskId: string;
        title: string;
        status: 'open' | 'completed' | 'cancelled';
        stepStates: {
            id: string;
            status: StepData['status'];
        }[];
    }>>;
    /**
     * Read the actual current stage; the panel's last-done selection is irrelevant.
     */
    stepForAgent(context: CallContext, signal: AbortSignal): Promise<OperationResult<string | null>>;
    /**
     * Read the unchanged framework description from its settings owner.
     */
    private readHelpDescription;
    /**
     * Read the mandatory explanation independently of task or execution state.
     */
    private readHelpResultNotes;
    /**
     * Return fresh help for the trusted actual caller without reading or admitting task work.
     */
    helpForAgent(context: CallContext, catalog: (agent: Agent) => ToolSchema[], signal: AbortSignal): Promise<OperationResult<AgentHelp>>;
    /** The same task-state owner serves panel and actual agent callers.
     */
    changeTask(context: CallContext, taskId: string, operation: TaskChangeConfirmation['operation'], stepId: string | null, signal: AbortSignal, fromStepId?: string, expected?: {
        expectedStep: string | null;
    }): Promise<OperationResult<TaskChangeConfirmation>>;
    /**
     * START_METHOD_AicraftService.project
     * Read project readiness, process choices, current branch and task state.
     * @param workspaceId - Registered DSH project identity.
     * @param signal - Caller cancellation.
     * @returns Project state suitable for creation controls.
     */
    project(workspaceId: string, mainDirectory: string, signal: AbortSignal): Promise<ProjectView>;
    /**
     * Read the open task ID and all saved stages with their actual states.
     */
    projectForAgent(context: CallContext, signal: AbortSignal): Promise<OperationResult<{
        openTaskId: string | null;
        steps: {
            id: string;
            description: string;
            status: StepData['status'];
        }[];
    }>>;
    /**
     * Apply a guarded agent transition through the common task owner and original selected task.
     */
    moveStepForAgent(context: CallContext, action: 'complete' | 'skip' | 'goto' | 'return', expectedStep: string | null, targetStep: string | undefined, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>>;
    /**
     * Resolve the open task once before the shared owner rechecks its identity under lock.
     */
    closeTaskForAgent(context: CallContext, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>>;
    /**
     * START_METHOD_AicraftService.materials
     * List documents in the selected project, independently of the chat session.
     */
    materials(workspaceId: string, mainDirectory: string, taskId: string | null, signal: AbortSignal): Promise<MaterialGroup[]>;
    /**
     * START_METHOD_AicraftService.material
     * Read one project material without modifying it.
     */
    material(workspaceId: string, mainDirectory: string, path: string, signal: AbortSignal): Promise<MaterialDocument>;
    /**
     * START_METHOD_AicraftService.projectRules
     * Open shared project rules, adopting the current filename on explicit request.
     */
    projectRules(workspaceId: string, mainDirectory: string, signal: AbortSignal): Promise<MaterialDocument>;
    /**
     * START_METHOD_AicraftService.saveMaterial
     * Save existing Markdown with an optimistic file version guard.
     */
    saveMaterial(workspaceId: string, mainDirectory: string, path: string, text: string, version: string, signal: AbortSignal): Promise<OperationResult<MaterialDocument>>;
    /** Connect versioned material saving to the common mutation result.
     */
    saveMaterialForCall(context: CallContext, path: string, text: string, version: string, signal: AbortSignal): Promise<OperationResult<MaterialDocument>>;
    /**
     * START_METHOD_AicraftService.setStepModel
     * Save the model used by subsequent runs of this task step.
     */
    setStepModel(workspaceId: string, mainDirectory: string, taskId: string, stepId: string, model: RunModel, signal: AbortSignal): Promise<ProjectView>;
    /**
     * START_METHOD_AicraftService.deleteStepMaterials
     * Delete step outputs only after the panel's explicit confirmation.
     */
    deleteStepMaterials(workspaceId: string, mainDirectory: string, taskId: string, stepId: string, signal: AbortSignal): Promise<ProjectView>;
    /**
     * START_METHOD_AicraftService.settings
     * Read editable project process templates and available roles.
     */
    settings(workspaceId: string, mainDirectory: string, signal: AbortSignal): Promise<ProjectSettings>;
    /**
     * START_METHOD_AicraftService.saveProcess
     * Persist a project process template without changing existing tasks.
     */
    saveProcess(workspaceId: string, mainDirectory: string, id: string, definition: ProcessDefinition, version: string | null, templateLanguage: ProcessTemplateLanguage | null, signal: AbortSignal): Promise<ProcessDocument>;
    /**
     * START_METHOD_AicraftService.saveRole
     * Save project role instructions without replacing stale edits.
     */
    saveRole(workspaceId: string, mainDirectory: string, id: string, text: string, version: string | null, signal: AbortSignal): Promise<RoleDocument>;
    /**
     * START_METHOD_AicraftService.deleteRole
     * Remove the selected role instruction after version and access checks.
     */
    deleteRole(workspaceId: string, mainDirectory: string, id: string, version: string, signal: AbortSignal): Promise<void>;
    /**
     * START_METHOD_AicraftService.stepPrompt
     * Read or create the editable step prompt, preserving the owner's publication outcome at the Remote boundary.
     */
    stepPrompt(workspaceId: string, mainDirectory: string, taskId: string, stepId: string, signal: AbortSignal): Promise<string>;
    /**
     * START_METHOD_AicraftService.defaultStepPrompt
     * Generate default editor text without saving; preserve the loaded file version.
     */
    defaultStepPrompt(workspaceId: string, mainDirectory: string, taskId: string, stepId: string, version: string, signal: AbortSignal): Promise<MaterialDocument>;
    /**
     * START_METHOD_AicraftService.startStep
     * Launch the current stage in a new independent session.
     * @param workspaceId - Registered project identity.
     * @param taskId - Current task identity.
     * @param stepId - Current running stage.
     * @param model - Optional per-run model override.
     * @param signal - Creation cancellation.
     * @returns Durable executor link, without accepting the stage.
     */
    startStep(workspaceId: string, mainDirectory: string, taskId: string, stepId: string, model: RunModel | null, attemptId: string, signal: AbortSignal): Promise<OperationResult<RunObservation>>;
    /**
     * START_METHOD_AicraftService.startStepForAgent
     * Authorized agent entry using the selected native launch kind.
     */
    startStepForAgent(context: CallContext, expectedStep: string, attemptId: string, signal: AbortSignal, kind?: LaunchKind): Promise<OperationResult<RunObservation>>;
    /** START_METHOD_AicraftService.run
     * Read one attempt without reconciliation or execution.
     */
    run(workspaceId: string, mainDirectory: string, taskId: string, runId: string | null, attemptId: string | null, expectedWorkspaceId: string | null, messageRef: MessageRef | null, signal: AbortSignal): Promise<OperationResult<RunObservation>>;
    /** Route either transport to the shared saved-attempt observation.
     */
    observeRunForCall(context: CallContext, taskId: string, runId: string | null, attemptId: string | null, expectedWorkspaceId: string | null, messageRef: MessageRef | null, signal: AbortSignal): Promise<OperationResult<RunObservation>>;
    /**
     * Read one original attempt of the selected open task without choosing a later run.
     */
    checkRunForAgent(context: CallContext, runId: string | undefined, attemptId: string | undefined, signal: AbortSignal): Promise<OperationResult<RunObservation>>;
    /**
     * START_METHOD_AicraftService.prepare
     * Prepare missing project files without overwriting existing materials.
     * @param workspaceId - Registered DSH project identity.
     * @param signal - Caller cancellation.
     * @returns Updated project state.
     */
    prepare(workspaceId: string, mainDirectory: string, request: InitializeProjectRequest, signal: AbortSignal): Promise<ProjectView>;
    /**
     * START_METHOD_AicraftService.createTask
     * Create one open task in the selected project.
     * @param workspaceId - Registered DSH project identity.
     * @param request - Task title, selected process and requirements.
     * @param signal - Caller cancellation.
     * @returns Publication confirmation; full project state is read separately.
     */
    createTask(workspaceId: string, mainDirectory: string, request: CreateTaskRequest, signal: AbortSignal): Promise<TaskCreationConfirmation>;
    /**
     * START_METHOD_AicraftService.workspaceForAgent
     * Resolve the registered project matching the calling agent's working directory.
     */
    workspaceForAgent(agent: Agent): Promise<string>;
    /**
     * START_METHOD_AicraftService.completeStep
     * Complete the current step and select the next pending stage without closing the task.
     * @param workspaceId - Registered project.
     * @param taskId - Current task identity.
     * @param stepId - Current running stage.
     * @param signal - Caller cancellation.
     * @returns Updated project state.
     */
    completeStep(workspaceId: string, mainDirectory: string, taskId: string, stepId: string, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>>;
    /**
     * START_METHOD_AicraftService.goToStep
     * Select a step without resetting the other stages; the previous current stage becomes pending.
     */
    goToStep(workspaceId: string, mainDirectory: string, taskId: string, stepId: string, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>>;
    /**
     * START_METHOD_AicraftService.returnStep
     * Return from a row to an eligible earlier step, preserving excluded stages and materials.
     */
    returnStep(workspaceId: string, mainDirectory: string, taskId: string, fromStepId: string, stepId: string, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>>;
    /**
     * START_METHOD_AicraftService.skipStep
     * Skip the current step and select the next pending stage, keeping all materials.
     */
    skipStep(workspaceId: string, mainDirectory: string, taskId: string, stepId: string, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>>;
    /**
     * START_METHOD_AicraftService.closeTask
     * Close a task without deleting materials or performing Git mutations.
     * @param workspaceId - Registered project.
     * @param taskId - Current task identity.
     * @param signal - Caller cancellation.
     * @returns Updated project state.
     */
    closeTask(workspaceId: string, mainDirectory: string, taskId: string, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>>;
    /**
     * START_METHOD_AicraftService.reopenTask
     * Reopen a closed task without resetting stages, artifacts or executor history.
     */
    reopenTask(workspaceId: string, mainDirectory: string, taskId: string, signal: AbortSignal): Promise<OperationResult<TaskChangeConfirmation>>;
}
/**
 * START_METHOD_resolveModel
 * Resolve the explicit model assignment with DSH without substituting a default route.
 */
export declare function resolveModel(ctx: Context, assignment: RunModel, signal: AbortSignal): Promise<RunModel>;
