import { type Context } from '@deepseek-ai/cordis';
import { type Agent, type AgentHandle } from '@deepseek-ai/dsh-agent';
import type { ExecutionAdmission, ExecutionRuntime, PreparedRun } from '../../step-execution/ports.ts';
import type { CallContext, CallerRef, LaunchKind, OperationResult, RunModel, RunView } from '../../step-execution/types.ts';
import type { NativeWorkObservation } from './activity.ts';
import { type McpProfile } from '../../mcp-access/mcp-profile.ts';
export type LaunchProfile = Pick<McpProfile, 'launchPermission' | 'fenceLaunch'>;
/** Compare original Cordis targets across traced service and event contexts.
 */
export declare const nativeIdentity: (value: unknown) => unknown;
/**
 * Own native executor handles and lifecycle subscriptions, releasing archived idle chats safely.
 */
export declare class NativeExecutionRuntime implements ExecutionRuntime {
    private readonly ctx;
    private readonly trackStatistics;
    private readonly resolveCaller;
    private readonly work;
    private readonly onSettled;
    private readonly readCurrentStage;
    private readonly resolveModel;
    private readonly profileOwner?;
    private readonly admissions;
    private readonly handles;
    private readonly creating;
    private readonly disposals;
    private readonly active;
    private readonly releasing;
    private archivedSessions;
    private releaseRevision;
    private stopping;
    /**
     * @param ctx - Service context with DSH execution and persistence dependencies.
     */
    constructor(ctx: Context, trackStatistics: ((agent: Agent) => Promise<void>) | undefined, resolveCaller: (ref: CallerRef) => Agent | undefined, work: NativeWorkObservation, onSettled: (context: CallContext, run: RunView) => Promise<void>, readCurrentStage: (context: CallContext, run: RunView, signal: AbortSignal) => Promise<{
        model: RunModel;
    }>, resolveModel: (model: RunModel, signal: AbortSignal) => Promise<RunModel>, profileOwner?: (() => LaunchProfile | undefined) | undefined);
    /** Share native lifetime ownership without tracking preparation as a stage execution.
     */
    createOwned(id: string, sessionId: string, signal: AbortSignal, create: (signal: AbortSignal) => Promise<AgentHandle>): Promise<AgentHandle>;
    /** Join writer closure even after agent/disposed has removed the live handle.
     */
    private disposeHandle;
    /** Revoke pending creation and wait for every requested owner, independent of archive state.
     */
    private stopSessions;
    /**
     * Ordinary idle chats stay live; archived owners release on lifecycle events, without polling.
     */
    private releaseIdleHandles;
    /**
     * Release only an archived owner after checking idle state, queued input and owned work.
     */
    private release;
    /**
     * Reconsider archived idle handles after an explicit project reconciliation.
     */
    reconcileResources(): void;
    /**
     * Observe the already-owned continuation through result persistence and standalone bookkeeping.
     */
    private observeSettlement;
    /**
     * Validate the installed host composition and actual caller before native admission.
     */
    private services;
    /** Check native launch readiness and install accounting for the reserved executor.
     */
    admit(context: CallContext, signal: AbortSignal, kind: LaunchKind): Promise<ExecutionAdmission>;
    /** Prepare the immutable standalone assignment before registering its native message ID.
     */
    prepareMessage(admission: ExecutionAdmission, content: PreparedRun['content']): string | null;
    /** Apply the profile permission to a new executor only.*/
    private resolvePreset;
    /** Refuse a preset whose native composition has a known failure.
     */
    private requireAvailablePreset;
    /** Release the reserved admission and its addressed creation listener.
     */
    releaseAdmission(admission: ExecutionAdmission): void;
    /** Dispatch the prepared launch through its admitted native execution path.
     */
    start(context: CallContext, prepared: PreparedRun, signal: AbortSignal): Promise<OperationResult<{
        messageId: string;
    }>>;
}
