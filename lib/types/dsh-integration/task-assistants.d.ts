/**
 * FILE: plugin/src/dsh-integration/task-assistants.ts
 * DESCRIPTION: Create independent assistants and route confirmed actions to their originating clients
 */
import type { Context } from '@deepseek-ai/cordis';
import { type Agent, type AgentHandle } from '@deepseek-ai/dsh-agent';
import type { CallContext, RunModel, RunView, TaskPreparation } from '../step-execution/types.ts';
import type { Config } from './config.ts';
import { type LaunchProfile } from './execution/runtime.ts';
import type { AssistantChange, AssistantCreated, AssistantOpenResult } from './types.ts';
interface Assistant {
    agent: Agent;
    workspaceId: string;
    clientId: string;
    preparation: TaskPreparation;
    creating: boolean;
    created?: AssistantCreated;
}
/** Hold authority only for the lifetime of the actual DSH agent.
 */
export declare class TaskAssistants {
    private readonly live;
    private readonly subscribers;
    /** Bind by instance, session and project even across Cordis tracing boundaries.
     */
    caller(ctx: Context, context: CallContext, agent: Agent | undefined): Assistant | undefined;
    /** Create and attach one named chat, with the instruction confined to its unpublished scope.
     */
    open(ctx: Context, config: Config, workspaceId: string, mainDirectory: string, clientId: string, title: string, signal: AbortSignal, profileOwner: () => LaunchProfile | undefined, resolveModel: (selection: RunModel) => Promise<RunModel>, own: (id: string, signal: AbortSignal, create: (owner: AbortSignal) => Promise<AgentHandle>) => Promise<AgentHandle>): Promise<AssistantOpenResult>;
    /** Retain only the confirmed task address for replay.*/
    created(assistant: Assistant, taskId: string): void;
    /** Notify the originating client of a fresh accepted launch only.*/
    launched(assistant: Assistant, run: RunView): void;
    /** Subscribe before the initial snapshot and release the pending wait on cancellation.
     */
    follow(clientId: string, signal: AbortSignal): AsyncIterable<AssistantChange>;
}
export {};
