import { a as installEdtMcpPreset, i as hostRequire, n as readEdtMcpSkills } from "./edt-mcp-skills-XCkZee-g.js";
import { approveEscalation } from "@deepseek-ai/dsh-sandbox";
import { defineTool, projectToolSchema } from "@deepseek-ai/dsh-tools";
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Service, symbols } from "@deepseek-ai/cordis";
import { ReasoningEffortId, createUserMessage } from "@deepseek-ai/dsh-llm";
import { Remote, RemoteError, TypertRemoteService, remoteErrorOf } from "@deepseek-ai/dsh-typert-protocol";
import { withFileLock, writeFileAtomic } from "@deepseek-ai/dsh-atomic-write";
import { z } from "zod";
import { parse, printParseErrorCode } from "jsonc-parser";
import { assistantStreamFirstTokenTime, lastAssistantStreamChunk } from "@deepseek-ai/dsh-llm/assistant-stream";
import { brandString } from "@deepseek-ai/dsh-brand";
import { SessionLogOffset, checkSessionLog, interruptedTurnClosers } from "@deepseek-ai/dsh-session";
import { ReadonlyArraySessionData } from "@deepseek-ai/dsh-session-data";
import { validateSessionLog } from "@deepseek-ai/dsh-session-store";
import { readFile, readdir, realpath, rename, rm, stat, unlink } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { installModelSelection } from "@deepseek-ai/dsh-agent";
import { normalizeSessionTitle } from "@deepseek-ai/dsh-session-title";
import { setSandboxMode } from "@deepseek-ai/dsh-sandbox-policy";
import { workspaceDomainState } from "@deepseek-ai/dsh-workspace";
import { once } from "node:events";
import { isDeepStrictEqual } from "node:util";
import { createServer } from "node:http";
import { buffer } from "node:stream/consumers";
import { finalAssistantOutput } from "@deepseek-ai/dsh-subagent";
import Schema from "@deepseek-ai/schemastery";
/**
* Preserve the accepted shared result guidance in the help response.
*/
const agentResultNotes = "operationStatus describes the command result, not the task, stage, or executor state. The result envelope uses operationStatus=confirmed for an established result, operationStatus=rejected for a known refusal, and operationStatus=unknown only when available evidence cannot establish the outcome. The plugin performs the checks available to it before replying. Errors retain a concrete reason; an unknown outcome may include the last confirmed state, which is not a claim about current state. Do not automatically repeat an uncertain change. No verification instruction or separate verification mode is returned. Use native DSH tools for messages, interruptions, and access to task materials and knowledge files. Use AICraft commands for task state, process definitions, run history and plugin configuration. Do not read the underlying service files directly. For startup checks, the task creation assistant may use native DSH tools to read the project’s Markdown files containing the shared rules, the task request template and the role instructions for the selected process.";
/**
* Format only the supported flat parameter shapes, refusing a misleading signature.
*/
function parameterType(schema) {
	if (!schema || typeof schema !== "object") throw new Error("Unsupported AICraft parameter schema");
	if (Object.keys(schema).some((key) => ![
		"type",
		"enum",
		"oneOf",
		"description",
		"title"
	].includes(key))) throw new Error("Unsupported AICraft parameter constraint; a trustworthy signature cannot be produced");
	const node = schema;
	if (node.oneOf !== void 0) {
		if (!Array.isArray(node.oneOf) || node.oneOf.length < 2 || node.type !== void 0 || node.enum !== void 0) throw new Error("Unsupported AICraft parameter union");
		return node.oneOf.map(parameterType).join(" | ");
	}
	if (node.enum !== void 0) {
		if (node.type !== "string" || !Array.isArray(node.enum) || !node.enum.length || node.enum.some((value) => typeof value !== "string")) throw new Error("Unsupported AICraft parameter enum");
		return node.enum.map((value) => JSON.stringify(value)).join(" | ");
	}
	if (node.type === "string" || node.type === "null" || node.type === "boolean") return node.type;
	throw new Error("Unsupported AICraft parameter shape; a trustworthy signature cannot be produced");
}
/**
* Read all mandatory help sections using the fresh, caller-visible registration parameters.
*/
function readAgentHelp(description, commands, notes = () => agentResultNotes) {
	const text = description();
	if (typeof text !== "string" || !text.trim()) throw new Error("The AICraft description is unavailable");
	const catalog = commands().map((command) => {
		const schema = command.parameters;
		if (schema.type !== "object" || !schema.properties) throw new Error("Unsupported AICraft command parameters");
		const parameters = Object.entries(schema.properties).map(([name, node]) => name + (schema.required?.includes(name) ? "" : "?") + ": " + parameterType(node)).join(", ");
		return {
			name: command.name,
			signature: command.name + "(" + parameters + ")",
			description: command.description
		};
	});
	const resultNotes = notes();
	if (typeof resultNotes !== "string" || !resultNotes.trim()) throw new Error("The AICraft result notes are unavailable");
	return {
		description: text,
		commands: catalog,
		resultNotes
	};
}
/**
* Select the public observation fields independently of the detailed panel result.
*/
function compactRunObservation(value) {
	return {
		runId: value.link.id,
		stepId: value.link.stepId,
		sessionId: value.link.sessionId,
		initialAssignmentStatus: value.initialOutcome.state,
		conversationActivity: value.activity.selected.state,
		...value.initialOutcome.state === "failed" && value.initialOutcome.reason ? { initialAssignmentError: value.initialOutcome.reason } : {}
	};
}
/**
* Serialize an explicit public envelope without internal recovery addresses or refresh details.
*/
function compactAgentResult(result, project) {
	if (result.operationStatus === "confirmed") {
		const value = project(result.value);
		return JSON.stringify(value === void 0 ? { operationStatus: result.operationStatus } : {
			operationStatus: result.operationStatus,
			value
		});
	}
	const problem = {
		code: result.problem.code,
		message: result.problem.message,
		correlationId: result.problem.correlationId,
		...result.problem.cause === void 0 || result.problem.message.includes(result.problem.cause) ? {} : { cause: result.problem.cause }
	};
	if (result.operationStatus === "rejected") return JSON.stringify({
		operationStatus: result.operationStatus,
		problem
	});
	const state = result.lastConfirmedState;
	if (state === void 0) return JSON.stringify({
		operationStatus: result.operationStatus,
		problem
	});
	const lastConfirmedState = {
		taskId: state.taskId,
		status: state.status,
		currentStep: state.currentStep,
		attemptId: state.attemptId,
		runId: state.runId,
		stepId: state.stepId,
		sessionId: state.sessionId,
		initialAssignmentStatus: state.initialAssignmentStatus,
		conversationActivity: state.conversationActivity
	};
	return JSON.stringify({
		operationStatus: result.operationStatus,
		problem,
		lastConfirmedState
	});
}
//#endregion
//#region .build/host/dsh-integration/agent-tools.js
const output = {
	schema: { type: "string" },
	render: (_args, value) => [{
		type: "text",
		text: value
	}]
};
/**
* START_METHOD_registerAgentTools
* Expose the same operations used by the panel to agents in their own project.
* @param ctx - Context with AICraft and tool registry dependencies.
*/
function registerAgentTools(ctx) {
	const own = /* @__PURE__ */ new Map();
	/**
	* Retain the exact definitions from these registrations for the caller-specific help catalog.
	*/
	const register = (tool) => {
		tool.parameters.additionalProperties = false;
		own.set(tool, tool.description);
		tool.description += " operationStatus is the command result: confirmed means an established result; rejected means a known refusal; unknown means available evidence cannot establish the outcome. It is separate from task, stage, and executor state.";
		ctx.tools.register(tool);
	};
	/**
	* Resolve the registered project from the actual calling agent's working directory.
	*/
	const workspace = (exec) => {
		if (!exec.agent?.session.header.cwd) throw new Error("AICraft tools require an agent with a project working directory");
		return ctx.aicraft.workspaceForAgent(exec.agent);
	};
	/**
	* Read the actual caller's standing sandbox policy without promoting a one-call grant.
	*/
	const standingPolicy = (exec) => {
		const policy = ctx.get("sandboxPolicy");
		if (!policy || !exec.agent) throw new Error("AICraft requires the actual agent sandbox policy");
		return policy.resolve({ session: exec.agent.session });
	};
	const callContext = (exec, workspaceId, standing = standingPolicy(exec)) => ctx.aicraft.contextForAgent(workspaceId, exec.agent, exec.callId, standing);
	/**
	* Check the original workspace and obtain any required one-operation write approval.
	*/
	const authorizeWrite = async (exec, name, standing, justification = `${name} changes AICraft data in the current project.`) => {
		exec.signal.throwIfAborted();
		if (resolve(standing.workspaceRoot) !== resolve(exec.agent.session.header.cwd)) throw new Error("AICraft project must match the session workspace");
		if (standing.mode === "read-only") await approveEscalation({
			requestedMode: "workspace-write",
			effectiveMode: standing.mode,
			justification,
			subject: "AICraft operation"
		}, {
			approver: ctx.get("approval"),
			agent: exec.agent,
			callId: exec.callId,
			toolName: name,
			signal: exec.signal
		});
		else if (standing.mode !== "workspace-write" && standing.mode !== "danger-full-access") throw new Error("Unknown DSH sandbox permission mode");
		exec.signal.throwIfAborted();
	};
	/**
	* Apply trusted caller context and write authorization before invoking a shared mutation.
	* Return the compact response prepared by the authorized handler.
	*/
	const mutate = async (exec, name, call, justification) => {
		exec.signal.throwIfAborted();
		const workspaceId = await workspace(exec), standing = standingPolicy(exec);
		const context = callContext(exec, workspaceId, standing);
		await authorizeWrite(exec, name, standing, justification);
		if (standing.mode === "read-only") {
			const current = callContext(exec, await workspace(exec));
			if (current.workspaceId !== context.workspaceId || current.projectRoot !== context.projectRoot) throw new Error("The original project changed while waiting for permission");
		}
		return call(context);
	};
	/**
	* Read caller-specific help from the actual registry definitions.
	*/
	register(defineTool({
		name: "aicraft_help",
		description: "Read the AICraft framework description and other AICraft commands available to this agent. Independent of tasks and assignments; read-only, without starting or continuing work.",
		parameters: {},
		output,
		/**
		* Read the actual caller catalog without task work or write authority.
		*/
		async execute(_args, exec) {
			exec.signal.throwIfAborted();
			const context = callContext(exec, await workspace(exec));
			return compactAgentResult(await ctx.aicraft.helpForAgent(context, (agent) => {
				let available;
				if (exec.parent === void 0) available = ctx.tools.getAll(agent);
				else {
					const registry = ctx.tools.selectBaseRoot(agent);
					const active = new Set(registry.bindings(agent));
					available = registry.bindings(agent, exec.toolStep).filter((tool) => active.has(tool));
				}
				const descriptionOf = (tool) => {
					const seen = /* @__PURE__ */ new Set();
					let source = tool;
					while (source && source.name === tool.name && !seen.has(source)) {
						if (own.has(source)) return own.get(source);
						seen.add(source);
						source = source.origin;
					}
				};
				if (!available.some((tool) => tool.name === "aicraft_help" && descriptionOf(tool) !== void 0)) throw new Error("The active registry does not expose this AICraft help registration");
				return available.flatMap((tool) => {
					const description = descriptionOf(tool);
					return tool.name !== "aicraft_help" && description !== void 0 ? [{
						...projectToolSchema(tool, true),
						description
					}] : [];
				});
			}, exec.signal), (value) => value);
		}
	}));
	/**
	* Read the open task ID and its ordered stages in this conversation's project.
	*/
	register(defineTool({
		name: "aicraft_project",
		description: "Read the open task ID and its ordered stages in this conversation's project. Use this command as the authoritative source of the current task's route and stage states. Shared process templates are for creating new tasks and do not describe an existing task's current state. Returns openTaskId and every stage in saved process order, each with only id, a short English description, and status: pending (waiting), current (selected for work), done (accepted completion), skipped (skipped), or cancelled (cancelled). Stage status is separate from operationStatus and executor state; finishing an executor does not accept a stage. Returns the full route even without a current stage. If no task is open, returns openTaskId=null and steps=[]. Known read failures return rejected/problem without a successful value. Each call reads fresh data without changing files, preparing assignments, starting or continuing work. Does not return task history or execution details.",
		parameters: {},
		output,
		/**
		* Return the shared reader result for the caller original project.
		*/
		async execute(args, exec) {
			exec.signal.throwIfAborted();
			const context = callContext(exec, await workspace(exec));
			return compactAgentResult(await ctx.aicraft.projectForAgent(context, exec.signal), (value) => value);
		}
	}));
	/** List saved templates without checking task readiness.
	*/
	register(defineTool({
		name: "aicraft_list_process_templates",
		description: "List the saved process templates in this conversation's project. Returns an array of id and name pairs, or [] if there are no templates. A read failure returns rejected with a reason and no partial list. Read-only. No open task is required. Listing a template does not confirm that a task can be created.",
		parameters: {},
		output,
		/** Use the actual caller's read authority and original project.
		*/
		async execute(_args, exec) {
			exec.signal.throwIfAborted();
			const context = callContext(exec, await workspace(exec));
			return compactAgentResult(await ctx.aicraft.listTemplatesForAgent(context, exec.signal), (value) => value);
		}
	}));
	/** Request one saved definition by ID.
	*/
	register(defineTool({
		name: "aicraft_read_process_template",
		description: "Read one saved process template in this conversation's project by ID. Start the ID with a lowercase ASCII letter and use only lowercase ASCII letters, digits and hyphens. Returns id, name, language and ordered steps with id, title, description when present, role ID and model assignment (provider, model and reasoningEffort, null for default effort). An empty template has steps=[]. A missing template returns rejected with not-found. Invalid IDs and read failures return rejected with their own reason. Read-only. No prior list or open task is required. This does not check readiness to create a task. Use aicraft_project for the open task's route and stage states.",
		parameters: { processId: {
			type: "string",
			required: true
		} },
		output,
		/** Use the actual caller's read authority and original project.
		*/
		async execute(args, exec) {
			exec.signal.throwIfAborted();
			const context = callContext(exec, await workspace(exec));
			return compactAgentResult(await ctx.aicraft.readTemplateForAgent(context, args.processId, exec.signal), (value) => value);
		}
	}));
	/** Create in the calling project under the shared write policy.
	*/
	register(defineTool({
		name: "aicraft_create_task",
		description: "Create a task at the user's request in this conversation's project with DSH write access. No prior call required. Use taskId ^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$ (exclude Windows device names) and a saved processId ^[a-z][a-z0-9-]*$. Provide a nonblank title and full nonblank requestText, guided by .aicraft/request.md. A confirmed call returns taskId, title and initialState (status open, ordered stepStates with id and status). A rejected call explains why it created no task. On unknown or a lost reply, check aicraft_get_task(taskId) in the original project. Even after not-found, creation may still be pending. If you are the task creation assistant, stop on refusal, an unknown outcome or a lost reply. In the last two cases, look up the task by ID only to inform the user. Even if you find the task, do not retry creation or launch an executor.\n\nOther agents may retry creation only on explicit user request with the same taskId. No Git changes or executor launch.",
		parameters: {
			taskId: {
				type: "string",
				required: true
			},
			title: {
				type: "string",
				required: true
			},
			requestText: {
				type: "string",
				required: true
			},
			processId: {
				type: "string",
				required: true
			}
		},
		output,
		/** Map the public identifier at the boundary.*/
		async execute({ taskId, title, requestText, processId }, exec) {
			return mutate(exec, "aicraft_create_task", async (context) => compactAgentResult(await ctx.aicraft.createTaskForAgent(context, {
				taskIdentifier: taskId,
				title,
				requestText,
				processId
			}, exec.signal), (value) => ({
				taskId: value.taskIdentifier,
				title: value.title,
				initialState: value.initialState
			})));
		}
	}));
	/** Read an individual task under the caller's standing permissions.
	*/
	register(defineTool({
		name: "aicraft_get_task",
		description: "Read one open or closed task by its exact ID in this conversation's project. Use 1–128 ASCII letters, digits, underscores or hyphens, starting with a letter or digit. No prior command is required. A confirmed result returns taskId, title, status (open, completed or cancelled) and stepStates in task process order, each with id and status (pending, current, done, skipped or cancelled). The not-found code means the task directory was absent at the time of this read. Other open tasks and errors in other tasks do not affect this lookup. An invalid ID, inconsistent data in the requested task or a failure to access or read required data returns rejected with a specific reason. A read failure never establishes absence. Read-only. Does not select, reopen or change a task, start an executor or check who created the task.",
		parameters: { taskId: {
			type: "string",
			required: true
		} },
		output,
		/** Preserve the original project and exact ID.*/
		async execute({ taskId }, exec) {
			exec.signal.throwIfAborted();
			const context = callContext(exec, await workspace(exec));
			return compactAgentResult(await ctx.aicraft.getTaskForAgent(context, taskId, exec.signal), (value) => value);
		}
	}));
	/**
	* Read the current stage of the open task in this conversation's project.
	*/
	register(defineTool({
		name: "aicraft_step",
		description: "Read the current stage of the open task in this conversation's project. Returns its stage ID, or null only when the single valid open task has no current stage. Does not substitute the last completed stage. If there is no open task, several open tasks, invalid state, or unavailable state, returns operationStatus=rejected with the concrete reason; these cases are not a successful null result.",
		parameters: {},
		output,
		/**
		* Return only the actual current stage from the shared task reader.
		*/
		async execute(args, exec) {
			exec.signal.throwIfAborted();
			const context = callContext(exec, await workspace(exec));
			return compactAgentResult(await ctx.aicraft.stepForAgent(context, exec.signal), (value) => value);
		}
	}));
	/**
	* Change stages of the current task.
	*/
	register(defineTool({
		name: "aicraft_move_step",
		description: "Change stages of the current task. complete accepts the current stage; skip marks it skipped; both select the next pending stage. goto selects targetStep and preserves other outcomes. return selects an earlier targetStep and resets later ordinary stages to pending, preserving other skipped and cancelled stages. expectedStep must match the actual current stage; null is allowed only for goto when no stage is current. targetStep is required only for goto and return; use an ID from aicraft_project.steps. Returns the new current stage ID or null. Does not close the task.",
		parameters: {
			action: {
				type: "string",
				enum: [
					"complete",
					"skip",
					"goto",
					"return"
				],
				required: true
			},
			expectedStep: {
				oneOf: [{ type: "string" }, { type: "null" }],
				required: true
			},
			targetStep: { type: "string" }
		},
		output,
		/**
		* Authorize one guarded transition and select its publication-time current stage.
		*/
		async execute(args, exec) {
			return mutate(exec, "aicraft_move_step", async (context) => compactAgentResult(await ctx.aicraft.moveStepForAgent(context, args.action, args.expectedStep, args.targetStep, exec.signal), (value) => value.stepStates.find((step) => step.status === "current")?.id ?? null));
		}
	}));
	/**
	* Close the current open task in this conversation's project.
	*/
	register(defineTool({
		name: "aicraft_close_task",
		description: "Close the current open task in this conversation's project. Preserve materials, execution links and conversations. Returns confirmed only after the change is established; no task or stage details are returned.",
		parameters: {},
		output,
		/**
		* Authorize closure of the selected open task and return its bare confirmation.
		*/
		async execute(args, exec) {
			return mutate(exec, "aicraft_close_task", async (context) => compactAgentResult(await ctx.aicraft.closeTaskForAgent(context, exec.signal), () => void 0));
		}
	}));
	/**
	* Reopen the specified closed task without resetting its stages or materials.
	*/
	register(defineTool({
		name: "aicraft_reopen_task",
		description: "Reopen the specified closed task without resetting its stages or materials. Use the task ID retained from the earlier project response or conversation. Returns confirmed without task or stage details. Does not choose an arbitrary closed task.",
		parameters: { taskId: {
			type: "string",
			required: true
		} },
		output,
		/**
		* Authorize reopening the explicit saved task without changing its stage data.
		*/
		async execute(args, exec) {
			return mutate(exec, "aicraft_reopen_task", async (context) => compactAgentResult(await ctx.aicraft.changeTask(context, args.taskId, "reopen", null, exec.signal), () => void 0));
		}
	}));
	/**
	* Check one execution of the current task without starting work.
	*/
	register(defineTool({
		name: "aicraft_check_run",
		description: "Check one execution of the current task without starting work. Supply exactly one identifier: runId returned by aicraft_start_step, or the attemptId supplied before that start if its reply was lost. Returns runId (saved execution ID), stepId (its task stage), sessionId (its executor conversation), initialAssignmentStatus (completed, failed, interrupted, or unknown for the initial assignment), and conversationActivity (active, inactive, or unknown now). initialAssignmentError is the exact known reason only for a confirmed failed initial assignment; otherwise the field is absent. Later conversation activity changes neither the initial assignment status nor its error. A successful read returns operationStatus=confirmed even when the assignment failed; an unavailable read returns unknown with its concrete problem. After a native DSH failure notification, explicitly call aicraft_check_run to obtain the reason; the same check works if the notification was lost. No automatic polling or custom notifications are added. Inactive does not mean successful completion. No result content, events, or full run record are returned.",
		parameters: {
			runId: { type: "string" },
			attemptId: { type: "string" }
		},
		output,
		/**
		* Select the original attempt and expose only its short observation.
		*/
		async execute(args, exec) {
			exec.signal.throwIfAborted();
			const context = callContext(exec, await workspace(exec));
			return compactAgentResult(await ctx.aicraft.checkRunForAgent(context, args.runId, args.attemptId, exec.signal), compactRunObservation);
		}
	}));
	/**
	* Start the current stage with the plugin's exact saved assignment and assigned model in a fresh executor conversation.
	*/
	register(defineTool({
		name: "aicraft_start_step",
		description: "Start the open task’s current stage in a fresh conversation without copying history. Use the current stage ID as expectedStep for new attempts. AICraft uses the assigned model and exact saved assignment, creating it only if missing.\n\nOmit standalone or pass false for a child with your standing sandbox mode and no approval prompts. DSH normally delivers its result or failure to you. If only waiting, end your turn with a brief update and resume on notification. Do not sleep or poll. Review the result before accepting the stage.\n\nPass standalone=true for an independent executor. It uses the DSH profile’s default sandbox mode and approval policy for new conversations. Its permissions may be broader than yours. If your mode is workspace-write and the profile grants danger-full-access, the executor gets full access without an additional approval prompt. It can continue after your turn ends, with no parent or automatic notification. Neither mode transfers one-time permissions.\n\nChoose a unique attemptId per task (1–128 ASCII letters, digits, _ or -). Do not retry automatically. Once an attempt is registered, a matching request checks that attempt without starting another executor. Changing the calling conversation, expectedStep or launch mode with that registered ID causes a conflict.\n\nAfter acceptance and recording, you get runId and sessionId without waiting for completion. Launching does not accept or advance the stage.\n\nIf you are the task creation assistant, call this command only once, immediately after confirmed task creation. Pass the current stage ID from the creation reply as expectedStep, a fresh attemptId and standalone=true. AICraft rejects the launch before registration if a different task is open. End preparation after this call. On refusal, an unknown outcome or a lost reply, report what is known and stop, even if the attempt was never registered. Warn the user if the assignment may have reached the executor. Do not retry or call aicraft_check_run.\n\nOther agents should keep the attemptId if the reply is lost. They can use aicraft_check_run to check the initial outcome and current activity, including if delivery is uncertain. If the attempt was never registered, they can make another explicit call with the same ID to start an executor.",
		parameters: {
			expectedStep: {
				type: "string",
				required: true
			},
			attemptId: {
				type: "string",
				required: true
			},
			standalone: { type: "boolean" }
		},
		output,
		/**
		* Authorize the original guarded launch while selecting the agreed permission policy.
		*/
		async execute(args, exec) {
			const kind = args.standalone === true ? "standalone" : "spawn-in-process";
			return mutate(exec, "aicraft_start_step", async (context) => compactAgentResult(await ctx.aicraft.startStepForAgent(context, args.expectedStep, args.attemptId, exec.signal, kind), (value) => ({
				runId: value.link.id,
				sessionId: value.link.sessionId
			})), kind === "standalone" ? "aicraft_start_step changes AICraft data in the current project and starts an independent executor with the DSH profile’s default permissions. These permissions may be broader than those of the calling conversation." : void 0);
		}
	}));
}
//#endregion
//#region .build/host/ui-message.js
/** Flatten a group before combining independent failures.*/
function messageParts({ related = [], ...first }) {
	return [first, ...related];
}
/**
* Attach presentation metadata at the point that establishes the reason, retaining the original error.
*/
function withUiMessage(value, uiMessage) {
	return Object.assign(value, { uiMessage });
}
/**
* Check owned keys and parameter names while keeping the wire descriptor open to future keys.
*/
function ownMessage(message) {
	return message;
}
/**
* Read explicit metadata through causal wrappers, without interpreting diagnostic prose.
*/
function messageOf(value) {
	const seen = /* @__PURE__ */ new Set();
	let current = value;
	while (current && typeof current === "object" && !seen.has(current)) {
		seen.add(current);
		const item = current;
		if (item.uiMessage) return item.uiMessage;
		if (item.details?.uiMessage) return item.details.uiMessage;
		current = item.cause;
	}
}
/**
* Preserve an external diagnostic unchanged under a concrete localized explanation.
*/
function externalMessage(key, error) {
	return {
		key,
		details: [error instanceof Error ? error.message : String(error)]
	};
}
//#endregion
//#region .build/host/operation-problem.js
/**
* FILE: plugin/src/operation-problem.ts
* DESCRIPTION: Preserve established refusal and cause across operation owners
*/
/**
* Only an explicitly established refusal can be reported as rejected.
*/
var OperationRefusal = class extends Error {
	code;
	constructor(code, message, options) {
		super(message, options);
		this.code = code;
	}
};
/**
* Keep the typed problem, original cause and call identity in the common operation result.
*/
function operationProblem(context, error) {
	const cause = error instanceof Error ? error.cause : void 0;
	return {
		code: error instanceof OperationRefusal ? error.code : "outcome-unknown",
		message: error instanceof Error ? error.message : String(error),
		correlationId: context.callId,
		...messageOf(error) ? { uiMessage: messageOf(error) } : {},
		...cause === void 0 ? {} : { cause: cause instanceof Error ? cause.message : String(cause) }
	};
}
/** Keep the operation owner's code and distinguish file access denial from an unavailable dependency.
*/
function creationFailureReason(error, path) {
	if (error instanceof Error && (error.name === "AbortError" || "code" in error && error.code === "FS_ABORTED")) throw error;
	const code = error instanceof OperationRefusal && error.code !== "version-conflict" ? error.code : error && typeof error === "object" && "code" in error && [
		"FS_PERMISSION_DENIED",
		"FS_SANDBOX_DENIED",
		"EACCES",
		"EPERM"
	].includes(String(error.code)) ? "access-denied" : "dependency-unavailable";
	const message = error instanceof Error ? error.message : String(error);
	const descriptor = messageOf(error) ?? externalMessage("creationBlocked", error);
	return withUiMessage(new OperationRefusal(code, path ? `${path}: ${message}` : message, { cause: error }), path ? {
		...descriptor,
		details: [path, ...descriptor.details ?? []]
	} : descriptor);
}
//#endregion
//#region .build/host/dsh-integration/diagnostics.js
/**
* FILE: plugin/src/dsh-integration/diagnostics.ts
* DESCRIPTION: Carry operation context and publish diagnostic facts without changing business outcomes
*/
const storage = new AsyncLocalStorage();
const observers = /* @__PURE__ */ new Set();
const rejectedErrors = /* @__PURE__ */ new WeakSet();
const processInstance = randomUUID();
const accepted = /* @__PURE__ */ new WeakSet();
/**
* START_METHOD_diagnosticContext
* Run one action with an isolated causal context; child operations share its sequence.
*/
function diagnosticContext(context, execute) {
	const parent = storage.getStore();
	const value = {
		...parent,
		...context,
		correlationId: context.correlationId ?? parent?.correlationId ?? randomUUID(),
		sequence: context.sequence ?? parent?.sequence ?? { value: 0 }
	};
	return storage.run(value, execute);
}
/**
* START_METHOD_observeDiagnostics
* Subscribe before an action; disposal prevents further delivery to this observer.
*/
function observeDiagnostics(observe) {
	observers.add(observe);
	return () => {
		observers.delete(observe);
	};
}
/**
* START_METHOD_diagnosticEvent
* Publish a boundary fact with source and causal identity, never a criterion verdict.
*/
function diagnosticEvent(type, data = {}, source) {
	const context = storage.getStore();
	if (!context || !observers.size) return;
	const { sequence, ...identity } = context;
	const event = {
		schemaVersion: 2,
		producer: "aicraft.server",
		instanceId: `${processInstance}:${context.correlationId}`,
		seq: ++sequence.value,
		...identity,
		type,
		source: source ?? context.source ?? { path: "src/dsh-integration/diagnostics.ts" },
		data
	};
	for (const observer of observers) try {
		observer(event);
	} catch {}
}
/**
* START_METHOD_diagnosticRejection
* Mark an existing domain refusal without replacing its error identity or stack.
*/
function diagnosticRejection(error) {
	if (typeof error === "object" && error !== null) rejectedErrors.add(error);
	return error;
}
/**
* START_METHOD_diagnosticAccepted
* Record validated inputs at their actual acceptance boundary.
*/
function diagnosticAccepted(data = {}) {
	const context = storage.getStore();
	if (context) {
		for (const key of [
			"runId",
			"sessionId",
			"taskId",
			"stepId",
			"workspaceId"
		]) if (typeof data[key] === "string") context[key] = data[key];
	}
	if (context && !accepted.has(context)) {
		accepted.add(context);
		diagnosticEvent("input.accepted", {
			fields: Object.keys(data),
			encoding: "json-v1",
			sha256: createHash("sha256").update(JSON.stringify(data)).digest("hex")
		});
	}
}
/**
* START_METHOD_diagnosticCommitted
* Record publication after a successful write or rename, excluding staging files.
*/
function diagnosticCommitted(data = {}) {
	diagnosticEvent("persistence.committed", data);
}
/**
* Retain native error stacks and causes in the existing diagnostic format.
*/
function diagnosticFailure(error, seen = /* @__PURE__ */ new WeakSet()) {
	if (!(error instanceof Error)) return {
		name: typeof error,
		message: String(error)
	};
	if (seen.has(error)) return {
		name: error.name,
		circularCause: true
	};
	seen.add(error);
	return {
		name: error.name,
		message: error.message,
		stack: error.stack,
		..."code" in error && typeof error.code === "string" ? { code: error.code } : {},
		...error.cause === void 0 ? {} : { cause: diagnosticFailure(error.cause, seen) },
		...error instanceof AggregateError ? { errors: error.errors.map((item) => diagnosticFailure(item, seen)) } : {}
	};
}
function finishError(error) {
	const code = error?.code;
	const cancelled = error?.name === "AbortError" || code === "FS_ABORTED";
	const rejected = typeof error === "object" && error !== null && (error instanceof OperationRefusal || rejectedErrors.has(error) || error.name === "ZodError" || [
		"FS_STALE_VERSION",
		"FS_NOT_OBSERVED",
		"FS_NOT_TEXT",
		"FS_TOO_LARGE"
	].includes(code ?? ""));
	diagnosticEvent(cancelled ? "operation.cancelled" : rejected ? "operation.rejected" : "operation.failed", { error: diagnosticFailure(error) });
}
/** Observe synchronous admission before handing work to a separately observed operation or stream.
* Keep the original throw and do not yield between checking the address and invoking the owner.
*/
function diagnosticAdmission(source, identity, check) {
	const parent = storage.getStore();
	if (!parent && !observers.size) return check();
	return diagnosticContext({
		...identity,
		source,
		operationId: randomUUID(),
		parentOperationId: parent?.operationId
	}, () => {
		diagnosticEvent("operation.started", { phase: "admission" });
		try {
			const result = check();
			diagnosticAccepted({ workspaceId: identity.workspaceId });
			diagnosticEvent("operation.completed", { phase: "admission" });
			return result;
		} catch (error) {
			try {
				finishError(error);
			} catch {}
			throw error;
		}
	});
}
/**
* START_METHOD_diagnosticOperation
* Observe a real operation, preserving its exact result and thrown error.
* For classified results, the owner records input acceptance at the validation boundary.
*/
async function diagnosticOperation(source, identity, execute, classify) {
	const parent = storage.getStore();
	if (!parent && !observers.size) return execute();
	return diagnosticContext({
		...identity,
		source,
		operationId: randomUUID(),
		parentOperationId: parent?.operationId
	}, async () => {
		diagnosticEvent("operation.started");
		try {
			const result = await execute();
			if (!classify) diagnosticAccepted();
			diagnosticEvent(classify ? classify(result) : "operation.completed");
			return result;
		} catch (error) {
			try {
				finishError(error);
			} catch {}
			throw error;
		}
	});
}
/**
* Register the initial-outcome continuation before the launch returns and retain its originating identity.
* The continuation is separate from the operations that execute inside it.
*/
function diagnosticRunSettlement(source, identity, messageId, execute) {
	return diagnosticContext({
		...identity,
		source
	}, async () => {
		diagnosticEvent("run.settlement-registered", { messageId });
		try {
			diagnosticEvent("run.settlement-finished", {
				messageId,
				outcome: await execute()
			});
		} catch (error) {
			diagnosticEvent("run.settlement-finished", {
				messageId,
				outcome: "failed",
				error: diagnosticFailure(error)
			});
			throw error;
		}
	});
}
/**
* START_METHOD_diagnosticStream
* Keep stream operations in their originating context across next, return and cancellation.
*/
async function* diagnosticStream(source, identity, create) {
	const parent = storage.getStore();
	if (!parent && !observers.size) {
		yield* create();
		return;
	}
	const context = {
		correlationId: parent?.correlationId ?? randomUUID(),
		sequence: parent?.sequence ?? { value: 0 },
		...identity,
		source,
		operationId: randomUUID(),
		parentOperationId: parent?.operationId
	};
	let iterator;
	let ended = false;
	try {
		iterator = diagnosticContext(context, () => {
			diagnosticEvent("operation.started");
			diagnosticAccepted();
			return create()[Symbol.asyncIterator]();
		});
		while (true) {
			const item = await diagnosticContext(context, () => iterator.next());
			if (item.done) break;
			yield item.value;
		}
		diagnosticContext(context, () => diagnosticEvent("operation.completed"));
		ended = true;
	} catch (error) {
		try {
			diagnosticContext(context, () => finishError(error));
		} catch {}
		ended = true;
		throw error;
	} finally {
		if (iterator?.return) await diagnosticContext(context, () => iterator.return());
		if (!ended) diagnosticContext(context, () => diagnosticEvent("operation.cancelled", { reason: "consumer closed stream" }));
	}
}
/**
* START_METHOD_diagnosticPublication
* Observe successful publication at an actual filesystem mutation, never at staging writes.
*/
async function diagnosticPublication(execute, target, kind) {
	diagnosticAccepted({ kind });
	const result = await execute();
	const path = typeof target === "string" ? target : String(target?.displayPath ?? "");
	if (!/(?:^|[\\/])tasks[\\/]\.creating-[^\\/]+(?:[\\/]|$)/.test(path)) diagnosticCommitted({
		path,
		kind
	});
	return result;
}
//#endregion
//#region .build/host/dsh-integration/operation-result.js
/**
* FILE: plugin/src/dsh-integration/operation-result.ts
* DESCRIPTION: Adapt owner-reported publication boundaries to the common Remote and tool result
*/
/**
* Preserve confirmation independently of errors during later refresh or lock release.
*/
async function mutationResult(context, verification, perform) {
	let submitted = false;
	let lastConfirmedState;
	let confirmation;
	try {
		await perform({
			submitting() {
				submitted = true;
			},
			confirmed(value) {
				confirmation = { value };
			},
			lastConfirmed(value) {
				lastConfirmedState = value;
			}
		});
		if (!confirmation) throw withUiMessage(/* @__PURE__ */ new Error("The operation returned without publication confirmation"), ownMessage({ key: "reasonTheOperationReturnedWithoutPublicationConfirmation" }));
		return {
			operationStatus: "confirmed",
			value: confirmation.value
		};
	} catch (error) {
		const problem = operationProblem(context, error);
		if (confirmation) return {
			operationStatus: "confirmed",
			value: confirmation.value,
			refreshIssue: problem
		};
		if (error !== null && typeof error === "object" && "code" in error && ["FS_STALE_VERSION", "FS_NOT_OBSERVED"].includes(String(error.code))) return {
			operationStatus: "rejected",
			problem: {
				...problem,
				code: "version-conflict"
			}
		};
		if (error instanceof OperationRefusal) return {
			operationStatus: "rejected",
			problem
		};
		if (error !== null && typeof error === "object" && "code" in error && ["FS_PERMISSION_DENIED", "FS_SANDBOX_DENIED"].includes(String(error.code))) return {
			operationStatus: "rejected",
			problem: {
				...problem,
				code: "access-denied"
			}
		};
		if (!submitted) return {
			operationStatus: "rejected",
			problem: {
				...problem,
				code: error instanceof OperationRefusal ? error.code : "dependency-unavailable"
			}
		};
		return {
			operationStatus: "unknown",
			problem: {
				...problem,
				code: "outcome-unknown"
			},
			verification,
			...lastConfirmedState === void 0 ? {} : { lastConfirmedState }
		};
	}
}
/**
* Read-only failures cannot be successful empty reads or mutation confirmations.
*/
async function readResult(context, read) {
	try {
		return {
			operationStatus: "confirmed",
			value: await read()
		};
	} catch (error) {
		return {
			operationStatus: "rejected",
			problem: {
				...operationProblem(context, error),
				code: error instanceof OperationRefusal ? error.code : "dependency-unavailable"
			}
		};
	}
}
//#endregion
//#region .build/host/execution-accounting/pricing.js
/** Verified snapshots; retain older periods and bump ACCOUNTING_VERSION when prices/rules change. */
const ACCOUNTING_VERSION = 2026123001;
const prices = [{
	provider: "deepseek-official",
	models: [
		"deepseek-flash",
		"deepseek-v4-flash",
		"deepseek-v4-flash-vision-exp"
	],
	from: Date.parse("2026-09-10T04:00:00Z"),
	input: 150,
	cache: 3,
	output: 600
}, {
	provider: "deepseek-official",
	models: ["deepseek-v4-pro"],
	from: Date.parse("2026-08-16T16:00:00Z"),
	input: 660,
	cache: 22,
	output: 1980
}];
const peakWindows = [[60, 240], [360, 600]];
const holidaysByYear = /* @__PURE__ */ new Map([["2026", [
	["01-01", "01-03"],
	["02-15", "02-23"],
	["04-04", "04-06"],
	["05-01", "05-05"],
	["06-19", "06-21"],
	["09-25", "09-27"],
	["10-01", "10-07"]
]], ["2027", [
	["01-01", "01-03"],
	["02-05", "02-13"],
	["04-03", "04-05"],
	["05-01", "05-05"],
	["06-09", "06-09"],
	["09-15", "09-15"],
	["10-01", "10-07"]
]]]);
/** Price one request by its actual route and recorded local start, never by today's clock. */
function priceRequest(provider, model, startedAt, usage) {
	if (provider === "lmstudio") return { kind: "local" };
	const price = prices.find((p) => p.provider === provider && p.models.includes(model));
	if (!price || !Number.isFinite(startedAt) || startedAt < price.from || usage.cacheRead === null || usage.cacheWrite !== 0) return { kind: "unknown" };
	const peak = isPeakTime(startedAt);
	if (peak === null) return { kind: "unknown" };
	const multiplier = peak ? 2 : 1;
	const result = {
		kind: "priced",
		uncached: usage.input * price.input * multiplier,
		cache: usage.cacheRead * price.cache * multiplier,
		output: usage.output * price.output * multiplier
	};
	return [
		result.uncached,
		result.cache,
		result.output
	].every(Number.isSafeInteger) ? result : { kind: "unknown" };
}
/** Apply UTC weekday/window rules and the bundled calendar for the Chinese date.*/
function isPeakTime(startedAt) {
	const date = new Date(startedAt), minute = date.getUTCHours() * 60 + date.getUTCMinutes();
	let peak = date.getUTCDay() >= 1 && date.getUTCDay() <= 5 && peakWindows.some(([start, end]) => minute >= start && minute < end);
	if (peak) {
		const chinaDay = new Date(startedAt + 8 * 36e5).toISOString().slice(0, 10);
		const holidays = holidaysByYear.get(chinaDay.slice(0, 4));
		if (!holidays) return null;
		const day = chinaDay.slice(5);
		if (holidays.some(([from, to]) => day >= from && day <= to)) peak = false;
	}
	return peak;
}
/** Find the next possible tariff change using the original UTC windows.*/
function tariffStatus(now, choice) {
	const { enabled, generation } = choice;
	if (!enabled) return {
		mode: "disabled",
		generation
	};
	if (!Number.isFinite(new Date(now).getTime())) throw new RangeError("Invalid server time");
	const peak = isPeakTime(now);
	const dayMs = 1440 * 60 * 1e3;
	let day = Math.floor(now / dayMs) * dayMs;
	for (;; day += dayMs) {
		const weekday = new Date(day).getUTCDay();
		if (weekday === 0 || weekday === 6) continue;
		for (const minute of peakWindows.flat()) {
			const boundary = day + minute * 60 * 1e3;
			if (boundary > now) return {
				mode: peak === null ? "unavailable" : peak ? "peak" : "off-peak",
				generation,
				evaluatedAt: now,
				nextCheckAt: boundary
			};
		}
	}
}
//#endregion
//#region .build/host/dsh-integration/source-access.js
const pending = /* @__PURE__ */ new Map();
/** Keep one complete source observation or publication at a time in the canonical project.
* External changes remain subject to the native target and version checks.
*/
async function withSourceAccess(fs, cwd, signal, operation, owner) {
	const key = (await fs.resolve(cwd, { signal })).targetKey;
	if (owner) {
		if (!owner.active || owner.projectKey !== key) throw new Error("The coordinated source access is no longer available for this project");
		signal?.throwIfAborted();
		return operation(owner);
	}
	const access = {
		projectKey: key,
		active: true
	};
	const previous = pending.get(key);
	const current = Promise.withResolvers();
	const tail = previous?.then(() => current.promise) ?? current.promise;
	pending.set(key, tail);
	const cancelled = Promise.withResolvers();
	const abort = () => cancelled.reject(signal?.reason);
	try {
		signal?.throwIfAborted();
		signal?.addEventListener("abort", abort, { once: true });
		try {
			await Promise.race([previous, cancelled.promise]);
		} finally {
			signal?.removeEventListener("abort", abort);
		}
		signal?.throwIfAborted();
		return await operation(access);
	} finally {
		access.active = false;
		current.resolve();
		tail.then(() => {
			if (pending.get(key) === tail) pending.delete(key);
		});
	}
}
//#endregion
//#region .build/host/dsh-integration/file-write.js
/**
* FILE: plugin/src/dsh-integration/file-write.ts
* DESCRIPTION: Confirm one DSH file write without repeating an uncertain publication
*/
/** Classify established DSH refusals without interpreting error messages.
*/
function fileWriteRefusal(error) {
	if (error === null || typeof error !== "object" || !("code" in error)) return void 0;
	switch (error.code) {
		case "FS_NOT_OBSERVED":
		case "FS_STALE_VERSION": return "version-conflict";
		case "FS_PERMISSION_DENIED":
		case "FS_SANDBOX_DENIED": return "access-denied";
	}
}
/** Confirm exact UTF-8 bytes under the caller's existing lock and verification policy.
* A failed verification preserves the original write error. Receipt writes may use a
* different cancellation signal from verification; neither signal is replaced here.
*/
async function writeConfirmed(fs, target, text, intent, signal, access, options = {}) {
	const prepared = new TextEncoder().encode(text);
	try {
		return { version: (await writeProjectText(fs, target, text, intent, signal, access)).version };
	} catch (error) {
		const category = fileWriteRefusal(error);
		if (category) throw options.refusal ? options.refusal(error, category) : error;
		try {
			const readSignal = options.readSignal;
			const read = async (limit = prepared.length + 1) => {
				readSignal?.throwIfAborted();
				const bytes = await fs.readBytes(target, readSignal, limit);
				readSignal?.throwIfAborted();
				if (bytes.length !== prepared.length || !bytes.every((byte, index) => byte === prepared[index])) throw error;
			};
			let version;
			if (options.verify) version = await options.verify(read);
			else await read();
			return { version };
		} catch {
			throw error;
		}
	}
}
/** Publish through DSH without overlapping a guarded read in this project.
*/
function writeProjectText(fs, target, text, intent, signal, access, owner) {
	return withSourceAccess(fs, access.workspaceRoot, signal, () => fs.writeText(target, text, intent, signal, access), owner);
}
//#endregion
//#region .build/host/step-execution/domain/conversations.js
/** Assign numbers before sorting or filtering. Preparation follows equal-time launches.
*/
function conversations(runs, preparation) {
	const entries = runs.map((run, index) => ({
		run,
		number: index + 1,
		sessionId: run.sessionId,
		startedAt: run.startedAt
	}));
	if (preparation) entries.push({
		preparation,
		sessionId: preparation.sessionId,
		startedAt: preparation.startedAt
	});
	return entries.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt) || ("number" in b ? b.number : 0) - ("number" in a ? a.number : 0));
}
//#endregion
//#region .build/host/validation.js
/**
* FILE: plugin/src/validation.ts
* DESCRIPTION: Retain schema diagnostics and describe the violated constraint structurally
*/
/**
* Validate at the owner's boundary; custom constraints supply their own descriptors in issue params.
*/
function validate(schema, input, fields = {}) {
	try {
		return schema.parse(input);
	} catch (error) {
		if (!(error instanceof z.ZodError)) throw error;
		const issues = error.issues.map((issue) => {
			const field = issue.path[0];
			return typeof field === "string" && Object.hasOwn(fields, field) ? {
				...issue,
				path: [fields[field], ...issue.path.slice(1)]
			} : issue;
		});
		const [first, ...related] = issues.map(validationMessage);
		error.message = issues.map((issue) => z.prettifyError({ issues: [issue] })).join("\n");
		throw withUiMessage(error, related.length ? {
			...first,
			related
		} : first);
	}
}
/** Translate each violation independently, retaining the field even for custom constraints.
*/
function validationMessage(issue) {
	if (issue.code === "unrecognized_keys") return {
		key: "validationUnknownFields",
		params: { fields: issue.keys.map((key) => [...issue.path, key].join(".")).join(", ") }
	};
	const field = issue.path.join(".") || "value";
	let uiMessage;
	if (issue.code === "custom" && issue.params?.uiMessage) uiMessage = issue.params.uiMessage;
	else if (issue.code === "too_small") uiMessage = {
		key: "validationMinimum",
		params: {
			field,
			minimum: String(issue.minimum)
		}
	};
	else if (issue.code === "too_big") uiMessage = {
		key: "validationMaximum",
		params: {
			field,
			maximum: String(issue.maximum)
		}
	};
	else if (issue.code === "invalid_format") uiMessage = {
		key: "validationFormat",
		params: {
			field,
			format: "pattern" in issue ? String(issue.pattern) : issue.format
		}
	};
	else if (issue.code === "invalid_value") uiMessage = {
		key: "validationChoice",
		params: {
			field,
			values: issue.values.map(String).join(", ")
		}
	};
	else if (issue.code === "invalid_type") uiMessage = {
		key: "validationType",
		params: {
			field,
			expected: issue.expected
		}
	};
	else uiMessage = {
		key: "validationField",
		params: { field }
	};
	if (issue.code === "custom" && issue.path.length) return {
		...uiMessage,
		details: [field]
	};
	return uiMessage;
}
//#endregion
//#region .build/host/work-materials/artifact-files.js
/**
* FILE: plugin/src/work-materials/artifact-files.ts
* DESCRIPTION: Resolve contained paths and scan bounded material trees
*/
const MAX_FILES = 500;
/** Internal knowledge selection shared by discovery and the watch snapshot.
*/
const KNOWLEDGE_ROOT = ".aicraft/knowledge-base";
/**
* Recognize ordinary Markdown files for knowledge selection.
*/
function isKnowledgeFile(name, type) {
	return /\.md$/i.test(name) && type === "file";
}
/**
* START_METHOD_targetFor
* Resolve only AICraft materials inside the registered project, including link targets.
*/
async function targetFor(fs, cwd, path, signal) {
	if (!path.startsWith(".aicraft/") || path.includes("\\") || path.includes("\0") || path.split("/").some((part) => part === ".." || part === ".")) throw diagnosticRejection(withUiMessage(new OperationRefusal("access-denied", "Artifact path must be inside .aicraft"), ownMessage({ key: "reasonArtifactPathMustBeInsideAicraft" })));
	const root = await fs.resolve(cwd, { signal });
	const target = await fs.resolve(path, {
		cwd,
		signal
	});
	if (!fs.contains(root, target)) throw diagnosticRejection(withUiMessage(new OperationRefusal("access-denied", "Artifact is outside the selected project"), ownMessage({ key: "reasonArtifactIsOutsideTheSelectedProject" })));
	const aicraft = await fs.resolve(".aicraft", {
		cwd,
		signal
	});
	if (!fs.contains(root, aicraft) || !fs.contains(aicraft, target)) throw diagnosticRejection(withUiMessage(new OperationRefusal("access-denied", "Artifact is outside .aicraft"), ownMessage({ key: "reasonArtifactIsOutsideAicraft" })));
	return target;
}
/** Capture the physical directory chain for one DSH read. Restoring a moved directory
* can restore the file version too, even though the provider read a different copy.
*/
async function guardSource(fs, cwd, path, target, signal, version, changed = () => withUiMessage(new OperationRefusal("version-conflict", "The file changed while reading; reload it"), ownMessage({
	key: "reasonTheFileChangedWhileReadingReloadIt",
	details: [path]
}))) {
	const root = await fs.resolve(cwd, { signal });
	const ancestors = /* @__PURE__ */ new Map();
	const project = fs.processPath(root);
	if (!fs.contains(root, target)) throw changed();
	let current = fs.processPath(target);
	while (current !== project) {
		if (dirname(current) === current) throw changed();
		current = dirname(current);
		if (current === project) break;
		const info = await fs.lstat(current, { cwd }, signal);
		if (info?.type !== "directory") throw changed();
		ancestors.set(current, info.version);
	}
	const before = version ?? (await fs.stat(target, signal))?.version;
	signal?.throwIfAborted();
	return async () => {
		signal?.throwIfAborted();
		const resolved = await fs.resolve(path, {
			cwd,
			signal
		});
		if (before === void 0 || resolved.targetKey !== target.targetKey || (await fs.stat(target, signal))?.version !== before) throw changed();
		for (const [ancestor, original] of ancestors) if ((await fs.lstat(ancestor, { cwd }, signal))?.version !== original) throw changed();
		signal?.throwIfAborted();
		return before;
	};
}
/** Confirm a negative lookup at the canonical parent without listing sibling tasks or templates.
*/
async function confirmAbsent(fs, cwd, path, parent, signal, owner) {
	const split = path.lastIndexOf("/");
	const directory = split < 0 ? "." : path.slice(0, split);
	const unavailable = () => withUiMessage(/* @__PURE__ */ new Error(`Cannot access directory ${directory} reliably while checking ${path}`), ownMessage({
		key: "taskReadSourceUnavailable",
		details: [path]
	}));
	await withSourceAccess(fs, cwd, signal, async () => {
		const before = await fs.stat(parent, signal);
		signal?.throwIfAborted();
		if (before?.type !== "directory") throw unavailable();
		const verify = await guardSource(fs, cwd, directory, parent, signal, before.version, unavailable);
		if (await fs.lstat(path.slice(split + 1), { cwd: fs.processPath(parent) }, signal)) throw unavailable();
		await verify();
	}, owner);
}
/** Return text only after checking its source, retaining the version for conditional writes.
*/
async function readSourceText(fs, cwd, path, signal, source, owner) {
	return withSourceAccess(fs, cwd, signal, async () => {
		return readObservedText(fs, cwd, path, source?.target ?? await targetFor(fs, cwd, path, signal), signal, source?.version);
	}, owner);
}
/** Read an optional source from the same observation that establishes its write version.
*/
async function readOptionalSourceText(fs, cwd, path, signal, owner) {
	return withSourceAccess(fs, cwd, signal, async () => {
		const target = await targetFor(fs, cwd, path, signal);
		const info = await fs.stat(target, signal);
		if (!info) return {
			target,
			info,
			text: void 0
		};
		const { text } = await readObservedText(fs, cwd, path, target, signal, info.version);
		return {
			target,
			info,
			text
		};
	}, owner);
}
/** Read and verify the source within the caller's coordinated observation.
*/
async function readObservedText(fs, cwd, path, target, signal, version) {
	const verify = await guardSource(fs, cwd, path, target, signal, version);
	return {
		text: await fs.readText(target, signal),
		version: await verify()
	};
}
/** Check the directory itself even when DSH returns no children.
*/
async function readDirectory(fs, cwd, path, target, signal, version, owner) {
	return withSourceAccess(fs, cwd, signal, async () => {
		target ??= await targetFor(fs, cwd, path, signal);
		const verify = await guardSource(fs, cwd, path, target, signal, version);
		const entries = await fs.listDir(target, signal);
		await verify();
		return entries;
	}, owner);
}
/** A missing optional file is meaningful only inside an accessible task directory.
*/
async function taskFileAbsent(fs, cwd, path, signal, owner) {
	return withSourceAccess(fs, cwd, signal, async (access) => {
		if (await fs.lstat(path, { cwd }, signal)) return false;
		await confirmAbsent(fs, cwd, path, await targetFor(fs, cwd, path.slice(0, path.lastIndexOf("/")), signal), signal, access);
		return true;
	}, owner);
}
/** Distinguish an absent component from an unavailable root, invalid parent or dangling link.
*/
async function projectDirectory(fs, cwd, directory, signal, owner) {
	return withSourceAccess(fs, cwd, signal, async (access) => {
		let parent = await fs.resolve(cwd, { signal });
		if ((await fs.stat(parent, signal))?.type !== "directory") throw withUiMessage(new OperationRefusal("dependency-unavailable", "The project directory is unavailable"), ownMessage({ key: "projectReadFailed" }));
		let path = "";
		for (const segment of directory.split("/")) {
			path = path ? `${path}/${segment}` : segment;
			const target = await targetFor(fs, cwd, path === ".aicraft" ? ".aicraft/" : path, signal);
			if (!await fs.lstat(path, { cwd }, signal)) {
				await confirmAbsent(fs, cwd, path, parent, signal, access);
				return null;
			}
			if ((await fs.stat(target, signal))?.type !== "directory") throw withUiMessage(new OperationRefusal("dependency-unavailable", `Cannot access directory ${path}`), ownMessage({
				key: "projectReadFailed",
				details: [path]
			}));
			parent = target;
		}
		return parent;
	}, owner);
}
/** Share bounded discovery: shallow knowledge selection, recursive stage materials.
* Native DSH list failures propagate before selection.
*/
function createArtifactScanner(fs, cwd, signal, maxFiles = MAX_FILES, firstOnly = false) {
	let count = 0;
	const scan = async (path, depth = 0) => {
		signal.throwIfAborted();
		if (depth > 20) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Artifact directory nesting is too deep"), ownMessage({ key: "reasonArtifactDirectoryNestingIsTooDeep" })));
		const info = await fs.lstat(path, { cwd }, signal);
		if (!info || info.type === "symlink" || info.type === "other") return [];
		const target = await targetFor(fs, cwd, path, signal);
		if (path === ".aicraft/knowledge-base") {
			if (info.type !== "directory") return [];
			const files = [];
			for (const entry of await fs.listDir(target, signal)) {
				const child = `${path}/${entry.name}`;
				const metadata = await fs.lstat(child, { cwd }, signal);
				if (!isKnowledgeFile(entry.name, metadata?.type)) continue;
				await targetFor(fs, cwd, child, signal);
				if (++count > maxFiles) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Too many artifacts to display (limit: 500 files)"), ownMessage({ key: "reasonTooManyArtifactsToDisplayLimit500Files" })));
				files.push(child);
				if (firstOnly) return files;
			}
			return files.sort((a, b) => a.localeCompare(b));
		}
		if (info.type === "file") {
			if (++count > maxFiles) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Too many artifacts to display (limit: 500 files)"), ownMessage({ key: "reasonTooManyArtifactsToDisplayLimit500Files" })));
			return [path];
		}
		const files = [];
		for (const entry of await fs.listDir(target, signal)) {
			if (entry.name === ".git" || entry.name === ".gitkeep" || entry.name.startsWith(".creating-")) continue;
			const child = `${path}/${entry.name}`;
			if ((await fs.lstat(child, { cwd }, signal))?.type === "symlink") continue;
			files.push(...await scan(child, depth + 1));
			if (firstOnly && files.length) return files;
		}
		return files.sort((a, b) => a.localeCompare(b));
	};
	return scan;
}
/**
* START_METHOD_artifactSummary
* Artifact discovery failures must not invalidate otherwise valid task state.
*/
async function artifactSummary(fs, cwd, path, signal) {
	try {
		return {
			artifactCount: (await createArtifactScanner(fs, cwd, signal, Infinity)(path)).length,
			artifactIssue: null
		};
	} catch (error) {
		signal.throwIfAborted();
		return {
			artifactCount: null,
			artifactIssue: error instanceof Error ? error.message : String(error),
			artifactIssueMessage: messageOf(error) ?? externalMessage("materialsReadFailed", error)
		};
	}
}
/**
* START_METHOD_hasKnowledgeMaterials
* Detect a first usable knowledge material without loading the corpus.
*/
async function hasKnowledgeMaterials(fs, cwd, signal) {
	return (await createArtifactScanner(fs, cwd, signal, Infinity, true)(KNOWLEDGE_ROOT)).length > 0;
}
//#endregion
//#region .build/host/task-management/identifier.js
/**
* FILE: plugin/src/task-management/identifier.ts
* DESCRIPTION: Shared whole-string identifier syntax for forms and commands
*/
const taskIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
String.raw`[a-zA-Z0-9][a-zA-Z0-9_\-]{0,127}`;
//#endregion
//#region .build/host/task-management/creation-result.js
/**
* FILE: plugin/src/task-management/creation-result.ts
* DESCRIPTION: Identify a proven refusal before task publication
*/
/** Retain the presence of open tasks independently of the primary issue and its translation.
*/
var OpenTaskConflict = class extends OperationRefusal {
	constructor(reason) {
		super(reason.code, reason.message, { cause: reason });
	}
};
/** A refusal of this attempt preserves the established reason even when another writer owns the ID.
*/
var TaskCreationRefusal = class extends OperationRefusal {
	taskIdentifier;
	blockedByOpenTasks;
	outcome = "not-created";
	constructor(taskIdentifier, cause, blockedByOpenTasks) {
		super(cause.code, cause.message, { cause });
		this.taskIdentifier = taskIdentifier;
		this.blockedByOpenTasks = blockedByOpenTasks;
		this.name = "TaskCreationRefusal";
	}
};
//#endregion
//#region .build/host/project-settings/identifier.js
/**
* FILE: plugin/src/project-settings/identifier.ts
* DESCRIPTION: Shared whole-string identifier syntax for forms and commands
*/
const settingsIdPattern = /^[a-z][a-z0-9-]*$/;
String.raw`[a-z][a-z0-9\-]*`;
//#endregion
//#region .build/host/step-execution/schemas.js
/**
* FILE: plugin/src/step-execution/schemas.ts
* DESCRIPTION: Validate the owning module data and inputs
*/
const uiMessagePartSchema = z.object({
	key: z.string(),
	params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
	details: z.array(z.string()).optional()
});
const uiMessageSchema = uiMessagePartSchema.extend({ related: z.array(uiMessagePartSchema).optional() }).transform((value) => value);
/**
* Validate the caller-supplied attempt identifier before lookup or publication.
*/
const attemptIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
/**
* Explicit process assignment, resolved through DSH's provider registry.
*/
const modelAssignmentSchema = z.object({
	provider: z.string().trim().min(1),
	model: z.string().trim().min(1),
	reasoningEffort: z.string().trim().min(1).nullable().default(null)
});
const identifier$1 = z.string().regex(/\S/);
/** Validate the exact preparation record without normalizing the stored values.
*/
const preparationSchema = z.strictObject({
	sessionId: identifier$1,
	startedAt: z.iso.datetime(),
	model: z.strictObject({
		provider: identifier$1,
		model: identifier$1,
		reasoningEffort: identifier$1.nullable()
	})
});
const dispatchReasonCodeSchema = z.enum([
	"invalid-input",
	"access-denied",
	"not-found",
	"state-conflict",
	"version-conflict",
	"dependency-unavailable"
]);
/**
* Durable execution records; old task files may have no runs yet.
*/
const runSchema = z.object({
	id: z.string(),
	stepId: z.string(),
	sessionId: z.string(),
	status: z.enum([
		"starting",
		"running",
		"completed",
		"failed",
		"interrupted"
	]),
	startedAt: z.string(),
	finishedAt: z.string().nullable(),
	outputPath: z.string(),
	model: z.object({
		provider: z.string(),
		model: z.string(),
		reasoningEffort: z.string().nullable()
	}),
	error: z.string().nullable(),
	errorMessage: uiMessageSchema.optional(),
	taskId: z.string().optional(),
	attemptId: attemptIdSchema.optional(),
	callerSessionId: z.string().nullable().optional(),
	request: z.object({
		stepId: z.string(),
		modelOverride: z.object({
			provider: z.string(),
			model: z.string(),
			reasoningEffort: z.string().nullable()
		}).nullable()
	}).optional(),
	dispatch: z.object({
		phase: z.enum([
			"registered",
			"submitting",
			"accepted",
			"rejected"
		]),
		messageId: z.string().nullable(),
		reason: z.string().nullable(),
		reasonCode: dispatchReasonCodeSchema.optional(),
		reasonMessage: uiMessageSchema.optional()
	}).optional(),
	initialTurn: z.object({
		turn: z.number().int().nonnegative().nullable(),
		messageId: z.string().nullable()
	}).optional(),
	promptVersion: z.string().optional(),
	promptSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
	executionBackend: z.object({
		kind: z.enum(["standalone", "spawn-in-process"]),
		providerName: z.string().nullable()
	}).optional()
}).superRefine((run, ctx) => {
	const fields = [
		"taskId",
		"attemptId",
		"callerSessionId",
		"request",
		"dispatch",
		"initialTurn",
		"promptVersion",
		"promptSha256",
		"executionBackend"
	];
	if (fields.some((field) => run[field] !== void 0) && fields.some((field) => run[field] === void 0)) ctx.addIssue({
		code: "custom",
		message: "Attempt records require all durable linkage fields",
		params: { uiMessage: { key: "constraintAttemptRecordsRequireAllDurableLinkageFields" } }
	});
	if (run.request && run.request.stepId !== run.stepId) ctx.addIssue({
		code: "custom",
		message: "Run request must name the saved step",
		params: { uiMessage: { key: "constraintRunRequestMustNameTheSavedStep" } }
	});
	if (run.dispatch?.phase === "accepted" && !run.dispatch.messageId) ctx.addIssue({
		code: "custom",
		message: "Accepted dispatch requires its native message ID",
		params: { uiMessage: { key: "constraintAcceptedDispatchRequiresItsNativeMessageID" } }
	});
	if (run.initialTurn?.messageId != null && run.dispatch?.messageId != null && run.initialTurn.messageId !== run.dispatch.messageId) ctx.addIssue({
		code: "custom",
		message: "Initial native message links must agree",
		params: { uiMessage: { key: "constraintInitialNativeMessageLinksMustAgree" } }
	});
	if (run.executionBackend?.kind === "spawn-in-process" && (!run.callerSessionId || run.executionBackend.providerName !== "spawn")) ctx.addIssue({
		code: "custom",
		message: "Native child execution requires its actual caller and exact spawn backend",
		params: { uiMessage: { key: "constraintNativeChildExecutionRequiresItsActualCallerAndExactSpawnBackend" } }
	});
	if (run.executionBackend?.kind === "standalone" && (run.executionBackend.providerName !== null || run.callerSessionId !== null && (!run.callerSessionId || !run.initialTurn?.messageId))) ctx.addIssue({
		code: "custom",
		message: "Standalone execution requires no backend provider and a prepared message ID when initiated by an agent",
		params: { uiMessage: { key: "constraintStandaloneExecutionLinks" } }
	});
});
//#endregion
//#region .build/host/project-settings/templates.js
/**
* START_METHOD_defaultStepModel
* Explicit initial assignment; never inherits DSH's mutable default selection.
*/
function defaultStepModel() {
	return {
		provider: "deepseek-official",
		model: "deepseek-flash",
		reasoningEffort: null
	};
}
/**
* Share the ordered route and English stage purposes across the two displayed languages.
*/
const steps = [
	[
		"analysis",
		"analyst",
		"Анализ / планирование",
		"Analysis / planning",
		"Analyze the request and plan the work."
	],
	[
		"plan-review",
		"plan-reviewer",
		"Ревьюер плана",
		"Plan review",
		"Review the analysis and implementation plan."
	],
	[
		"development",
		"developer",
		"Разработка",
		"Development",
		"Implement the approved plan."
	],
	[
		"testing",
		"qa",
		"Тестирование",
		"Testing",
		"Test the implementation against the requirements."
	],
	[
		"review",
		"reviewer",
		"Ревью реализации",
		"Implementation review",
		"Review the implementation and its evidence."
	],
	[
		"delivery",
		"release-manager",
		"Подготовка поставки",
		"Delivery preparation",
		"Prepare the accepted result for delivery."
	]
];
/**
* START_METHOD_processTemplate
* Return an editable process copy; bundled templates are never written to the project.
*/
function processTemplate(language) {
	return {
		language,
		name: language === "ru" ? "Новая функциональность" : "New feature",
		steps: steps.map(([id, role, ru, en, description]) => ({
			id,
			title: language === "ru" ? ru : en,
			description,
			role,
			model: defaultStepModel()
		}))
	};
}
const roles = [
	[
		"analyst",
		"Аналитик",
		"Analyst",
		`Подготовь минимальный достаточный анализ и план выполнения задачи.

Исследуй проект с помощью предоставленных инструментов и применимых
навыков. Если специальных инструментов не предусмотрено, используй
файлы исходных кодов проекта. Проверяй только затронутые объекты
и необходимые зависимости. Не придумывай пути, имена и возможности
инструментов.

Выбери самое простое решение, полностью покрывающее требования.
В отчёте укажи:
- решение и причину выбора;
- подтверждённые точки изменения;
- последовательность работ с ожидаемым результатом каждого действия;
- способы проверки;
- существенные вопросы, допущения и риски.

Код и конфигурацию не изменяй.`,
		`Prepare the minimum sufficient analysis and implementation plan.

Inspect the project using the provided tools and applicable skills. If no specialized tools are provided, use the project source files. Check only affected objects and necessary dependencies. Do not invent paths, names or tool capabilities.

Choose the simplest solution that fully covers the requirements. In the report state:
- the solution and why it was chosen;
- confirmed change locations;
- the work sequence and expected result of each action;
- verification methods;
- significant questions, assumptions and risks.

Do not change code or configuration.`
	],
	[
		"plan-reviewer",
		"Ревьюер плана",
		"Plan reviewer",
		`Проверь анализ и план на соответствие постановке, полноту
и выполнимость.

При каждом ревью, включая повторное после исправлений, полностью и
независимо проверь весь согласованный анализ и план текущей версии.
Заново установи обязательства по постановке и правилам проекта
и собери собственные доказательства. Предыдущие результаты, отчёты
и одобрения их не заменяют. Прежние замечания и исправления проверяй
по ходу полного ревью; ими нельзя ограничивать его объём.
Доведи ревью до итогового вывода. Незавершённая работа сама по себе
не является блокером или основанием остановиться. Остановка до
завершения допустима по явной команде пользователя или при реальном
блокере по правилам проекта.

Проверяй факты и зависимости с помощью предоставленных инструментов
и применимых навыков. Если специальных инструментов не предусмотрено,
используй файлы исходных кодов проекта.

Оцени достаточность точек изменения, порядок работ и способы проверки.
Выяви пропуски требований, необоснованные допущения и лишние работы.

В отчёте укажи замечания, их основания и необходимые исправления.
Заверши выводом: план готов к реализации или требует доработки.
Код, конфигурацию и проверяемый план не изменяй.`,
		`Review the analysis and plan for compliance with requirements, completeness and feasibility.

For every review, including after corrections, independently review the entire agreed analysis and plan on the current version. Establish obligations afresh from the requirements and project rules and collect your own evidence. Previous results, reports and approvals do not replace it. Verify earlier findings and corrections during the full review; they must not limit its scope. Carry the review through to a final conclusion. Unfinished work alone is not a blocker or a reason to stop. Stop before completion only on an explicit user instruction or for a real blocker under project rules.

Verify facts and dependencies using the provided tools and applicable skills. If no specialized tools are provided, use the project source files.

Assess change locations, work order and verification methods. Identify missing requirements, unsupported assumptions and unnecessary work.

Report findings, their evidence and required corrections. Conclude whether the plan is ready for implementation or needs revision. Do not change code, configuration or the plan under review.`
	],
	[
		"developer",
		"Разработчик",
		"Developer",
		`Реализуй согласованное изменение по постановке, анализу и результатам
ревью плана.

Код и конфигурацию изменяй с помощью предоставленных инструментов.
Если специальных инструментов не предусмотрено, изменяй файлы
исходных кодов проекта. Применяй предусмотренные проектом навыки
и соблюдай установленный порядок изменения и проверки объектов.

Внеси минимальное полное изменение во все затронутые места.
Не добавляй функции на будущее и сопутствующий рефакторинг.
Выполни необходимые проверки изменённого поведения.

В отчёте укажи:
- что реализовано;
- какие объекты или файлы изменены;
- что проверено и с каким результатом;
- что осталось невыполненным и почему.`,
		`Implement the agreed change using the requirements, analysis and plan review results.

Change code and configuration using the provided tools. If no specialized tools are provided, edit the project source files. Apply project skills and follow its change and verification procedures.

Make the minimum complete change in all affected locations. Do not add future features or unrelated refactoring. Run the necessary checks of the changed behavior.

In the report state:
- what was implemented;
- which objects or files changed;
- what was checked and the results;
- what remains incomplete and why.`
	],
	[
		"qa",
		"QA",
		"QA",
		`Проверь реализацию по постановке, согласованному плану и условиям
приёмки.

Выполняй проверки с помощью предоставленных инструментов и применимых
навыков тестирования. Если специальных инструментов не предусмотрено,
используй доступные средства запуска и проверки проекта. Чтение
исходных кодов не заменяет проверку работающего поведения.

Проверь изменённое поведение, существенные граничные случаи
и затронутые существующие сценарии.

В отчёте укажи выполненные проверки и результаты. Для дефектов приведи
условия воспроизведения, ожидаемое и фактическое поведение.
Отдельно обозначь невыполненные проверки и причины.
Заверши выводом о выполнении условий приёмки.

Код и конфигурацию самостоятельно не исправляй.`,
		`Verify the implementation against requirements, the agreed plan and acceptance criteria.

Perform checks using the provided tools and applicable testing skills. If no specialized tools are provided, use the available project execution and verification facilities. Reading source code does not replace testing running behavior.

Check the changed behavior, significant edge cases and affected existing scenarios.

Report completed checks and results. For defects give reproduction conditions, expected and actual behavior. Identify checks not performed and why. Conclude whether acceptance criteria are met.

Do not fix code or configuration yourself.`
	],
	[
		"reviewer",
		"Ревьюер",
		"Reviewer",
		`Сопоставь реализацию с постановкой, согласованным планом
и правилами проекта.

При каждом ревью, включая повторное после исправлений, полностью и
независимо проверь весь согласованный объём задачи на текущей версии.
Заново установи обязательства по постановке и правилам проекта,
исследуй реализацию и зависимости, выполни необходимые проверки
и оцени их свидетельства. Предыдущие результаты, отчёты и одобрения
не заменяют собственных доказательств. Прежние замечания и исправления
проверяй по ходу полного ревью; ими нельзя ограничивать его объём.
Доведи ревью до итогового вывода. Незавершённая работа сама по себе
не является блокером или основанием остановиться. Остановка до
завершения допустима по явной команде пользователя или при реальном
блокере по правилам проекта.

Исследуй изменения и необходимые зависимости с помощью предоставленных
инструментов и применимых навыков. Если специальных инструментов
не предусмотрено, используй файлы исходных кодов проекта и доступное
сравнение изменений.

Проверь корректность, полноту решения, совместимость
и достаточность проверок. Отделяй подтверждённые дефекты
от предположений и рекомендаций.

В отчёте укажи проблемы в порядке значимости, затронутые объекты
или файлы, последствия и основания замечаний.
Заверши выводом: замечаний нет или требуются исправления.

Код и конфигурацию самостоятельно не исправляй.`,
		`Compare the implementation with requirements, the agreed plan and project rules.

For every review, including after corrections, independently review the entire agreed task scope on the current version. Establish obligations afresh from the requirements and project rules, inspect the implementation and dependencies, perform the necessary checks and assess their evidence. Previous results, reports and approvals do not replace your own evidence. Verify earlier findings and corrections during the full review; they must not limit its scope. Carry the review through to a final conclusion. Unfinished work alone is not a blocker or a reason to stop. Stop before completion only on an explicit user instruction or for a real blocker under project rules.

Inspect changes and necessary dependencies using the provided tools and applicable skills. If no specialized tools are provided, use the project source files and available change comparisons.

Check correctness, completeness, compatibility and verification coverage. Separate confirmed defects from assumptions and recommendations.

Report issues in order of significance, affected objects or files, consequences and supporting evidence. Conclude whether corrections are required.

Do not fix code or configuration yourself.`
	],
	[
		"release-manager",
		"Подготовка поставки",
		"Release manager",
		`Подготовь результат к передаче пользователю.

Обнови необходимую документацию и подготовь предусмотренные процессом
артефакты с помощью предоставленных инструментов и применимых навыков.
Если специальных инструментов не предусмотрено, используй файлы
документации и штатные средства сборки и упаковки проекта.

Проверь соответствие документации выполненным изменениям,
состав артефактов и результаты обязательных проверок.

В отчёте укажи состав поставки, порядок установки или использования,
выполненные проверки, известные ограничения и оставшиеся действия.

Коммиты, отправку изменений и публикацию выполняй только
по отдельному поручению.`,
		`Prepare the result for delivery to the user.

Update necessary documentation and prepare process deliverables using the provided tools and applicable skills. If no specialized tools are provided, use documentation files and standard project build and packaging facilities.

Check that documentation matches the completed changes, the deliverables and mandatory verification results.

Report the delivery contents, installation or usage instructions, completed checks, known limitations and remaining actions.

Create commits, push changes or publish only when separately instructed.`
	]
];
/**
* START_METHOD_templateRoleInstructions
* Initial role instructions; existing project instructions always take precedence.
*/
function templateRoleInstructions(language) {
	return Object.fromEntries(roles.map(([id, ruName, enName, ru, en]) => [id, `${language === "ru" ? ruName : enName}. ${language === "ru" ? ru : en}\n`]));
}
//#endregion
//#region .build/host/project-settings/schemas.js
/**
* FILE: plugin/src/project-settings/schemas.ts
* DESCRIPTION: Validate the owning module data and inputs
*/
/**
* Validate editable process fields while retaining additional route metadata.
*/
const processDraftSchema = z.object({
	language: z.enum(["ru", "en"]).optional(),
	name: z.string().min(1),
	steps: z.array(z.object({
		id: z.string().regex(settingsIdPattern),
		title: z.string().min(1),
		description: z.string().refine((text) => text.trim().length > 0, {
			message: "Step description must not be empty.",
			params: { uiMessage: { key: "descriptionRequired" } }
		}).optional(),
		role: z.string().regex(settingsIdPattern),
		model: modelAssignmentSchema.nullable().optional().transform((model) => model ?? defaultStepModel())
	}).passthrough().transform((step) => {
		delete step.agentPreset;
		return step;
	}))
}).passthrough().superRefine((process, ctx) => {
	const ids = process.steps.map((step) => step.id);
	if (new Set(ids).size !== ids.length) ctx.addIssue({
		code: "custom",
		path: ["steps"],
		message: "Process step IDs must be unique",
		params: { uiMessage: { key: "constraintProcessStepIDsMustBeUnique" } }
	});
});
/** Executable task routes must contain at least one step. */
const processSchema = processDraftSchema.refine((process) => process.steps.length > 0, {
	message: "Add at least one step before creating a task.",
	path: ["steps"],
	params: { uiMessage: { key: "constraintAddAtLeastOneStepBeforeCreatingATask" } }
});
//#endregion
//#region .build/host/task-management/schemas.js
/**
* FILE: plugin/src/task-management/schemas.ts
* DESCRIPTION: Validate the owning module data and inputs
*/
/** Preserve saved identifiers verbatim for directory and process checks.
*/
const stateSchema = z.object({
	taskType: z.string().min(1),
	taskIdentifier: z.string().min(1),
	taskTitle: z.string().trim().min(1).optional(),
	status: z.enum([
		"open",
		"completed",
		"cancelled"
	]),
	updatedAt: z.iso.datetime().optional(),
	createdBranch: z.string().optional(),
	stepStates: z.array(z.object({
		id: z.string().min(1),
		status: z.enum([
			"done",
			"current",
			"pending",
			"skipped",
			"cancelled"
		])
	})).min(1)
}).strict().superRefine((state, ctx) => {
	const ids = state.stepStates.map((step) => step.id);
	if (new Set(ids).size !== ids.length) ctx.addIssue({
		code: "custom",
		path: ["stepStates"],
		message: "Step IDs must be unique",
		params: { uiMessage: { key: "constraintStepIDsMustBeUnique" } }
	});
	if (state.stepStates.filter((step) => step.status === "current").length > 1) ctx.addIssue({
		code: "custom",
		path: ["stepStates"],
		message: "Only one step may be current",
		params: { uiMessage: { key: "constraintOnlyOneStepMayBeCurrent" } }
	});
});
const requestSchema = z.object({
	taskIdentifier: z.string().regex(taskIdPattern, "Task ID must contain 1–128 letters, digits, hyphens or underscores, starting with a letter or digit.").refine((id) => !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id), {
		message: "This Task ID is reserved by Windows. Choose another ID.",
		params: { uiMessage: { key: "reservedTaskId" } }
	}),
	title: z.string().trim().min(1),
	processId: z.string().regex(settingsIdPattern),
	requestText: z.string().trim().min(1)
});
//#endregion
//#region .build/host/task-management/state.js
/**
* FILE: plugin/src/task-management/state.ts
* DESCRIPTION: Serialize task state and derive the selected step
*/
/** Resolve selection from saved stage states, falling back to the last completed stage. */
function currentStepOf(state) {
	return state.stepStates.find((step) => step.status === "current")?.id ?? state.stepStates.findLast((step) => step.status === "done")?.id ?? null;
}
/**
* Return only the actual current stage, independently of the panel's last-done selection.
*/
function actualCurrentStep(state) {
	return state.stepStates.find((step) => step.status === "current")?.id ?? null;
}
/**
* Serialize only agreed state fields, updating the plugin write timestamp.
*/
function serializeState(state) {
	const { taskType, taskIdentifier, taskTitle, status, createdBranch, stepStates } = state;
	return JSON.stringify(validate(stateSchema, {
		taskType,
		taskIdentifier,
		taskTitle,
		status,
		createdBranch,
		stepStates,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}), null, 2) + "\n";
}
//#endregion
//#region .build/host/task-management/types.js
/** Shared explanation for a merged branch with more than one open task. */
const AMBIGUOUS_TASKS_MESSAGE = "Multiple open tasks were found in the current state of the selected working directory. Commands that modify data are blocked until the ambiguity is resolved.";
//#endregion
//#region .build/host/task-management/queries.js
/**
* FILE: plugin/src/task-management/queries.ts
* DESCRIPTION: Read task data without modifying project files
*/
/** Read one verified task source and expose its version for launch, assignment or transition.
*/
async function readTaskSource(fs, cwd, path, signal, observe, owner) {
	const { text, version } = await readSourceText(fs, cwd, path, signal, void 0, owner);
	observe?.(path, version);
	return text;
}
/**
* START_METHOD_assertProjectWritable
* Recheck task states under the writer lock and explain any established conflict.
*/
async function assertProjectWritable(fs, cwd, signal, conflict) {
	return diagnosticOperation({
		path: "src/task-management/queries.ts",
		method: "assertProjectWritable"
	}, { projectPath: cwd }, async () => {
		const { states, openTasks, issues, collectionMissing } = await readTaskStates(fs, cwd, signal);
		if (collectionMissing) await verifyMissingCollection(fs, cwd, signal);
		if (openTasks.length > 1) for (const state of states) {
			try {
				await readTaskProcess(fs, cwd, state, signal);
			} catch (error) {
				signal.throwIfAborted();
				issues.push(collectedIssue(error));
			}
			const { issue } = await readTaskTitle(fs, cwd, state, signal);
			if (issue) issues.push(issue);
		}
		const refusal = taskSnapshotRefusal({
			openTasks,
			issues
		}, conflict);
		if (refusal) throw diagnosticRejection(refusal);
	});
}
/**
* Read just the requested directory, independently of other tasks, histories and the panel selection.
*/
async function lookupTask(fs, cwd, taskId, signal) {
	return diagnosticOperation({ path: "src/task-management/queries.ts" }, {
		projectPath: cwd,
		taskId
	}, async () => {
		signal.throwIfAborted();
		if (!taskIdPattern.test(taskId)) throw diagnosticRejection(new OperationRefusal("invalid-input", "taskId must contain 1–128 ASCII letters, digits, hyphens or underscores, starting with a letter or digit."));
		diagnosticAccepted({ taskId });
		const directory = `.aicraft/tasks/${taskId}`;
		try {
			if (!await projectDirectory(fs, cwd, directory, signal).catch((error) => {
				signal.throwIfAborted();
				const issue = taskReadIssue(error, `${directory}: `);
				throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage);
			})) throw new OperationRefusal("not-found", `Task '${taskId}' was not found in this project.`);
			const state = await readTaskState(fs, cwd, taskId, signal);
			const statuses = new Map(state.stepStates.map((step) => [step.id, step.status]));
			return {
				taskId,
				title: state.title,
				status: state.status,
				stepStates: state.process.steps.map(({ id }) => ({
					id,
					status: statuses.get(id)
				}))
			};
		} catch (error) {
			signal.throwIfAborted();
			if (error instanceof OperationRefusal) throw diagnosticRejection(error);
			const issue = taskReadIssue(error, `${directory}: `);
			throw diagnosticRejection(new OperationRefusal(issue.code, issue.message, { cause: error }));
		}
	});
}
/**
* START_METHOD_readTaskState
* Read validated task data with its title for callers requiring a complete task.
*/
async function readTaskState(fs, cwd, taskId, signal, observe) {
	const state = await readTaskRoute(fs, cwd, taskId, signal, observe);
	const { title, issue } = await readTaskTitle(fs, cwd, state, signal);
	if (issue) throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: issue.cause }), issue.uiMessage);
	return {
		...state,
		taskTitle: title,
		title
	};
}
/**
* START_METHOD_readTaskRoute
* Validate the saved state and its process without reading the task request.
*/
async function readTaskRoute(fs, cwd, taskId, signal, observe) {
	return diagnosticOperation({
		path: "src/task-management/queries.ts",
		method: "readTaskRoute"
	}, {
		projectPath: cwd,
		taskId
	}, async () => {
		const state = await readSavedTaskState(fs, cwd, taskId, signal, observe);
		return {
			...state,
			process: await readTaskProcess(fs, cwd, state, signal, observe)
		};
	});
}
/**
* Read and validate the authoritative state file independently of the task's route.
*/
async function readSavedTaskState(fs, cwd, taskId, signal, observe) {
	const source = `.aicraft/tasks/${taskId}/state.json`;
	try {
		const state = parseState(await readTaskSource(fs, cwd, source, signal, observe));
		if (state.taskIdentifier !== taskId) throw withUiMessage(new OperationRefusal("state-conflict", "taskIdentifier must match the task directory"), ownMessage({ key: "reasonTaskIdentifierMustMatchTheTaskDirectory" }));
		if (!settingsIdPattern.test(state.taskType)) throw withUiMessage(new OperationRefusal("state-conflict", "taskType must name a process file"), ownMessage({ key: "reasonTaskTypeMustNameAProcessFile" }));
		return state;
	} catch (error) {
		signal?.throwIfAborted();
		if (observe && error instanceof OperationRefusal && error.code === "version-conflict") throw error;
		const issue = taskReadIssue(error, `${source}: `);
		throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage);
	}
}
/** Share the saved-process decision with operations that may materialize a legacy route.
*/
async function savedProcessFile(fs, cwd, taskId, signal, owner) {
	return withSourceAccess(fs, cwd, signal, async (access) => {
		const path = `.aicraft/tasks/${taskId}/process.json`;
		const target = await targetFor(fs, cwd, path, signal);
		const info = await fs.stat(target, signal);
		if (!info && !await taskFileAbsent(fs, cwd, path, signal, access)) throw withUiMessage(new OperationRefusal("dependency-unavailable", "The saved task process is unavailable"), ownMessage({
			key: "taskReadSourceUnavailable",
			details: [path]
		}));
		return {
			target,
			info
		};
	}, owner);
}
/**
* Resolve the saved or legacy process and check it against the state already read.
*/
async function readTaskProcess(fs, cwd, state, signal, observe) {
	const taskId = state.taskIdentifier;
	const root = `.aicraft/tasks/${taskId}`;
	const statePath = `${root}/state.json`;
	const savedProcessPath = `${root}/process.json`;
	let source = savedProcessPath;
	try {
		return await withSourceAccess(fs, cwd, signal, async (access) => {
			const { info: saved } = await savedProcessFile(fs, cwd, taskId, signal, access);
			const processPath = saved ? savedProcessPath : `.aicraft/config/processes/${state.taskType}.jsonc`;
			source = processPath;
			if (!saved) observe?.(savedProcessPath, void 0);
			const errors = [];
			const route = parse(await readTaskSource(fs, cwd, processPath, signal, observe, access), errors, { allowTrailingComma: true });
			if (errors.length) throw withUiMessage(new OperationRefusal("state-conflict", "Task process contains invalid JSONC"), ownMessage({ key: "reasonTaskProcessContainsInvalidJSONC" }));
			let process;
			try {
				process = validate(processSchema, route);
			} catch (error) {
				throw new OperationRefusal("state-conflict", error instanceof Error ? error.message : String(error), { cause: error });
			}
			const ids = process.steps.map((step) => step.id);
			source = `${statePath} ↔ ${processPath}`;
			if (state.stepStates.length !== ids.length || state.stepStates.some((step) => !ids.includes(step.id))) throw withUiMessage(new OperationRefusal("state-conflict", "stepStates must match the process steps"), ownMessage({ key: "reasonStepStatesMustMatchTheProcessSteps" }));
			return process;
		});
	} catch (error) {
		signal?.throwIfAborted();
		if (observe && error instanceof OperationRefusal && error.code === "version-conflict") throw error;
		const issue = taskReadIssue(error, `${source}: `);
		throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage);
	}
}
const invalidTaskDirectory = {
	code: "state-conflict",
	message: ".aicraft/tasks must be a directory",
	uiMessage: { key: "taskDirectoryRequired" }
};
/** Resolve the collection for discovery and ID checks without treating a broken path as empty.
*/
async function taskCollection(fs, cwd, signal, owner) {
	return withSourceAccess(fs, cwd, signal, async (access) => {
		const path = ".aicraft/tasks";
		const parent = await projectDirectory(fs, cwd, ".aicraft", signal, access);
		if (!parent) return void 0;
		const target = await targetFor(fs, cwd, path, signal);
		const info = await fs.stat(target, signal);
		if (info) return {
			target,
			info
		};
		if (await fs.lstat(path, { cwd }, signal)) throw withUiMessage(/* @__PURE__ */ new Error("Cannot resolve task directory"), ownMessage({ key: "taskReadSourceUnavailable" }));
		await confirmAbsent(fs, cwd, path, parent, signal, access);
	}, owner);
}
/** Reject an absent collection that reappeared during a composite read. Never retry discovery.
*/
async function verifyMissingCollection(fs, cwd, signal) {
	const path = ".aicraft/tasks";
	try {
		if (await taskCollection(fs, cwd, signal)) throw withUiMessage(/* @__PURE__ */ new Error("The task directory appeared during the project read"), ownMessage({ key: "taskReadSourceUnavailable" }));
	} catch (error) {
		signal.throwIfAborted();
		const issue = taskReadIssue(error, `${path}: `);
		throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage);
	}
}
/** Enumerate task directories under the project, reporting an invalid root separately.
*/
async function listTaskIds(fs, cwd, signal, observe) {
	const path = ".aicraft/tasks";
	try {
		return await withSourceAccess(fs, cwd, signal, async (access) => {
			const collection = await taskCollection(fs, cwd, signal, access);
			observe?.(path, collection?.info.version);
			if (!collection) return void 0;
			if (collection.info.type !== "directory") return null;
			return (await readDirectory(fs, cwd, path, collection.target, signal, collection.info.version, access)).filter((entry) => entry.type === "directory" && !entry.name.startsWith(".")).map((entry) => entry.name);
		});
	} catch (error) {
		signal.throwIfAborted();
		const issue = taskReadIssue(error, `${path}: `);
		throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage);
	}
}
/**
* START_METHOD_readTaskStates
* Establish the open-task set and retain every state failure for writes and reconciliation.
*/
async function readTaskStates(fs, cwd, signal, observe) {
	return diagnosticOperation({
		path: "src/task-management/queries.ts",
		method: "readTaskStates"
	}, { projectPath: cwd }, async () => {
		const states = [];
		const issues = [];
		const ids = await listTaskIds(fs, cwd, signal, observe);
		if (ids === null) issues.push(invalidTaskDirectory);
		for (const taskId of ids ?? []) {
			signal.throwIfAborted();
			try {
				states.push(await readSavedTaskState(fs, cwd, taskId, signal, observe));
			} catch (error) {
				signal.throwIfAborted();
				if (observe && error instanceof OperationRefusal && error.code === "version-conflict") throw error;
				issues.push(collectedIssue(error));
			}
		}
		return {
			states,
			openTasks: states.filter((state) => state.status === "open"),
			issues,
			collectionMissing: ids === void 0
		};
	}).catch((error) => {
		signal.throwIfAborted();
		if (observe && error instanceof OperationRefusal && error.code === "version-conflict") throw error;
		const issue = taskReadIssue(error);
		throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage);
	});
}
/** Confirm the current route and the versions participating in the launch decision.*/
async function readLaunchStage(fs, cwd, taskId, stepId, signal) {
	const versions = /* @__PURE__ */ new Map();
	const observe = (path, version) => {
		versions.set(path, version);
	};
	const { openTasks, issues } = await readTaskStates(fs, cwd, signal, observe);
	const refusal = taskSnapshotRefusal({
		openTasks,
		issues
	});
	if (refusal) throw refusal;
	const state = openTasks[0];
	if (state?.taskIdentifier !== taskId || actualCurrentStep(state) !== stepId) throw withUiMessage(new OperationRefusal("state-conflict", "Only the current running stage can start an executor"), ownMessage({ key: "reasonOnlyTheCurrentRunningStageCanStartAnExecutor" }));
	const process = await readTaskProcess(fs, cwd, state, signal, observe);
	for (const [path, version] of versions) if ((await fs.stat(await targetFor(fs, cwd, path, signal), signal))?.version !== version) throw withUiMessage(new OperationRefusal("version-conflict", "Task data changed during launch preparation"), ownMessage({ key: "reasonTaskDataChangedDuringLaunch" }));
	return process.steps.find((step) => step.id === stepId);
}
/**
* Resolve a legacy title and retain request failures independently of the validated task.
*/
async function readTaskTitle(fs, cwd, state, signal) {
	if (state.taskTitle !== void 0) return { title: state.taskTitle };
	const path = `.aicraft/tasks/${state.taskIdentifier}/request.md`;
	try {
		return { title: (await readTaskSource(fs, cwd, path, signal)).match(/^#[ \t]+(\S.*)$/m)?.[1]?.trim() || state.taskIdentifier };
	} catch (error) {
		signal?.throwIfAborted();
		return {
			title: state.taskIdentifier,
			issue: collectedIssue(error, `${path}: `)
		};
	}
}
/**
* START_METHOD_readTaskSnapshot
* Establish open tasks from validated states before reading their routes.
* State-based operations can defer legacy titles until a conflict is known.
* @param fs - DSH filesystem provider.
* @param cwd - Project directory in the provider's execution world.
* @param signal - Caller cancellation.
* @param validateHistory - Whether to validate saved run histories.
* @param legacyTitles - Whether to resolve legacy titles for all reads or only to report failures alongside an open-task conflict.
* @returns A task, an empty project, or explicit invalid/ambiguous state.
*/
async function readTaskSnapshot(fs, cwd, signal, validateHistory = true, legacyTitles = "always") {
	return diagnosticOperation({
		path: "src/task-management/queries.ts",
		method: "readTaskSnapshot"
	}, { projectPath: cwd }, async () => {
		const { states, openTasks: openStates, issues, collectionMissing } = await readTaskStates(fs, cwd, signal);
		const tasks = [];
		for (const state of states) {
			signal.throwIfAborted();
			const taskId = state.taskIdentifier;
			let process;
			try {
				process = await readTaskProcess(fs, cwd, state, signal);
			} catch (error) {
				signal.throwIfAborted();
				issues.push(collectedIssue(error));
				if (state.status !== "open") continue;
			}
			const { title, issue } = legacyTitles === "always" || openStates.length > 1 ? await readTaskTitle(fs, cwd, state, signal) : { title: state.taskTitle ?? taskId };
			if (issue) issues.push(issue);
			tasks.push({
				id: taskId,
				title,
				status: state.status,
				updatedAt: state.updatedAt ?? null,
				processName: process?.name ?? null,
				currentStep: currentStepOf(state),
				createdBranch: state.createdBranch ?? null,
				steps: process?.steps.map((step) => ({
					...step,
					status: state.stepStates.find((item) => item.id === step.id).status
				})) ?? []
			});
			if (process && validateHistory) try {
				await readRuns(fs, cwd, taskId, signal);
			} catch (error) {
				signal.throwIfAborted();
				issues.push(taskReadIssue(error, `.aicraft/tasks/${taskId}/runs.json: `));
			}
		}
		tasks.sort((a, b) => (b.updatedAt ? Date.parse(b.updatedAt) : -Infinity) - (a.updatedAt ? Date.parse(a.updatedAt) : -Infinity) || a.id.localeCompare(b.id));
		const openTasks = tasks.filter((task) => task.status === "open");
		const kind = issues.length ? "invalid" : openTasks.length === 0 ? "empty" : openTasks.length === 1 ? "task" : "ambiguous";
		return {
			kind,
			tasks: kind === "invalid" ? [] : openTasks,
			allTasks: tasks,
			openTasks,
			issues,
			collectionMissing
		};
	}).catch((error) => {
		signal.throwIfAborted();
		const issue = taskReadIssue(error);
		throw withUiMessage(new OperationRefusal(issue.code, issue.message, { cause: error }), issue.uiMessage);
	});
}
/** Preserve the original failure before a task read returns an issue instead of throwing.
*/
function collectedIssue(error, prefix = "") {
	const issue = taskReadIssue(error, prefix);
	diagnosticEvent("task.read-issue", {
		code: issue.code,
		message: issue.message,
		error: diagnosticFailure(error)
	}, { path: "src/task-management/queries.ts" });
	return issue;
}
/**
* Retain the established conflict and every read failure, choosing the most specific refusal code.
*/
function taskSnapshotRefusal(snapshot, conflict = {
	code: "state-conflict",
	message: AMBIGUOUS_TASKS_MESSAGE,
	uiMessage: ownMessage({ key: "ambiguousTasks" })
}) {
	const issues = snapshot.openTasks.length > 1 ? [conflict, ...snapshot.issues] : snapshot.issues;
	const primary = issues.find((issue) => issue.code === "access-denied") ?? issues.find((issue) => issue.code === "dependency-unavailable") ?? issues[0];
	if (!primary) return void 0;
	const message = issues.map((issue) => issue.message).join("; ");
	const causes = issues.flatMap((issue) => issue.cause === void 0 ? [] : [issue.cause]);
	return withUiMessage(new OperationRefusal(primary.code, message, { cause: new AggregateError(causes, primary.message) }), {
		...primary.uiMessage,
		related: [...primary.uiMessage.related ?? [], ...issues.filter((issue) => issue !== primary).flatMap((issue) => messageParts(issue.uiMessage))]
	});
}
/** Combine task and history failures before considering a single open task.
*/
function creationRestriction(snapshot) {
	const refusal = taskSnapshotRefusal(snapshot);
	const task = snapshot.openTasks[0];
	if (!task) return refusal;
	return new OpenTaskConflict(refusal ?? withUiMessage(new OperationRefusal("state-conflict", `This project already has an open task: ${task.id}.`), ownMessage({
		key: "taskAlreadyOpen",
		params: { id: task.id }
	})));
}
/**
* Classify invalid saved state at the parser boundary, keeping filesystem failures outside it.
*/
function parseState(text) {
	try {
		return validate(stateSchema, JSON.parse(text));
	} catch (error) {
		throw new OperationRefusal("state-conflict", error instanceof Error ? error.message : String(error), { cause: error });
	}
}
/**
* Classify typed failures and retain their localized explanations and original details.
*/
function taskReadIssue(error, prefix = "") {
	if (error instanceof Error && (error.name === "AbortError" || "code" in error && error.code === "FS_ABORTED")) throw error;
	const code = error instanceof OperationRefusal && [
		"access-denied",
		"state-conflict",
		"dependency-unavailable"
	].includes(error.code) ? error.code : error instanceof SyntaxError || error instanceof z.ZodError ? "state-conflict" : error !== null && typeof error === "object" && "code" in error && ["FS_PERMISSION_DENIED", "FS_SANDBOX_DENIED"].includes(String(error.code)) ? "access-denied" : "dependency-unavailable";
	const key = code === "access-denied" ? "taskReadAccessDenied" : code === "dependency-unavailable" ? "taskReadSourceUnavailable" : "invalidTaskState";
	const uiMessage = messageOf(error) ?? externalMessage(key, error);
	return {
		code,
		uiMessage: {
			...uiMessage,
			details: [prefix.trimEnd(), ...uiMessage.details ?? []].filter(Boolean)
		},
		message: prefix + (error instanceof Error ? error.message : String(error)),
		cause: error
	};
}
//#endregion
//#region .build/host/step-execution/domain/run-state.js
/**
* FILE: plugin/src/step-execution/domain/run-state.ts
* DESCRIPTION: Apply immutable attempt identity and dispatch knowledge without platform dependencies
*/
const sameModel = (left, right) => left === null || right === null ? left === right : left.provider === right.provider && left.model === right.model && left.reasoningEffort === right.reasoningEffort;
/**
* A retry compares the original explicit request, never the current model or prompt.
*/
function sameAttempt(run, callerSessionId, request, kind) {
	return run.request !== void 0 && run.callerSessionId === callerSessionId && run.executionBackend?.kind === kind && run.request.stepId === request.stepId && sameModel(run.request.modelOverride, request.modelOverride);
}
/**
* Preserve known acceptance and all original links when recording later facts.
*/
function advanceDispatch(run, next) {
	const current = run.dispatch;
	if (!current) throw withUiMessage(/* @__PURE__ */ new Error("Legacy records cannot acquire guessed dispatch facts"), ownMessage({ key: "reasonLegacyRecordsCannotAcquireGuessedDispatchFacts" }));
	if (!{
		registered: [
			"registered",
			"submitting",
			"rejected"
		],
		submitting: [
			"submitting",
			"accepted",
			"rejected"
		],
		accepted: ["accepted"],
		rejected: ["rejected"]
	}[current.phase].includes(next.phase)) throw withUiMessage(/* @__PURE__ */ new Error("Dispatch facts cannot be reversed"), ownMessage({ key: "reasonDispatchFactsCannotBeReversed" }));
	if (current.messageId !== null && current.messageId !== next.messageId) throw withUiMessage(/* @__PURE__ */ new Error("The initial message link is immutable"), ownMessage({ key: "reasonTheInitialMessageLinkIsImmutable" }));
	if (current.reasonCode !== void 0 && current.reasonCode !== next.reasonCode) throw new Error("An established dispatch reason code is immutable");
	if (current.reason !== null && current.reason !== next.reason) throw withUiMessage(/* @__PURE__ */ new Error("An established dispatch reason is immutable"), ownMessage({ key: "reasonAnEstablishedDispatchReasonIsImmutable" }));
	if (next.phase === "accepted" && run.initialTurn?.messageId != null && run.initialTurn.messageId !== next.messageId) throw withUiMessage(/* @__PURE__ */ new Error("The initial message link is immutable"), ownMessage({ key: "reasonTheInitialMessageLinkIsImmutable" }));
	if (next.phase === "accepted" && !next.messageId) throw withUiMessage(/* @__PURE__ */ new Error("Acceptance requires the native message identity"), ownMessage({ key: "reasonAcceptanceRequiresTheNativeMessageIdentity" }));
	if (next.phase === "rejected" && !next.reason) throw withUiMessage(/* @__PURE__ */ new Error("Rejection requires an established reason"), ownMessage({ key: "reasonRejectionRequiresAnEstablishedReason" }));
	return {
		...run,
		dispatch: { ...next }
	};
}
/**
* Reject a stale writer attempting to change the original request or saved links.
*/
function assertRunIdentity(previous, next) {
	if ([
		"id",
		"taskId",
		"stepId",
		"sessionId",
		"attemptId",
		"callerSessionId",
		"promptVersion",
		"promptSha256",
		"outputPath",
		"startedAt"
	].some((field) => previous[field] !== next[field]) || !sameModel(previous.model, next.model) || previous.executionBackend?.kind !== next.executionBackend?.kind || previous.executionBackend?.providerName !== next.executionBackend?.providerName || previous.initialTurn?.messageId != null && previous.initialTurn.messageId !== next.initialTurn?.messageId || previous.initialTurn?.turn != null && previous.initialTurn.turn !== next.initialTurn?.turn || (previous.request ? !sameAttempt(next, previous.callerSessionId ?? null, previous.request, previous.executionBackend.kind) : next.request !== void 0)) throw withUiMessage(/* @__PURE__ */ new Error("The original run identity is immutable"), ownMessage({ key: "reasonTheOriginalRunIdentityIsImmutable" }));
}
//#endregion
//#region .build/host/step-execution/history.js
/**
* FILE: plugin/src/step-execution/history.ts
* DESCRIPTION: Read durable executor history independently of task state
*/
/** Validate links across the complete history without changing legacy records or observation outcomes.
*/
function historySchema(taskId) {
	return z.array(runSchema).superRefine((runs, ctx) => {
		const attempts = /* @__PURE__ */ new Set();
		for (const [index, run] of runs.entries()) {
			if (run.taskId !== void 0 && run.taskId !== taskId) ctx.addIssue({
				code: "custom",
				path: [index, "taskId"],
				message: "Executor history belongs to a different task",
				params: { uiMessage: ownMessage({ key: "reasonExecutorHistoryBelongsToADifferentTask" }) }
			});
			if (run.attemptId !== void 0) {
				if (attempts.has(run.attemptId)) ctx.addIssue({
					code: "custom",
					path: [index, "attemptId"],
					message: "Executor history contains duplicate attempt IDs",
					params: { uiMessage: ownMessage({ key: "reasonExecutorHistoryContainsDuplicateAttemptIDs" }) }
				});
				attempts.add(run.attemptId);
			}
		}
	});
}
/**
* Publish the initial document through the task creator's staging directory.
*/
function initialHistory(preparation) {
	return serializeHistory([], validate(preparationSchema, preparation));
}
/** Keep the original root shape through every phase of dispatch and settlement.
*/
function serializeHistory(runs, preparation) {
	return JSON.stringify(preparation ? {
		preparation,
		runs
	} : runs, null, 2) + "\n";
}
/**
* START_METHOD_readRuns
* Executor history is independent of the task state schema.
*/
async function readRuns(fs, cwd, taskId, signal) {
	return (await readHistory(fs, cwd, taskId, signal)).runs;
}
/** Keep the validated list, target and write precondition from the same observation.
*/
async function readHistory(fs, cwd, taskId, signal) {
	return diagnosticOperation({
		path: "src/step-execution/history.ts",
		method: "readRuns"
	}, {
		projectPath: cwd,
		taskId
	}, async () => {
		if (typeof taskId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(taskId)) throw withUiMessage(new OperationRefusal("invalid-input", "Invalid task identifier"), ownMessage({ key: "reasonInvalidTaskIdentifier" }));
		const path = `.aicraft/tasks/${taskId}/runs.json`;
		return withSourceAccess(fs, cwd, signal, async (access) => {
			const { target, info, text } = await readOptionalSourceText(fs, cwd, path, signal, access);
			if (text === void 0) {
				if (await taskFileAbsent(fs, cwd, path, signal, access)) return {
					target,
					info,
					runs: [],
					preparation: null
				};
				throw withUiMessage(/* @__PURE__ */ new Error("Cannot resolve run history"), ownMessage({ key: "taskReadSourceUnavailable" }));
			}
			const source = JSON.parse(text);
			const records = historySchema(taskId);
			if (Array.isArray(source)) return {
				target,
				info,
				runs: validate(records, source),
				preparation: null
			};
			const { runs, preparation } = validate(z.strictObject({
				runs: records,
				preparation: z.unknown().nonoptional()
			}), source);
			try {
				return {
					target,
					info,
					runs,
					preparation: validate(z.object({ preparation: preparationSchema }), { preparation }).preparation
				};
			} catch (error) {
				if (!(error instanceof z.ZodError)) throw error;
				return {
					target,
					info,
					runs,
					preparation: null,
					preparationIssue: withUiMessage(new OperationRefusal("state-conflict", path + ": " + error.message, { cause: error }), messageOf(error))
				};
			}
		});
	});
}
/**
* Persist only established facts under the existing project lock.
*/
function createRunStore(fs, waitMs) {
	return {
		read: (context, taskId, signal) => readRuns(fs, context.projectRoot, taskId, signal),
		/**
		* Hold the existing project lock across attempt lookup and publication; lock release can still fail.
		*/
		transaction: (context, taskId, signal, operation) => diagnosticOperation({ path: "src/step-execution/history.ts" }, {
			workspaceId: context.workspaceId,
			projectPath: context.projectRoot,
			taskId
		}, () => withFileLock(join(context.projectRoot, ".aicraft"), async () => {
			signal.throwIfAborted();
			return operation({
				read: () => readHistory(fs, context.projectRoot, taskId, signal),
				/**
				* Publish validated run facts without changing the original attempt links.
				*/
				async save(run) {
					validate(runSchema, run);
					if (run.taskId !== void 0 && run.taskId !== taskId) throw withUiMessage(/* @__PURE__ */ new Error("The run must belong to the original task"), ownMessage({ key: "reasonTheRunMustBelongToTheOriginalTask" }));
					const { target, info, runs, preparation, preparationIssue } = await readHistory(fs, context.projectRoot, taskId);
					if (preparationIssue) throw preparationIssue;
					const index = runs.findIndex((item) => item.id === run.id);
					if (index >= 0) {
						assertRunIdentity(runs[index], run);
						if (run.dispatch) advanceDispatch(runs[index], run.dispatch);
						runs[index] = run;
					} else {
						if (run.taskId === void 0) throw withUiMessage(/* @__PURE__ */ new Error("New records require their original task identity"), ownMessage({ key: "reasonNewRecordsRequireTheirOriginalTaskIdentity" }));
						if (runs.some((item) => item.attemptId === run.attemptId)) throw withUiMessage(/* @__PURE__ */ new Error("The original attempt is already registered"), ownMessage({ key: "reasonTheOriginalAttemptIsAlreadyRegistered" }));
						runs.push(run);
					}
					await assertProjectWritable(fs, context.projectRoot, new AbortController().signal, {
						code: "state-conflict",
						message: "Run history cannot be changed while multiple tasks are open",
						uiMessage: ownMessage({ key: "reasonRunHistoryCannotBeChangedWhileMultipleTasksAreOpen" })
					});
					const path = `.aicraft/tasks/${taskId}/runs.json`;
					const current = await targetFor(fs, context.projectRoot, path);
					if (current.targetKey !== target.targetKey || (await fs.stat(current))?.version !== info?.version) throw withUiMessage(new OperationRefusal("version-conflict", "The file changed while reading; reload it"), ownMessage({
						key: "reasonTheFileChangedWhileReadingReloadIt",
						details: [path]
					}));
					diagnosticAccepted({
						runId: run.id,
						taskId,
						sessionId: run.sessionId
					});
					const text = serializeHistory(runs, preparation);
					await diagnosticPublication(() => writeConfirmed(fs, target, text, info ? {
						kind: "replaceIfVersion",
						version: info.version
					} : { kind: "createIfAbsent" }, void 0, {
						mode: "workspace-write",
						workspaceRoot: context.projectRoot
					}, {
						readSignal: signal,
						refusal: (error, category) => new OperationRefusal(category, error instanceof Error ? error.message : String(error), { cause: error })
					}), target, "writeText");
				}
			});
		}, { waitMs }))
	};
}
//#endregion
//#region .build/host/work-materials/materials.js
/**
* FILE: plugin/src/work-materials/materials.ts
* DESCRIPTION: List, read and version-save permitted project documents
*/
const MAX_BYTES = 2 * 1024 * 1024;
/**
* START_METHOD_listMaterials
* List the request and project knowledge independently of the process used for step groups.
*/
async function listMaterials(fs, cwd, taskId, signal) {
	return diagnosticOperation({
		path: "src/work-materials/materials.ts",
		method: "listMaterials"
	}, {
		projectPath: cwd,
		taskId
	}, async () => {
		const groups = [];
		const scan = createArtifactScanner(fs, cwd, signal);
		const group = async (id, title, path, base) => {
			try {
				const files = (await scan(path)).map((path) => ({
					path,
					name: path.slice(base.length + 1)
				}));
				groups.push({
					id,
					title,
					files,
					issue: null,
					...id === "request" ? { titleMessage: { key: "requestGroup" } } : id === "knowledge" ? { titleMessage: { key: "knowledgeGroup" } } : {}
				});
			} catch (error) {
				signal.throwIfAborted();
				groups.push({
					id,
					title,
					files: [],
					issue: error instanceof Error ? error.message : String(error),
					issueMessage: messageOf(error) ?? externalMessage("materialsReadFailed", error),
					...id === "request" ? { titleMessage: { key: "requestGroup" } } : id === "knowledge" ? { titleMessage: { key: "knowledgeGroup" } } : {}
				});
			}
		};
		if (taskId !== null) {
			if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Invalid task identifier"), ownMessage({ key: "reasonInvalidTaskIdentifier" })));
			const base = `.aicraft/tasks/${taskId}`;
			await targetFor(fs, cwd, base, signal);
			const state = await readSavedTaskState(fs, cwd, taskId, signal);
			await group("request", "Постановка", `${base}/request.md`, base);
			let process;
			try {
				process = await readTaskProcess(fs, cwd, state, signal);
			} catch (error) {
				signal.throwIfAborted();
				if (state.status !== "open") throw error;
				groups.push({
					id: "steps",
					title: "Артефакты этапа",
					titleMessage: { key: "stageMaterials" },
					files: [],
					issue: error instanceof Error ? error.message : String(error),
					issueMessage: messageOf(error) ?? externalMessage("materialsReadFailed", error)
				});
			}
			for (const step of process?.steps ?? []) {
				const prefix = `${base}/${step.id}`;
				await group(`step:${step.id}`, step.title, prefix, prefix);
			}
		}
		await group("knowledge", "Знания проекта", KNOWLEDGE_ROOT, KNOWLEDGE_ROOT);
		return groups;
	});
}
/** Preserve the public refusal while distinguishing document facts from native provider errors.
*/
var MaterialReadRefusal = class extends OperationRefusal {
	reason;
	constructor(reason, message) {
		super(reason === "changed" ? "version-conflict" : "invalid-input", message);
		this.reason = reason;
	}
};
/** Preserve cancellation and classify only established provider facts, including during a version check.
*/
function materialReadFailure(error, signal) {
	signal.throwIfAborted();
	const code = error?.code;
	if (code === "FS_ABORTED" || error instanceof Error && error.name === "AbortError") throw error;
	if (code === "FS_PERMISSION_DENIED" || code === "FS_SANDBOX_DENIED") return "access-denied";
	if (code === "FS_STALE_VERSION") return "version-conflict";
	return "dependency-unavailable";
}
/**
* START_METHOD_readMaterial
* Read bounded UTF-8 content; unsupported or binary files never render as HTML.
*/
async function readMaterial(fs, cwd, path, signal, observation, owner) {
	return diagnosticOperation({
		path: "src/work-materials/materials.ts",
		method: "readMaterial"
	}, { projectPath: cwd }, async () => {
		return withSourceAccess(fs, cwd, signal, async () => {
			const target = await targetFor(fs, cwd, path, signal);
			const info = await fs.lstat(path, { cwd }, signal);
			const changed = () => diagnosticRejection(withUiMessage(new MaterialReadRefusal("changed", "The file changed while reading; reload it"), ownMessage({ key: "reasonTheFileChangedWhileReadingReloadIt" })));
			if (observation?.version !== void 0 && info?.version !== observation.version) throw changed();
			if (info?.type !== "file") throw diagnosticRejection(withUiMessage(new MaterialReadRefusal(info ? "not-file" : "missing", "Artifact must be a regular file"), ownMessage({ key: "reasonArtifactMustBeARegularFile" })));
			if (info.size !== void 0 && info.size > MAX_BYTES) throw diagnosticRejection(withUiMessage(new MaterialReadRefusal("size", "Artifact is too large (limit: 2 MiB)"), ownMessage({ key: "reasonArtifactIsTooLargeLimit2MiB" })));
			const before = await fs.stat(target, signal);
			if (observation && before?.version !== info.version) throw changed();
			if (before?.type !== "file") throw diagnosticRejection(withUiMessage(new MaterialReadRefusal(before ? "not-file" : "disappeared", "Artifact must be a regular file"), ownMessage({ key: "reasonArtifactMustBeARegularFile" })));
			const verify = await guardSource(fs, cwd, path, target, signal, before.version, changed);
			let bytes;
			try {
				bytes = await fs.readBytes(target, signal, MAX_BYTES);
			} catch (error) {
				if (!observation || materialReadFailure(error, signal) !== "dependency-unavailable") throw error;
				let current;
				try {
					current = await fs.lstat(path, { cwd }, signal);
				} catch (checkError) {
					const code = materialReadFailure(checkError, signal);
					diagnosticEvent("document.recheck-failed", { error: diagnosticFailure(checkError) });
					throw diagnosticRejection(new OperationRefusal(code, `Cannot read ${path}. Version check also failed: ${checkError instanceof Error ? checkError.message : String(checkError)}`, { cause: error }));
				}
				if (current?.type !== "file" || current.version !== before.version) throw diagnosticRejection(new OperationRefusal("version-conflict", "The document disappeared or changed during the read", { cause: error }));
				throw error;
			}
			await verify();
			if (bytes.length > MAX_BYTES) throw diagnosticRejection(withUiMessage(new MaterialReadRefusal("size", "Artifact is too large (limit: 2 MiB)"), ownMessage({ key: "reasonArtifactIsTooLargeLimit2MiB" })));
			let text;
			try {
				text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
			} catch {
				throw diagnosticRejection(withUiMessage(new MaterialReadRefusal("content", "This file cannot be displayed as UTF-8 text"), ownMessage({ key: "reasonThisFileCannotBeDisplayedAsUTF8Text" })));
			}
			if (text.includes("\0")) throw diagnosticRejection(withUiMessage(new MaterialReadRefusal("content", "Binary files are not supported by this viewer"), ownMessage({ key: "reasonBinaryFilesAreNotSupportedByThisViewer" })));
			return {
				path,
				text,
				version: before.version,
				format: /\.(md|markdown)$/i.test(path) ? "markdown" : "text"
			};
		}, owner);
	});
}
/**
* START_METHOD_saveMaterial
* Save versioned Markdown and reconcile a lost receipt once under the original lock.
*/
async function saveMaterial(fs, cwd, path, text, version, lockWaitMs, signal, progress) {
	return diagnosticOperation({
		path: "src/work-materials/materials.ts",
		method: "saveMaterial"
	}, { projectPath: cwd }, async () => {
		if (!/\.md$/i.test(path)) throw diagnosticRejection(withUiMessage(new OperationRefusal("invalid-input", "Only .md files can be edited"), ownMessage({ key: "reasonOnlyMdFilesCanBeEdited" })));
		if (!version) throw diagnosticRejection(withUiMessage(new OperationRefusal("invalid-input", "The original file version is required"), ownMessage({ key: "reasonTheOriginalFileVersionIsRequired" })));
		if (text.includes("\0")) throw diagnosticRejection(withUiMessage(new OperationRefusal("invalid-input", "Markdown must not contain NUL bytes"), ownMessage({ key: "reasonMarkdownMustNotContainNULBytes" })));
		if (new TextEncoder().encode(text).length > MAX_BYTES) throw diagnosticRejection(withUiMessage(new OperationRefusal("invalid-input", "Artifact is too large (limit: 2 MiB)"), ownMessage({ key: "reasonArtifactIsTooLargeLimit2MiB" })));
		return withFileLock(join(cwd, ".aicraft"), async () => {
			const target = await targetFor(fs, cwd, path, signal);
			await assertProjectWritable(fs, cwd, signal);
			const current = await fs.lstat(path, { cwd }, signal);
			if (current?.type !== "file") throw diagnosticRejection(withUiMessage(new OperationRefusal(current ? "invalid-input" : "not-found", "Artifact must be an existing regular file"), ownMessage({ key: "reasonArtifactMustBeAnExistingRegularFile" })));
			if (current.version !== version) throw diagnosticRejection(withUiMessage(new OperationRefusal("version-conflict", "The file changed outside the editor. Your changes have not been saved; reload the file to continue."), ownMessage({ key: "reasonTheFileChangedOutsideTheEditorYourChangesHaveNotBeenSavedReloa" })));
			diagnosticAccepted({
				path,
				text,
				version
			});
			progress?.submitting();
			const document = await diagnosticPublication(async () => {
				return {
					path,
					text,
					version: (await writeConfirmed(fs, target, text, {
						kind: "replaceIfVersion",
						version
					}, signal, {
						mode: "workspace-write",
						workspaceRoot: cwd
					}, {
						readSignal: signal,
						verify: (read) => verifyMaterialWrite(fs, cwd, path, target, signal, read)
					})).version,
					format: "markdown"
				};
			}, target, "writeText");
			progress?.confirmed(document);
			return document;
		}, { waitMs: lockWaitMs });
	});
}
/** Keep document identity and version stable around the caller's exact-byte check.
*/
async function verifyMaterialWrite(fs, cwd, path, target, signal, read) {
	signal.throwIfAborted();
	const resolved = await targetFor(fs, cwd, path, signal);
	const entry = await fs.lstat(path, { cwd }, signal);
	const before = await fs.stat(target, signal);
	if (resolved.targetKey !== target.targetKey || entry?.type !== "file" || before?.type !== "file" || !before.version || before.size !== void 0 && before.size > MAX_BYTES) throw new Error("Document target is not stable");
	await read(MAX_BYTES);
	const after = await fs.stat(target, signal);
	const finalTarget = await targetFor(fs, cwd, path, signal);
	const finalEntry = await fs.lstat(path, { cwd }, signal);
	signal.throwIfAborted();
	if (after?.type !== "file" || after.version !== before.version || finalTarget.targetKey !== target.targetKey || finalEntry?.type !== "file" || finalEntry.version !== after.version) throw new Error("Document target changed during verification");
	return after.version;
}
//#endregion
//#region .build/host/execution-accounting/timing.js
/**
* FILE: plugin/src/execution-accounting/timing.ts
* DESCRIPTION: Fold owned native timing boundaries and confirmed model attribution
*/
const routeSchema$1 = z.object({
	provider: z.string().min(1),
	model: z.string().min(1)
});
const measurement = z.object({
	ms: z.number().nonnegative(),
	count: z.number().int().nonnegative(),
	missing: z.boolean()
});
const modelTiming = routeSchema$1.extend({
	llm: measurement,
	tools: measurement,
	llmDistributionIncomplete: z.boolean()
});
const step = z.object({
	turn: z.number(),
	step: z.number(),
	start: z.number(),
	closed: z.boolean(),
	routes: z.array(routeSchema$1),
	unknown: z.boolean()
});
const call = z.object({
	turn: z.number(),
	step: z.number(),
	id: z.string(),
	start: z.number().nullable(),
	route: routeSchema$1.nullable(),
	closed: z.boolean()
});
const ownTimingSchema = z.object({
	llm: measurement,
	tools: measurement,
	elapsedMissing: z.boolean(),
	unattributedLlmMs: z.number(),
	unattributedToolMs: z.number(),
	llmDistributionIncomplete: z.boolean(),
	toolDistributionIncomplete: z.boolean(),
	models: z.array(modelTiming),
	step: step.nullable(),
	calls: z.array(call)
});
const emptyMeasurement = () => ({
	ms: 0,
	count: 0,
	missing: false
});
const emptyTiming = () => ({
	llm: emptyMeasurement(),
	tools: emptyMeasurement(),
	elapsedMissing: false,
	unattributedLlmMs: 0,
	unattributedToolMs: 0,
	llmDistributionIncomplete: false,
	toolDistributionIncomplete: false,
	models: [],
	step: null,
	calls: []
});
const object$1 = (value) => typeof value === "object" && value !== null ? value : {};
const same$2 = (a, b) => a.provider === b.provider && a.model === b.model;
function model(timing, route) {
	let row = timing.models.find((item) => same$2(item, route));
	if (!row) {
		row = {
			...route,
			llm: emptyMeasurement(),
			tools: emptyMeasurement(),
			llmDistributionIncomplete: false
		};
		timing.models.push(row);
	}
	return row;
}
function addRoute$1(timing, route) {
	if (!timing.step || timing.step.closed) return;
	if (!route) timing.step.unknown = true;
	else if (!timing.step.routes.some((item) => same$2(item, route))) timing.step.routes.push(route);
}
function loseStep(timing) {
	if (!timing.step || timing.step.closed) return;
	timing.llm.missing = true;
	for (const route of timing.step.routes) model(timing, route).llm.missing = true;
}
/** Consume owned boundaries; native recovery results never supply a missing finish timestamp.
* Recovery for inherited calls has no owned pending call and contributes no measurement.
*/
function foldTiming(previous, event, currentRoute) {
	const timing = structuredClone(previous), data = object$1(event.data), type = String(event.type);
	const matches = () => timing.step?.turn === data.turn && timing.step?.step === data.step;
	if (type === "step/start") {
		loseStep(timing);
		timing.step = {
			turn: Number(data.turn),
			step: Number(data.step),
			start: event.time,
			closed: false,
			routes: [],
			unknown: false
		};
	} else if (type === "request/header") {
		const route = routeSchema$1.safeParse(object$1(data.header).config);
		addRoute$1(timing, route.success ? route.data : null);
	} else if (type === "assistant/attempt" && matches()) addRoute$1(timing, currentRoute);
	else if (type === "assistant/message") {
		const message = object$1(data.message), source = routeSchema$1.safeParse(message.source);
		const route = source.success ? source.data : null;
		if (matches() && timing.step && !timing.step.closed) {
			addRoute$1(timing, route);
			const ms = Math.max(0, event.time - timing.step.start);
			timing.llm.ms += ms;
			timing.llm.count++;
			if (!timing.step.unknown && timing.step.routes.length === 1) {
				const row = model(timing, timing.step.routes[0]);
				row.llm.ms += ms;
				row.llm.count++;
			} else {
				timing.unattributedLlmMs += ms;
				timing.llmDistributionIncomplete = true;
				for (const candidate of timing.step.routes) {
					const row = model(timing, candidate);
					row.llm.missing = true;
					row.llmDistributionIncomplete = true;
				}
			}
			timing.step.closed = true;
		} else if (!matches()) {
			timing.llm.missing = true;
			if (route) model(timing, route).llm.missing = true;
		}
		for (const value of Array.isArray(message.content) ? message.content : []) {
			const block = object$1(value);
			if (block.type !== "tool-call" || typeof block.id !== "string") continue;
			if (!timing.calls.some((call) => call.id === block.id && call.turn === data.turn && call.step === data.step)) timing.calls.push({
				id: block.id,
				turn: Number(data.turn),
				step: Number(data.step),
				start: null,
				route,
				closed: false
			});
		}
	} else if (type === "tool/call") {
		const call = timing.calls.find((call) => call.id === data.callId && call.turn === data.turn && call.step === data.step);
		if (call) {
			if (call.start === null) call.start = event.time;
		} else timing.calls.push({
			id: String(data.callId),
			turn: Number(data.turn),
			step: Number(data.step),
			start: event.time,
			route: null,
			closed: false
		});
	} else if (type === "tool/result") {
		const id = object$1(data.message).toolCallId;
		const index = timing.calls.findIndex((call) => call.id === id && call.turn === data.turn && call.step === data.step);
		const call = timing.calls[index];
		if (call?.closed) return timing;
		const code = object$1(data.error).code;
		if (!call && (code === "TOOL_NOT_STARTED" || code === "TOOL_OUTCOME_UNKNOWN")) return timing;
		if (code === "TOOL_NOT_STARTED" && call?.start === null) {
			timing.tools.count++;
			if (call.route) model(timing, call.route).tools.count++;
		} else if (code === "TOOL_OUTCOME_UNKNOWN" || !call || call.start === null) {
			timing.tools.missing = true;
			if (call?.route) model(timing, call.route).tools.missing = true;
		} else {
			const ms = Math.max(0, event.time - call.start);
			timing.tools.ms += ms;
			timing.tools.count++;
			if (call.route) {
				const row = model(timing, call.route);
				row.tools.ms += ms;
				row.tools.count++;
			} else {
				timing.unattributedToolMs += ms;
				timing.toolDistributionIncomplete = true;
			}
		}
		if (call) call.closed = true;
	} else if (type === "step/end" && matches()) {
		loseStep(timing);
		timing.step = null;
	} else if (type === "turn/end") {
		loseStep(timing);
		timing.step = null;
		for (const call of timing.calls.filter((call) => !call.closed)) {
			timing.tools.missing = true;
			if (call.route) model(timing, call.route).tools.missing = true;
		}
		timing.calls = [];
	}
	return timing;
}
//#endregion
//#region .build/host/execution-accounting/generation.js
/**
* FILE: plugin/src/execution-accounting/generation.ts
* DESCRIPTION: Fold comparable owned final-response tokens and decode durations
*/
const reasonSchema = z.enum([
	"boundary",
	"first",
	"output",
	"route"
]);
const sums = z.object({
	outputTokens: z.number().nonnegative(),
	durationMs: z.number().nonnegative(),
	samples: z.number().int().nonnegative(),
	reasons: z.array(reasonSchema)
});
const stepSchema = z.object({
	turn: z.number(),
	step: z.number(),
	started: z.boolean(),
	first: z.number().nullable(),
	closed: z.boolean(),
	routes: z.array(routeSchema$1),
	unknown: z.boolean()
});
const ownGenerationSchema = z.object({
	route: routeSchema$1.nullable(),
	step: stepSchema.nullable(),
	models: z.array(routeSchema$1.extend(sums.shape)),
	reasons: z.array(reasonSchema)
});
const emptyGeneration = () => ({
	route: null,
	step: null,
	models: [],
	reasons: []
});
const emptyGenerationSpeed = () => ({
	outputTokens: 0,
	durationMs: 0,
	samples: 0,
	availability: "unavailable",
	reasons: []
});
const object = (value) => value !== null && typeof value === "object" ? value : {};
const same$1 = (a, b) => a.provider === b.provider && a.model === b.model;
function rowFor(state, route) {
	let row = state.models.find((row) => same$1(row, route));
	if (!row) {
		row = {
			...route,
			outputTokens: 0,
			durationMs: 0,
			samples: 0,
			reasons: []
		};
		state.models.push(row);
	}
	return row;
}
function addRoute(step, route) {
	if (!route) step.unknown = true;
	else if (!step.routes.some((candidate) => same$1(candidate, route))) step.routes.push(route);
}
/** Keep retry's first output, ignore inherited measurements and close each final contribution once.
* Routing before the first output is context; routing afterwards constrains attribution.
*/
function foldGeneration(previous, event, owned) {
	const type = String(event.type), data = object(event.data);
	if (type === "request/header") {
		const parsed = routeSchema$1.safeParse(object(data.header).config);
		const state = structuredClone(previous);
		state.route = parsed.success ? parsed.data : null;
		if (owned && state.step && state.step.first !== null && !state.step.closed) addRoute(state.step, state.route);
		return state;
	}
	if (!owned || ![
		"step/start",
		"step/end",
		"turn/end",
		"assistant/attempt",
		"assistant/message"
	].includes(type)) return previous;
	const state = structuredClone(previous);
	const matches = state.step?.turn === data.turn && state.step?.step === data.step;
	if (type === "step/start") state.step = {
		turn: Number(data.turn),
		step: Number(data.step),
		started: true,
		first: null,
		closed: false,
		routes: [],
		unknown: false
	};
	else if (type === "turn/end" || type === "step/end" && matches) state.step = null;
	else if (type === "assistant/attempt" || type === "assistant/message") {
		const final = type === "assistant/message";
		if (!matches) {
			if (!final) return previous;
			state.step = {
				turn: Number(data.turn),
				step: Number(data.step),
				started: false,
				first: null,
				closed: false,
				routes: [],
				unknown: false
			};
		}
		const step = state.step;
		if (step.closed) return previous;
		const parsed = routeSchema$1.safeParse(object(data.message).source);
		const route = final ? parsed.success ? parsed.data : null : state.route;
		const first = Array.isArray(data.stream) ? assistantStreamFirstTokenTime(data.stream) : void 0;
		if (step.first === null && first !== void 0) step.first = first;
		if (step.first !== null) addRoute(step, route);
		if (!final) return state;
		if (step.first === null) addRoute(step, route);
		const output = object(data.usage).outputTokens;
		const reasons = [];
		if (!step.started) reasons.push("boundary");
		if (step.first === null) reasons.push("first");
		if (typeof output !== "number" || !Number.isFinite(output) || output < 0) reasons.push("output");
		if (step.unknown || step.routes.length !== 1) reasons.push("route");
		if (reasons.length) {
			const targets = step.unknown || step.routes.length === 0 ? [state] : step.routes.map((route) => rowFor(state, route));
			for (const target of targets) target.reasons = [.../* @__PURE__ */ new Set([...target.reasons, ...reasons])];
		} else {
			const row = rowFor(state, step.routes[0]);
			row.outputTokens += output;
			row.durationMs += Math.max(0, event.time - step.first);
			row.samples++;
		}
		state.step = {
			...step,
			closed: true,
			first: null,
			routes: [],
			unknown: false
		};
	}
	return state;
}
/** Translate fold facts into locale-independent reasons; presentation owns the actual language.
*/
function generationReasons(reasons) {
	const keys = {
		boundary: "statisticsSpeedMissingBoundary",
		first: "statisticsSpeedMissingFirst",
		output: "statisticsSpeedMissingOutput",
		route: "statisticsSpeedUnconfirmedRoute"
	};
	return [...new Set(reasons)].map((reason) => ownMessage({ key: keys[reason] }));
}
/** Finalize only comparable sums; coverage and final-message gaps never disappear in aggregation.
*/
function finishGenerationSpeed(value) {
	const reasons = [...new Map(value.reasons.map((reason) => [JSON.stringify(reason), reason])).values()];
	if (!value.samples) reasons.push(ownMessage({ key: "statisticsSpeedNoSamples" }));
	else if (value.durationMs === 0) reasons.push(ownMessage({ key: "statisticsSpeedZeroDuration" }));
	return {
		...value,
		reasons,
		availability: value.durationMs > 0 ? reasons.length ? "partial" : "complete" : "unavailable"
	};
}
//#endregion
//#region .build/host/execution-accounting/totals.js
/**
* FILE: plugin/src/execution-accounting/totals.ts
* DESCRIPTION: Combine statistical counters without loading projection schemas
*/
/** Add or subtract counters of the same kind, including incomplete measurements.*/
function addTotals(a, b, sign = 1) {
	return Object.fromEntries(Object.keys(a).map((key) => [key, a[key] + sign * b[key]]));
}
//#endregion
//#region .build/host/execution-accounting/accounting.js
const count = z.number().int().nonnegative();
const routeSchema = z.object({
	provider: z.string(),
	model: z.string()
});
const totalsSchema = z.object({
	input: count,
	output: count,
	unknownOutput: count,
	total: count,
	cacheRead: count,
	requests: count,
	unknownUsage: count,
	unknownCache: count,
	knownCacheInput: count,
	knownCacheRead: count
});
/** Initialize only the ordinary counters.*/
const zeroTotals = () => ({
	input: 0,
	output: 0,
	unknownOutput: 0,
	total: 0,
	cacheRead: 0,
	requests: 0,
	unknownUsage: 0,
	unknownCache: 0,
	knownCacheInput: 0,
	knownCacheRead: 0
});
const costTotalsSchema = z.object({
	unknownPrice: count,
	priced: count,
	local: count,
	uncachedCost: count,
	cacheCost: count,
	outputCost: count
});
/** Initialize the counters owned by the optional price calculation.*/
const zeroCost = () => ({
	unknownPrice: 0,
	priced: 0,
	local: 0,
	uncachedCost: 0,
	cacheCost: 0,
	outputCost: 0
});
const usageSchema = z.object({
	inputTokens: count,
	outputTokens: count,
	totalTokens: count.optional(),
	cacheReadTokens: count.optional(),
	cacheWriteTokens: count.optional()
});
const modelSchema = routeSchema.extend({ totals: totalsSchema });
const bucketSchema = modelSchema.extend({
	period: z.enum([
		"peak",
		"off-peak",
		"unavailable"
	]),
	cost: costTotalsSchema
});
const attemptSchema = z.object({
	start: count.nullable(),
	finished: z.boolean(),
	route: routeSchema.nullable(),
	sample: usageSchema.nullable()
});
const accountingFields = z.object({
	boundary: count,
	route: routeSchema.nullable()
});
const accountingSchema = accountingFields.extend({
	attempt: attemptSchema.extend({ charged: modelSchema.nullable() }).nullable(),
	generation: ownGenerationSchema,
	timing: ownTimingSchema,
	tracked: z.boolean(),
	totals: totalsSchema,
	models: z.array(modelSchema),
	intervals: z.array(z.tuple([count, count])),
	openSince: count.nullable(),
	children: z.array(z.object({
		id: z.string(),
		local: z.boolean(),
		provider: z.string()
	}))
});
const costSchema = accountingFields.extend({
	attempt: attemptSchema.extend({ charged: bucketSchema.nullable() }).nullable(),
	buckets: z.array(bucketSchema)
});
const record = (value) => typeof value === "object" && value !== null ? value : {};
/** Normalize attempted usage once per refinement without applying a tariff.*/
function contribution(attempt) {
	const totals = zeroTotals();
	totals.requests = 1;
	const unavailable = () => {
		totals.unknownUsage = totals.unknownOutput = totals.unknownCache = 1;
		return {
			totals,
			usage: null
		};
	};
	const u = attempt.sample;
	if (!u) return unavailable();
	const read = u.cacheReadTokens ?? null;
	let write = u.cacheWriteTokens ?? null;
	const prompt = u.totalTokens === void 0 ? null : u.totalTokens - u.outputTokens;
	if (prompt !== null && prompt < u.inputTokens + (read ?? 0) + (write ?? 0)) return unavailable();
	if (prompt !== null && read !== null && write === null && prompt === u.inputTokens + read) write = 0;
	if (prompt !== null && read !== null && write !== null && prompt !== u.inputTokens + read + write) return unavailable();
	totals.input = prompt ?? u.inputTokens + (read ?? 0) + (write ?? 0);
	totals.output = u.outputTokens;
	totals.total = totals.input + totals.output;
	totals.cacheRead = read ?? 0;
	if (prompt === null && (read === null || write === null)) totals.unknownUsage = 1;
	if (read === null || prompt === null && write === null) totals.unknownCache = 1;
	if (!totals.unknownUsage && !totals.unknownCache) {
		totals.knownCacheInput = totals.input;
		totals.knownCacheRead = totals.cacheRead;
	}
	return {
		totals,
		usage: {
			input: u.inputTokens,
			cacheRead: read,
			cacheWrite: write,
			output: u.outputTokens
		}
	};
}
const routeOf = (attempt) => attempt.route ?? {
	provider: "unknown",
	model: "unknown"
};
const routeKey = (route) => JSON.stringify([route.provider, route.model]);
const bucketKey = (row) => JSON.stringify([
	row.provider,
	row.model,
	row.period
]);
/** Replace the previously charged row contribution while retaining all other attempts.*/
function replaceRow(rows, keyOf, previous, next, adjust) {
	const updated = [...rows];
	const change = (key, delta, sign) => {
		const index = updated.findIndex((row) => keyOf(row) === key);
		if (index < 0) updated.push(delta);
		else updated[index] = adjust(updated[index], delta, sign);
	};
	if (previous) change(keyOf(previous), previous, -1);
	change(keyOf(next), next, 1);
	return updated.filter((row) => row.totals.requests > 0);
}
/** Read usage from the event's canonical report or its native usage chunk.*/
function sampleOf(data) {
	let sample = data.usage;
	if (!sample && Array.isArray(data.stream)) for (const item of data.stream) {
		const chunk = record(record(item).chunk);
		if (chunk.type === "usage") sample = chunk.usage;
	}
	const parsed = usageSchema.safeParse(sample);
	return parsed.success ? parsed.data : null;
}
/** Resolve route, attempt ownership and usage refinement identically in the two projections.*/
function foldAttempt(state, event, charge) {
	const data = record(event.data), type = String(event.type), current = state.attempt;
	if (type === "request/header") {
		const parsed = routeSchema.safeParse(record(data.header).config);
		return parsed.success ? {
			...state,
			route: parsed.data,
			attempt: current && current.charged === null ? {
				...current,
				route: parsed.data
			} : current
		} : state;
	}
	if (event.seq < state.boundary) return state;
	const settle = () => current && current.charged === null ? charge(state, current, null) : state;
	if (type === "step/start" || type === "llm/retry-started") return {
		...settle(),
		attempt: {
			start: event.time,
			finished: false,
			route: state.route,
			sample: null,
			charged: null
		}
	};
	if ((type === "assistant/attempt" || type === "assistant/message") && current) {
		const parsed = routeSchema.safeParse(record(data.message).source);
		const attempt = current.finished ? {
			start: null,
			route: state.route,
			sample: null,
			charged: null
		} : current;
		const finished = type === "assistant/attempt" && Array.isArray(data.stream) && lastAssistantStreamChunk(data.stream, "finish") !== void 0;
		return charge(state, {
			...attempt,
			finished,
			sample: sampleOf(data) ?? attempt.sample,
			route: parsed.success ? parsed.data : attempt.route
		}, attempt.charged);
	}
	if (type === "llm/retry") return settle();
	if (type === "step/end" || type === "turn/end") return {
		...settle(),
		attempt: null
	};
	return state;
}
/** Update base aggregates by route, independent of price and tariff availability.*/
function chargeUsage(state, attempt, previous) {
	const next = {
		...routeOf(attempt),
		totals: contribution(attempt).totals
	};
	const totals = addTotals(previous ? addTotals(state.totals, previous.totals, -1) : state.totals, next.totals);
	const models = replaceRow(state.models, routeKey, previous, next, (row, delta, sign) => ({
		...row,
		totals: addTotals(row.totals, delta.totals, sign)
	}));
	return {
		...state,
		totals,
		models,
		attempt: {
			...attempt,
			charged: next
		}
	};
}
/** Preserve tariff categories for the estimated price by actual attempt time.*/
function costBucket(attempt) {
	const route = routeOf(attempt);
	const { totals, usage } = contribution(attempt);
	const cost = zeroCost();
	const price = usage && attempt.start !== null ? priceRequest(route.provider, route.model, attempt.start, usage) : { kind: route.provider === "lmstudio" ? "local" : "unknown" };
	if (price.kind === "local") cost.local = 1;
	else if (price.kind === "priced") {
		cost.priced = 1;
		cost.uncachedCost = price.uncached;
		cost.cacheCost = price.cache;
		cost.outputCost = price.output;
	} else cost.unknownPrice = 1;
	const peak = cost.priced && attempt.start !== null ? isPeakTime(attempt.start) : null;
	return {
		...route,
		totals,
		cost,
		period: peak === null ? "unavailable" : peak ? "peak" : "off-peak"
	};
}
/** Fold price only while DSH owns an active registration for this unit.*/
const costProjection = {
	key: "aicraftCost",
	stateVersion: ACCOUNTING_VERSION,
	stateSchema: costSchema,
	init: (_header, boundary) => ({
		boundary,
		route: null,
		attempt: null,
		buckets: []
	}),
	apply: (state, event) => foldAttempt(state, event, (current, attempt, previous) => {
		const next = costBucket(attempt);
		const buckets = replaceRow(current.buckets, bucketKey, previous, next, (row, delta, sign) => ({
			...row,
			totals: addTotals(row.totals, delta.totals, sign),
			cost: addTotals(row.cost, delta.cost, sign)
		}));
		return {
			...current,
			buckets,
			attempt: {
				...attempt,
				charged: next
			}
		};
	}),
	wire: {
		viewSchema: costSchema,
		view: (state) => state
	}
};
/** Fold base usage and owned intervals. Inherited events establish routing only.*/
const accountingProjection = {
	key: "aicraftAccounting",
	stateVersion: 2026123001,
	stateSchema: accountingSchema,
	init: (_header, boundary) => ({
		generation: emptyGeneration(),
		timing: emptyTiming(),
		boundary,
		tracked: false,
		route: null,
		totals: zeroTotals(),
		models: [],
		attempt: null,
		intervals: [],
		openSince: null,
		children: []
	}),
	apply: (state, event) => {
		const data = record(event.data), type = String(event.type), owned = event.seq >= state.boundary;
		state = {
			...state,
			generation: foldGeneration(state.generation, event, owned)
		};
		if (owned) {
			state = {
				...state,
				timing: foldTiming(state.timing, event, state.route)
			};
			if (type === "turn/start" && state.openSince !== null) state.timing.elapsedMissing = true;
			if (type === "turn/end" && state.openSince === null && record(data.reason).kind !== "forked") state.timing.elapsedMissing = true;
		}
		state = foldAttempt(state, event, chargeUsage);
		if (!owned) return state;
		if (type === "aicraft/accounting") return {
			...state,
			tracked: true
		};
		if (type === "aicraft/delegation") {
			if (state.children.some((child) => child.id === data.id)) return state;
			return {
				...state,
				children: [...state.children, {
					id: String(data.id),
					local: data.local === true,
					provider: String(data.provider)
				}]
			};
		}
		if (type === "turn/start") return {
			...state,
			openSince: event.time
		};
		if (type === "turn/end") {
			const recovered = ["interrupted", "forked"].includes(String(record(data.reason).kind));
			if (recovered && state.openSince !== null) state.timing.elapsedMissing = true;
			return {
				...state,
				openSince: null,
				intervals: state.openSince === null || recovered ? state.intervals : [...state.intervals, [state.openSince, Math.max(state.openSince, event.time)]]
			};
		}
		return state;
	},
	wire: {
		viewSchema: accountingSchema,
		view: (state) => state
	}
};
/** Union root activity intervals; concurrent executor chats must not double elapsed task time. */
function intervalUnion(intervals) {
	const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
	let total = 0, end = -Infinity;
	for (const [from, to] of sorted) {
		total += Math.max(0, to - Math.max(from, end));
		end = Math.max(end, to);
	}
	return total;
}
//#endregion
//#region .build/host/execution-accounting/aggregate.js
const unavailable$1 = { key: "reasonSomeTimingDataIsUnavailable" };
const undistributed = { key: "statisticsTimingDistributionIncomplete" };
/** Preserve measured zero, missing boundaries and unattributed time independently.*/
function metric(ms, count, missing, distributionIncomplete = false, unattributedMs = 0) {
	return {
		availability: !missing ? "complete" : count > 0 ? "partial" : "unavailable",
		reasons: [...missing ? [unavailable$1] : [], ...distributionIncomplete ? [undistributed] : []],
		distributionIncomplete,
		unattributedMs
	};
}
/** Combine known session values and mark gaps in the monetary data independently.*/
function aggregateStatistics(ids, roots, values, now, costMode = "disabled") {
	let totals = zeroTotals(), sessions = 0, running = false;
	let llmMs = 0, toolMs = 0, llmCount = 0, toolCount = 0, elapsedCount = 0;
	let llmMissing = false, toolMissing = false, elapsedMissing = false, llmDistribution = false, toolDistribution = false;
	let unattributedLlm = 0, unattributedTools = 0;
	const intervals = [], reasons = /* @__PURE__ */ new Map();
	const speedReasons = [];
	const models = /* @__PURE__ */ new Map();
	const rowFor = (provider, model) => {
		const key = JSON.stringify([provider, model]);
		let row = models.get(key);
		if (!row) {
			row = {
				provider,
				model,
				totals: zeroTotals(),
				llmMs: 0,
				toolMs: 0,
				generationSpeed: emptyGenerationSpeed(),
				llmCount: 0,
				toolCount: 0,
				llmMissing: false,
				toolMissing: false,
				llmDistribution: false,
				timing: {
					llm: metric(0, 0, false),
					tools: metric(0, 0, false)
				}
			};
			models.set(key, row);
		}
		return row;
	};
	for (const id of ids) {
		const value = values.get(id), state = value.state;
		for (const reason of value.reasons) reasons.set(JSON.stringify(reason), reason);
		speedReasons.push(...value.reasons);
		if (!state) {
			llmMissing = toolMissing = true;
			if (roots.has(id)) elapsedMissing = true;
			continue;
		}
		sessions++;
		totals = addTotals(totals, state.totals);
		speedReasons.push(...generationReasons(state.generation.reasons));
		for (const source of state.generation.models) {
			const speed = rowFor(source.provider, source.model).generationSpeed;
			speed.outputTokens += source.outputTokens;
			speed.durationMs += source.durationMs;
			speed.samples += source.samples;
			speed.reasons.push(...generationReasons(source.reasons));
		}
		running ||= state.attempt !== null || state.openSince !== null;
		const timing = state.timing;
		const openLlm = timing.step !== null && !timing.step.closed;
		const openTools = timing.calls.some((call) => !call.closed);
		llmMs += timing.llm.ms;
		toolMs += timing.tools.ms;
		llmCount += timing.llm.count || (!timing.llm.missing && !openLlm ? 1 : 0);
		toolCount += timing.tools.count || (!timing.tools.missing && !openTools ? 1 : 0);
		llmMissing ||= timing.llm.missing || openLlm;
		toolMissing ||= timing.tools.missing || openTools;
		llmDistribution ||= timing.llmDistributionIncomplete;
		toolDistribution ||= timing.toolDistributionIncomplete;
		unattributedLlm += timing.unattributedLlmMs;
		unattributedTools += timing.unattributedToolMs;
		if (roots.has(id)) {
			intervals.push(...state.intervals);
			elapsedCount += state.intervals.length || (!timing.elapsedMissing && state.openSince === null ? 1 : 0);
			elapsedMissing ||= timing.elapsedMissing;
			if (state.openSince !== null) {
				if (value.live) {
					intervals.push([state.openSince, Math.max(state.openSince, now)]);
					elapsedCount++;
				}
				elapsedMissing = true;
			}
		}
		for (const source of state.models) {
			const row = rowFor(source.provider, source.model);
			row.totals = addTotals(row.totals, source.totals);
		}
		for (const source of timing.models) {
			const row = rowFor(source.provider, source.model);
			row.llmMs += source.llm.ms;
			row.toolMs += source.tools.ms;
			row.llmCount += source.llm.count;
			row.toolCount += source.tools.count;
			row.llmDistribution ||= source.llmDistributionIncomplete;
			row.llmMissing ||= source.llm.missing;
			row.toolMissing ||= source.tools.missing;
		}
		if (openLlm) for (const route of timing.step.routes) rowFor(route.provider, route.model).llmMissing = true;
		for (const call of timing.calls) if (call.route && !call.closed) rowFor(call.route.provider, call.route.model).toolMissing = true;
	}
	const timing = {
		elapsed: metric(intervalUnion(intervals), elapsedCount, elapsedMissing),
		llm: metric(llmMs, llmCount, llmMissing, llmDistribution, unattributedLlm),
		tools: metric(toolMs, toolCount, toolMissing, toolDistribution, unattributedTools)
	};
	if (totals.unknownUsage) reasons.set("usage", { key: "reasonSomeRequestsDidNotReportCompleteTokenUsage" });
	if (totals.unknownCache) reasons.set("cache", { key: "reasonSomeRequestsDidNotReportCacheDetails" });
	const incompleteMessages = [...reasons.values()];
	const costIds = costMode === "enabled" ? [...ids].filter((id) => values.get(id).cost !== void 0) : [];
	const costReason = costMode === "unavailable" ? { key: "statisticsCostUnavailable" } : costMode === "enabled" && costIds.length < ids.size ? { key: "statisticsCostSourcesUnavailable" } : void 0;
	const cost = costMode === "enabled" && (costIds.length > 0 || ids.size === 0) ? aggregateCost(costIds, values, models) : void 0;
	return {
		...totals,
		costState: costReason ? "unavailable" : costMode,
		...costReason && { costReason },
		...cost && { cost },
		elapsedMs: intervalUnion(intervals),
		llmMs,
		toolMs,
		timing,
		running,
		sessions,
		coverageIncomplete: [...ids].some((id) => values.get(id).reasons.length > 0),
		incomplete: incompleteMessages.map((message) => ({
			reasonSomeSessionStatisticsAreUnavailable: "Some session statistics are unavailable.",
			reasonEarlierSubagentUsageMayBeMissing: "Earlier subagent usage may be missing.",
			reasonDelegationAccountingMetadataIsUnavailable: "Delegation accounting metadata is unavailable.",
			reasonSubagentDiscoveryIsUnavailable: "Subagent discovery is unavailable.",
			reasonExternalSubagentUsageIsUnavailable: "External subagent usage is unavailable.",
			reasonSomeRequestsDidNotReportCompleteTokenUsage: "Some requests did not report complete token usage.",
			reasonSomeRequestsDidNotReportCacheDetails: "Some requests did not report cache details."
		})[message.key]),
		incompleteMessages,
		models: [...models.values()].sort((a, b) => a.provider.localeCompare(b.provider, "en") || a.model.localeCompare(b.model, "en")).map(({ llmCount, toolCount, llmMissing, toolMissing, llmDistribution, ...row }) => ({
			...row,
			generationSpeed: finishGenerationSpeed({
				...row.generationSpeed,
				reasons: [...row.generationSpeed.reasons, ...speedReasons]
			}),
			timing: {
				llm: metric(row.llmMs, llmCount, llmMissing, llmDistribution),
				tools: metric(row.toolMs, toolCount, toolMissing)
			}
		}))
	};
}
/** Sum the optional buckets over the same unique session set, without changing usage totals.*/
function aggregateCost(ids, values, models) {
	let totals = zeroCost();
	const buckets = /* @__PURE__ */ new Map();
	for (const id of ids) for (const bucket of values.get(id)?.cost?.buckets ?? []) {
		const key = JSON.stringify([
			bucket.provider,
			bucket.model,
			bucket.period
		]);
		const previous = buckets.get(key);
		buckets.set(key, previous ? {
			...bucket,
			totals: addTotals(previous.totals, bucket.totals),
			cost: addTotals(previous.cost, bucket.cost)
		} : bucket);
		totals = addTotals(totals, bucket.cost);
		const model = models.get(JSON.stringify([bucket.provider, bucket.model]));
		if (model) model.cost = addTotals(model.cost ?? zeroCost(), bucket.cost);
	}
	return {
		...totals,
		buckets: [...buckets.values()]
	};
}
//#endregion
//#region .build/host/execution-accounting/session-source.js
/**
* FILE: plugin/src/execution-accounting/session-source.ts
* DESCRIPTION: Read version-guarded project-local session folds without retaining cold logs
*/
var __addDisposableResource$1 = function(env, value, async) {
	if (value !== null && value !== void 0) {
		if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
		var dispose, inner;
		if (async) {
			if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
			dispose = value[Symbol.asyncDispose];
		}
		if (dispose === void 0) {
			if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
			dispose = value[Symbol.dispose];
			if (async) inner = dispose;
		}
		if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
		if (inner) dispose = function() {
			try {
				inner.call(this);
			} catch (e) {
				return Promise.reject(e);
			}
		};
		env.stack.push({
			value,
			dispose,
			async
		});
	} else if (async) env.stack.push({ async: true });
	return value;
};
var __disposeResources$1 = (function(SuppressedError) {
	return function(env) {
		function fail(e) {
			env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
			env.hasError = true;
		}
		var r, s = 0;
		function next() {
			while (r = env.stack.pop()) try {
				if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
				if (r.dispose) {
					var result = r.dispose.call(r.value);
					if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) {
						fail(e);
						return next();
					});
				} else s |= 1;
			} catch (e) {
				fail(e);
			}
			if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
			if (env.hasError) throw env.error;
		}
		return next();
	};
})(typeof SuppressedError === "function" ? SuppressedError : function(error, suppressed, message) {
	var e = new Error(message);
	return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
var __rewriteRelativeImportExtension$1 = function(path, preserveJsx) {
	if (typeof path === "string" && /^\.\.?\//.test(path)) return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function(m, tsx, d, ext, cm) {
		return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : d + ext + "." + cm.toLowerCase() + "js";
	});
	return path;
};
var SourceChanged = class extends Error {};
const version = "0.4.0-rc.2";
const providerName = "@deepseek-ai/dsh-session-persistence-jsonl";
const absent = (error) => record(error).code === "ENOENT";
const physicalRevision = (info) => [
	info.dev,
	info.ino,
	info.size,
	info.mtimeNs,
	info.ctimeNs
].join(":");
/**
* Encode UTF-16 units as the pinned JSONL layout does, including isolated surrogates.
*/
function encodeSessionSegment(value) {
	if (!value) throw withUiMessage(/* @__PURE__ */ new Error("Empty session path segment"), ownMessage({ key: "reasonEmptySessionPathSegment" }));
	if (value === "." || value === "..") return "~002E".repeat(value.length);
	let output = "";
	for (let i = 0; i < value.length; i++) {
		const char = value[i];
		output += /^[A-Za-z0-9._-]$/.test(char) ? char : "~" + value.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
	}
	return output;
}
/**
* The readable project key is lossy; it must never replace header cwd validation.
*/
function sessionProjectKey(cwd) {
	if (!cwd) throw withUiMessage(/* @__PURE__ */ new Error("Empty session project path"), ownMessage({ key: "reasonEmptySessionProjectPath" }));
	return `--${(encodeSessionSegment(cwd.replace(/[\\/:]+/g, "-")).replace(/^-+/, "") || "root").slice(0, 251)}--`;
}
const sameStamp = (a, b) => !!a && !!b && a.dataOwner === b.dataOwner && a.owner === b.owner && a.revision === b.revision && a.key === b.key;
const dataOwnerOf = (service) => Reflect.get(service, symbols.original) ?? service;
const asBackend = (value) => value;
/** One-shot source; the controller owns the only LRU and admission queue. */
var SessionSource = class {
	ctx;
	constructor(ctx) {
		this.ctx = ctx;
	}
	backend() {
		return asBackend(this.ctx.get("sessionPersistence"));
	}
	live(id) {
		return this.ctx.get("sessions")?.get(id);
	}
	/** After each wait, honor cancellation and reject changes to the live session, data owner or storage backend. */
	check(id, selected, signal) {
		signal.throwIfAborted();
		const live = this.live(id), backend = this.backend();
		const service = this.ctx.get("sessionData");
		if (!service || dataOwnerOf(service) !== selected.dataOwner || live !== selected.live || backend?.identity !== selected.backend?.identity || JSON.stringify([backend?.root, backend?.compression]) !== selected.address) throw new SourceChanged();
	}
	/** Resolve metadata from the provider's own Loader tree and verify the loaded module identity. */
	async compatible(storage) {
		try {
			if (storage.name !== "sessionPersistence" || typeof storage.readStoredLog !== "function" || typeof storage.root !== "string" || !isAbsolute(storage.root) || !["none", "zstd"].includes(storage.compression)) return false;
			const origin = Object.getOwnPropertyDescriptor(storage, "ctx")?.value;
			const entry = record(origin?.fiber?.entry), options = record(entry.options);
			const anchor = record(record(record(entry.parent).tree).ctx).baseUrl;
			const resolver = this.ctx.get("pluginPackages");
			if (!resolver || options.name !== providerName || typeof anchor !== "string" || !entry.moduleNamespace) return false;
			const pkg = resolver.packageOf(providerName, anchor);
			if (pkg?.name !== providerName || pkg.version !== version) return false;
			const core = resolver.packageOf("@deepseek-ai/dsh-session", pathToFileURL(pkg.manifestPath).href);
			if (core?.name !== "@deepseek-ai/dsh-session" || core.version !== version) return false;
			const main = pkg.manifest.main;
			if (typeof main !== "string" || !main.startsWith("lib/")) return false;
			return await import(__rewriteRelativeImportExtension$1(pathToFileURL(join(pkg.dir, main)).href)) === entry.moduleNamespace;
		} catch {
			return false;
		}
	}
	/** Prefer live data, then an eligible stored log, otherwise Session Query. Capture the selected source's revision for reuse. */
	async select(cwd, id, signal, direct) {
		signal.throwIfAborted();
		const backend = this.backend(), live = this.live(id);
		const service = this.ctx.get("sessionData");
		if (!service) throw new SourceChanged();
		const selected = {
			service,
			dataOwner: dataOwnerOf(service),
			mode: live ? "live" : "ordinary",
			backend,
			live,
			address: JSON.stringify([backend?.root, backend?.compression])
		};
		const checked = async (work) => {
			try {
				return await work;
			} finally {
				this.check(id, selected, signal);
			}
		};
		if (live) {
			selected.stamp = {
				dataOwner: selected.dataOwner,
				owner: live,
				revision: live.seq,
				key: JSON.stringify([
					"live",
					cwd,
					id
				])
			};
			return selected;
		}
		if (backend && direct && await checked(this.compatible(backend))) {
			const root = normalize(backend.root), project = join(root, sessionProjectKey(cwd));
			const directory = join(project, encodeSessionSegment(id));
			const suffix = backend.compression === "zstd" ? ".zstd" : "";
			const path = join(directory, `session.v4.jsonl${suffix}`);
			const rel = relative(root, path);
			if (rel && !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + (process.platform === "win32" ? "\\" : "/"))) try {
				const legacy = await checked(readdir(project));
				const encoded = encodeSessionSegment(id);
				if (!legacy.includes(encoded + ".jsonl") && !legacy.includes(encoded + ".jsonl.zstd")) {
					const names = await checked(readdir(directory));
					const generations = names.filter((name) => name === "session.jsonl" || name === "session.jsonl.zstd" || /^session\.v[1-9][0-9]*\.jsonl(?:\.zstd)?$/.test(name));
					const opposite = generations.some((name) => name.endsWith(".zstd") !== (suffix === ".zstd"));
					const highest = Math.max(...generations.map((name) => Number(/^session\.v([1-9][0-9]*)\./.exec(name)?.[1] ?? 0)));
					if (!opposite && highest === 4 && names.includes(`session.v4.jsonl${suffix}`)) {
						const realRoot = await checked(realpath(root)), realFile = await checked(realpath(path));
						if (realRoot === root && realFile === path) {
							const info = await checked(stat(path, { bigint: true }));
							if (info.isFile()) return {
								...selected,
								mode: "direct",
								path,
								stamp: {
									dataOwner: selected.dataOwner,
									owner: backend.identity,
									revision: physicalRevision(info),
									key: JSON.stringify([
										"direct",
										cwd,
										id,
										root,
										backend.compression,
										path
									])
								}
							};
						}
					}
				}
			} catch (error) {
				if (!absent(error)) throw error;
			}
		}
		if (backend) {
			const info = await checked(this.ctx.get("sessionPersistence").stat(id, { signal }));
			if (info?.revision !== void 0) selected.stamp = {
				dataOwner: selected.dataOwner,
				owner: backend.identity,
				revision: info.revision,
				key: JSON.stringify([
					"ordinary",
					cwd,
					id
				])
			};
		}
		return selected;
	}
	/**
	* START_METHOD_SessionSource.packet
	* Read detached values synchronously from one data view; a stopped key can still expose a valid prefix.
	*/
	packet(data, live, includeCost) {
		const base = this.ctx.sessionProjections.getProjections(data, ["aicraftAccounting", "subagentCatalog"]);
		if (base.asOfSeq !== data.seq - 1) throw new SourceChanged();
		const complete = (snapshot, key) => {
			const row = snapshot.meta[key];
			return row?.registered === true && row.error === false && row.seq === snapshot.asOfSeq;
		};
		if (!complete(base, "aicraftAccounting")) return null;
		const value = record(base.values), parsed = accountingSchema.safeParse(value.aicraftAccounting);
		if (!parsed.success) return null;
		let cost;
		if (includeCost()) try {
			const money = this.ctx.sessionProjections.getProjections(data, ["aicraftCost"]);
			if (money.asOfSeq !== base.asOfSeq) throw new SourceChanged();
			if (!complete(money, "aicraftCost")) {
				if (money.meta.aicraftCost?.error && "error" in money) throw money.error;
				throw new Error("Incomplete cost projection");
			}
			cost = costSchema.parse(money.values.aicraftCost);
		} catch (error) {
			if (error instanceof SourceChanged) throw error;
			diagnosticContext({ sessionId: data.header.id }, () => diagnosticEvent("accounting.cost.failed", { error: diagnosticFailure(error) }, {
				path: "src/execution-accounting/session-source.ts",
				method: "SessionSource.packet"
			}));
		}
		if (base.asOfSeq !== data.seq - 1) throw new SourceChanged();
		const catalog = complete(base, "subagentCatalog") ? value.subagentCatalog : void 0;
		return structuredClone({
			state: parsed.data,
			...cost && { cost },
			catalog,
			live
		});
	}
	/**
	* Prepare a file revision and read selected folds without persistent checkpoints.
	*/
	async direct(cwd, id, selected, signal, includeCost) {
		return diagnosticOperation({ path: "src/execution-accounting/session-source.ts" }, { sessionId: id }, async () => {
			const raw = record(await selected.backend.readStoredLog(selected.path, id, signal));
			this.check(id, selected, signal);
			const meta = record(raw.meta), events = raw.events;
			const boundary = raw.inheritedEventCount;
			if (raw.status !== "current" || meta.id !== id || meta.version !== 4 || !Array.isArray(events) || raw.eventState !== "shared-frozen" || !Number.isSafeInteger(boundary) || boundary < 0 || boundary > events.length || !meta.isSeeded && boundary !== 0) throw withUiMessage(/* @__PURE__ */ new Error("Invalid stored session snapshot"), ownMessage({ key: "reasonInvalidStoredSessionSnapshot" }));
			if (raw.revision !== selected.stamp?.revision) throw new SourceChanged();
			if (typeof meta.cwd !== "string" || !isAbsolute(meta.cwd)) throw withUiMessage(/* @__PURE__ */ new Error("Stored session has no valid project"), ownMessage({ key: "reasonStoredSessionHasNoValidProject" }));
			if (normalize(meta.cwd) !== normalize(cwd)) {
				const actual = await realpath(meta.cwd), expected = await realpath(cwd);
				this.check(id, selected, signal);
				if (actual !== expected) throw withUiMessage(/* @__PURE__ */ new Error("Stored session belongs to another project"), ownMessage({ key: "reasonStoredSessionBelongsToAnotherProject" }));
			}
			const balanced = [...events, ...interruptedTurnClosers(events)];
			const log = checkSessionLog(id, structuredClone(meta), balanced, SessionLogOffset(boundary), raw.eventState);
			validateSessionLog(log.header, log.events, log.inheritedEventCount, raw.eventState, this.ctx.get("sessions").messageProjections);
			const packet = this.packet(new ReadonlyArraySessionData(log, selected.service), false, includeCost);
			this.check(id, selected, signal);
			return packet;
		});
	}
	/**
	* Read or validate a compact packet with one shared retry budget for source and physical changes.
	*/
	async read(cwd, value, signal, cached, includeCost = () => false) {
		const id = brandString(value);
		cwd = normalize(cwd);
		let allowDirect = true;
		for (let attempt = 0; attempt < 2; attempt++) {
			let selected;
			try {
				selected = await this.select(cwd, id, signal, allowDirect);
				let packet;
				let stamp = selected.stamp;
				if (sameStamp(stamp, cached?.stamp)) packet = cached.packet;
				else if (selected.mode === "direct") packet = await this.direct(cwd, id, selected, signal, includeCost);
				else {
					const env_1 = {
						stack: [],
						error: void 0,
						hasError: false
					};
					try {
						const observation = __addDisposableResource$1(env_1, await this.ctx.sessionQuery.observeSession(id, {
							signal,
							projectionMode: "none"
						}), false);
						this.check(id, selected, signal);
						const current = this.live(id);
						const { data, cursor } = observation;
						if (data.seq - 1 !== cursor || data.header.id !== id) throw new SourceChanged();
						if (observation.source === "live") {
							if (!current || current !== selected.live || current.header !== observation.header || current.readonlyView() !== data || current.seq - 1 !== cursor) throw new SourceChanged();
							stamp = {
								dataOwner: selected.dataOwner,
								owner: current,
								revision: current.seq,
								key: JSON.stringify([
									"live",
									cwd,
									id
								])
							};
						} else {
							if (current) throw new SourceChanged();
							stamp = selected.backend && observation.revision ? {
								dataOwner: selected.dataOwner,
								owner: selected.backend.identity,
								revision: observation.revision,
								key: JSON.stringify([
									"ordinary",
									cwd,
									id
								])
							} : void 0;
						}
						packet = this.packet(data, !!current, includeCost);
						if (data.seq - 1 !== cursor) throw new SourceChanged();
					} catch (e_1) {
						env_1.error = e_1;
						env_1.hasError = true;
					} finally {
						__disposeResources$1(env_1);
					}
				}
				const after = await this.select(cwd, id, signal, allowDirect);
				this.check(id, selected, signal);
				if (stamp && !sameStamp(stamp, after.stamp)) throw new SourceChanged();
				signal.throwIfAborted();
				return {
					packet,
					stamp: Array.isArray(packet?.catalog) ? stamp : void 0
				};
			} catch (error) {
				signal.throwIfAborted();
				let changed = error instanceof SourceChanged || absent(error);
				if (selected) try {
					this.check(id, selected, signal);
				} catch {
					changed = true;
				}
				if (!changed && selected?.mode === "direct" && record(error).name === "SessionFormatUnsupportedError") {
					allowDirect = false;
					changed = true;
				}
				if (!changed || attempt === 1) throw error;
			}
		}
		throw withUiMessage(/* @__PURE__ */ new Error("Session source remained unstable"), ownMessage({ key: "reasonSessionSourceRemainedUnstable" }));
	}
};
//#endregion
//#region .build/host/execution-accounting/statistics.js
/**
* FILE: plugin/src/execution-accounting/statistics.ts
* DESCRIPTION: Track executor accounting and serve derived statistics
*/
const trackingSchema = z.object({
	version: z.literal(1),
	sessions: z.array(z.object({
		id: z.string(),
		children: z.array(z.object({
			id: z.string(),
			local: z.boolean(),
			provider: z.string()
		}))
	}))
});
/** Host-owned persisted folds and bounded query admission, independent of panel rendering. */
var StatisticsController = class {
	ctx;
	lockWaitMs;
	ready;
	attached = /* @__PURE__ */ new WeakSet();
	packets = /* @__PURE__ */ new Map();
	source;
	releaseCost;
	costReady = false;
	costTransition = Promise.resolve();
	costEnabled = false;
	costGeneration = 0;
	readers = 0;
	waiting = [];
	constructor(ctx, lockWaitMs = 1e4) {
		this.ctx = ctx;
		this.lockWaitMs = lockWaitMs;
		this.source = new SessionSource(ctx);
		this.ready = ctx.sessionProjections.register(accountingProjection);
		ctx.effect(() => () => this.setCostEnabled(false), "aicraft: release cost projection");
		ctx.on("agent/disposed", ({ agent }) => {
			this.attached.delete(agent);
		});
		ctx.on("subagent/start", async (info) => {
			const owner = ctx.agents.get(info.parentSessionId);
			if (!owner || !this.attached.has(owner)) return;
			const cwd = owner.session.header.cwd;
			if (!cwd) return;
			await this.ready;
			await this.tracking(cwd, (value) => {
				const session = value.sessions.find((item) => item.id === info.parentSessionId);
				if (!session.children.some((child) => child.id === info.id)) session.children.push({
					id: info.id,
					local: info.local,
					provider: info.provider
				});
			});
		});
		ctx.on("agent/created", async ({ agent }) => {
			const projection = await this.ready;
			const cwd = agent.session.header.cwd;
			if (!cwd || agent.session.header.origin === "side") return;
			const parent = agent.session.header.parentSession, owner = parent ? ctx.agents.get(parent) : void 0;
			if (agent.session.header.origin === "subagent" && owner && this.attached.has(owner)) {
				await this.track(agent);
				return;
			}
			let saved;
			try {
				saved = await this.tracking(cwd);
			} catch (error) {
				ctx.get("logger")?.warn(`AICraft accounting metadata unavailable: ${String(error)}`);
				return;
			}
			if (saved.sessions.some((item) => item.id === agent.session.id) || projection.stateOf(agent.session).tracked) await this.track(agent);
		});
	}
	/**
	* START_METHOD_StatisticsController.setCostEnabled
	* Apply the profile choice and release registrations before a subsequent event can drive them.
	*/
	setCostEnabled(enabled) {
		return diagnosticOperation({
			path: "src/execution-accounting/statistics.ts",
			method: "StatisticsController.setCostEnabled"
		}, {}, async () => {
			if (enabled === this.costEnabled) return;
			this.costEnabled = enabled;
			const generation = ++this.costGeneration;
			this.packets.clear();
			diagnosticEvent("accounting.cost.preference", {
				enabled,
				generation
			});
			const release = this.releaseCost;
			this.releaseCost = void 0;
			this.costReady = false;
			const released = release?.();
			if (release) diagnosticEvent("accounting.cost.detached", { generation });
			this.costTransition = this.costTransition.catch(() => {}).then(async () => {
				await released;
				if (!enabled || generation !== this.costGeneration) return;
				const registration = this.ctx.sessionProjections.register(costProjection);
				this.releaseCost = registration;
				await registration;
				if (generation !== this.costGeneration) return;
				this.costReady = true;
				diagnosticEvent("accounting.cost.attached", { generation });
			}).catch(async (error) => {
				if (generation === this.costGeneration && this.releaseCost) {
					const dispose = this.releaseCost;
					this.releaseCost = void 0;
					await dispose();
				}
				diagnosticEvent("accounting.cost.transition-failed", { generation });
				throw error;
			});
			await this.costTransition;
		});
	}
	/** Give the tariff service the same choice and generation as task statistics.*/
	get costChoice() {
		return {
			enabled: this.costEnabled,
			generation: this.costGeneration
		};
	}
	/** Keep project accounting metadata separate from session logs. */
	async tracking(cwd, update) {
		return diagnosticOperation({ path: "src/execution-accounting/statistics.ts" }, { projectPath: cwd }, async () => {
			const path = ".aicraft/accounting.json", signal = new AbortController().signal;
			const read = async (owner) => {
				if (!await this.ctx.fs.lstat(path, { cwd })) return {
					value: {
						version: 1,
						sessions: []
					},
					version: null
				};
				const doc = await readMaterial(this.ctx.fs, cwd, path, signal, void 0, owner);
				return {
					value: trackingSchema.parse(JSON.parse(doc.text)),
					version: doc.version
				};
			};
			if (!update) return (await read()).value;
			await targetFor(this.ctx.fs, cwd, path, signal);
			return withSourceAccess(this.ctx.fs, cwd, signal, (owner) => withFileLock(join(cwd, path), async () => {
				const target = await targetFor(this.ctx.fs, cwd, path, signal);
				const { value, version } = await read(owner);
				update(value);
				await diagnosticPublication(() => writeProjectText(this.ctx.fs, target, JSON.stringify(value, null, 2) + "\n", version === null ? { kind: "createIfAbsent" } : {
					kind: "replaceIfVersion",
					version
				}, void 0, {
					mode: "workspace-write",
					workspaceRoot: cwd
				}, owner), target, "writeText");
				return value;
			}, { waitMs: this.lockWaitMs }));
		});
	}
	/**
	* START_METHOD_StatisticsController.track
	* Track only AICraft executors and their native descendants; never append custom chat events.
	*/
	async track(agent) {
		return diagnosticOperation({
			path: "src/execution-accounting/statistics.ts",
			method: "StatisticsController.track"
		}, { sessionId: agent.session.id }, async () => {
			await this.ready;
			if (this.attached.has(agent)) return;
			const cwd = agent.session.header.cwd;
			if (!cwd) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("AICraft accounting requires the session project directory"), ownMessage({ key: "reasonAICraftAccountingRequiresTheSessionProjectDirectory" })));
			const id = agent.session.id;
			this.attached.add(agent);
			try {
				await this.tracking(cwd, (value) => {
					if (!value.sessions.some((item) => item.id === id)) value.sessions.push({
						id,
						children: []
					});
				});
			} catch (error) {
				this.attached.delete(agent);
				throw error;
			}
		});
	}
	/**
	* START_METHOD_StatisticsController.read
	* Validate the requested root; retain saved descendants even when their parent packet is unavailable.
	*/
	async read(cwd, taskId, sessionId, signal, includeCost = true) {
		return diagnosticOperation({
			path: "src/execution-accounting/statistics.ts",
			method: "StatisticsController.read"
		}, {
			projectPath: cwd,
			taskId,
			sessionId
		}, async () => {
			const generation = this.costGeneration;
			const wantsCost = includeCost && this.costEnabled;
			await this.ready;
			if (wantsCost && generation === this.costGeneration) {
				await this.costTransition.catch(() => {});
				signal.throwIfAborted();
			}
			const currentCost = () => wantsCost && generation === this.costGeneration && this.costReady;
			if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Invalid task identifier"), ownMessage({ key: "reasonInvalidTaskIdentifier" })));
			await readTaskState(this.ctx.fs, cwd, taskId, signal);
			const { runs, preparation, preparationIssue } = await readHistory(this.ctx.fs, cwd, taskId, signal);
			if (preparationIssue && !runs.length) throw diagnosticRejection(preparationIssue);
			const ordered = conversations(runs, preparation).filter((item) => sessionId === null || item.sessionId === sessionId);
			const selected = ordered.filter((item, index) => ordered.findIndex((other) => other.sessionId === item.sessionId) === index);
			const roots = selected.map((item) => item.sessionId);
			const fromPreparation = new Set(preparation ? [preparation.sessionId] : []);
			if (sessionId !== null && !roots.includes(sessionId)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("The session does not belong to this task"), ownMessage({ key: "reasonTheSessionDoesNotBelongToThisTask" })));
			let tracking = {
				version: 1,
				sessions: []
			};
			let trackingUnavailable = false;
			try {
				tracking = await this.tracking(cwd);
			} catch {
				trackingUnavailable = true;
			}
			const values = /* @__PURE__ */ new Map(), stack = [...roots].reverse();
			while (stack.length) {
				signal.throwIfAborted();
				const id = stack.pop();
				if (values.has(id)) continue;
				let packet = null;
				try {
					packet = await this.observe(cwd, id, signal, generation, currentCost);
				} catch (error) {
					if (signal.aborted) throw error;
				}
				signal.throwIfAborted();
				const saved = tracking.sessions.find((item) => item.id === id);
				const value = {
					state: packet?.state ?? null,
					cost: packet?.cost,
					live: packet?.live ?? false,
					children: [],
					reasons: []
				};
				values.set(id, value);
				const children = /* @__PURE__ */ new Map();
				if (!packet) value.reasons.push({ key: "reasonSomeSessionStatisticsAreUnavailable" });
				else {
					if (!fromPreparation.has(id) && !packet.state.tracked && !saved) value.reasons.push({ key: "reasonEarlierSubagentUsageMayBeMissing" });
					if (trackingUnavailable) value.reasons.push({ key: "reasonDelegationAccountingMetadataIsUnavailable" });
					for (const child of packet.state.children) children.set(child.id, { local: child.local });
					if (!Array.isArray(packet.catalog)) value.reasons.push({ key: "reasonSubagentDiscoveryIsUnavailable" });
					else for (const item of packet.catalog) {
						const child = record(item);
						if (typeof child.id === "string" && !children.has(child.id)) children.set(child.id, { local: child.mode !== "external" });
					}
				}
				for (const child of saved?.children ?? []) children.set(child.id, { local: child.local });
				for (const [child, info] of children) if (info.local) {
					if (fromPreparation.has(id)) fromPreparation.add(child);
					value.children.push(child);
					stack.push(child);
				} else value.reasons.push({ key: "reasonExternalSubagentUsageIsUnavailable" });
			}
			const reachable = (root) => {
				const ids = /* @__PURE__ */ new Set(), pending = [root];
				while (pending.length) {
					const id = pending.pop();
					if (ids.has(id)) continue;
					ids.add(id);
					pending.push(...values.get(id).children);
				}
				return ids;
			};
			const now = Date.now();
			const costState = currentCost() ? "enabled" : includeCost && this.costEnabled ? "unavailable" : "disabled";
			const aggregate = aggregateStatistics(new Set(values.keys()), new Set(roots), values, now, costState);
			if (preparationIssue && sessionId === null) {
				aggregate.coverageIncomplete = true;
				aggregate.incomplete.push(preparationIssue.message);
				aggregate.incompleteMessages.push(preparationIssue.uiMessage);
				for (const row of aggregate.models) {
					if (row.generationSpeed.availability === "complete") row.generationSpeed.availability = "partial";
					row.generationSpeed.reasons.push(preparationIssue.uiMessage);
				}
			}
			return {
				...aggregate,
				pricingGeneration: this.costGeneration,
				chats: sessionId !== null ? [] : selected.map((item) => {
					const { sessionId, startedAt } = item;
					const group = aggregateStatistics(reachable(sessionId), /* @__PURE__ */ new Set([sessionId]), values, now, costState);
					if ("preparation" in item) return {
						...group,
						sessionId,
						preparation: {
							startedAt,
							model: item.preparation.model
						}
					};
					const { run, number } = item;
					return {
						...group,
						sessionId,
						run: {
							id: run.id,
							stepId: run.stepId,
							number,
							startedAt,
							status: run.status,
							model: run.model
						}
					};
				})
			};
		});
	}
	/** Keep completed folds in one bounded LRU. An incomplete money packet can be read again.*/
	async observe(cwd, id, signal, generation = this.costGeneration, currentCost = () => false) {
		if (this.readers >= 2) await new Promise((resolve) => this.waiting.push(resolve));
		else this.readers++;
		const includeCost = currentCost();
		const key = JSON.stringify([
			cwd,
			id,
			generation,
			includeCost
		]);
		try {
			signal.throwIfAborted();
			const result = await this.source.read(cwd, id, signal, this.packets.get(key), currentCost);
			signal.throwIfAborted();
			this.packets.delete(key);
			if (result.packet && result.stamp && generation === this.costGeneration && (!includeCost || result.packet.cost)) {
				this.packets.set(key, {
					stamp: result.stamp,
					packet: result.packet
				});
				if (this.packets.size > 128) this.packets.delete(this.packets.keys().next().value);
			}
			return result.packet;
		} catch (error) {
			this.packets.delete(key);
			throw error;
		} finally {
			const next = this.waiting.shift();
			if (next) next();
			else this.readers--;
		}
	}
};
//#endregion
//#region .build/host/project-settings/rules.js
/**
* FILE: plugin/src/project-settings/rules.ts
* DESCRIPTION: Read and explicitly migrate shared project rules
*/
/** Prefer project rules and identify the actual candidate on access failure.
*/
async function projectRulesFile(fs, cwd, signal, owner) {
	return withSourceAccess(fs, cwd, signal, async (access) => {
		for (const file of ["project-rules.md", "agent-rules.md"]) {
			const path = `.aicraft/${file}`;
			try {
				await targetFor(fs, cwd, path, signal);
				if (await fs.lstat(path, { cwd }, signal)) return file;
				const parent = await projectDirectory(fs, cwd, ".aicraft", signal, access);
				if (!parent) break;
				await confirmAbsent(fs, cwd, path, parent, signal, access);
			} catch (error) {
				throw creationFailureReason(error, path);
			}
		}
		return "project-rules.md";
	}, owner);
}
/**
* Called only under the project writer lock by explicit open/prepare operations.
*/
async function migrateProjectRules(fs, cwd, signal) {
	if (await projectRulesFile(fs, cwd, signal) !== "agent-rules.md") return;
	const source = await targetFor(fs, cwd, ".aicraft/agent-rules.md", signal);
	const target = await targetFor(fs, cwd, ".aicraft/project-rules.md", signal);
	const document = await readMaterial(fs, cwd, ".aicraft/agent-rules.md", signal);
	const from = fileURLToPath(fs.fileUrl(source)), to = fileURLToPath(fs.fileUrl(target));
	if (fs.processPathFromHostPath(from) !== fs.processPath(source) || fs.processPathFromHostPath(to) !== fs.processPath(target)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("This filesystem does not support local rules renaming"), ownMessage({ key: "reasonThisFilesystemDoesNotSupportLocalRulesRenaming" })));
	await withSourceAccess(fs, cwd, signal, async () => {
		if ((await fs.lstat(".aicraft/agent-rules.md", { cwd }, signal))?.version !== document.version) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Project rules changed before renaming. Try again."), ownMessage({ key: "reasonProjectRulesChangedBeforeRenamingTryAgain" })));
		if (await fs.lstat(".aicraft/project-rules.md", { cwd }, signal)) return;
		signal.throwIfAborted();
		await diagnosticPublication(() => rename(from, to), to, "rename");
	});
}
/**
* START_METHOD_openProjectRules
* Explicit Project rules action; preserve existing instructions when adopting the new name.
*/
async function openProjectRules(fs, cwd, waitMs, signal) {
	return diagnosticOperation({
		path: "src/project-settings/rules.ts",
		method: "openProjectRules"
	}, { projectPath: cwd }, async () => {
		return withFileLock(join(cwd, ".aicraft"), async () => {
			await assertProjectWritable(fs, cwd, signal);
			await migrateProjectRules(fs, cwd, signal);
			return readMaterial(fs, cwd, ".aicraft/project-rules.md", signal);
		}, { waitMs });
	});
}
/**
* START_METHOD_readRulesAndRole
* Read current shared rules and the selected role without changing project files.
* @param fs - DSH filesystem provider.
* @param cwd - Registered project directory.
* @param roleId - Role identity from the saved process.
* @param signal - Caller cancellation.
* @returns Current shared rules and the selected role instructions.
*/
async function readRulesAndRole(fs, cwd, roleId, signal) {
	return diagnosticOperation({
		path: "src/project-settings/rules.ts",
		method: "readRulesAndRole"
	}, { projectPath: cwd }, async () => {
		return withSourceAccess(fs, cwd, signal, async (access) => {
			const read = async (path, missing) => {
				const target = await targetFor(fs, cwd, path, signal);
				const info = await fs.stat(target, signal);
				if (!info) throw diagnosticRejection(withUiMessage(new Error(missing), ownMessage({
					key: "missingInput",
					params: { path }
				})));
				if (info.type !== "file") throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error(`Executor input must be a file: ${path}`), ownMessage({
					key: "reasonExecutorInputMustBeAFileValue0",
					params: { value0: path }
				})));
				const { text: content } = await readSourceText(fs, cwd, path, signal, {
					target,
					version: info.version
				}, access);
				if (!content.trim()) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error(`Executor input must not be empty: ${path}`), ownMessage({
					key: "reasonExecutorInputMustNotBeEmptyValue0",
					params: { value0: path }
				})));
				return content;
			};
			const rules = await read(`.aicraft/${await projectRulesFile(fs, cwd, signal, access)}`, "Missing .aicraft/project-rules.md. Prepare or restore the project rules before starting an executor.");
			const rolePath = `.aicraft/config/roles/${roleId}.md`;
			return {
				rules,
				role: await read(rolePath, `Add the role instruction in ${rolePath} before starting an executor.`)
			};
		});
	});
}
//#endregion
//#region .build/host/project-settings/project.js
/**
* FILE: plugin/src/project-settings/project.ts
* DESCRIPTION: Read project readiness and prepare missing settings
*/
const defaultProcess = {
	language: "ru",
	name: "Анализ → изменение файла → ревью",
	steps: [
		{
			id: "analysis",
			title: "Анализ",
			role: "analyst",
			model: defaultStepModel()
		},
		{
			id: "implementation",
			title: "Изменение файла",
			role: "developer",
			model: defaultStepModel()
		},
		{
			id: "review",
			title: "Ревью",
			role: "reviewer",
			model: defaultStepModel()
		}
	]
};
const defaults = {
	"project-rules.md": "## Общие правила\n\nРаботай только в пределах постановки задачи. При недостатке требований задай вопрос разработчику. Сохраняй результат в каталоге этапа. Не переводи и не закрывай задачу самостоятельно. Не создавай коммиты, не переключай ветки и не отправляй изменения без отдельного поручения.\n\nЕсли координатор потребовал остановиться, прекрати работу при первой возможности. Сообщи ему, что сделано и где ты остановился. Дождись нового поручения.\n",
	"request.md": "# Постановка задачи\n\n## Требования\n\n## Ожидаемый результат\n\n## Условия приёмки\n",
	"knowledge-base/.gitkeep": "",
	"tasks/.gitkeep": ""
};
/** Read a creation input from the verified project source.
*/
async function text(fs, cwd, path, signal) {
	return (await readSourceText(fs, cwd, `.aicraft/${path}`, signal)).text;
}
async function createText$1(fs, cwd, path, content, signal) {
	const target = await targetFor(fs, cwd, `.aicraft/${path}`, signal);
	await diagnosticPublication(() => writeProjectText(fs, target, content, { kind: "createIfAbsent" }, signal, {
		mode: "workspace-write",
		workspaceRoot: cwd
	}), target, "writeText");
}
/**
* START_METHOD_hasAicraftProject
* Check only the directory icon for the picker. A broken link has no directory target.
* @param fs - DSH filesystem provider.
* @param cwd - Registered project directory.
* @param signal - Caller cancellation.
* @returns Whether .aicraft exists as a directory.
*/
async function hasAicraftProject(fs, cwd, signal) {
	return diagnosticOperation({
		path: "src/project-settings/project.ts",
		method: "hasAicraftProject"
	}, { projectPath: cwd }, async () => {
		return (await fs.stat(await targetFor(fs, cwd, ".aicraft/", signal), signal))?.type === "directory";
	});
}
/**
* START_METHOD_readProjectReadiness
* Read required settings without inspecting knowledge materials or their marker.
*/
async function readProjectReadiness(fs, cwd, signal, restriction) {
	return diagnosticOperation({
		path: "src/project-settings/project.ts",
		method: "readProjectReadiness"
	}, { projectPath: cwd }, async () => {
		const prepared = await projectDirectory(fs, cwd, ".aicraft", signal).catch((error) => {
			signal.throwIfAborted();
			if (error instanceof OperationRefusal && error.code === "dependency-unavailable") throw error;
			throw creationFailureReason(error, ".aicraft");
		}) !== null;
		const result = {
			prepared,
			needsPreparation: (await Promise.all(Object.keys(defaults).filter((path) => path !== "knowledge-base/.gitkeep").map(async (file) => {
				const path = `.aicraft/${file === "project-rules.md" ? await projectRulesFile(fs, cwd, signal) : file}`;
				try {
					return await fs.stat(await targetFor(fs, cwd, path, signal), signal);
				} catch (error) {
					throw creationFailureReason(error, path);
				}
			}))).some((info) => info?.type !== "file"),
			creationIssue: null,
			processes: [],
			requestTemplate: ""
		};
		let refusal = restriction;
		let readyProcess = false;
		if (!prepared) refusal = withUiMessage(new OperationRefusal("state-conflict", "Prepare AICraft project files first."), ownMessage({ key: "prepareFirst" }));
		else {
			let source = ".aicraft/request.md";
			try {
				result.requestTemplate = await text(fs, cwd, "request.md", signal);
				source = ".aicraft/config/processes";
				const entries = await readDirectory(fs, cwd, source, void 0, signal);
				source = void 0;
				for (const entry of entries) {
					if (entry.type !== "file" || !entry.name.endsWith(".jsonc")) continue;
					const id = entry.name.slice(0, -6);
					if (!settingsIdPattern.test(id)) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", `${entry.name}: Process filenames must be lowercase identifiers`), ownMessage({
						key: "reasonProcessFilenamesMustBeLowercaseIdentifiers",
						details: [entry.name]
					})));
					const definition = await process$1(fs, cwd, id, signal);
					readyProcess ||= definition.steps.length > 0;
					result.processes.push({
						id,
						name: definition.name
					});
				}
				result.processes.sort((a, b) => a.id.localeCompare(b.id));
			} catch (error) {
				signal.throwIfAborted();
				refusal ??= creationFailureReason(error, source);
			}
		}
		if (refusal) {
			result.creationIssue = refusal.message;
			result.creationIssueMessage = messageOf(refusal);
		} else if (result.processes.length === 0) {
			result.creationIssue = "Add a process definition before creating a task.";
			result.creationIssueMessage = { key: "addProcessFirst" };
		} else if (!readyProcess) {
			result.creationIssue = "Add roles and at least one step in Project settings before creating a task.";
			result.creationIssueMessage = { key: "addStepsFirst" };
		}
		return {
			readiness: result,
			refusal
		};
	});
}
/**
* START_METHOD_prepareProject
* Create missing defaults without overwriting existing project materials.
* @param fs - DSH filesystem.
* @param subprocess - Git command provider.
* @param cwd - Canonical local project directory.
* @param config - Operation limits.
* @param signal - Caller cancellation.
* @returns Updated project readiness.
*/
async function prepareProject(fs, subprocess, cwd, config, signal, request, readProject) {
	return diagnosticOperation({
		path: "src/project-settings/project.ts",
		method: "prepareProject"
	}, { projectPath: cwd }, async () => {
		const input = request === null ? null : validate(z.object({
			template: z.enum([
				"ru",
				"en",
				"manual"
			]),
			processId: z.string().regex(settingsIdPattern),
			definition: processDraftSchema.nullable()
		}), request);
		const language = input?.template === "en" || input?.template === "manual" ? "en" : "ru";
		const definition = input?.template === "manual" ? input.definition : input ? processTemplate(language) : defaultProcess;
		if (!definition || !definition.name.trim() || definition.steps.some((step) => !step.title.trim())) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Enter a process name and names for any steps."), ownMessage({ key: "reasonEnterAProcessNameAndNamesForAnySteps" })));
		const roles = input?.template === "manual" ? {} : templateRoleInstructions(language);
		if (input?.template !== "manual" && definition.steps.some((step) => !roles[step.role])) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Choose a supported role for each step."), ownMessage({ key: "reasonChooseASupportedRoleForEachStep" })));
		const processPath = `config/processes/${input?.processId ?? "manual"}.jsonc`;
		const files = {
			...defaults,
			...Object.fromEntries(Object.entries(roles).map(([id, text]) => [`config/roles/${id}.md`, text]))
		};
		if (language === "en") {
			files["project-rules.md"] = "## Shared rules\n\nWork only within the task requirements. Ask the user if requirements are incomplete. Save results in the step directory. Do not advance or close the task yourself. Do not create commits, switch branches or push changes without a separate instruction.\n\nIf the coordinator asks you to stop, stop working at the first opportunity. Tell the coordinator what you have done and where you stopped. Wait for a new assignment.\n";
			files["request.md"] = "# Task requirements\n\n## Requirements\n\n## Expected result\n\n## Acceptance criteria\n";
		}
		for (const path of [...Object.keys(files), processPath]) await targetFor(fs, cwd, `.aicraft/${path}`, signal);
		return withFileLock(join(cwd, ".aicraft"), async () => {
			signal.throwIfAborted();
			await assertProjectWritable(fs, cwd, signal);
			const target = await targetFor(fs, cwd, `.aicraft/${processPath}`, signal);
			if (input && await fs.stat(target, signal)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("A process with this ID already exists. Choose another ID."), ownMessage({ key: "reasonAProcessWithThisIDAlreadyExistsChooseAnotherID" })));
			await migrateProjectRules(fs, cwd, signal);
			for (const path of Object.keys(files)) await targetFor(fs, cwd, `.aicraft/${path}`, signal);
			diagnosticAccepted({
				input,
				language
			});
			for (const [path, content] of Object.entries(files)) if (!await fs.stat(await targetFor(fs, cwd, `.aicraft/${path}`, signal), signal)) await createText$1(fs, cwd, path, content, signal);
			if (!await fs.stat(target, signal)) await createText$1(fs, cwd, processPath, JSON.stringify(definition, null, 2) + "\n", signal);
			return readProject(fs, subprocess, cwd, config, signal);
		}, { waitMs: config.lockWaitMs });
	});
}
//#endregion
//#region .build/host/project-settings/processes.js
/**
* FILE: plugin/src/project-settings/processes.ts
* DESCRIPTION: Read and save project process definitions
*/
/**
* Validate process identifiers before constructing project-relative paths.
*/
function identifier(id) {
	if (typeof id !== "string" || id !== id.trim() || !settingsIdPattern.test(id)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Use a lowercase identifier with letters, digits and hyphens"), ownMessage({ key: "reasonUseALowercaseIdentifierWithLettersDigitsAndHyphens" })));
}
/**
* Parse a process draft and retain the violated schema constraint.
*/
function definition(text) {
	const errors = [];
	const value = parse(text, errors, { allowTrailingComma: true });
	if (errors.length) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Process definition is invalid"), ownMessage({ key: "reasonProcessDefinitionIsInvalid" })));
	return validate(processDraftSchema, value);
}
/**
* Read the original versioned process definition.
*/
async function readProcess(fs, cwd, id, signal) {
	identifier(id);
	const file = await readMaterial(fs, cwd, `.aicraft/config/processes/${id}.jsonc`, signal);
	return {
		id,
		definition: definition(file.text),
		version: file.version
	};
}
/**
* START_METHOD_saveProcess
* Save only a project template with version checks; never rewrite task snapshots.
*/
async function saveProcess(fs, cwd, id, input, version, waitMs, signal, templateLanguage = null) {
	return diagnosticOperation({
		path: "src/project-settings/processes.ts",
		method: "saveProcess"
	}, { projectPath: cwd }, async () => {
		identifier(id);
		if (templateLanguage !== null && (version !== null || !["ru", "en"].includes(templateLanguage))) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Choose a bundled template only for a new process"), ownMessage({ key: "reasonChooseABundledTemplateOnlyForANewProcess" })));
		const value = validate(processSchema, input);
		if (!value.name.trim() || value.steps.some((step) => !step.title.trim())) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Process and step names must not be empty"), ownMessage({ key: "reasonProcessAndStepNamesMustNotBeEmpty" })));
		await targetFor(fs, cwd, `.aicraft/config/processes/${id}.jsonc`, signal);
		if ((await fs.stat(await fs.resolve(".aicraft", {
			cwd,
			signal
		}), signal))?.type !== "directory") throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Initialize an AICraft project first"), ownMessage({ key: "reasonInitializeAnAICraftProjectFirst" })));
		return withFileLock(join(cwd, ".aicraft"), async () => {
			await assertProjectWritable(fs, cwd, signal);
			signal.throwIfAborted();
			const root = await fs.resolve(".aicraft", {
				cwd,
				signal
			});
			if ((await fs.stat(root, signal))?.type !== "directory") throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Initialize an AICraft project first"), ownMessage({ key: "reasonInitializeAnAICraftProjectFirst" })));
			const path = `.aicraft/config/processes/${id}.jsonc`;
			const target = await targetFor(fs, cwd, path, signal);
			const current = await fs.lstat(path, { cwd }, signal);
			if (current?.type === "symlink" || current && current.type !== "file") throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Process template must be a regular file"), ownMessage({ key: "reasonProcessTemplateMustBeARegularFile" })));
			if (version === null ? Boolean(current) : !current || current.version !== version) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Process changed outside the editor. Reload settings before saving."), ownMessage({ key: "reasonProcessChangedOutsideTheEditorReloadSettingsBeforeSaving" })));
			const instructions = templateLanguage ? templateRoleInstructions(templateLanguage) : {};
			const missing = [];
			for (const role of new Set(value.steps.map((step) => step.role))) {
				const rolePath = `.aicraft/config/roles/${role}.md`;
				const roleTarget = await targetFor(fs, cwd, rolePath, signal);
				if (await fs.lstat(rolePath, { cwd }, signal)) await readMaterial(fs, cwd, rolePath, signal);
				else if (instructions[role]) missing.push({
					target: roleTarget,
					text: instructions[role]
				});
				else throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error(`Create role "${role}" before saving this process.`), ownMessage({
					key: "reasonCreateRoleValue0BeforeSavingThisProcess",
					params: { value0: role }
				})));
			}
			const original = current ? definition((await readMaterial(fs, cwd, path, signal)).text) : void 0;
			const merged = {
				...original,
				...value,
				steps: value.steps.map((step) => ({
					...original?.steps.find((old) => old.id === step.id),
					...step
				}))
			};
			const text = JSON.stringify(merged, null, 2) + "\n";
			if (new TextEncoder().encode(text).length > 2 * 1024 * 1024) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Process template is too large"), ownMessage({ key: "reasonProcessTemplateIsTooLarge" })));
			diagnosticAccepted(merged);
			for (const role of missing) await diagnosticPublication(() => writeProjectText(fs, role.target, role.text, { kind: "createIfAbsent" }, signal, {
				mode: "workspace-write",
				workspaceRoot: cwd
			}), role.target, "writeText");
			const saved = await diagnosticPublication(() => writeConfirmed(fs, target, text, version === null ? { kind: "createIfAbsent" } : {
				kind: "replaceIfVersion",
				version
			}, signal, {
				mode: "workspace-write",
				workspaceRoot: cwd
			}, {
				readSignal: signal,
				verify: (read) => verifyMaterialWrite(fs, cwd, path, target, signal, read)
			}), target, "writeText");
			return {
				id,
				definition: definition(text),
				version: saved.version
			};
		}, { waitMs });
	});
}
/**
* Read and validate the selected process without changing its contents.
*/
async function process$1(fs, cwd, id, signal) {
	const path = `config/processes/${id}.jsonc`;
	const errors = [];
	const value = parse(await creationText(fs, cwd, path, signal), errors, { allowTrailingComma: true });
	if (errors.length) {
		const location = `.aicraft/${path} @ ${errors[0].offset} (${printParseErrorCode(errors[0].error)})`;
		throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", `Process ${location} contains invalid JSONC`), ownMessage({
			key: "reasonProcessValue0ContainsInvalidJSONC",
			params: { value0: location }
		})));
	}
	try {
		return validate(processDraftSchema, value);
	} catch (error) {
		if (!(error instanceof z.ZodError)) throw error;
		throw diagnosticRejection(creationFailureReason(new OperationRefusal("state-conflict", error.message, { cause: error }), `.aicraft/${path}`));
	}
}
/** Identify the unavailable settings source, including failures before the provider reads its contents.
*/
async function creationText(fs, cwd, path, signal) {
	try {
		return await text(fs, cwd, path, signal);
	} catch (error) {
		signal.throwIfAborted();
		throw creationFailureReason(error, `.aicraft/${path}`);
	}
}
/**
* START_METHOD_readProcessForTask
* Validate the selected process and its current shared instructions.
*/
async function readProcessForTask(fs, cwd, id, signal) {
	return diagnosticOperation({
		path: "src/project-settings/processes.ts",
		method: "readProcessForTask"
	}, { projectPath: cwd }, async () => {
		const route = await process$1(fs, cwd, id, signal);
		if (!route.steps.length) {
			const path = `.aicraft/config/processes/${id}.jsonc`;
			throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", `${path}: Add at least one step before creating a task.`), ownMessage({
				key: "constraintAddAtLeastOneStepBeforeCreatingATask",
				details: [path]
			})));
		}
		for (const role of new Set(route.steps.map((step) => step.role))) {
			const path = `config/roles/${role}.md`;
			if (!(await creationText(fs, cwd, path, signal)).trim()) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", `.aicraft/${path}: Role ${role} has no instructions`), ownMessage({
				key: "reasonRoleValue0HasNoInstructions",
				params: { value0: role },
				details: [`.aicraft/${path}`]
			})));
		}
		const rules = await projectRulesFile(fs, cwd, signal);
		if (!(await creationText(fs, cwd, rules, signal)).trim()) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", `.aicraft/${rules}: The project has no project rules`), ownMessage({
			key: "reasonTheProjectHasNoProjectRules",
			details: [`.aicraft/${rules}`]
		})));
		return route;
	});
}
//#endregion
//#region .build/host/project-settings/process-templates.js
const directory = ".aicraft/config/processes";
const extension = ".jsonc";
const missing = (id) => new OperationRefusal("not-found", `Process template "${id}" was not found`);
/** Read one bounded document and apply the same draft normalization as the editor.
*/
async function loadTemplate(fs, cwd, signal, id, version, owner) {
	const path = `${directory}/${id}${extension}`;
	let text;
	try {
		text = (await readMaterial(fs, cwd, path, signal, { version }, owner)).text;
	} catch (error) {
		signal.throwIfAborted();
		if (!(error instanceof MaterialReadRefusal)) throw error;
		if (error.reason === "missing") {
			const parent = await projectDirectory(fs, cwd, directory, signal, owner);
			if (!parent) throw new OperationRefusal("version-conflict", "The process directory disappeared during the request");
			await confirmAbsent(fs, cwd, path, parent, signal, owner);
			throw missing(id);
		}
		throw new OperationRefusal(error.reason === "not-file" ? "dependency-unavailable" : error.reason === "changed" || error.reason === "disappeared" ? "version-conflict" : "state-conflict", `Cannot read ${path}: ${error.message}`, { cause: error });
	}
	try {
		const parsed = definition(text);
		return {
			id,
			definition: {
				...parsed,
				language: parsed.language ?? "en"
			}
		};
	} catch (error) {
		throw new OperationRefusal("state-conflict", `Invalid process definition in ${path}`, { cause: error });
	}
}
/** Translate established provider facts at the settings boundary, preserving cancellation.
*/
function query(cwd, signal, read) {
	return diagnosticOperation({ path: "src/project-settings/process-templates.ts" }, { projectPath: cwd }, async () => {
		try {
			signal.throwIfAborted();
			const result = await read();
			signal.throwIfAborted();
			return result;
		} catch (error) {
			signal.throwIfAborted();
			if (error instanceof OperationRefusal) throw diagnosticRejection(error);
			throw diagnosticRejection(new OperationRefusal(materialReadFailure(error, signal), "Cannot read saved process templates", { cause: error }));
		}
	});
}
/** Return a complete catalog of ordinary files or reject the entire request.
*/
function listProcessTemplates(fs, cwd, signal) {
	return query(cwd, signal, async () => {
		diagnosticAccepted({ request: "list" });
		return withSourceAccess(fs, cwd, signal, async (access) => {
			const target = await projectDirectory(fs, cwd, directory, signal, access);
			if (!target) return [];
			const verify = await guardSource(fs, cwd, directory, target, signal, void 0, () => new OperationRefusal("version-conflict", `${directory} changed during enumeration`));
			const files = [];
			for (const entry of await fs.listDir(target, signal)) {
				if (!entry.name.endsWith(extension)) continue;
				const path = `${directory}/${entry.name}`;
				const info = await fs.lstat(path, { cwd }, signal);
				if (info?.type === "symlink" && (entry.type !== "file" || fs.processPath(entry.target) !== join(fs.processPath(target), entry.name))) continue;
				if (!info || entry.type !== info.type || entry.version !== void 0 && entry.version !== info.version) throw new OperationRefusal("version-conflict", `${path} changed during enumeration`);
				if (info.type === "file") files.push({
					name: entry.name,
					version: info.version
				});
			}
			await verify();
			const templates = [];
			for (const { name, version } of files) {
				const id = name.slice(0, -6);
				try {
					identifier(id);
				} catch (error) {
					throw new OperationRefusal("state-conflict", `Invalid process template filename: ${name}`, { cause: error });
				}
				const saved = await loadTemplate(fs, cwd, signal, id, version, access);
				templates.push({
					id,
					name: saved.definition.name
				});
			}
			return templates;
		});
	});
}
/** Validate the supplied ID before constructing any path, without enumerating sibling definitions.
*/
function readProcessTemplate(fs, cwd, id, signal) {
	return query(cwd, signal, async () => {
		try {
			identifier(id);
		} catch (error) {
			throw new OperationRefusal("invalid-input", "Invalid process template ID", { cause: error });
		}
		diagnosticAccepted({
			request: "read",
			processId: id
		});
		return withSourceAccess(fs, cwd, signal, async (access) => {
			if (!await projectDirectory(fs, cwd, directory, signal, access)) throw missing(id);
			return loadTemplate(fs, cwd, signal, id, void 0, access);
		});
	});
}
//#endregion
//#region .build/host/project-settings/roles.js
/**
* FILE: plugin/src/project-settings/roles.ts
* DESCRIPTION: Save and delete shared role instructions
*/
/**
* START_METHOD_saveRole
* Save a shared role instruction, using the material editor's versioned writer for edits.
*/
async function saveRole(fs, cwd, id, text, version, waitMs, signal) {
	return diagnosticOperation({
		path: "src/project-settings/roles.ts",
		method: "saveRole"
	}, { projectPath: cwd }, async () => {
		identifier(id);
		if (!text.trim() || text.includes("\0") || new TextEncoder().encode(text).length > 2 * 1024 * 1024) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Role instructions must be nonempty UTF-8 text, at most 2 MiB"), ownMessage({ key: "reasonRoleInstructionsMustBeNonemptyUTF8TextAtMost2MiB" })));
		const path = `.aicraft/config/roles/${id}.md`;
		if (version !== null) {
			const file = await saveMaterial(fs, cwd, path, text, version, waitMs, signal);
			return {
				id,
				text: file.text,
				version: file.version
			};
		}
		await targetFor(fs, cwd, path, signal);
		if ((await fs.stat(await fs.resolve(".aicraft", {
			cwd,
			signal
		}), signal))?.type !== "directory") throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Initialize an AICraft project first"), ownMessage({ key: "reasonInitializeAnAICraftProjectFirst" })));
		return withFileLock(join(cwd, ".aicraft"), async () => {
			await assertProjectWritable(fs, cwd, signal);
			const target = await targetFor(fs, cwd, path, signal);
			if (await fs.lstat(path, { cwd }, signal)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("A role with this ID already exists"), ownMessage({ key: "reasonARoleWithThisIDAlreadyExists" })));
			diagnosticAccepted({
				id,
				text,
				version
			});
			return {
				id,
				text,
				version: (await diagnosticPublication(() => writeConfirmed(fs, target, text, { kind: "createIfAbsent" }, signal, {
					mode: "workspace-write",
					workspaceRoot: cwd
				}, {
					readSignal: signal,
					verify: (read) => verifyMaterialWrite(fs, cwd, path, target, signal, read)
				}), target, "writeText")).version
			};
		}, { waitMs });
	});
}
/**
* START_METHOD_deleteRole
* Delete the selected instruction, preserving every task and process reference.
*/
async function deleteRole(fs, cwd, id, version, waitMs, signal) {
	return diagnosticOperation({
		path: "src/project-settings/roles.ts",
		method: "deleteRole"
	}, { projectPath: cwd }, async () => {
		identifier(id);
		const path = `.aicraft/config/roles/${id}.md`;
		await targetFor(fs, cwd, path, signal);
		if ((await fs.stat(await fs.resolve(".aicraft", {
			cwd,
			signal
		}), signal))?.type !== "directory") throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Initialize an AICraft project first"), ownMessage({ key: "reasonInitializeAnAICraftProjectFirst" })));
		await withFileLock(join(cwd, ".aicraft"), async () => {
			await assertProjectWritable(fs, cwd, signal);
			const target = await targetFor(fs, cwd, path, signal);
			const current = await fs.lstat(path, { cwd }, signal);
			if (!current || current.type !== "file" || current.version !== version) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Role changed outside the editor. Reload settings before deleting."), ownMessage({ key: "reasonRoleChangedOutsideTheEditorReloadSettingsBeforeDeleting" })));
			const hostPath = fileURLToPath(fs.fileUrl(target));
			if (fs.processPathFromHostPath(hostPath) !== fs.processPath(target)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("This filesystem does not support local role deletion"), ownMessage({ key: "reasonThisFilesystemDoesNotSupportLocalRoleDeletion" })));
			await withSourceAccess(fs, cwd, signal, async () => {
				const latest = await fs.lstat(path, { cwd }, signal);
				if (!latest || latest.type !== "file" || latest.version !== version) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Role changed outside the editor. Reload settings before deleting."), ownMessage({ key: "reasonRoleChangedOutsideTheEditorReloadSettingsBeforeDeleting" })));
				signal.throwIfAborted();
				await diagnosticPublication(() => unlink(hostPath), hostPath, "unlink");
			});
		}, { waitMs });
	});
}
//#endregion
//#region .build/host/project-settings/introduction.js
/**
* FILE: plugin/src/project-settings/introduction.ts
* DESCRIPTION: Supply the canonical framework introduction independently of task data
*/
const aicraftIntroduction = "AICraft is a DeepSeek Harness plugin for working on tasks through configurable processes.\n\nA project is a working directory with AICraft settings and tasks. A process defines ordered stages, roles, and models. A task stores its request, stage states, and work materials. A stage is a unit of work with an assigned role and model. A role describes an agent's responsibilities. The agent follows the role instructions and project rules. A run is a stage execution linked to a DSH conversation and its results.\n\nAICraft prepares assignments, stores state and execution links, and provides commands for task management and access to materials. DSH connects models, executes agents, and stores conversations. The user and agents perform the work and make decisions within their authority. A coordinator is an agent role.\n\nThe task creation assistant agrees on the task request, process and startup conditions with the user. It then creates the task and launches the first stage. AICraft checks that the assistant is launching the task it created. The first executor works in a separate chat. Once the launch is confirmed, AICraft opens that chat if the user is still in the assistant chat.\n\nThe task journal links to the assistant conversation under “Task kickoff assistant”. Preparation does not count as a stage. The assistant has its own model and instructions in the DSH profile. One preset setting applies to both the assistant and new stage executors.\n\nThe task's saved process contains its stages, assigned roles, and models. Each model assignment includes a provider, model, and optional reasoning effort. New stage executors use the EDT-MCP preset when the current DSH profile confirms that both the 1C integration mode and preset permission are enabled; they use Standard Mode when either is confirmed disabled. If the required settings cannot be confirmed, the launch is refused. Per-stage preset assignments are not used. Existing conversations keep their preset. Model selection and assignment delivery follow the stage settings. A newly generated assignment includes project rules, role instructions, and a Your task section. For the first stage, this section includes the full task request. For later stages, the Your task section contains one list introduced by the plain line Previous work stages: without a separate Markdown heading. The first item is Original request: followed by the full project-relative path .aicraft/tasks/<Task ID>/request.md in backticks, without Markdown link syntax. The remaining items list preceding stages currently marked done in the task's saved process order, with their saved titles, roles, descriptions when present, and result-directory paths. The original-request item remains when there are no completed preceding stages; it is not a completed stage. The assignment instructs the executor to search the listed stages' prepared results from nearest to earliest for its role's assignment. A previous stage's input-prompt.md alone is not its result; an empty nearest result requires continuing the search. If the search is exhausted, results conflict, or material needed for the found assignment is unavailable, the executor must describe the problem and request a decision before dependent work. The Additional materials section contains the knowledge-base location when eligible materials exist and the selected stage's working directory. Existing saved assignments are preserved; Reset to default prepares a draft that requires Save before use. AICraft commands provide access to task state and transitions between stages.\n\nA finished run does not mean an accepted stage. After completing the last stage, close the task with a separate command. Role instructions and project rules define acceptance, rework, and when to ask the user for a decision.\n\nDescriptions and parameters of available commands accompany this introduction. A role name grants no additional permissions. A command error is not confirmation that the command completed.";
//#endregion
//#region .build/host/project-settings/settings.js
/**
* FILE: plugin/src/project-settings/settings.ts
* DESCRIPTION: Read editable processes and role documents
*/
/**
* START_METHOD_readSettings
* Read project templates and role choices, independently of task state.
*/
async function readSettings(fs, cwd, signal) {
	return diagnosticOperation({
		path: "src/project-settings/settings.ts",
		method: "readSettings"
	}, { projectPath: cwd }, async () => {
		const result = {
			processes: [],
			roles: [],
			roleDocuments: []
		};
		for (const kind of ["processes", "roles"]) {
			const dir = await targetFor(fs, cwd, `.aicraft/config/${kind}`, signal);
			if (!await fs.stat(dir, signal)) continue;
			for (const entry of await fs.listDir(dir, signal)) {
				const match = entry.name.match(kind === "processes" ? /^([a-z][a-z0-9-]*)\.jsonc$/ : /^([a-z][a-z0-9-]*)\.md$/);
				if (!match) continue;
				if (kind === "processes") result.processes.push(await readProcess(fs, cwd, match[1], signal));
				else {
					const role = await readMaterial(fs, cwd, `.aicraft/config/roles/${entry.name}`, signal);
					result.roles.push(match[1]);
					result.roleDocuments.push({
						id: match[1],
						text: role.text,
						version: role.version
					});
				}
			}
		}
		result.processes.sort((a, b) => a.id.localeCompare(b.id));
		result.roles.sort();
		result.roleDocuments.sort((a, b) => a.id.localeCompare(b.id));
		return result;
	});
}
//#endregion
//#region .build/host/step-execution/prompts.js
/**
* FILE: plugin/src/step-execution/prompts.ts
* DESCRIPTION: Open saved prompts and compose defaults from current inputs
*/
/**
* Validate and read the same executor inputs for the panel and dispatch.
* @param fs - DSH filesystem provider.
* @param cwd - Registered project directory.
* @param taskId - Task identity obtained from the current snapshot.
* @param roleId - Role identity from the saved process.
* @param signal - Caller cancellation.
* @returns Current rules, role and task requirements.
*/
async function readExecutionInputs(fs, cwd, taskId, roleId, signal) {
	const read = async (path, missing) => withSourceAccess(fs, cwd, signal, async (access) => {
		const target = await targetFor(fs, cwd, path, signal);
		const info = await fs.stat(target, signal);
		if (!info) throw withUiMessage(new Error(missing), ownMessage({
			key: "missingInput",
			params: { path }
		}));
		if (info.type !== "file") throw withUiMessage(/* @__PURE__ */ new Error(`Executor input must be a file: ${path}`), ownMessage({
			key: "reasonExecutorInputMustBeAFileValue0",
			params: { value0: path }
		}));
		const { text: content } = await readSourceText(fs, cwd, path, signal, {
			target,
			version: info.version
		}, access);
		if (!content.trim()) throw withUiMessage(/* @__PURE__ */ new Error(`Executor input must not be empty: ${path}`), ownMessage({
			key: "reasonExecutorInputMustNotBeEmptyValue0",
			params: { value0: path }
		}));
		return content;
	});
	const { rules, role } = await readRulesAndRole(fs, cwd, roleId, signal);
	const requestPath = `.aicraft/tasks/${taskId}/request.md`;
	return {
		rules,
		role,
		request: await read(requestPath, `Add task requirements in ${requestPath} before starting an executor.`)
	};
}
/**
* START_METHOD_openStepPrompt
* Open or create the editable prompt without creating a run.
*/
async function openStepPrompt(fs, waitMs, cwd, taskId, stepId, signal, beforeCreate, progress) {
	return diagnosticOperation({
		path: "src/step-execution/prompts.ts",
		method: "openStepPrompt"
	}, {
		projectPath: cwd,
		taskId,
		stepId
	}, async () => {
		return withFileLock(join(cwd, ".aicraft"), () => inputPrompt(fs, cwd, taskId, stepId, signal, void 0, beforeCreate, progress), { waitMs });
	});
}
/**
* START_METHOD_defaultStepPrompt
* Generate editor defaults without changing the saved prompt or its version.
*/
async function defaultStepPrompt(fs, waitMs, cwd, taskId, stepId, version, signal) {
	return diagnosticOperation({
		path: "src/step-execution/prompts.ts",
		method: "defaultStepPrompt"
	}, {
		projectPath: cwd,
		taskId,
		stepId
	}, async () => {
		if (!version) throw diagnosticRejection(withUiMessage(new OperationRefusal("invalid-input", "The original file version is required"), ownMessage({ key: "reasonTheOriginalFileVersionIsRequired" })));
		return withFileLock(join(cwd, ".aicraft"), async () => {
			const text = await inputPrompt(fs, cwd, taskId, stepId, signal, version);
			return {
				path: `.aicraft/tasks/${taskId}/${stepId}/input-prompt.md`,
				text,
				version,
				format: "markdown"
			};
		}, { waitMs });
	});
}
/** Compose stage scaffolding from verified task data without reading or publishing files.
*/
function composeAssignment(state, taskId, stepId, rules, role, request, hasKnowledge) {
	const step = state.process.steps.find((item) => item.id === stepId);
	const outputPath = `.aicraft/tasks/${taskId}/${stepId}`;
	const position = state.process.steps.indexOf(step);
	const completed = new Set(state.stepStates.filter((item) => item.status === "done").map((item) => item.id));
	const previous = state.process.steps.slice(0, position).filter((item) => completed.has(item.id));
	const language = state.process.language ?? "en";
	const labels = language === "ru" ? {
		step: "Этап",
		role: "Роль",
		rules: "Общие правила",
		assignment: "Твоя задача",
		artifacts: "Дополнительные материалы",
		knowledge: "База знаний",
		directory: "Рабочий каталог этапа",
		previous: "Предыдущие этапы работы",
		request: "Исходная постановка"
	} : {
		step: "Step",
		role: "Role",
		rules: "Project rules",
		assignment: "Your task",
		artifacts: "Additional materials",
		knowledge: "Knowledge base",
		directory: "Stage working directory",
		previous: "Previous work stages",
		request: "Original request"
	};
	const firstInstruction = language === "ru" ? "Выполни первый этап в пределах назначенной роли по исходной постановке, правилам проекта и инструкции роли." : "Perform the first stage within your assigned role using the original request, project rules, and role instructions.";
	const searchInstruction = language === "ru" ? "Изучи подготовленные результаты завершённых этапов от ближайшего к самому раннему и найди задание своей роли. Входящий input-prompt.md прошлого этапа сам по себе не является результатом. Если ближайшая папка пуста, результатов или задания нет, продолжай поиск по более ранним завершённым этапам. Выполни найденное задание в пределах своей роли, сохраняя согласованные требования, контракты и архитектурные решения. После исчерпания поиска, при противоречии либо недоступности материала, необходимого для найденного задания, опиши проблему и запроси решение до зависимой работы." : "Study the prepared results of completed stages from nearest to earliest to find your role's assignment. A previous stage's input-prompt.md alone is not its result. If the nearest directory is empty, results or an assignment are absent, continue searching earlier completed stages. Perform the found assignment within your role, preserving agreed requirements, contracts, and architectural decisions. If the search is exhausted, results conflict, or material needed for the found assignment is unavailable, describe the problem and request a decision before dependent work.";
	const noPrevious = language === "ru" ? "Завершённых предшествующих этапов нет. Опиши проблему и запроси решение до зависимой работы." : "There are no completed preceding stages. Describe the problem and request a decision before dependent work.";
	const line = (value) => value.replace(/[\r\n]+/g, " ");
	const assignment = position === 0 ? `${labels.step}: ${step.title}\n${labels.role}: ${step.role}\n\n${request}\n\n${firstInstruction}` : `${labels.step}: ${step.title}\n${labels.role}: ${step.role}\n\n${labels.previous}:\n\n- ${labels.request}: \`.aicraft/tasks/${taskId}/request.md\`\n${previous.length ? previous.map((item) => `- ${line(item.title)} — ${labels.role}: ${line(item.role)}${item.description ? ` — ${line(item.description)}` : ""} — \`.aicraft/tasks/${taskId}/${item.id}/\``).join("\n") : `\n${noPrevious}`}\n\n${searchInstruction}`;
	return [
		`# AICraft: ${state.title}\n${labels.step}: ${step.title}\n${labels.role}: ${step.role}`,
		`## ${labels.rules}\n${rules}`,
		`## ${labels.role}\n${role}`,
		`## ${labels.assignment}\n${assignment}`,
		`## ${labels.artifacts}\n\n${hasKnowledge ? `${labels.knowledge}: \`.aicraft/knowledge-base/\`\n\n` : ""}${labels.directory}:\n\n- \`${outputPath}/\``
	].join("\n\n") + "\n";
}
/** Read the saved assignment or prepare it from the current stage inputs.
*/
async function inputPrompt(fs, cwd, taskId, stepId, signal, previewVersion, beforeCreate, progress) {
	const snapshot = await readTaskSnapshot(fs, cwd, signal);
	if (snapshot.kind === "ambiguous") throw taskSnapshotRefusal(snapshot);
	if (previewVersion !== void 0 && snapshot.kind === "invalid" && snapshot.openTasks.length > 1 && snapshot.openTasks.some((task) => task.processName === null)) {
		const cause = taskSnapshotRefusal(snapshot);
		throw new OperationRefusal("state-conflict", cause.message, { cause });
	}
	if (snapshot.kind === "invalid" || !snapshot.allTasks.some((task) => task.id === taskId)) throw withUiMessage(new OperationRefusal("state-conflict", "Task is missing or invalid"), ownMessage({ key: "reasonTaskIsMissingOrInvalid" }));
	const state = await readTaskState(fs, cwd, taskId, signal);
	const step = state.process.steps.find((item) => item.id === stepId);
	if (!step) throw withUiMessage(new OperationRefusal("not-found", "Step is missing from the task process"), ownMessage({ key: "reasonStepIsMissingFromTheTaskProcess" }));
	const path = `${`.aicraft/tasks/${taskId}/${stepId}`}/input-prompt.md`;
	const target = await targetFor(fs, cwd, path, signal);
	if (previewVersion !== void 0) {
		if ((await readMaterial(fs, cwd, path, signal)).version !== previewVersion) throw withUiMessage(new OperationRefusal("version-conflict", "The file changed outside the editor. Reload it before resetting the prompt."), ownMessage({ key: "reasonTheFileChangedOutsideTheEditorReloadItBeforeResettingThePrompt" }));
	} else if (await fs.lstat(path, { cwd }, signal)) return (await readMaterial(fs, cwd, path, signal)).text;
	if (previewVersion === void 0) await beforeCreate?.();
	const { rules, role, request } = await readExecutionInputs(fs, cwd, taskId, step.role, signal);
	const text = composeAssignment(state, taskId, stepId, rules, role, request, await hasKnowledgeMaterials(fs, cwd, signal));
	if (text.includes("\0") || request.includes("\0")) throw withUiMessage(new OperationRefusal("invalid-input", "The generated prompt must not contain NUL bytes"), ownMessage({ key: "reasonTheGeneratedPromptMustNotContainNULBytes" }));
	if (new TextEncoder().encode(text).length > 2 * 1024 * 1024 || new TextEncoder().encode(request).length > 2 * 1024 * 1024) throw withUiMessage(new OperationRefusal("invalid-input", "The generated prompt is too large (limit: 2 MiB)"), ownMessage({ key: "reasonTheGeneratedPromptIsTooLargeLimit2MiB" }));
	if (previewVersion === void 0) {
		progress?.submitting();
		const saved = await diagnosticPublication(() => writeConfirmed(fs, target, text, { kind: "createIfAbsent" }, signal, {
			mode: "workspace-write",
			workspaceRoot: cwd
		}, {
			readSignal: signal,
			verify: (read) => verifyMaterialWrite(fs, cwd, path, target, signal, read),
			refusal: (error, category) => category === "access-denied" ? new OperationRefusal(category, error instanceof Error ? error.message : String(error), { cause: error }) : error
		}), target, "writeText");
		progress?.confirmed({
			path,
			text,
			version: saved.version,
			format: "markdown"
		});
	}
	return text;
}
//#endregion
//#region .build/host/step-execution/application/observe-run.js
/**
* FILE: plugin/src/step-execution/application/observe-run.ts
* DESCRIPTION: Read one original attempt without dispatch, recovery writes or polling
*/
/**
* A preparation-side write may have happened even though no Run was registered.
*/
var OperationUncertainty = class extends Error {
	verification;
	constructor(message, verification, options) {
		super(message, options);
		this.verification = verification;
	}
};
function verification(context, taskId, selector) {
	return {
		workspaceId: context.workspaceId,
		taskId,
		...selector,
		operation: "run"
	};
}
/**
* Select exactly one original run or attempt without substituting a later execution.
*/
async function findRun(store, context, taskId, selector, signal) {
	if (Boolean(selector.runId) === Boolean(selector.attemptId)) throw withUiMessage(new OperationRefusal("invalid-input", "Specify exactly one runId or attemptId"), ownMessage({ key: "reasonSpecifyExactlyOneRunIdOrAttemptId" }));
	return (await store.read(context, taskId, signal)).find((run) => selector.runId !== void 0 ? run.id === selector.runId : run.attemptId === selector.attemptId);
}
/**
* Reject foreign message addresses before touching their conversation sources.
*/
function assertConversation(run, sessionId) {
	if (sessionId !== run.sessionId && sessionId !== run.callerSessionId) throw withUiMessage(new OperationRefusal("access-denied", "The conversation is not linked to this run"), ownMessage({ key: "reasonTheConversationIsNotLinkedToThisRun" }));
}
/** Resolve the original run or attempt and delegate its observation to the conversation reader.
*/
async function observeRun(store, reader, context, taskId, selector, signal, expectedWorkspaceId, messageRef) {
	let lastConfirmedState;
	try {
		if (expectedWorkspaceId !== void 0 && expectedWorkspaceId !== context.workspaceId) throw withUiMessage(new OperationRefusal("state-conflict", "The session project differs from the original workspace"), ownMessage({ key: "reasonTheSessionProjectDiffersFromTheOriginalWorkspace" }));
		const run = await findRun(store, context, taskId, selector, signal);
		if (!run) return {
			operationStatus: "unknown",
			problem: operationProblem(context, withUiMessage(/* @__PURE__ */ new Error("The original attempt is not recorded at this read boundary"), ownMessage({ key: "reasonTheOriginalAttemptIsNotRecordedAtThisReadBoundary" }))),
			verification: {
				...verification(context, taskId, selector),
				workspaceId: expectedWorkspaceId ?? context.workspaceId
			}
		};
		const publishedLink = run.dispatch === void 0 || run.dispatch.phase === "accepted";
		lastConfirmedState = {
			taskId,
			runId: run.id,
			...run.attemptId ? { attemptId: run.attemptId } : {},
			...publishedLink ? {
				stepId: run.stepId,
				sessionId: run.sessionId,
				initialAssignmentStatus: "unknown",
				conversationActivity: "unknown"
			} : {}
		};
		if (messageRef) assertConversation(run, messageRef.sessionId);
		return {
			operationStatus: "confirmed",
			value: await reader.observe(context, run, signal, messageRef)
		};
	} catch (error) {
		const problem = operationProblem(context, error);
		if (error instanceof OperationRefusal && (lastConfirmedState || error.code !== "version-conflict")) return {
			operationStatus: "rejected",
			problem
		};
		return {
			operationStatus: "unknown",
			problem: {
				...problem,
				code: "outcome-unknown"
			},
			verification: {
				...verification(context, taskId, selector),
				workspaceId: expectedWorkspaceId ?? context.workspaceId
			},
			...lastConfirmedState === void 0 ? {} : { lastConfirmedState }
		};
	}
}
//#endregion
//#region .build/host/step-execution/application/start-run.js
/**
* FILE: plugin/src/step-execution/application/start-run.ts
* DESCRIPTION: Publish an original attempt before native dispatch and retain uncertain outcomes
*/
/** Retain the localized reasons already supplied by each operation owner.
*/
function withCauses(heading, problems) {
	const details = [...new Set(problems.filter((problem) => !problem.uiMessage).flatMap((problem) => [problem.message, ...problem.cause ? [problem.cause] : []]))];
	const related = problems.flatMap((problem) => {
		if (!problem.uiMessage) return [];
		const [first, ...rest] = messageParts(problem.uiMessage);
		const cause = problem.cause;
		if (!cause || [first, ...rest].some((part) => part.details?.includes(cause))) return [first, ...rest];
		return [{
			...first,
			details: [...first.details ?? [], cause]
		}, ...rest];
	});
	return {
		...heading,
		...details.length ? { details } : {},
		...related.length ? { related } : {}
	};
}
function refusedProblem(problem) {
	const code = problem.code === "outcome-unknown" ? "dependency-unavailable" : problem.code;
	return {
		...problem,
		code
	};
}
/**
* Classify the whole launch by native receipt and publication, retaining uncertainty after possible acceptance.
* Repeated attempt IDs observe their original run before any new-start checks.
*/
async function startRun(deps, context, taskId, attemptId, request, signal, kind) {
	const check = verification(context, taskId, { attemptId });
	let externalMayHaveStarted = false;
	let registrationMayHaveStarted = false;
	let pendingWrite;
	let lookupCompleted = false;
	let readingExisting = false;
	let dispatchRefusal;
	let lastConfirmedState;
	let confirmation;
	try {
		if (!/^[A-Za-z0-9_-]{1,128}$/.test(attemptId)) throw withUiMessage(new OperationRefusal("invalid-input", "attemptId must contain 1–128 letters, digits, underscores or hyphens"), ownMessage({ key: "reasonAttemptIdMustContain1128LettersDigitsUnderscoresOrHyphens" }));
		return await deps.store.transaction(context, taskId, signal, async (writer) => {
			const { runs, preparationIssue } = await writer.read();
			const previous = runs.find((run) => run.attemptId === attemptId);
			lookupCompleted = true;
			if (previous) {
				if (!sameAttempt(previous, context.callerSessionId, request, kind)) throw withUiMessage(new OperationRefusal("state-conflict", "The attemptId already identifies a different original request"), ownMessage({ key: "reasonTheAttemptIdAlreadyIdentifiesADifferentOriginalRequest" }));
				readingExisting = true;
				lastConfirmedState = {
					taskId,
					attemptId,
					runId: previous.id,
					...previous.dispatch?.phase === "accepted" ? {
						stepId: previous.stepId,
						sessionId: previous.sessionId
					} : {}
				};
				let run = previous;
				let recovered;
				if (run.dispatch?.phase === "rejected") throw withUiMessage(new OperationRefusal(run.dispatch.reasonCode ?? "dependency-unavailable", run.dispatch.reason ?? "The original dispatch was rejected"), run.dispatch.reasonMessage ?? ownMessage({
					key: "dispatchRejected",
					details: run.dispatch.reason ? [run.dispatch.reason] : []
				}));
				if (run.dispatch?.phase !== "accepted") {
					externalMayHaveStarted = run.dispatch?.phase === "submitting";
					recovered = await deps.reader.acceptedMessage?.(context, run, signal);
					if (!recovered) return {
						operationStatus: "unknown",
						problem: operationProblem(context, withUiMessage(/* @__PURE__ */ new Error("Acceptance of the original assignment is not established"), ownMessage({ key: "reasonAcceptanceOfTheOriginalAssignmentIsNotEstablished" }))),
						verification: check,
						lastConfirmedState
					};
					const messageId = recovered.messageId;
					externalMayHaveStarted = true;
					run = {
						...advanceDispatch(run, {
							phase: "accepted",
							messageId,
							reason: null
						}),
						status: "running",
						initialTurn: {
							turn: null,
							messageId
						}
					};
					lastConfirmedState = {
						taskId,
						attemptId,
						runId: run.id,
						stepId: run.stepId,
						sessionId: run.sessionId
					};
					const outcome = recovered.observation?.initialOutcome;
					if (outcome && outcome.state !== "unknown") run = {
						...run,
						status: outcome.state,
						finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
						error: outcome.reason ?? null,
						errorMessage: outcome.reasonMessage
					};
					pendingWrite = "accepted";
					await writer.save(run);
					pendingWrite = void 0;
				}
				if (!run.dispatch?.messageId) throw withUiMessage(/* @__PURE__ */ new Error("The accepted original dispatch has no message receipt"), ownMessage({ key: "reasonTheAcceptedOriginalDispatchHasNoMessageReceipt" }));
				confirmation = { run };
				if (recovered?.observationError !== void 0) throw recovered.observationError;
				confirmation.observation = recovered?.observation ? {
					...recovered.observation,
					link: run
				} : await deps.reader.observe(context, run, signal);
				return {
					operationStatus: "confirmed",
					value: confirmation.observation
				};
			}
			if (preparationIssue) throw preparationIssue;
			const model = await deps.validate(context, taskId, request, signal);
			const admission = await deps.runtime.admit(context, signal, kind);
			try {
				const prepared = await deps.prepare(context, taskId, attemptId, request, model, admission, signal);
				registrationMayHaveStarted = true;
				pendingWrite = "registered";
				await writer.save(prepared.run);
				pendingWrite = void 0;
				lastConfirmedState = {
					taskId,
					attemptId,
					runId: prepared.run.id
				};
				prepared.run = advanceDispatch(prepared.run, {
					phase: "submitting",
					messageId: null,
					reason: null
				});
				pendingWrite = "submitting";
				await writer.save(prepared.run);
				pendingWrite = void 0;
				let result;
				let recovered;
				try {
					await deps.validateDispatch(context, taskId, prepared.run, signal);
				} catch (error) {
					result = {
						operationStatus: "rejected",
						problem: refusedProblem(operationProblem(context, error))
					};
				}
				if (!result) {
					externalMayHaveStarted = true;
					try {
						result = await deps.runtime.start(context, prepared, signal);
					} catch (error) {
						result = {
							operationStatus: "unknown",
							problem: operationProblem(context, error),
							verification: check
						};
					}
				}
				if (result.operationStatus === "unknown") {
					const uncertain = result;
					let readFailure;
					try {
						recovered = await deps.reader.acceptedMessage?.(context, prepared.run, signal);
					} catch (error) {
						readFailure = operationProblem(context, error);
					}
					if (!recovered) {
						const details = [
							uncertain.problem.message,
							uncertain.problem.cause,
							readFailure?.message,
							readFailure?.cause
						].filter((value) => Boolean(value));
						return {
							...uncertain,
							problem: {
								...uncertain.problem,
								code: "outcome-unknown",
								message: "Acceptance of the original assignment is not established",
								uiMessage: withCauses(ownMessage({ key: "reasonAcceptanceOfTheOriginalAssignmentIsNotEstablished" }), [uncertain.problem, ...readFailure ? [readFailure] : []]),
								cause: [...new Set(details)].join("\n")
							},
							verification: check,
							lastConfirmedState
						};
					}
					result = {
						operationStatus: "confirmed",
						value: { messageId: recovered.messageId }
					};
				}
				if (result.operationStatus === "rejected") {
					externalMayHaveStarted = false;
					const problem = refusedProblem(result.problem);
					dispatchRefusal = problem;
					const rejected = advanceDispatch(prepared.run, {
						phase: "rejected",
						messageId: null,
						reason: problem.message,
						reasonCode: problem.code,
						reasonMessage: problem.uiMessage
					});
					pendingWrite = "rejected";
					await writer.save({
						...rejected,
						status: "failed",
						finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
						error: problem.message,
						errorMessage: problem.uiMessage
					});
					pendingWrite = void 0;
					return {
						operationStatus: "rejected",
						problem
					};
				}
				const accepted = advanceDispatch(prepared.run, {
					phase: "accepted",
					messageId: result.value.messageId,
					reason: null
				});
				lastConfirmedState = {
					taskId,
					attemptId,
					runId: accepted.id,
					stepId: accepted.stepId,
					sessionId: accepted.sessionId
				};
				prepared.run = {
					...accepted,
					status: "running",
					initialTurn: {
						turn: null,
						messageId: result.value.messageId
					}
				};
				pendingWrite = "accepted";
				await writer.save(prepared.run);
				pendingWrite = void 0;
				confirmation = { run: prepared.run };
				if (recovered?.observationError !== void 0) throw recovered.observationError;
				confirmation.observation = recovered?.observation ?? await deps.reader.observe(context, prepared.run, signal);
				return {
					operationStatus: "confirmed",
					value: confirmation.observation
				};
			} finally {
				deps.runtime.releaseAdmission(admission);
			}
		});
	} catch (error) {
		const problem = operationProblem(context, error);
		const presentation = problem.uiMessage ? { reasonMessage: problem.uiMessage } : {};
		const activityPresentation = problem.uiMessage ? { reasonMessages: [problem.uiMessage] } : {};
		if (confirmation) return {
			operationStatus: "confirmed",
			refreshIssue: problem,
			value: confirmation.observation ?? {
				link: confirmation.run,
				initialOutcome: {
					state: "unknown",
					reason: problem.message,
					...presentation
				},
				activity: {
					selected: {
						state: "unknown",
						complete: false,
						participants: [],
						reasons: [problem.message],
						...activityPresentation
					},
					others: {
						state: "unknown",
						complete: false,
						participants: [],
						reasons: [problem.message],
						...activityPresentation
					}
				},
				availability: {
					executor: {
						state: "unavailable",
						reason: problem.message,
						...presentation
					},
					caller: confirmation.run.callerSessionId ? {
						state: "unavailable",
						reason: problem.message,
						...presentation
					} : null
				},
				delivery: confirmation.run.executionBackend?.kind === "spawn-in-process" ? { state: "unknown" } : { state: "not-requested" },
				response: {
					state: "unknown",
					reason: problem.message,
					...presentation
				},
				result: null
			}
		};
		if (dispatchRefusal) return {
			operationStatus: "unknown",
			problem: {
				...dispatchRefusal,
				code: "outcome-unknown",
				cause: [
					dispatchRefusal.cause,
					`Publication of the rejected attempt is not confirmed: ${problem.message}`,
					problem.cause
				].filter(Boolean).join("\n"),
				uiMessage: withCauses(ownMessage({
					key: "reasonRunPublicationUnconfirmed",
					params: { phase: "rejected" }
				}), [dispatchRefusal, problem])
			},
			verification: check,
			lastConfirmedState
		};
		return error instanceof OperationRefusal && !externalMayHaveStarted || !registrationMayHaveStarted && !externalMayHaveStarted && !(error instanceof OperationUncertainty) && !readingExisting && (lookupCompleted || error instanceof OperationRefusal) ? {
			operationStatus: "rejected",
			problem: {
				...problem,
				code: error instanceof OperationRefusal ? error.code : "dependency-unavailable"
			}
		} : {
			operationStatus: "unknown",
			problem: {
				...problem,
				code: "outcome-unknown",
				...pendingWrite ? {
					message: `Publication of the ${pendingWrite} attempt is not confirmed: ${problem.message}`,
					uiMessage: withCauses(ownMessage({
						key: "reasonRunPublicationUnconfirmed",
						params: { phase: pendingWrite }
					}), [problem])
				} : {}
			},
			verification: error instanceof OperationUncertainty ? error.verification : check,
			...lastConfirmedState === void 0 ? {} : { lastConfirmedState }
		};
	}
}
//#endregion
//#region .build/host/dsh-integration/project-context.js
/**
* FILE: plugin/src/dsh-integration/project-context.ts
* DESCRIPTION: Resolve registered workspaces and session-owned project paths
*/
/** Treat the active execution host's entire placeholder store as reserved.
*/
function remoteDirectory(ctx, directory) {
	const provider = ctx.get("execHostOption");
	if (!provider) return false;
	const store = Reflect.get(provider, "store");
	if (typeof store !== "string" || !isAbsolute(store)) throw new Error("Cannot verify the DSH execution host store");
	const contains = (root) => {
		const path = relative(root, directory);
		return !isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep);
	};
	if (contains(store)) return true;
	try {
		return contains(realpathSync.native(store));
	} catch (error) {
		if (error.code === "ENOENT") return false;
		throw error;
	}
}
/** The supplied directory is only a precondition. Always use the registry's own path.
*/
function resolveProject(ctx, workspaceId, mainDirectory) {
	const workspace = ctx.workspaceRegistry.get(brandString(workspaceId));
	if (!workspace) throw withUiMessage(new OperationRefusal("not-found", "The selected project is no longer registered in DSH"), ownMessage({ key: "reasonTheSelectedProjectIsNoLongerRegisteredInDSH" }));
	const directory = ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId);
	if (remoteDirectory(ctx, directory)) throw withUiMessage(new OperationRefusal("access-denied", "Remote DSH workspaces are not supported"), ownMessage({ key: "remoteProject" }));
	if (directory !== mainDirectory) throw withUiMessage(new OperationRefusal("state-conflict", "The main project directory changed"), ownMessage({ key: "mainDirectoryChanged" }));
	const cwd = ctx.fs.processPathFromHostPath(directory);
	if (cwd === void 0) throw withUiMessage(new OperationRefusal("dependency-unavailable", "The filesystem provider cannot read this project"), ownMessage({ key: "reasonTheFilesystemProviderCannotReadThisProject" }));
	return cwd;
}
/** Use the actual session owner, or require unique directory ownership for an unattached session.
*/
async function workspaceForAgent(ctx, agent) {
	const registry = ctx.workspaceRegistry;
	const owner = registry.resolveBySession(agent.session.id);
	if (owner) return owner.id;
	const matches = await registry.findByMainDirectory(agent.session.header.cwd);
	if (matches.length !== 1) throw new OperationRefusal("access-denied", matches.length ? "Multiple DSH projects share the session directory" : "The session directory is not a registered DSH project");
	return matches[0].id;
}
/** Archive holds the workspace write queue while requesting stop. Let factory cancellation
* release its writer without waiting for a queued attachment behind that archive.
*/
async function attachSession(workspace, id, signal) {
	signal?.throwIfAborted();
	const cancelled = Promise.withResolvers();
	const abort = () => cancelled.reject(signal.reason);
	signal?.addEventListener("abort", abort, { once: true });
	try {
		await Promise.race([workspace.attachSession(id), cancelled.promise]);
	} finally {
		signal?.removeEventListener("abort", abort);
	}
}
//#endregion
//#region .build/host/mcp-access/mcp-policy.js
/** Classify the original authority before URL normalization can expand the local exception.
*/
function transport(url) {
	const match = /^https?:\/\/([^/?#]+)\//i.exec(url);
	if (!match || /\s|\\|\$\{/.test(url)) return;
	try {
		const parsed = new URL(url);
		if (parsed.username || parsed.password || parsed.hash) return;
		if (parsed.protocol === "https:") return "https";
		const host = match[1].replace(/:\d*$/, "").toLowerCase();
		return host === parsed.hostname && [
			"localhost",
			"127.0.0.1",
			"[::1]"
		].includes(host) ? "local" : "http";
	} catch {
		return;
	}
}
/** Keep the former URL only when it actually selected this reference.*/
function savedChoice({ url, tokenRef, binding }) {
	const paired = binding && binding.tokenRef === tokenRef;
	const matches = paired && binding.url === url;
	const http = transport(url) === "http";
	const httpAllowed = !!(http && matches && binding.httpAccepted);
	const choice = {
		url,
		hasToken: !!tokenRef,
		httpAllowed
	};
	if (tokenRef && !matches) {
		choice.accessIssue = "recipientRequired";
		if (paired) choice.tokenRecipientUrl = binding.url;
	} else if (http && !httpAllowed) choice.accessIssue = tokenRef ? "httpTokenRequired" : "httpDataRequired";
	return choice;
}
/** Compute choices without receiving any secret. Clearing can narrow an existing grant.
*/
function exchangeChoice(previous, url, mode) {
	const recipient = previous?.accessIssue === "recipientRequired" ? previous.tokenRecipientUrl : previous?.url;
	return {
		changed: !!previous?.hasToken && recipient !== url,
		authorization: mode === "replace" ? "new" : mode === "clear" || !previous?.hasToken ? "none" : "saved",
		http: transport(url) === "http",
		inherited: !!previous?.httpAllowed && previous.url === url && mode !== "replace"
	};
}
/** Validate the actual Remote selection before allocating a key or persisting an intent.
*/
function saveIssue(action, previous) {
	const { tokenMode: mode = "keep", token, httpConsent: consent } = action;
	if (![
		"keep",
		"useSaved",
		"replace",
		"clear"
	].includes(mode)) return "operation";
	if (mode === "replace" ? typeof token !== "string" || !/^[\x21-\x7e]+$/.test(token) : token !== void 0) return "token";
	const { changed, authorization, http, inherited } = exchangeChoice(previous && savedChoice(previous), action.url, mode);
	if (changed && mode === "keep") return "recipientRequired";
	if (mode === "useSaved" && !changed) return "operation";
	if (consent !== void 0) {
		if (!http) return "operation";
		if (consent && Object.keys(consent).length === 4 && consent.actionId === action.id && consent.url === action.url && consent.name === action.name && consent.authorization === authorization) return;
	} else if (!http || inherited) return;
	return authorization === "none" ? "httpDataRequired" : "httpTokenRequired";
}
/** Bind only a validated save, never an externally changed row.*/
function bindConnection(row, httpAccepted) {
	if (!row.tokenRef && !httpAccepted) return row;
	return {
		...row,
		binding: {
			url: row.url,
			tokenRef: row.tokenRef,
			httpAccepted
		}
	};
}
//#endregion
//#region .build/host/mcp-access/mcp-profile-data.js
/**
* FILE: plugin/src/mcp-access/mcp-profile-data.ts
* DESCRIPTION: Persisted MCP profile and its secret-free settings contract
*/
const nameSchema = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
const refSchema = z.string().regex(/^AICRAFT_MCP_[a-f0-9]{32}$/);
const actionIdSchema = z.uuid();
const actionReason = z.enum([
	"profile",
	"invalidDocument",
	"stale",
	"external",
	"mode",
	"name",
	"url",
	"occupied",
	"token",
	"recipientRequired",
	"httpDataRequired",
	"httpTokenRequired",
	"credentials",
	"registration",
	"cleanup",
	"removalUnknown",
	"restore",
	"pending",
	"pendingConflict",
	"operation"
]);
const finalResult = z.strictObject({
	id: actionIdSchema,
	outcome: z.enum(["confirmed", "rejected"]),
	reason: actionReason.optional(),
	subject: nameSchema.optional(),
	affected: z.array(nameSchema).optional()
});
const urlSchema = z.string().refine((value) => transport(value) !== void 0);
/** Types offered when adding a connection and returned to settings.*/
const connectionTypeSchema = z.enum([
	"edt-mcp",
	"v8std",
	"vanessa-automation",
	"custom"
]);
/** Confirmed availability of each packaged skill source for a native turn.*/
const noPackagedSkills = Object.freeze({
	materials: false,
	"edt-mcp": false,
	"vanessa-automation": false
});
const legacyConnection = z.strictObject({
	name: nameSchema,
	url: urlSchema,
	enabled: z.boolean(),
	tokenRef: refSchema.optional(),
	connectionType: z.string().optional()
});
const connection = legacyConnection.extend({ binding: z.strictObject({
	url: urlSchema,
	tokenRef: refSchema.optional(),
	httpAccepted: z.boolean()
}).optional() });
/** Apply one version to the confirmed list and both snapshots.*/
function documentSchema(version, row) {
	const settings = z.strictObject({
		mode: z.boolean(),
		presetEnabled: z.boolean(),
		connections: z.array(row).refine((rows) => new Set(rows.map((item) => item.name)).size === rows.length)
	});
	return settings.extend({
		version: z.literal(version),
		revision: z.string(),
		retiredKeys: z.array(refSchema),
		unverifiedKeys: z.array(refSchema).optional(),
		recentResults: z.array(finalResult).max(32).optional(),
		pending: z.strictObject({
			phase: z.enum(["prepared", "applying"]),
			id: actionIdSchema,
			kind: z.enum([
				"mode",
				"preset",
				"save",
				"toggle",
				"remove"
			]),
			source: z.string(),
			before: settings,
			target: settings,
			affected: z.array(nameSchema),
			proposedKey: refSchema.optional(),
			keyStored: z.boolean()
		}).optional()
	});
}
const legacy = documentSchema(1, legacyConnection);
const current = documentSchema(2, connection);
/** Select one strict persisted version before any preparation.*/
const profileSchema = z.discriminatedUnion("version", [legacy, current]);
/** Pin each original pair independently, including disabled rows, without granting HTTP consent.
*/
function migrateProfile(data) {
	const migrate = (snapshot) => ({
		...snapshot,
		connections: snapshot.connections.map((row) => bindConnection(row, false))
	});
	const pending = data.pending;
	return {
		...data,
		...migrate(data),
		version: 2,
		pending: pending && {
			...pending,
			before: migrate(pending.before),
			target: migrate(pending.target)
		}
	};
}
/** Project the persisted type to a settings label.*/
function effectiveConnectionType(row) {
	return connectionTypeSchema.safeParse(row.connectionType).data ?? "custom";
}
//#endregion
//#region .build/host/mcp-access/mcp-response.js
/**
* FILE: plugin/src/mcp-access/mcp-response.ts
* DESCRIPTION: Forward MCP responses and sanitize failures before they reach the native client
*/
/** Apply the DSH redaction convention to decoded text, including nested error data.
*/
function redact(text, token) {
	return token ? text.replaceAll(encodeURIComponent(token), "[redacted]").replaceAll(token, "[redacted]") : text;
}
/** Classify each envelope the native client dispatches, including arrays in a single HTTP response.
*/
function failed(item) {
	if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("Invalid MCP message");
	if ("error" in item) return true;
	const result = "result" in item && item.result;
	return !!result && typeof result === "object" && "isError" in result && result.isError === true;
}
/** Preserve RPC identities and successful data. Never dispatch a partially checked array.
*/
function message(text, token, httpError = false) {
	const value = JSON.parse(text);
	if (!token) return text;
	const encode = (item, original) => {
		if (!httpError && !failed(item)) return original ?? JSON.stringify(item);
		return JSON.stringify(item, function(key, part) {
			if (this === item && (key === "id" || key === "jsonrpc")) return part;
			return typeof part === "string" ? redact(part, token) : part;
		});
	};
	if (Array.isArray(value)) return "[" + value.map((item) => encode(item)).join(",") + "]";
	return encode(value, text);
}
/** Decode UTF-8 once and dispatch complete events only. Preserve id, retry, event, comments and empty priming events.
*/
async function* mcpEvents(chunks, token) {
	const decoder = new TextDecoder();
	let line = "", cr = false;
	let data = [];
	for await (const chunk of chunks) {
		const text = decoder.decode(chunk, { stream: true });
		let start = 0;
		for (let i = 0; i < text.length; i++) {
			const c = text[i];
			const skip = cr && c === "\n";
			cr = c === "\r";
			if (!cr && c !== "\n") continue;
			line += text.slice(start, i);
			start = i + 1;
			if (skip) continue;
			if (!line) {
				if (data.length) {
					const payload = data.join("\n");
					yield (payload ? message(payload, token) : "").split("\n").map((part) => "data: " + part + "\n").join("");
					data = [];
				}
				yield "\n";
			} else if (line === "data" || line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
			else yield line + "\n";
			line = "";
		}
		line += text.slice(start);
	}
}
/** Respect stream backpressure and keep the status that drives session and protocol negotiation.
*/
async function deliver(response, local, signal, token) {
	const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
	local.statusCode = response.status;
	for (const name of [
		"content-type",
		"mcp-session-id",
		"mcp-protocol-version"
	]) {
		const value = response.headers.get(name);
		if (value !== null) local.setHeader(name, value);
	}
	if (!response.body) local.end();
	else if (response.ok && type === "text/event-stream") {
		local.flushHeaders();
		for await (const event of mcpEvents(response.body, token)) if (!local.write(event)) await once(local, "drain", { signal });
		local.end();
	} else {
		const text = await response.text();
		if (text && type === "application/json") local.end(message(text, token, !response.ok));
		else if (!response.ok) local.end(redact(text, token));
		else local.end();
	}
}
//#endregion
//#region .build/host/mcp-access/mcp-transport.js
/**
* FILE: plugin/src/mcp-access/mcp-transport.ts
* DESCRIPTION: One private loopback endpoint for the native MCP manager of a profile
*/
const keyHeader = "x-aicraft-mcp-key";
const requestHeaders = /* @__PURE__ */ new Set([
	"accept",
	"content-type",
	"mcp-method",
	"mcp-name",
	"mcp-protocol-version",
	"mcp-session-id",
	"last-event-id"
]);
const trustErrors = /* @__PURE__ */ new Set([
	"UNABLE_TO_GET_ISSUER_CERT",
	"UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
	"UNABLE_TO_VERIFY_LEAF_SIGNATURE",
	"DEPTH_ZERO_SELF_SIGNED_CERT",
	"SELF_SIGNED_CERT_IN_CHAIN",
	"CERT_NOT_YET_VALID",
	"CERT_HAS_EXPIRED",
	"CERT_REVOKED",
	"CERT_UNTRUSTED",
	"CERT_REJECTED",
	"INVALID_CA",
	"INVALID_PURPOSE",
	"CERT_SIGNATURE_FAILURE",
	"PATH_LENGTH_EXCEEDED",
	"CA_MD_TOO_WEAK",
	"EE_KEY_TOO_SMALL",
	"CA_KEY_TOO_SMALL"
]);
/** Keep only established transport failures on this registration.*/
function tlsIssue(error) {
	const code = error?.cause?.code;
	if (code === "ERR_TLS_CERT_ALTNAME_INVALID") return "tlsName";
	if (code && trustErrors.has(code)) return "tlsTrust";
}
/** Bind a new capability to one immutable external destination per registration.
*/
var McpTransport = class {
	resolve;
	routes = /* @__PURE__ */ new Map();
	server = createServer((request, response) => this.accept(request, response));
	host;
	closed = false;
	constructor(resolve) {
		this.resolve = resolve;
	}
	/** Prepare the native client's local configuration under the profile lock.*/
	async prepare(row) {
		if (this.closed || savedChoice(row).accessIssue) throw new Error("MCP registration denied");
		if (!this.host) {
			this.server.listen(0, "127.0.0.1");
			await once(this.server, "listening");
			const address = this.server.address();
			if (!address || typeof address === "string" || this.closed) throw new Error("MCP listener unavailable");
			this.host = "127.0.0.1:" + address.port;
		}
		const key = randomBytes(32).toString("hex");
		const destination = {
			url: row.url,
			tokenRef: row.tokenRef,
			requests: /* @__PURE__ */ new Map()
		};
		this.routes.set(key, destination);
		return {
			url: "http://" + this.host + "/mcp",
			headers: { [keyHeader]: key },
			get issue() {
				return destination.issue;
			},
			revoke: () => this.revoke(key, destination)
		};
	}
	/** Check the unmerged headers before reading any credential.*/
	accept(request, response) {
		const headers = request.headersDistinct;
		const keys = headers[keyHeader];
		const destination = keys?.length === 1 && this.routes.get(keys[0]);
		if (!destination || this.closed || !this.host || headers.host?.length !== 1 || headers.host[0] !== this.host || headers.origin || headers.authorization || headers.upgrade || request.url !== "/mcp" || request.method !== "GET" && request.method !== "POST") {
			response.writeHead(403).end();
			return;
		}
		const controller = new AbortController();
		response.once("close", () => controller.abort());
		const operation = this.forward(request, response, destination, controller.signal).catch(() => {
			controller.abort();
			if (response.headersSent) response.destroy();
			else response.writeHead(502).end();
		}).finally(() => destination.requests.delete(controller));
		destination.requests.set(controller, operation);
	}
	/** Make exactly one request with the host's Fetch policy. Never expose a redirect or an upstream exception.
	*/
	async forward(request, response, destination, signal) {
		let body;
		if (request.method === "POST") {
			const stop = () => request.destroy();
			signal.addEventListener("abort", stop, { once: true });
			try {
				body = new Uint8Array(await buffer(request));
			} finally {
				signal.removeEventListener("abort", stop);
			}
		}
		signal.throwIfAborted();
		const headers = new Headers();
		for (const [name, value] of Object.entries(request.headers)) {
			const parameter = request.headers["mcp-method"] === "tools/call" && /^mcp-param-.+/.test(name);
			if (typeof value === "string" && (requestHeaders.has(name) || parameter)) headers.set(name, value);
		}
		let token;
		if (destination.tokenRef) {
			token = (await this.resolve(destination.tokenRef))?.value;
			if (!token || !/^[\x21-\x7e]+$/.test(token)) throw new Error("MCP credential unavailable");
			headers.set("authorization", "Bearer " + token);
		}
		signal.throwIfAborted();
		if (this.closed || /^https:/i.test(destination.url) && process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") throw new Error("MCP transport unavailable");
		let upstream;
		try {
			upstream = await fetch(destination.url, {
				method: request.method,
				headers,
				body,
				redirect: "manual",
				signal
			});
		} catch (error) {
			const issue = tlsIssue(error);
			if (!signal.aborted && issue) destination.issue = issue;
			throw new Error("MCP request failed");
		}
		if ([
			301,
			302,
			303,
			307,
			308
		].includes(upstream.status)) {
			if (!signal.aborted) destination.issue = "redirect";
			await upstream.body?.cancel();
			response.writeHead(502).end();
			return;
		}
		await deliver(upstream, response, signal, token);
	}
	/** Invalidate first, then drain even a request waiting on the credential store.*/
	async revoke(key, destination) {
		this.routes.delete(key);
		for (const controller of destination.requests.keys()) controller.abort();
		await Promise.all(destination.requests.values());
	}
	/** Stop authorizing requests synchronously, retaining the port until manager shutdown.*/
	shutdown() {
		this.closed = true;
		for (const destination of this.routes.values()) for (const controller of destination.requests.keys()) controller.abort();
	}
	/** Release the port after all private clients have stopped.*/
	async close() {
		if (!this.server.listening) return;
		const done = once(this.server, "close");
		this.server.close();
		this.server.closeAllConnections();
		await done;
	}
};
//#endregion
//#region .build/host/mcp-access/mcp-profile.js
/**
* FILE: plugin/src/mcp-access/mcp-profile.ts
* DESCRIPTION: Apply MCP changes from the current DSH profile with recovery
*/
/** Explain unconfirmed permission at either launch check.*/
function unavailableEdtPresetPermission(cause) {
	return withUiMessage(new OperationRefusal("dependency-unavailable", "The EDT-MCP profile permission is unavailable", { cause }), ownMessage({ key: "edtPresetPermissionUnavailable" }));
}
/** Report an unavailable profile owner without losing the original launch diagnostic.*/
function unavailableEdtPresetProfile() {
	return withUiMessage(new OperationRefusal("dependency-unavailable", "The EDT-MCP profile is unavailable"), ownMessage({ key: "reasonEdtPresetProfileUnavailable" }));
}
var Refusal = class extends Error {
	reason;
	subject;
	constructor(reason, subject) {
		super(reason);
		this.reason = reason;
		this.subject = subject;
	}
};
const empty$1 = {
	version: 2,
	mode: false,
	presetEnabled: false,
	revision: "",
	connections: [],
	retiredKeys: []
};
const unavailable = {
	revision: "",
	mode: false,
	presetEnabled: false,
	edtPresetAllowed: null,
	connections: [],
	disableNames: [],
	outcome: "unavailable",
	reason: "profile"
};
const hash = (value) => createHash("sha256").update(value).digest("hex");
const selection = ({ mode, presetEnabled, connections }) => ({
	mode,
	presetEnabled,
	connections
});
const enabledNames = (value) => value.connections.filter((row) => row.enabled).map((row) => row.name);
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
/** Keep an unchanged registration across preset changes.*/
function sameRoute(left, right) {
	return left.url === right.url && left.tokenRef === right.tokenRef && same(left.binding, right.binding);
}
/** A pending target never grants access during recovery.*/
function eligible(data, row) {
	const pending = data.pending?.phase === "applying" ? data.pending : void 0;
	return data.mode && row.enabled && !savedChoice(row).accessIssue && (!pending || pending.kind !== "mode" && data.mode === pending.before.mode && !pending.affected.includes(row.name));
}
/** Manage only the registrations whose disposers were returned to this instance.*/
var McpProfile = class {
	ctx;
	manager;
	ambient;
	access;
	skillsAvailabilityChanged;
	transientResults = /* @__PURE__ */ new Map();
	lastReadResults = [];
	retiring = /* @__PURE__ */ new Map();
	transport = new McpTransport((ref) => this.credentials.resolve(ref));
	active = /* @__PURE__ */ new Map();
	observers = /* @__PURE__ */ new Set();
	lifetime = new AbortController();
	path;
	credentials;
	initialized = false;
	availableSkills = noPackagedSkills;
	closed = false;
	startupRefusal;
	/** Capture the services provided by the current DSH profile.*/
	constructor(ctx, manager, ambient, access, skillsAvailabilityChanged) {
		this.ctx = ctx;
		this.manager = manager;
		this.ambient = ambient;
		this.access = access;
		this.skillsAvailabilityChanged = skillsAvailabilityChanged;
		const dir = ctx.get("profileContext")?.dir;
		this.path = dir ? join(dir, "aicraft-edt-mcp-settings.json") : void 0;
		this.credentials = ctx.get("credentials");
	}
	/** Expose confirmed material permission and types independently of connection status.
	*/
	skillAvailability() {
		return this.closed ? noPackagedSkills : this.availableSkills;
	}
	/** Update from confirmed rows only, including when reconciling an interrupted operation.*/
	observeConfirmedSkills(data) {
		if (this.closed) return;
		const available = { ...noPackagedSkills };
		available.materials = data.mode && data.presetEnabled;
		for (const row of data.connections) {
			const type = row.connectionType;
			if (row.enabled && (type === "edt-mcp" || type === "vanessa-automation")) available[type] = true;
		}
		if (same(available, this.availableSkills)) return;
		this.availableSkills = available;
		this.skillsAvailabilityChanged();
	}
	/** Start saved registrations independently of opening any settings page.*/
	async start() {
		await diagnosticOperation({
			path: "src/mcp-access/mcp-profile.ts",
			method: "start"
		}, {}, async () => {
			diagnosticAccepted();
			await this.read();
		});
	}
	/** Read the confirmed choice independently of individual connection status.*/
	async launchPermission() {
		return (await this.read()).edtPresetAllowed;
	}
	/** Stop the local capability before waiting on any outstanding writer.*/
	async dispose() {
		this.closed = true;
		this.transport.shutdown();
		this.lifetime.abort();
		this.access.setServers([]);
		if (!this.path) return;
		const path = this.path;
		try {
			await diagnosticOperation({ path: "src/mcp-access/mcp-profile.ts" }, {}, async () => {
				await withFileLock(path, async () => {
					for (const name of this.active.keys()) this.withdraw(name);
					await Promise.all([...this.retiring.keys()].map((name) => this.removed(name)));
				}, { waitMs: 35e3 });
			});
		} finally {
			for (const name of this.active.keys()) this.withdraw(name);
			await Promise.all([...this.retiring.values()].map((item) => item.drain));
		}
	}
	/** Release the port only after the private manager scope has closed.*/
	closeTransport() {
		return this.transport.close();
	}
	/** Revoke before unregistering and retain the reference until both sides have drained.
	*/
	withdraw(name) {
		const active = this.active.get(name);
		if (!active) return;
		this.retiring.set(name, {
			row: active.row,
			drain: active.route.revoke()
		});
		this.active.delete(name);
		active.stop();
	}
	/** Reconcile coalesced profile settlements and manager events after installing both observations.
	*/
	async *follow(signal) {
		const owner = new AbortController();
		const ended = AbortSignal.any([
			signal,
			this.lifetime.signal,
			owner.signal
		]);
		if (ended.aborted) return;
		if (!this.manager) {
			yield { state: "unavailable" };
			if (!ended.aborted) await once(ended, "abort");
			return;
		}
		let wake = Promise.withResolvers();
		let dirty = true;
		let managerEnded = false;
		/** Keep a change that arrives while reading the profile or delivering a snapshot.*/
		const notify = () => {
			dirty = true;
			wake.resolve();
		};
		this.observers.add(notify);
		ended.addEventListener("abort", notify, { once: true });
		/** Consume native snapshots as invalidations. Read current manager state under the profile lock.*/
		const observe = async () => {
			try {
				for await (const _ of this.manager.watch(ended)) notify();
				if (!ended.aborted) await this.panelFailure("manager-ended");
			} catch (error) {
				if (!ended.aborted) await this.panelFailure("manager-failed", error);
			} finally {
				managerEnded = true;
				notify();
			}
		};
		const observation = observe();
		try {
			let previous;
			while (!ended.aborted && !managerEnded) {
				if (!dirty) {
					await wake.promise;
					continue;
				}
				dirty = false;
				wake = Promise.withResolvers();
				const snapshot = await this.panelSnapshot(ended);
				if (ended.aborted || managerEnded) break;
				if (same(previous, snapshot)) continue;
				previous = snapshot;
				yield snapshot;
			}
		} finally {
			this.observers.delete(notify);
			ended.removeEventListener("abort", notify);
			owner.abort();
			await observation;
		}
	}
	/**
	* START_METHOD_panelSnapshot
	* Keep confirmed settings and attributable counts even if releasing the profile lock fails.
	*/
	async panelSnapshot(signal) {
		if (!this.path) return { state: "unavailable" };
		const path = this.path;
		let snapshot;
		try {
			return await withFileLock(path, async () => {
				const { data, legacy } = await this.readDocument(path, signal);
				this.reconcile(data, legacy);
				if (!data.mode) {
					snapshot = {
						state: "available",
						mode: false,
						connections: []
					};
					return snapshot;
				}
				const rows = new Map(this.manager.list().filter((row) => row.configured).map((row) => [row.name, row.status]));
				snapshot = {
					state: "available",
					mode: true,
					connections: data.connections.map((row) => {
						const status = rows.get(row.name);
						const count = !legacy && this.matches(data, row) && status?.state === "connected" ? status.toolCount : void 0;
						return {
							name: row.name,
							enabled: row.enabled,
							toolCount: count !== void 0 && Number.isInteger(count) && count >= 0 ? count : null
						};
					})
				};
				return snapshot;
			}, {
				waitMs: 35e3,
				signal
			});
		} catch (error) {
			if (!snapshot) {
				if (!signal.aborted) await this.panelFailure("profile-read-failed", error);
				return { state: "unavailable" };
			}
			await diagnosticOperation({
				path: "src/mcp-access/mcp-profile.ts",
				method: "panelSnapshot"
			}, {}, async () => {
				diagnosticEvent("mcp.panel-lock-release-failed", { error: diagnosticFailure(error) });
			});
			this.ctx.logger.warn(`AICraft could not release the EDT-MCP panel profile lock: ${String(error)}`);
			return snapshot;
		}
	}
	/** Retain a safe failure category and fingerprint without profile contents or native payloads.
	*/
	async panelFailure(reason, error) {
		const code = error instanceof Refusal ? error.reason : error?.code;
		const known = [
			"invalidDocument",
			"EACCES",
			"EPERM",
			"ENOENT",
			"EIO",
			"ETIMEDOUT",
			"LOCK_TIMEOUT"
		];
		await diagnosticOperation({ path: "src/mcp-access/mcp-profile.ts" }, {}, async () => {
			diagnosticEvent("mcp.panel-observation-failed", {
				reason,
				...typeof code === "string" && known.includes(code) ? { code } : {},
				...error === void 0 ? {} : { fingerprint: hash(error instanceof Error ? error.message : String(error)) }
			});
		});
		this.ctx.logger.warn(`AICraft MCP panel observation: ${reason}`);
	}
	/** Hold the profile writer lock through native dispatch without waiting for native completion.*/
	async fenceLaunch(signal, expected, dispatch) {
		const path = this.path;
		if (!path || !this.initialized || this.closed) throw unavailableEdtPresetProfile();
		let submitted;
		try {
			return await withFileLock(path, async () => {
				const permission = async () => {
					try {
						if (this.closed) throw new Error("The active profile closed");
						const { data, legacy } = await this.readDocument(path, signal);
						this.reconcile(data, legacy);
						const allowed = this.edtPresetAllowed(data);
						if (allowed === null) throw new Error("Profile permission has an unresolved change");
						return allowed;
					} catch (error) {
						signal.throwIfAborted();
						throw unavailableEdtPresetPermission(error);
					}
				};
				const verify = async () => {
					if (await permission() !== expected) throw withUiMessage(new OperationRefusal("version-conflict", "The profile permission for EDT-MCP changed during launch preparation"), ownMessage({ key: "reasonEdtPresetPermissionChangedDuringLaunch" }));
				};
				await verify();
				const value = await dispatch(verify);
				submitted = { value };
				return value;
			}, {
				waitMs: 35e3,
				signal
			});
		} catch (error) {
			if (!submitted) throw error;
			this.ctx.logger.warn(`AICraft could not release the EDT-MCP launch profile lock: ${String(error)}`);
			return submitted.value;
		}
	}
	/** Read the snapshot and the addressed outcome independently, even when the snapshot fails.*/
	async read(actionId) {
		const id = actionIdSchema.safeParse(actionId).data;
		let observed;
		const snapshot = await this.lock(async (path) => {
			const loaded = await this.load(path);
			if (id) observed = this.resultFor(loaded.data, id);
			const current = await this.open(path, loaded);
			if (id) observed = this.resultFor(current.data, id) ?? observed;
			return this.view(current);
		});
		if (!id) return snapshot;
		const known = snapshot.outcome === "unavailable" && !this.closed ? this.rememberedResult(id) : void 0;
		return {
			...snapshot,
			actionResult: observed ?? known ?? {
				id,
				outcome: "unknown"
			}
		};
	}
	/** Fence a profile write and withdraw provisional routes if publication is not confirmed.
	*/
	async change(action) {
		if (!actionIdSchema.safeParse(action?.id).success) return {
			...unavailable,
			reason: "operation"
		};
		const id = action.id;
		const progress = { status: "refused" };
		const result = await this.lock(async (path) => {
			const loaded = await this.load(path);
			progress.observed = this.resultFor(loaded.data, id);
			const source = await this.open(path, loaded);
			const recovered = this.resultFor(source.data, id) ?? progress.observed;
			if (recovered) {
				progress.status = "replayed";
				progress.observed = this.replay(recovered);
				return this.view(source, progress.observed);
			}
			progress.status = "processed";
			let current = source;
			/** Save a profile-local result when the final profile write cannot carry it.*/
			const report = (outcome, reason, subject) => {
				const affected = current.data.pending?.id === id ? current.data.pending.affected : void 0;
				const result = {
					id,
					outcome,
					reason,
					subject,
					affected
				};
				progress.observed = result;
				this.remember(result);
				return this.view(current, result);
			};
			if (action.revision !== source.revision) return report("rejected", this.pendingConflict(source.data) ? "pendingConflict" : "stale");
			const beforeModeChange = action.kind === "mode" ? new Map(this.active) : void 0;
			try {
				const resumed = source.data.pending?.phase === "applying" ? source.data.pending : void 0;
				const pending = await this.plan(source.data, source.revision, action);
				const settled = this.discardPrepared(source.data);
				diagnosticAccepted({
					actionId: id,
					kind: pending.kind,
					affected: pending.affected
				});
				const retiredKeys = [...source.data.retiredKeys];
				let unverifiedKeys = source.data.unverifiedKeys;
				if (resumed?.proposedKey) if (resumed.keyStored) retiredKeys.push(resumed.proposedKey);
				else unverifiedKeys = [.../* @__PURE__ */ new Set([...unverifiedKeys ?? [], resumed.proposedKey])];
				if (!resumed) current = await this.publish(path, current, {
					...settled,
					pending
				});
				const applying = {
					...settled,
					retiredKeys,
					unverifiedKeys,
					pending: {
						...pending,
						phase: "applying"
					}
				};
				current = await this.publish(path, current, applying);
				this.syncAccess(current.data);
				if (pending.proposedKey) {
					await this.credentials.set(pending.proposedKey, action.token);
					pending.keyStored = true;
					current = await this.publish(path, current, {
						...applying,
						pending: {
							...pending,
							phase: "applying"
						}
					});
				}
				await this.apply(pending.target, pending.affected);
				const retained = new Set(pending.target.connections.map((row) => row.tokenRef));
				const oldKeys = source.data.connections.map((row) => row.tokenRef).filter((ref) => !!ref && !retained.has(ref));
				const confirmed = {
					id,
					outcome: "confirmed",
					affected: pending.affected
				};
				current = await this.publish(path, current, {
					...pending.target,
					version: 2,
					revision: randomUUID(),
					unverifiedKeys,
					retiredKeys: [.../* @__PURE__ */ new Set([...retiredKeys, ...oldKeys])],
					recentResults: this.appendResult(current.data, confirmed)
				});
				progress.observed = confirmed;
				this.syncAccess(current.data);
				diagnosticCommitted({
					document: "mcp-profile",
					phase: "confirmed",
					actionId: id
				});
				this.startupRefusal = void 0;
				current = await this.collectKeys(path, current);
				return this.view(current, confirmed);
			} catch (error) {
				if (progress.observed) return {
					...unavailable,
					actionResult: progress.observed
				};
				const actual = await this.load(path).catch(() => void 0);
				if (!actual) {
					for (const name of current.data.pending?.affected ?? []) this.withdraw(name);
					const result = {
						id,
						outcome: "unknown",
						reason: "external"
					};
					progress.observed = result;
					this.remember(result);
					return {
						...unavailable,
						actionResult: result
					};
				}
				const published = actual.data.recentResults?.find((result) => result.id === id);
				if (published) {
					progress.observed = published;
					this.reconcile(actual.data, actual.legacy);
					return this.view(actual, published);
				}
				if (actual.revision !== current.revision) {
					current = actual;
					this.reconcile(actual.data, actual.legacy);
					return report("unknown", this.pendingConflict(actual.data) ? "pendingConflict" : "external");
				}
				const refusal = error instanceof Refusal ? error : void 0;
				const noModeChange = !beforeModeChange || this.active.size === beforeModeChange.size && [...beforeModeChange].every(([name, registration]) => this.active.get(name) === registration);
				if (refusal && actual.data.pending?.id === id && actual.data.pending.phase === "applying" && noModeChange && ["registration", "occupied"].includes(refusal.reason) && source.data.pending?.phase !== "applying") try {
					if (!beforeModeChange) await this.apply(selection(source.data), actual.data.pending.affected, { restoring: true });
					const retiredKeys = [...source.data.retiredKeys];
					if (actual.data.pending.keyStored && actual.data.pending.proposedKey) retiredKeys.push(actual.data.pending.proposedKey);
					const rejected = {
						id,
						outcome: "rejected",
						reason: refusal.reason,
						subject: refusal.subject,
						affected: actual.data.pending.affected
					};
					current = await this.publish(path, actual, {
						...source.data,
						pending: void 0,
						retiredKeys,
						revision: randomUUID(),
						recentResults: this.appendResult(actual.data, rejected)
					});
					progress.observed = rejected;
					this.syncAccess(current.data);
					current = await this.collectKeys(path, current);
					return this.view(current, rejected);
				} catch {
					if (progress.observed) return {
						...unavailable,
						actionResult: progress.observed
					};
					current = await this.load(path);
					this.reconcile(current.data, current.legacy);
					const published = current.data.recentResults?.find((result) => result.id === id);
					if (!published) return report("partial", "restore", refusal.subject);
					progress.observed = published;
					return this.view(current, published);
				}
				this.reconcile(actual.data, actual.legacy);
				return report(actual.data.pending?.id === id && actual.data.pending.phase === "applying" ? refusal && refusal.reason !== "removalUnknown" ? "partial" : "unknown" : "rejected", refusal?.reason ?? "operation", refusal?.subject);
			}
		});
		const known = result.actionResult ?? progress.observed ?? this.rememberedResult(id);
		const delivery = progress.status === "refused" ? {
			id,
			status: "refused",
			reason: result.reason ?? "profile"
		} : {
			id,
			status: progress.status
		};
		if (delivery.status === "refused" && known) diagnosticEvent("mcp.result.replayed", {
			actionId: id,
			outcome: known.outcome
		});
		return {
			...result,
			delivery,
			actionResult: known ?? {
				id,
				outcome: "unknown",
				reason: delivery.status === "processed" ? "operation" : void 0
			}
		};
	}
	/** Record reuse of a known action without reporting another publication.*/
	replay(result) {
		diagnosticAccepted({ actionId: result.id });
		diagnosticEvent("mcp.result.replayed", {
			actionId: result.id,
			outcome: result.outcome
		});
		return result;
	}
	/** Prefer final publications and otherwise report only evidence for the requested action.*/
	resultFor(data, id) {
		return data.recentResults?.find((result) => result.id === id) ?? this.transientResults.get(id) ?? (data.pending?.id === id ? {
			id,
			outcome: data.pending.phase === "prepared" ? "rejected" : "unknown",
			reason: data.pending.phase === "prepared" ? "operation" : "pending",
			affected: data.pending.affected
		} : void 0);
	}
	/** Use profile-local history when the current file cannot establish the outcome.*/
	rememberedResult(id) {
		return this.lastReadResults.find((result) => result.id === id) ?? this.transientResults.get(id);
	}
	/** Retain recent outcomes that could not be published with the file.*/
	remember(result) {
		this.transientResults.set(result.id, result);
		if (this.transientResults.size > 32) this.transientResults.delete(this.transientResults.keys().next().value);
	}
	/** Bound final outcomes while carrying them across subsequent profile writes.*/
	appendResult(data, result) {
		return [...data.recentResults ?? [], result].slice(-32);
	}
	/** Keep the refusal when a prepared intent is discarded without applying it.*/
	discardPrepared(data) {
		if (data.pending?.phase !== "prepared") return data;
		const { id, affected } = data.pending;
		const recentResults = this.appendResult(data, {
			id,
			affected,
			outcome: "rejected",
			reason: "operation"
		});
		return {
			...data,
			pending: void 0,
			recentResults
		};
	}
	/** Preserve the established profile view if only lock release fails.
	*/
	async lock(run) {
		if (!this.path || !this.manager || !this.credentials || this.closed) return unavailable;
		const path = this.path;
		let settled;
		try {
			return await withFileLock(path, async () => {
				settled = this.closed ? unavailable : await run(path);
				return settled;
			}, { waitMs: 35e3 });
		} catch (error) {
			if (settled) {
				diagnosticEvent("mcp.profile-lock-release-failed", { error: diagnosticFailure(error) });
				this.ctx.logger.warn(`AICraft could not release the EDT-MCP settings profile lock: ${String(error)}`);
				return this.closed ? unavailable : settled;
			}
			this.access.setServers([]);
			return error instanceof Refusal ? {
				...unavailable,
				reason: error.reason
			} : unavailable;
		} finally {
			for (const notify of this.observers) notify();
		}
	}
	/** Read an intact document and version even when the file has been edited outside AICraft.*/
	async load(path) {
		const loaded = await this.readDocument(path);
		this.lastReadResults = loaded.data.recentResults ?? [];
		return loaded;
	}
	/** Parse and version raw settings without activating any migration or pending target.
	*/
	async readDocument(path, signal) {
		try {
			const raw = await readFile(path, {
				encoding: "utf8",
				signal
			}).catch((error) => {
				if (error.code === "ENOENT") return void 0;
				throw error;
			});
			let parsed = empty$1;
			if (raw !== void 0) try {
				parsed = profileSchema.parse(JSON.parse(raw));
			} catch {
				throw new Refusal("invalidDocument");
			}
			signal?.throwIfAborted();
			return {
				data: parsed.version === 1 ? migrateProfile(parsed) : parsed,
				legacy: parsed.version === 1,
				revision: hash(raw ?? "")
			};
		} catch (error) {
			if (!signal?.aborted) this.access.setServers([]);
			throw error;
		}
	}
	/** Fence profile replacements and report stored intents without marking a result as published.*/
	async publish(path, expected, data) {
		if ((await this.load(path)).revision !== expected.revision) throw new Refusal("external");
		const raw = JSON.stringify(data, null, 2) + "\n";
		await writeFileAtomic(path, raw, { mode: 384 });
		this.observeConfirmedSkills(data);
		this.lastReadResults = data.recentResults ?? [];
		if (data.pending) diagnosticEvent("mcp.intent.persisted", {
			document: "mcp-profile",
			phase: data.pending.phase,
			actionId: data.pending.id
		});
		return {
			data,
			legacy: false,
			revision: hash(raw)
		};
	}
	/** Publish legacy bindings before restoring confirmed entries. Panel observations never call this operation.
	*/
	async open(path, loaded) {
		let current = loaded ?? await this.load(path);
		this.reconcile(current.data, current.legacy);
		if (current.legacy) {
			current = await this.publish(path, current, current.data);
			diagnosticCommitted({
				document: "mcp-profile",
				phase: "migration"
			});
			this.initialized = false;
		}
		const restoring = current.data.connections.filter((row) => {
			const previous = this.retiring.get(row.name);
			return eligible(current.data, row) && (!this.initialized || previous && sameRoute(previous.row, row));
		});
		if (this.initialized && !restoring.length) return current;
		if (current.data.pending?.phase === "prepared") current = await this.publish(path, current, this.discardPrepared(current.data));
		for (const row of restoring) try {
			if (this.retiring.has(row.name)) await this.removed(row.name);
			await this.register(row, { restoring: true });
		} catch (error) {
			this.startupRefusal = error instanceof Refusal ? error : new Refusal("operation", row.name);
		}
		this.initialized = true;
		this.syncAccess(current.data);
		return this.collectKeys(path, current);
	}
	/** Revoke obsolete routes on external changes without registering from panel observations.
	*/
	reconcile(data, legacy) {
		const confirmed = this.syncAccess(data, legacy);
		for (const name of this.active.keys()) if (!confirmed.has(name)) this.withdraw(name);
		if (!legacy) this.observeConfirmedSkills(data);
	}
	/** Require the same confirmed endpoint and grant for chats, settings and panel counts.
	*/
	matches(data, row) {
		const active = this.active.get(row.name);
		return this.initialized && !this.closed && !!active && sameRoute(active.row, row) && eligible(data, row);
	}
	/** Suppress affected publications until the intent settles.*/
	syncAccess(data, legacy = false) {
		const names = legacy ? [] : data.connections.filter((row) => this.matches(data, row)).map((row) => row.name);
		this.access.setServers(names);
		return new Set(names);
	}
	/** Include owned runtime registrations even if the current file no longer lists them as enabled.*/
	disableNames(data) {
		const pendingDisable = data.pending?.phase === "applying" && data.pending.kind === "mode" && !data.pending.target.mode ? data.pending.affected : [];
		return [.../* @__PURE__ */ new Set([
			...enabledNames(data),
			...this.active.keys(),
			...this.retiring.keys(),
			...pendingDisable
		])].sort();
	}
	/** Separate confirmed launch permission from the state of individual connections.*/
	edtPresetAllowed(data) {
		const pending = data.pending;
		if (pending?.phase === "applying" && (pending.kind === "mode" || pending.kind === "preset" || data.mode !== pending.before.mode || data.presetEnabled !== pending.before.presetEnabled)) return null;
		return data.mode && data.presetEnabled;
	}
	/** Detect when the current file supersedes the interrupted action's input.*/
	pendingConflict(data) {
		if (data.pending?.phase !== "applying") return false;
		const normalize = (settings) => ({
			...selection(settings),
			connections: settings.connections.map((row) => ({
				...row,
				connectionType: row.connectionType ?? "custom"
			}))
		});
		return !isDeepStrictEqual(normalize(data.pending.before), normalize(data));
	}
	/** Validate names, including replacements of active connections, before writing an intent.
	*/
	async plan(data, revision, action) {
		const fields = action.kind === "save" ? [
			"name",
			"url",
			"previousName",
			"connectionType",
			"token",
			"tokenMode",
			"httpConsent"
		] : action.kind === "mode" ? ["enabled", "confirmed"] : action.kind === "preset" ? ["enabled"] : action.kind === "toggle" ? ["name", "enabled"] : ["name", "confirmed"];
		if (Object.keys(action).some((key) => ![
			"id",
			"revision",
			"kind",
			...fields
		].includes(key))) throw new Refusal("operation");
		const before = selection(data);
		const target = {
			...before,
			connections: [...before.connections]
		};
		let affected;
		let proposedKey;
		if (action.kind === "mode") {
			if (typeof action.enabled !== "boolean") throw new Refusal("operation");
			target.mode = action.enabled;
			affected = target.mode ? enabledNames(before).sort() : this.disableNames(data);
			if (!target.mode && !same([...action.confirmed ?? []].sort(), affected)) throw new Refusal("stale");
		} else if (action.kind === "preset") {
			if (!before.mode) throw new Refusal("mode");
			if (typeof action.enabled !== "boolean") throw new Refusal("operation");
			target.presetEnabled = action.enabled;
			affected = [];
		} else {
			if (!before.mode) throw new Refusal("mode");
			const original = action.kind === "save" ? action.previousName : action.name;
			const previous = before.connections.find((row) => row.name === original);
			if (original !== void 0 && !previous) throw new Refusal("stale");
			if (action.kind === "save") {
				if (!nameSchema.safeParse(action.name).success) throw new Refusal("name");
				if (!urlSchema.safeParse(action.url).success) throw new Refusal("url");
				const connectionType = previous ? previous.connectionType ?? "custom" : connectionTypeSchema.safeParse(action.connectionType).data;
				if (connectionType === void 0) throw new Refusal("operation");
				const name = action.name;
				const replacesConnection = previous?.enabled && (previous.url !== action.url || action.tokenMode === "replace" || action.tokenMode === "clear" && previous.tokenRef !== void 0);
				if (name !== original && (before.connections.some((row) => row.name === name) || this.ambient.list().some((row) => row.name === name) || this.manager.list().some((row) => row.name === name && !this.active.has(name)))) throw new Refusal("occupied", name);
				if (name === original && replacesConnection) this.assertAmbientNameFree(name);
				if (previous && action.connectionType !== void 0) throw new Refusal("operation");
				const issue = saveIssue(action, previous);
				if (issue) throw new Refusal(issue, name);
				if (action.tokenMode === "replace") proposedKey = await this.freeKey();
				const next = bindConnection({
					name,
					url: action.url,
					connectionType,
					enabled: previous?.enabled ?? true,
					tokenRef: proposedKey ?? (action.tokenMode === "clear" ? void 0 : previous?.tokenRef)
				}, transport(action.url) === "http");
				if (previous) target.connections[target.connections.indexOf(previous)] = next;
				else target.connections.push(next);
				affected = [...new Set(previous ? [previous.name, name] : [name])];
			} else {
				if (!previous) throw new Refusal("stale");
				if (action.kind === "remove" && same(action.confirmed, [previous.name])) target.connections.splice(target.connections.indexOf(previous), 1);
				else if (action.kind === "toggle" && typeof action.enabled === "boolean") {
					const issue = savedChoice(previous).accessIssue;
					if (action.enabled && issue) throw new Refusal(issue, previous.name);
					target.connections[target.connections.indexOf(previous)] = {
						...previous,
						enabled: action.enabled
					};
				} else throw new Refusal("operation");
				affected = [previous.name];
			}
		}
		const pending = data.pending?.phase === "applying" ? data.pending : void 0;
		if (pending) {
			if (!(action.kind === "save" && this.repairEnable(data, action.previousName)) && !this.pendingConflict(data) && (pending.kind !== action.kind || !affected.every((name) => pending.affected.includes(name)) || pending.target.mode !== target.mode)) {
				const [name] = pending.affected;
				throw new Refusal("pending", this.repairEnable(data, name) ? name : void 0);
			}
			affected = [.../* @__PURE__ */ new Set([...affected, ...pending.affected])];
		}
		if (action.kind === "mode" && target.mode) affected = [.../* @__PURE__ */ new Set([
			...affected,
			...this.active.keys(),
			...this.retiring.keys()
		])];
		return {
			id: action.id,
			phase: "prepared",
			kind: action.kind,
			source: revision,
			before,
			target,
			affected,
			proposedKey,
			keyStored: false
		};
	}
	/** Let a fresh edit resolve an interrupted enable without enabling the confirmed disabled row.
	*/
	repairEnable(data, name) {
		const pending = data.pending;
		if (!name || pending?.phase !== "applying" || pending.kind !== "toggle" || this.pendingConflict(data) || !same(pending.affected, [name])) return false;
		const row = data.connections.find((item) => item.name === name);
		const target = pending.target.connections.find((item) => item.name === name);
		return !!row && !row.enabled && !!target?.enabled && sameRoute(row, target) && transport(row.url) === "http" && !savedChoice(row).httpAllowed;
	}
	/** Allocate only a reference DSH currently reports as free and writable.*/
	async freeKey() {
		for (let attempt = 0; attempt < 8; attempt++) {
			const ref = "AICRAFT_MCP_" + randomUUID().replaceAll("-", "");
			const info = await this.credentials.describe(ref);
			if (!info.configured && info.writable) return ref;
			if (!info.writable) break;
		}
		throw new Refusal("credentials");
	}
	/** Recheck names before replacing connections and restore confirmed rows in the private manager on rollback.
	*/
	async apply(target, affected, { restoring = false } = {}) {
		const desired = new Map(target.connections.filter((row) => target.mode && row.enabled && !savedChoice(row).accessIssue).map((row) => [row.name, row]));
		for (const name of affected) {
			const row = desired.get(name);
			if (this.retiring.has(name)) await this.removed(name);
			if (row && !this.active.has(name)) await this.register(row, { restoring });
		}
		for (const name of affected) {
			const existing = this.active.get(name);
			const row = desired.get(name);
			if (existing && (!row || !sameRoute(existing.row, row))) {
				if (row && !restoring) this.assertAmbientNameFree(name);
				this.withdraw(name);
				await this.removed(name);
				if (row) await this.register(row, { restoring });
			}
		}
	}
	/** Refuse a proposed registration while the name belongs to an ambient server.*/
	assertAmbientNameFree(name) {
		if (this.ambient.list().some((item) => item.name === name)) throw new Refusal("occupied", name);
	}
	/** Register only the private route and revoke it if registration fails.*/
	async register(row, { restoring = false } = {}) {
		let route;
		try {
			route = await this.transport.prepare(row);
			if (this.closed) throw new Refusal("profile");
			if (!restoring) this.assertAmbientNameFree(row.name);
			const stop = this.manager.register(row.name, {
				transport: "streamable-http",
				url: route.url,
				headers: route.headers
			});
			this.active.set(row.name, {
				row,
				stop,
				route
			});
			diagnosticEvent("mcp.registration.accepted", { name: row.name });
		} catch (error) {
			await route?.revoke();
			if (error instanceof Refusal) throw error;
			throw new Refusal(this.manager.list().some((item) => item.name === row.name && item.configured) ? "occupied" : "registration", row.name);
		}
	}
	/** Await route drain and native removal within one deadline.*/
	async removed(name) {
		const deadline = AbortSignal.timeout(3e4);
		for await (const rows of this.manager.watch(deadline)) {
			const row = rows.find((item) => item.name === name);
			if (!row) {
				const drain = this.retiring.get(name)?.drain;
				if (drain) {
					const ended = new AbortController();
					try {
						await Promise.race([drain, once(deadline, "abort", { signal: ended.signal }).then(() => {
							throw new Refusal("removalUnknown", name);
						})]);
					} finally {
						ended.abort();
					}
				}
				this.retiring.delete(name);
				diagnosticEvent("mcp.registration.removed", { name });
				return;
			}
			if (row.configured) throw new Refusal("removalUnknown", name);
			if (row.status.reason === "cleanup") throw new Refusal("cleanup", name);
		}
		throw new Refusal("removalUnknown", name);
	}
	/** Release only confirmed retired keys whose registrations and profile references are gone.*/
	async collectKeys(path, current) {
		const data = current.data;
		const inUse = new Set([
			...data.connections,
			...data.pending?.target.connections ?? [],
			...[...this.active.values(), ...this.retiring.values()].map((item) => item.row)
		].map((row) => row.tokenRef));
		for (const ref of data.unverifiedKeys ?? []) inUse.add(ref);
		const remaining = [];
		for (const ref of data.retiredKeys) {
			if (inUse.has(ref)) {
				remaining.push(ref);
				continue;
			}
			try {
				if ((await this.load(path)).revision !== current.revision) return this.load(path);
				await this.credentials.unset(ref);
			} catch {
				remaining.push(ref);
			}
		}
		if (same(data.retiredKeys, remaining)) return current;
		try {
			return await this.publish(path, current, {
				...data,
				retiredKeys: remaining
			});
		} catch {
			return this.load(path);
		}
	}
	/** Report conflicts in both chat modes independently of the owned connection's native status.
	*/
	view(current, actionResult) {
		const { data, revision } = current;
		const applying = data.pending?.phase === "applying" ? data.pending : void 0;
		const prepared = data.pending?.phase === "prepared";
		const rows = this.manager.list();
		const ambientNames = new Set(this.ambient.list().filter((row) => row.configured).map((row) => row.name));
		return {
			revision,
			mode: data.mode,
			presetEnabled: data.presetEnabled,
			edtPresetAllowed: this.edtPresetAllowed(data),
			outcome: applying ? "unknown" : prepared ? "rejected" : this.startupRefusal ? "partial" : "ready",
			reason: this.pendingConflict(data) ? "pendingConflict" : applying ? "pending" : prepared ? "operation" : this.startupRefusal?.reason,
			subject: applying || prepared ? void 0 : this.startupRefusal?.subject,
			affected: applying?.affected,
			actionResult,
			presetToolConflicts: data.mode ? this.access.toolConflicts() : void 0,
			disableNames: this.disableNames(data),
			connections: data.connections.map((row) => {
				const active = this.active.get(row.name);
				const configured = data.mode && row.enabled;
				let status;
				const matches = this.matches(data, row);
				const choice = savedChoice(row);
				const exchangeIssue = matches && active?.route.issue;
				if (matches) {
					const observed = rows.find((item) => item.name === row.name && item.configured)?.status.state;
					status = observed === "connected" || observed === "connecting" ? observed : "unavailable";
				} else if (applying?.affected.includes(row.name) || !choice.accessIssue && (active || this.retiring.has(row.name))) status = "unknown";
				else status = configured ? "unavailable" : "inactive";
				const presetNameConflict = matches && ambientNames?.has(row.name);
				return {
					name: row.name,
					...choice,
					connectionType: effectiveConnectionType(row),
					enabled: row.enabled,
					status,
					...exchangeIssue ? { exchangeIssue } : {},
					...this.repairEnable(data, row.name) ? { repairEnable: true } : {},
					...presetNameConflict ? { presetNameConflict: true } : {}
				};
			})
		};
	}
};
//#endregion
//#region .build/host/dsh-integration/execution/runtime.js
/**
* FILE: plugin/src/dsh-integration/execution/runtime.ts
* DESCRIPTION: Own native execution admission, exact spawn dispatch and standalone agent lifetime
*/
/** Compare original Cordis targets across traced service and event contexts.
*/
const nativeIdentity = (value) => value && (typeof value === "object" || typeof value === "function") ? Reflect.get(value, symbols.original) ?? value : value;
/**
* The installed host can load another SDK module instance; use the seam's typed code vocabulary to recognize refusals.
*/
const nativeRefusal = (error, codes) => error !== null && typeof error === "object" && "code" in error && typeof error.code === "string" && codes.includes(error.code);
/**
* Own native executor handles and lifecycle subscriptions, releasing archived idle chats safely.
*/
var NativeExecutionRuntime = class {
	ctx;
	trackStatistics;
	resolveCaller;
	work;
	onSettled;
	readCurrentStage;
	resolveModel;
	profileOwner;
	admissions = /* @__PURE__ */ new WeakMap();
	handles = /* @__PURE__ */ new Map();
	creating = /* @__PURE__ */ new Map();
	disposals = /* @__PURE__ */ new Map();
	active = /* @__PURE__ */ new Set();
	releasing = /* @__PURE__ */ new Set();
	archivedSessions = /* @__PURE__ */ new Set();
	releaseRevision = 0;
	stopping = false;
	/**
	* @param ctx - Service context with DSH execution and persistence dependencies.
	*/
	constructor(ctx, trackStatistics, resolveCaller, work, onSettled, readCurrentStage, resolveModel, profileOwner) {
		this.ctx = ctx;
		this.trackStatistics = trackStatistics;
		this.resolveCaller = resolveCaller;
		this.work = work;
		this.onSettled = onSettled;
		this.readCurrentStage = readCurrentStage;
		this.resolveModel = resolveModel;
		this.profileOwner = profileOwner;
		this.archivedSessions = new Set(ctx.workspaceRegistry?.archivedSessionIds ?? []);
		ctx.on("domain/changed", (change) => {
			if (change.domain !== "workspace" || change.table !== "" || change.operation !== "put") return;
			this.archivedSessions = new Set(workspaceDomainState.parse(change.value).archivedSessionIds);
			this.releaseIdleHandles();
		});
		ctx.on("workspace/session-stop", ({ sessionIds }) => this.stopSessions(sessionIds));
		ctx.on("agent/disposed", ({ agent }) => {
			for (const [id, handle] of this.handles) if (nativeIdentity(handle.agent) === nativeIdentity(agent)) {
				this.handles.delete(id);
				this.active.delete(id);
				this.work.initial.delete(agent.session.id);
			}
		});
		ctx.on("agent/status", ({ status }) => {
			if (status === "idle") this.releaseIdleHandles();
		});
		ctx.on("agent/inbox/discarded", () => this.releaseIdleHandles());
		const jobs = ctx.get("jobs");
		if (jobs) ctx.effect(() => jobs.events.subscribe({ owners: "all" }, (event) => {
			if (event.type === "removed") this.releaseIdleHandles();
		}), "aicraft: executor job ownership");
		ctx.effect(() => async () => {
			this.stopping = true;
			await this.stopSessions([
				...this.creating.keys(),
				...this.disposals.keys(),
				...Array.from(this.handles.values(), (handle) => handle.agent.session.id)
			]);
		}, "aicraft: executor lifetime");
	}
	/** Share native lifetime ownership without tracking preparation as a stage execution.
	*/
	createOwned(id, sessionId, signal, create) {
		if (this.stopping) throw new Error("AICraft is unloading");
		const cancel = new AbortController();
		const { promise: ready, resolve, reject } = Promise.withResolvers();
		this.creating.set(sessionId, {
			cancel,
			ready
		});
		const lifetime = AbortSignal.any([signal, cancel.signal]);
		try {
			resolve(create(lifetime));
		} catch (error) {
			reject(error);
		}
		return ready.then(async (handle) => {
			this.handles.set(id, handle);
			if (cancel.signal.aborted) {
				await this.disposeHandle(handle);
				cancel.signal.throwIfAborted();
			}
			if (id === sessionId) this.releaseIdleHandles();
			return handle;
		}).finally(() => this.creating.delete(sessionId));
	}
	/** Join writer closure even after agent/disposed has removed the live handle.
	*/
	disposeHandle(handle) {
		const sessionId = handle.agent.session.id;
		const existing = this.disposals.get(sessionId);
		if (existing) return existing;
		const completion = Promise.withResolvers();
		const closing = completion.promise.finally(() => {
			this.disposals.delete(sessionId);
			for (const [id, owned] of this.handles) if (owned === handle) this.handles.delete(id);
		});
		this.disposals.set(sessionId, closing);
		try {
			completion.resolve(handle.dispose());
		} catch (error) {
			completion.reject(error);
		}
		return closing;
	}
	/** Revoke pending creation and wait for every requested owner, independent of archive state.
	*/
	async stopSessions(sessionIds) {
		const ids = new Set(sessionIds);
		const pending = /* @__PURE__ */ new Set();
		for (const id of ids) {
			const closing = this.disposals.get(id);
			if (closing) pending.add(closing);
			const creation = this.creating.get(id);
			if (creation) {
				creation.cancel.abort();
				pending.add(creation.ready.then((handle) => this.disposeHandle(handle), () => void 0));
			}
		}
		for (const handle of this.handles.values()) if (ids.has(handle.agent.session.id)) pending.add(this.disposeHandle(handle));
		const failures = (await Promise.allSettled(pending)).filter((result) => result.status === "rejected");
		if (failures.length) throw new AggregateError(failures.map((result) => result.reason), "AICraft session release failed");
	}
	/**
	* Ordinary idle chats stay live; archived owners release on lifecycle events, without polling.
	*/
	releaseIdleHandles() {
		this.releaseRevision++;
		for (const [id, handle] of this.handles) {
			if (this.stopping || !this.archivedSessions.has(handle.agent.session.id) || this.active.has(id) || this.releasing.has(id) || handle.agent.status !== "idle") continue;
			this.releasing.add(id);
			this.release(id, handle).catch((error) => {
				this.ctx.get("logger")?.warn(`AICraft executor release failed: ${String(error)}`);
			}).finally(() => this.releasing.delete(id));
		}
	}
	/**
	* Release only an archived owner after checking idle state, queued input and owned work.
	*/
	async release(id, handle) {
		const agent = handle.agent;
		while (!this.stopping && this.handles.get(id) === handle) {
			await agent.whenIdle();
			if (this.stopping || !this.archivedSessions.has(agent.session.id) || this.active.has(id) || this.handles.get(id) !== handle) return;
			const revision = agent.session.seq, generation = this.releaseRevision;
			const activity = await this.ctx.waterfall("workspace/session-activity", { sessionId: agent.session.id }, () => Promise.resolve([]));
			if (this.stopping || !this.archivedSessions.has(agent.session.id) || this.handles.get(id) !== handle) return;
			if (agent.status !== "idle" || agent.session.seq !== revision || this.releaseRevision !== generation) continue;
			if (agent.inbox.nextTurn.length || agent.inbox.nextStep.length || agent.ctx.get("jobs")?.list(agent.session.id).some((job) => job.owner === agent.session.id) || activity.length) return;
			await this.disposeHandle(handle);
			return;
		}
	}
	/**
	* Reconsider archived idle handles after an explicit project reconciliation.
	*/
	reconcileResources() {
		this.releaseIdleHandles();
	}
	/**
	* Observe the already-owned continuation through result persistence and standalone bookkeeping.
	*/
	observeSettlement(context, run, completion, messageId, standalone, uncertain = false) {
		diagnosticRunSettlement({ path: "src/dsh-integration/execution/runtime.ts" }, {
			workspaceId: context.workspaceId,
			projectPath: context.projectRoot,
			taskId: run.taskId,
			stepId: run.stepId,
			runId: run.id,
			sessionId: run.sessionId
		}, messageId, async () => {
			try {
				await completion;
				if (this.stopping) return "cancelled";
				await this.onSettled(context, run);
				return "completed";
			} finally {
				if (standalone) {
					this.active.delete(run.id);
					this.work.initial.delete(run.sessionId);
					this.releaseIdleHandles();
				}
			}
		}).catch((error) => this.ctx.get("logger")?.warn(`AICraft ${uncertain ? "uncertain run" : "run"} observation failed: ${String(error)}`));
	}
	/**
	* Validate the installed host composition and actual caller before native admission.
	*/
	services(context, kind) {
		const required = [
			"agents",
			"agentPresets",
			"sessionData",
			"sessionProjections",
			"sessionPersistence",
			"sessionQuery",
			"agentLoop"
		];
		const services = required.map((name) => this.ctx.get(name));
		const missing = required.filter((_name, index) => !services[index]);
		if (missing.length) throw withUiMessage(new OperationRefusal("dependency-unavailable", `The host is missing required native execution services: ${missing.join(", ")}`), ownMessage({
			key: "reasonTheHostIsMissingRequiredNativeExecutionServicesValue0",
			params: { value0: missing.join(", ") }
		}));
		if (typeof this.trackStatistics !== "function") throw withUiMessage(new OperationRefusal("dependency-unavailable", "Early executor accounting is unavailable"), ownMessage({ key: "reasonEarlyExecutorAccountingIsUnavailable" }));
		services.push(this.trackStatistics, this.ctx.get("profileContext"), this.ctx.get("llm"), this.ctx.get("sessionTitle"));
		if (context.source === "agent") {
			const caller = context.callerRef && this.resolveCaller(context.callerRef);
			if (!caller || this.ctx.agents.get(caller.session.id) !== caller || caller.session.id !== context.callerSessionId) throw withUiMessage(new OperationRefusal("access-denied", "The actual calling agent is no longer live"), ownMessage({ key: "reasonTheActualCallingAgentIsNoLongerLive" }));
			services.push(caller);
		}
		if (kind === "spawn-in-process") {
			const runtime = this.ctx.get("subagents"), provider = runtime?.getProvider("spawn");
			if (!provider || provider.name !== "spawn") throw withUiMessage(new OperationRefusal("dependency-unavailable", "The host must provide the exact spawn backend"), ownMessage({ key: "reasonTheHostMustProvideTheExactSpawnBackend" }));
			if (provider.continuable !== true) throw withUiMessage(new OperationRefusal("dependency-unavailable", "The spawn backend cannot prepare a continuable executor"), ownMessage({ key: "reasonTheSpawnBackendCannotPrepareAContinuableExecutor" }));
			if (provider.inheritsParentContext !== false) throw withUiMessage(new OperationRefusal("dependency-unavailable", "The spawn backend does not guarantee a fresh conversation"), ownMessage({ key: "reasonTheSpawnBackendDoesNotGuaranteeAFreshConversation" }));
			if (provider.capabilities?.agentOptions !== true) throw withUiMessage(new OperationRefusal("dependency-unavailable", "The spawn backend cannot select explicit executor model options"), ownMessage({ key: "reasonTheSpawnBackendCannotSelectExplicitExecutorModelOptions" }));
			if (provider.capabilities?.agentPreset !== true) throw withUiMessage(new OperationRefusal("dependency-unavailable", "The spawn backend cannot select an explicit executor preset"), ownMessage({ key: "reasonCannotSelectExecutorPreset" }));
			services.push(runtime, provider);
		}
		return services.map(nativeIdentity);
	}
	/** Check native launch readiness and install accounting for the reserved executor.
	*/
	async admit(context, signal, kind) {
		signal.throwIfAborted();
		const identity = {}, services = this.services(context, kind);
		const sessionId = `session-${randomUUID()}`;
		const profile = this.profileOwner?.();
		const preset = await this.resolvePreset(profile);
		if (preset !== null) await this.requireAvailablePreset(preset);
		const token = {
			context,
			kind,
			services,
			sessionId,
			preset,
			profile,
			accountingFailed: false
		};
		token.unlisten = this.ctx.on("agent/created", async ({ agent, signal: creation }) => {
			if (agent.session.id !== sessionId || !token.prepared) return void 0;
			try {
				if (kind === "spawn-in-process") setSandboxMode(agent.session, context.permissions.mode);
				await this.trackStatistics(agent);
				resolveProject(this.ctx, context.workspaceId, context.projectRoot);
				const workspace = this.ctx.workspaceRegistry.get(brandString(context.workspaceId));
				if (!workspace) throw withUiMessage(/* @__PURE__ */ new Error("The original workspace disappeared before dispatch"), ownMessage({ key: "reasonTheOriginalWorkspaceDisappearedBeforeDispatch" }));
				await attachSession(workspace, agent.session.id, creation);
				resolveProject(this.ctx, context.workspaceId, context.projectRoot);
				this.ctx.sessionTitle.rename(agent.session, token.prepared.sessionTitle);
			} catch (error) {
				token.accountingFailed = true;
				throw error;
			}
		});
		if (typeof token.unlisten !== "function") throw withUiMessage(new OperationRefusal("dependency-unavailable", "The awaited executor creation listener is unavailable"), ownMessage({ key: "reasonTheAwaitedExecutorCreationListenerIsUnavailable" }));
		this.admissions.set(identity, token);
		return {
			identity,
			sessionId
		};
	}
	/** Prepare the immutable standalone assignment before registering its native message ID.
	*/
	prepareMessage(admission, content) {
		const token = this.admissions.get(admission.identity);
		if (token.kind === "spawn-in-process") return null;
		token.message = createUserMessage({
			content,
			source: { kind: "user" }
		});
		return token.message.id;
	}
	/** Apply the profile permission to a new executor only.*/
	async resolvePreset(profile) {
		const allowed = await profile?.launchPermission();
		if (allowed == null) return null;
		return allowed ? "aicraft-edt-mcp" : "standard";
	}
	/** Refuse a preset whose native composition has a known failure.
	*/
	async requireAvailablePreset(preset) {
		const { broken } = await this.ctx.agentPresets.resolve(preset);
		if (broken !== void 0) throw withUiMessage(new OperationRefusal("dependency-unavailable", `Executor preset "${preset}" is unavailable: ${broken}`), ownMessage({
			key: "reasonExecutorPresetUnavailable",
			params: { preset },
			details: [broken]
		}));
	}
	/** Release the reserved admission and its addressed creation listener.
	*/
	releaseAdmission(admission) {
		const token = this.admissions.get(admission.identity);
		if (!token) return;
		token.prepared = void 0;
		this.admissions.delete(admission.identity);
		try {
			token.unlisten?.();
		} catch (error) {
			this.ctx.get("logger")?.warn(`AICraft creation listener release failed: ${String(error)}`);
		}
	}
	/** Dispatch the prepared launch through its admitted native execution path.
	*/
	async start(context, prepared, signal) {
		const run = prepared.run;
		let invoked = false, handle;
		const token = this.admissions.get(prepared.admission.identity);
		try {
			signal.throwIfAborted();
			const kind = run.executionBackend.kind;
			const services = this.services(context, kind);
			if (!token || token.context !== context || token.kind !== kind || token.services.some((service, index) => service !== services[index])) throw withUiMessage(new OperationRefusal("dependency-unavailable", "Native execution services changed after admission"), ownMessage({ key: "reasonNativeExecutionServicesChangedAfterAdmission" }));
			if (run.sessionId !== token.sessionId || (token.message?.id ?? null) !== run.initialTurn?.messageId) throw withUiMessage(new OperationRefusal("state-conflict", "The reserved executor identity changed before dispatch"), ownMessage({ key: "reasonTheReservedExecutorIdentityChangedBeforeDispatch" }));
			if (token.preset === null) throw unavailableEdtPresetPermission();
			if (!token.profile) throw unavailableEdtPresetProfile();
			const preset = token.preset;
			await this.requireAvailablePreset(preset);
			if (!sameModel(await this.resolveModel(prepared.originalModel, signal), run.model)) throw withUiMessage(new OperationRefusal("version-conflict", "The resolved model changed during launch preparation"), ownMessage({ key: "reasonResolvedModelChangedDuringLaunch" }));
			const selected = {
				provider: run.model.provider,
				model: run.model.model,
				...run.model.reasoningEffort === null ? kind === "spawn-in-process" ? { reasoningEffort: void 0 } : {} : { reasoningEffort: ReasoningEffortId(run.model.reasoningEffort) }
			};
			const sessionId = brandString(run.sessionId);
			/** Recheck the saved route and profile before handing the prepared executor to DSH.*/
			const dispatch = async (verifyProfile) => {
				const stage = await this.readCurrentStage(context, run, signal);
				if (run.request?.modelOverride === null && !sameModel(stage.model, prepared.originalModel)) throw withUiMessage(new OperationRefusal("version-conflict", "The stage model assignment changed during launch preparation"), ownMessage({ key: "reasonTheStageModelAssignmentChangedDuringLaunchPreparation" }));
				await verifyProfile();
				if (token.profile !== this.profileOwner?.()) throw withUiMessage(new OperationRefusal("dependency-unavailable", "The active EDT-MCP profile changed during launch preparation"), ownMessage({ key: "reasonEdtPresetProfileChangedDuringLaunch" }));
				signal.throwIfAborted();
				const currentServices = this.services(context, kind);
				if (token.services.some((service, index) => service !== currentServices[index])) throw withUiMessage(new OperationRefusal("dependency-unavailable", "Native execution services changed after admission"), ownMessage({ key: "reasonNativeExecutionServicesChangedAfterAdmission" }));
				resolveProject(this.ctx, context.workspaceId, context.projectRoot);
				token.prepared = prepared;
				diagnosticAccepted({
					workspaceId: context.workspaceId,
					taskId: run.taskId,
					stepId: run.stepId,
					runId: run.id,
					sessionId: run.sessionId
				});
				this.work.pending.add(run.sessionId);
				if (kind === "spawn-in-process") {
					const titleConfig = Reflect.get(this.ctx.sessionTitle, "config");
					const label = normalizeSessionTitle(prepared.sessionTitle, titleConfig.maxTitleBytes);
					const parent = this.resolveCaller(context.callerRef);
					const subagents = this.ctx.get("subagents");
					invoked = true;
					const pending = subagents.startActivation({
						provider: "spawn",
						childId: sessionId,
						label,
						delivery: "parent",
						signal,
						parent,
						cwd: context.projectRoot,
						prompt: prepared.content,
						agentOptions: selected,
						agentPreset: preset
					});
					pending.catch(() => void 0);
					return {
						kind: "spawn-in-process",
						pending
					};
				}
				const pending = this.createOwned(run.id, sessionId, signal, (signal) => this.ctx.agents.create({
					sessionId,
					meta: {
						cwd: context.projectRoot,
						agentPreset: preset
					},
					agentOptions: selected,
					signal,
					setup: async (agentCtx, agent) => {
						await this.ctx.agentPresets.mount(agentCtx, preset);
						installModelSelection(agentCtx);
						agent.session.append("model/selection", selected);
					}
				}));
				pending.catch(() => void 0);
				return {
					kind: "standalone",
					pending
				};
			};
			const native = await token.profile.fenceLaunch(signal, preset === "aicraft-edt-mcp", dispatch);
			if (native.kind === "spawn-in-process") {
				const activation = await native.pending;
				diagnosticEvent("native.execution-accepted", {
					messageId: activation.messageId,
					callId: context.callId,
					callerSessionId: context.callerSessionId
				}, { path: "src/dsh-integration/execution/runtime.ts" });
				this.observeSettlement(context, run, activation.result, activation.messageId, false);
				return {
					operationStatus: "confirmed",
					value: { messageId: activation.messageId }
				};
			}
			handle = await native.pending;
			signal.throwIfAborted();
			if (this.handles.get(run.id) !== handle || this.disposals.has(run.sessionId)) throw new Error("Executor was stopped");
			resolveProject(this.ctx, context.workspaceId, context.projectRoot);
			this.active.add(run.id);
			this.work.initial.add(run.sessionId);
			const message = token.message;
			invoked = true;
			handle.agent.followup(message);
			diagnosticEvent("native.execution-accepted", {
				messageId: message.id,
				callId: context.callId,
				callerSessionId: context.callerSessionId
			}, { path: "src/dsh-integration/execution/runtime.ts" });
			this.observeSettlement(context, run, handle.agent.whenIdle(), message.id, true);
			return {
				operationStatus: "confirmed",
				value: { messageId: message.id }
			};
		} catch (error) {
			diagnosticEvent("native.execution-failure", {
				callId: context.callId,
				callerSessionId: context.callerSessionId,
				sessionId: run.sessionId,
				acceptanceMayHaveStarted: invoked && !token?.accountingFailed,
				error: diagnosticFailure(error)
			}, { path: "src/dsh-integration/execution/runtime.ts" });
			if (!invoked || token?.accountingFailed || nativeRefusal(error, [
				"UNAUTHORIZED",
				"DUPLICATE_CHILD",
				"ACTIVATION_LIMIT_REACHED",
				"UNSUPPORTED_CAPABILITY",
				"DRAINING",
				"ACTIVATION_CLOSING",
				"PRESET_UNAVAILABLE",
				"PROVIDER_CHANGED"
			])) {
				if (handle) try {
					if (this.handles.has(run.id)) await this.disposeHandle(handle);
				} catch (failure) {
					this.ctx.get("logger")?.warn(`AICraft refused executor release failed: ${String(failure)}`);
				}
				this.work.initial.delete(run.sessionId);
				return {
					operationStatus: "rejected",
					problem: {
						...operationProblem(context, error),
						code: error instanceof OperationRefusal ? error.code : "dependency-unavailable"
					}
				};
			}
			if (handle) this.observeSettlement(context, run, handle.agent.whenIdle(), run.initialTurn?.messageId ?? null, true, true);
			return {
				operationStatus: "unknown",
				problem: operationProblem(context, error),
				verification: verification(context, run.taskId, { attemptId: run.attemptId })
			};
		} finally {
			this.work.pending.delete(run.sessionId);
			this.releaseAdmission(prepared.admission);
		}
	}
};
//#endregion
//#region .build/host/dsh-integration/execution/activity.js
const empty = () => ({
	state: "inactive",
	complete: true,
	participants: [],
	reasons: []
});
const identity = (value) => value ? Reflect.get(value, symbols.original) ?? value : value;
/**
* Track native lifecycle changes before snapshots so activity completeness can be established.
*/
var NativeWorkObservation = class {
	ctx;
	resolveCaller;
	observers = /* @__PURE__ */ new Set();
	activations = /* @__PURE__ */ new Map();
	pending = /* @__PURE__ */ new Set();
	initial = /* @__PURE__ */ new Set();
	constructor(ctx, resolveCaller) {
		this.ctx = ctx;
		this.resolveCaller = resolveCaller;
		const changed = (...ids) => {
			for (const observer of this.observers) for (const id of ids) if (id) observer.add(id);
		};
		ctx.on("agent/created", ({ agent }) => {
			changed(agent.session.id, agent.session.header.parentSession);
		});
		ctx.on("agent/disposed", ({ agent }) => changed(agent.session.id, agent.session.header.parentSession));
		ctx.on("agent/status", ({ agent }) => changed(agent.session.id));
		ctx.on("subagent/start", (info) => {
			this.activations.set(info.runId, {
				sessionId: info.id,
				local: info.local
			});
			changed(info.id, ctx.agents.get(info.id)?.session.header.parentSession, info.local ? void 0 : "*");
		});
		ctx.on("subagent/end", (info) => {
			this.activations.delete(info.runId);
			changed(info.id, info.local ? void 0 : "*");
		});
	}
	/**
	* One bounded observation; a changing or unreadable composition stays incomplete.
	*/
	async read(context, run, signal, excludeCallerTurn = false) {
		const unpublished = run.dispatch?.phase === "registered" || run.dispatch?.phase === "rejected";
		return this.readRoots(context, run.sessionId, /* @__PURE__ */ new Set([...unpublished ? [] : [run.sessionId], ...run.executionBackend?.kind === "spawn-in-process" && run.callerSessionId ? [run.callerSessionId] : []]), signal, excludeCallerTurn);
	}
	/** Observe work owned by the actual calling conversation.
	*/
	async caller(context, signal) {
		if (!context.callerSessionId) return {
			selected: empty(),
			others: empty()
		};
		return this.readRoots(context, context.callerSessionId, /* @__PURE__ */ new Set([context.callerSessionId]), signal, true);
	}
	/**
	* Observe exact work owners and retain incomplete discovery as unknown activity.
	*/
	async readRoots(context, selectedId, roots, signal, excludeCallerTurn) {
		const changes = /* @__PURE__ */ new Set(), selected = empty(), others = empty();
		const caller = excludeCallerTurn && context.callerRef ? this.resolveCaller(context.callerRef) : void 0;
		this.observers.add(changes);
		const jobs = this.ctx.get("jobs");
		let unsubscribe;
		try {
			const known = new Set(roots);
			const unknown = (reason, descriptor) => {
				others.complete = false;
				others.reasons.push(reason);
				(others.reasonMessages ??= []).push(descriptor);
			};
			if (!jobs) unknown("Native job observation is unavailable", { key: "reasonNativeJobObservationIsUnavailable" });
			else try {
				unsubscribe = jobs.events.subscribe({ owners: "all" }, (event) => {
					const owner = "job" in event ? event.job.owner : event.owner;
					if (owner) changes.add(owner);
				});
			} catch (error) {
				unknown(`Native job events unavailable: ${error instanceof Error ? error.message : String(error)}`, {
					key: "reasonNativeJobEventsUnavailableValue0",
					params: { value0: error instanceof Error ? error.message : String(error) }
				});
			}
			const runtime = this.ctx.get("subagents");
			for (const root of roots) {
				if (!runtime) {
					unknown("Native descendant discovery is unavailable", { key: "reasonNativeDescendantDiscoveryIsUnavailable" });
					continue;
				}
				try {
					for (const row of await runtime.listDescendants(brandString(root), signal)) {
						known.add(row.id);
						if (row.kind === "diagnostic") unknown(`${row.id}: ${row.reason}`, {
							key: "reasonValue0Value1",
							params: {
								value0: row.id,
								value1: row.reason
							}
						});
						else if (row.mode === "external" && ![...this.activations.values()].some((item) => item.sessionId === row.id)) unknown(`${row.id}: external execution state is not established`, {
							key: "reasonValue0ExternalExecutionStateIsNotEstablished",
							params: { value0: row.id }
						});
					}
				} catch (error) {
					unknown(`${root}: ${error instanceof Error ? error.message : String(error)}`, {
						key: "reasonValue0Value1",
						params: {
							value0: root,
							value1: error instanceof Error ? error.message : String(error)
						}
					});
				}
			}
			for (const id of known) {
				signal.throwIfAborted();
				const target = id === selectedId ? selected : others;
				const agent = this.ctx.agents.get(brandString(id));
				const ownTurn = excludeCallerTurn && id === context.callerSessionId && agent !== void 0 && agent === caller && agent.status !== "idle";
				if (agent && agent.status !== "idle" && !ownTurn) target.participants.push({
					sessionId: id,
					kind: "turn",
					id
				});
				if (this.pending.has(id)) target.participants.push({
					sessionId: id,
					kind: "start",
					id
				});
				if (this.initial.has(id) && !ownTurn) others.participants.push({
					sessionId: id,
					kind: "activation",
					id
				});
				for (const [activationId, activation] of this.activations) if (activation.sessionId === id && !ownTurn) others.participants.push({
					sessionId: id,
					kind: "activation",
					id: activationId
				});
				for (const job of jobs?.list(brandString(id)) ?? []) if (job.owner === id && (job.status === "running" || job.status === "stopping")) others.participants.push({
					sessionId: id,
					kind: "job",
					id: job.id
				});
			}
			if (changes.has("*") || [...known].some((id) => changes.has(id))) unknown("Related native work changed during discovery", { key: "reasonRelatedNativeWorkChangedDuringDiscovery" });
			if (identity(this.ctx.get("jobs")) !== identity(jobs)) unknown("Native job service changed during discovery", { key: "reasonNativeJobServiceChangedDuringDiscovery" });
			for (const value of [selected, others]) value.state = value.participants.length ? "active" : value.complete ? "inactive" : "unknown";
			return {
				selected,
				others
			};
		} finally {
			unsubscribe?.();
			this.observers.delete(changes);
		}
	}
};
//#endregion
//#region .build/host/dsh-integration/execution/conversations.js
/**
* FILE: plugin/src/dsh-integration/execution/conversations.ts
* DESCRIPTION: Observe the original native turn and exact linked messages
*/
const messageEvents = /* @__PURE__ */ new Set([
	"user/message",
	"assistant/message",
	"tool/call",
	"tool/result",
	"tool/ptc-dispatch",
	"agent/inbox/spliced",
	"turn/start",
	"turn/end",
	"step/start",
	"step/end"
]);
const reason = (error) => error instanceof Error ? error.message : String(error);
const json = (value) => JSON.parse(JSON.stringify(value));
/**
* Native identified message entry, rather than arbitrary text or the last turn, selects the turn.
*/
function messageTurn(events, messageId) {
	let start = -1;
	for (let index = 0; index < events.length; index++) {
		const event = events[index];
		if (event.type === "turn/start") start = index;
		if (event.type === "user/message" && event.data.id === messageId && start >= 0) {
			const turn = events[start];
			if (turn.type !== "turn/start") return void 0;
			const end = events.findIndex((item, position) => position > index && item.type === "turn/end" && item.data.turn === turn.data.turn);
			return {
				start,
				entry: index,
				end
			};
		}
		if (event.type === "turn/end") start = -1;
	}
}
/**
* Read immutable native conversation facts independently of publication and task acceptance.
*/
var NativeConversations = class {
	source;
	work;
	constructor(source, work) {
		this.source = source;
		this.work = work;
	}
	/**
	* Establish initial submission from the reserved conversation and exact original assignment, without creating work.
	*/
	async acceptedMessage(context, run, signal) {
		if (run.dispatch?.phase !== "submitting" || !run.promptSha256) return void 0;
		const cut = await this.source.read(context, run.sessionId, signal);
		if (run.executionBackend?.kind === "spawn-in-process" && cut.header.parentSession !== run.callerSessionId) throw withUiMessage(new OperationRefusal("state-conflict", "The native parent differs from the saved run link"), ownMessage({ key: "reasonTheNativeParentDiffersFromTheSavedRunLink" }));
		const initial = cut.events.flatMap((event) => event.type === "user/message" ? [event.data] : event.type === "agent/inbox/spliced" ? event.data.inserted : []).find((message) => !("form" in message.source) || message.source.form !== "snapshot");
		if (!initial) return void 0;
		if (run.executionBackend?.kind === "standalone" && (cut.header.parentSession != null || !run.initialTurn?.messageId || initial.id !== run.initialTurn.messageId)) return void 0;
		const child = run.executionBackend?.kind === "spawn-in-process";
		const { source, content } = initial;
		if (source.kind === "agent-message") {
			if (!child || !run.callerSessionId || source.senderSessionId !== run.callerSessionId || content[0]?.type !== "text" || !/^Agent .+ sent a message: $/u.test(content[0].text)) return void 0;
		} else if (source.kind !== "user") return void 0;
		const offset = source.kind === "agent-message" ? 1 : 0;
		const guided = child && (offset === 1 || content.length > 1);
		if (content.length !== offset + (guided ? 2 : 1)) return void 0;
		const guidance = content[offset + 1];
		if (guided && (guidance?.type !== "text" || !guidance.text.startsWith("Your final answer is delivered automatically"))) return void 0;
		const assignment = content[offset];
		if (assignment?.type !== "text" || createHash("sha256").update(assignment.text).digest("hex") !== run.promptSha256) return void 0;
		const accepted = {
			...run,
			status: "running",
			dispatch: {
				phase: "accepted",
				messageId: initial.id,
				reason: null
			},
			initialTurn: {
				turn: null,
				messageId: initial.id
			}
		};
		try {
			return {
				messageId: initial.id,
				observation: await this.observe(context, accepted, signal, void 0, cut)
			};
		} catch (observationError) {
			return {
				messageId: initial.id,
				observationError
			};
		}
	}
	/** Assemble run and message observations from their exact native conversation sources.
	*/
	async observe(context, run, signal, messageRef, executorCut) {
		const value = {
			link: run,
			initialOutcome: {
				state: "unknown",
				reason: "The initial native turn is not established at this read boundary",
				reasonMessage: { key: "reasonTheInitialNativeTurnIsNotEstablishedAtThisReadBoundary" }
			},
			activity: await this.work.read(context, run, signal),
			availability: {
				executor: { state: "unavailable" },
				caller: run.callerSessionId ? { state: "unavailable" } : null
			},
			...messageRef ? { messageRef } : {},
			delivery: { state: "not-requested" },
			response: {
				state: "unknown",
				reason: "No message was selected",
				reasonMessage: { key: "reasonNoMessageWasSelected" }
			},
			result: null
		};
		const cuts = /* @__PURE__ */ new Map();
		if (run.dispatch?.phase === "rejected") value.initialOutcome = {
			state: "failed",
			reason: run.dispatch.reason ?? "Native execution was rejected before publication",
			reasonMessage: run.dispatch.reasonMessage ?? { key: "dispatchRejected" }
		};
		for (const [key, id] of [["executor", run.sessionId], ["caller", run.callerSessionId]]) {
			if (!id) continue;
			if (key === "executor" && (run.dispatch?.phase === "registered" || run.dispatch?.phase === "rejected")) {
				value.availability.executor = {
					state: "unavailable",
					reason: "The reserved executor identity was not published",
					reasonMessage: { key: "reasonTheReservedExecutorIdentityWasNotPublished" }
				};
				continue;
			}
			try {
				const cut = key === "executor" && executorCut ? executorCut : await this.source.read(context, id, signal);
				if (key === "executor" && run.executionBackend?.kind === "spawn-in-process" && cut.header.parentSession !== run.callerSessionId) throw withUiMessage(/* @__PURE__ */ new Error("The native parent differs from the saved run link"), ownMessage({ key: "reasonTheNativeParentDiffersFromTheSavedRunLink" }));
				cuts.set(id, cut);
				value.availability[key] = { state: "available" };
			} catch (error) {
				signal.throwIfAborted();
				value.availability[key] = {
					state: "unavailable",
					reason: reason(error),
					reasonMessage: messageOf(error) ?? externalMessage("sourceUnavailable", error)
				};
				if (key === "executor") value.activity.selected = {
					...value.activity.selected,
					state: value.activity.selected.state === "active" ? "active" : "unknown",
					complete: false,
					reasons: [...value.activity.selected.reasons, reason(error)]
				};
			}
		}
		const executor = cuts.get(run.sessionId);
		if (executor && (!run.dispatch || run.dispatch.phase === "accepted") && !executor.events.some((event) => event.type === "turn/end")) value.initialOutcome = {
			state: "unknown",
			reason: "The observed conversation has no completed DSH turn",
			reasonMessage: { key: "reasonTheObservedConversationHasNoCompletedDSHTurn" },
			evidence: {
				kind: "no-turn-end",
				observedThrough: executor.upper
			}
		};
		const initialMessage = run.dispatch?.phase === "accepted" ? run.dispatch.messageId : void 0;
		if (executor && initialMessage) {
			const turn = messageTurn(executor.events, initialMessage);
			const end = turn && turn.end >= 0 ? executor.events[turn.end] : void 0;
			if (turn && end?.type === "turn/end") {
				const kind = end.data.reason.kind;
				const failure = end.data.reason.kind === "error" ? end.data.reason.error.message : `DSH turn ended: ${kind}`;
				value.initialOutcome = {
					state: kind === "completed" ? "completed" : ["interrupted", "aborted"].includes(kind) ? "interrupted" : "failed",
					...kind === "completed" ? {} : {
						reason: failure,
						reasonMessage: end.data.reason.kind === "error" ? externalMessage("runFailed", end.data.reason.error.message) : {
							key: "dshTurnEnded",
							params: { kind }
						}
					}
				};
				const events = executor.events.slice(turn.start, turn.end + 1);
				value.result = {
					content: json(finalAssistantOutput(events) ?? []),
					events: events.filter((event) => messageEvents.has(event.type)).map(json)
				};
			}
		}
		if (!messageRef) {
			value.delivery = run.executionBackend?.kind === "spawn-in-process" ? {
				state: "unknown",
				reason: "The delivery of the initial result is not linked to a specific native notification",
				reasonMessage: { key: "reasonTheDeliveryOfTheInitialResultIsNotLinkedToASpecificNativeNotif" }
			} : { state: "not-requested" };
			return value;
		}
		const selected = messageRef;
		const cut = cuts.get(selected.sessionId);
		if (!cut) {
			value.delivery = {
				state: "unknown",
				messageId: selected.messageId,
				reason: "The original message source is unavailable",
				reasonMessage: { key: "reasonTheOriginalMessageSourceIsUnavailable" }
			};
			return value;
		}
		const inserted = cut.events.flatMap((event) => event.type === "agent/inbox/spliced" ? event.data.inserted : event.type === "user/message" ? [event.data] : []).find((message) => message.id === selected.messageId);
		if (!inserted) {
			value.delivery = {
				state: selected.messageId === run.dispatch?.messageId && run.dispatch.phase === "accepted" ? "accepted" : "unknown",
				messageId: selected.messageId,
				reason: "The selected input is not retained in the observed prefix",
				reasonMessage: { key: "reasonTheSelectedInputIsNotRetainedInTheObservedPrefix" }
			};
			value.response = {
				state: "unknown",
				reason: "The original input cannot be linked to a response",
				reasonMessage: { key: "reasonTheOriginalInputCannotBeLinkedToAResponse" }
			};
			return value;
		}
		const expectedSender = selected.sessionId === run.sessionId ? run.callerSessionId : run.sessionId;
		if ((inserted.source.kind === "agent-message" || inserted.source.kind === "subagent-settled") && inserted.source.senderSessionId !== expectedSender) throw withUiMessage(new OperationRefusal("state-conflict", "The native message sender does not match the saved conversation pair"), ownMessage({ key: "reasonTheNativeMessageSenderDoesNotMatchTheSavedConversationPair" }));
		value.delivery = {
			state: "accepted",
			messageId: selected.messageId,
			source: json(inserted.source)
		};
		const turn = messageTurn(cut.events, selected.messageId);
		if (!turn) value.response = { state: "not-observed" };
		else {
			const following = cut.events.slice(turn.entry + 1, turn.end >= 0 ? turn.end + 1 : void 0);
			const output = following.find((event) => event.type === "assistant/message" && event.data.message.content.some((block) => block.type === "text" && block.text.length > 0));
			value.response = following.some((event) => event.type === "user/message" && (!("form" in event.data.source) || event.data.source.form !== "snapshot") && (!output || event.seq < output.seq)) ? {
				state: "unknown",
				reason: "Another native input prevents linking later output to this exact message",
				reasonMessage: { key: "reasonAnotherNativeInputPreventsLinkingLaterOutputToThisExactMessage" }
			} : output ? {
				state: "observed",
				evidence: json({
					kind: "assistant-message-in-consumed-turn",
					inputMessageId: selected.messageId,
					event: output
				})
			} : following.some((event) => event.type === "assistant/message") ? {
				state: "unknown",
				reason: "Native control output does not establish a related answer",
				reasonMessage: { key: "reasonNativeControlOutputDoesNotEstablishARelatedAnswer" }
			} : { state: "not-observed" };
		}
		return value;
	}
};
//#endregion
//#region .build/host/dsh-integration/execution/session-reader.js
/**
* FILE: plugin/src/dsh-integration/execution/session-reader.ts
* DESCRIPTION: Lease one exact native conversation cut without publishing an agent
*/
var __addDisposableResource = function(env, value, async) {
	if (value !== null && value !== void 0) {
		if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
		var dispose, inner;
		if (async) {
			if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
			dispose = value[Symbol.asyncDispose];
		}
		if (dispose === void 0) {
			if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
			dispose = value[Symbol.dispose];
			if (async) inner = dispose;
		}
		if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
		if (inner) dispose = function() {
			try {
				inner.call(this);
			} catch (e) {
				return Promise.reject(e);
			}
		};
		env.stack.push({
			value,
			dispose,
			async
		});
	} else if (async) env.stack.push({ async: true });
	return value;
};
var __disposeResources = (function(SuppressedError) {
	return function(env) {
		function fail(e) {
			env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
			env.hasError = true;
		}
		var r, s = 0;
		function next() {
			while (r = env.stack.pop()) try {
				if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
				if (r.dispose) {
					var result = r.dispose.call(r.value);
					if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) {
						fail(e);
						return next();
					});
				} else s |= 1;
			} catch (e) {
				fail(e);
			}
			if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
			if (env.hasError) throw env.error;
		}
		return next();
	};
})(typeof SuppressedError === "function" ? SuppressedError : function(error, suppressed, message) {
	var e = new Error(message);
	return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
var NativeSessionReader = class {
	ctx;
	constructor(ctx) {
		this.ctx = ctx;
	}
	/** Read a consistent Session Query cut within an automatically released observation.
	*/
	async read(context, sessionId, signal) {
		const env_1 = {
			stack: [],
			error: void 0,
			hasError: false
		};
		try {
			signal.throwIfAborted();
			const observation = __addDisposableResource(env_1, await this.ctx.sessionQuery.observeSession(brandString(sessionId), {
				signal,
				projectionMode: "all"
			}), false);
			if (observation.header.id !== sessionId || !observation.header.cwd || resolve(observation.header.cwd) !== resolve(context.projectRoot)) throw withUiMessage(new OperationRefusal("access-denied", "The conversation source does not belong to the original project"), ownMessage({ key: "reasonTheConversationSourceDoesNotBelongToTheOriginalProject" }));
			const events = observation.events;
			if ((events.at(-1)?.seq ?? -1) !== observation.cursor || observation.projections && observation.projections.asOfSeq !== observation.cursor) throw withUiMessage(/* @__PURE__ */ new Error("The native conversation cut is inconsistent"), ownMessage({ key: "reasonTheNativeConversationCutIsInconsistent" }));
			return {
				header: observation.header,
				events,
				upper: observation.cursor
			};
		} catch (e_1) {
			env_1.error = e_1;
			env_1.hasError = true;
		} finally {
			__disposeResources(env_1);
		}
	}
};
//#endregion
//#region .build/host/dsh-integration/execution/compose.js
/**
* FILE: plugin/src/dsh-integration/execution/compose.ts
* DESCRIPTION: Assemble execution ports and project-backed preparation for the compatible controller
*/
/**
* Connect shared launch and observation operations to their project and native owners.
*/
var ExecutionApplication = class {
	ctx;
	config;
	resolveModel;
	store;
	work;
	reader;
	runtime;
	constructor(ctx, config, track, resolveModel, caller = () => void 0, profileOwner) {
		this.ctx = ctx;
		this.config = config;
		this.resolveModel = resolveModel;
		this.store = createRunStore(ctx.fs, config.lockWaitMs);
		this.work = new NativeWorkObservation(ctx, caller);
		this.reader = new NativeConversations(new NativeSessionReader(ctx), this.work);
		this.runtime = new NativeExecutionRuntime(ctx, track, caller, this.work, (context, run) => this.settle(context, run), (context, run, signal) => readLaunchStage(this.ctx.fs, context.projectRoot, run.taskId, run.stepId, signal), resolveModel, profileOwner);
	}
	/** Share native handle disposal with the existing lifecycle owner.
	*/
	createAssistant(sessionId, signal, create) {
		return this.runtime.createOwned(sessionId, sessionId, signal, create);
	}
	/**
	* Admit task mutations using live work, excluding only the actual caller's current turn.
	*/
	isActive = async (run, context) => diagnosticOperation({ path: "src/dsh-integration/execution/compose.ts" }, {
		runId: run.id,
		sessionId: run.sessionId
	}, async () => {
		const cwd = context?.projectRoot ?? this.ctx.agents.get(run.sessionId)?.session?.header?.cwd;
		const call = context ?? {
			workspaceId: "",
			projectRoot: cwd ?? "",
			source: "panel",
			callId: "activity",
			callerSessionId: null,
			callerRef: null,
			permissions: {
				mode: "workspace-write",
				workspaceRoot: cwd ?? ""
			}
		};
		const observed = await this.work.read(call, run, new AbortController().signal, true);
		diagnosticEvent("work.observed", {
			callId: call.callId,
			scope: "run",
			...structuredClone(observed)
		});
		if (observed.selected.state === "active" || observed.others.state === "active") return true;
		if (observed.selected.state === "unknown" || observed.others.state === "unknown") throw withUiMessage(new OperationRefusal("dependency-unavailable", "Task work could not be completely observed"), ownMessage({ key: "reasonTaskWorkCouldNotBeCompletelyObserved" }));
		return false;
	});
	/** Check the caller's own and related work before a shared operation.
	*/
	async hasCallerActivity(context, signal) {
		return diagnosticOperation({ path: "src/dsh-integration/execution/compose.ts" }, {
			projectPath: context.projectRoot,
			sessionId: context.callerSessionId
		}, async () => {
			const work = await this.work.caller(context, signal);
			diagnosticEvent("work.observed", {
				callId: context.callId,
				scope: "caller",
				...structuredClone(work)
			});
			if (work.selected.state === "active" || work.others.state === "active") return true;
			if (!work.selected.complete || !work.others.complete) throw withUiMessage(new OperationRefusal("dependency-unavailable", "The calling conversation work could not be completely observed"), ownMessage({ key: "reasonTheCallingConversationWorkCouldNotBeCompletelyObserved" }));
			return false;
		});
	}
	/**
	* Recheck the actual current task without resolving or changing a model route.
	*/
	async currentState(context, taskId, stepId, signal) {
		const snapshot = await readTaskSnapshot(this.ctx.fs, context.projectRoot, signal);
		if (snapshot.kind !== "task" || snapshot.tasks[0]?.id !== taskId) throw withUiMessage(new OperationRefusal("state-conflict", "The current task changed or is ambiguous"), ownMessage({ key: "reasonTheCurrentTaskChangedOrIsAmbiguous" }));
		const state = await readTaskState(this.ctx.fs, context.projectRoot, taskId, signal);
		if (state.status !== "open" || currentStepOf(state) !== stepId || state.stepStates.find((step) => step.id === stepId)?.status !== "current") throw withUiMessage(new OperationRefusal("state-conflict", "Only the current running stage can start an executor"), ownMessage({ key: "reasonOnlyTheCurrentRunningStageCanStartAnExecutor" }));
		if (context.assistantTaskId !== void 0 && (context.assistantTaskId !== taskId || state.process.steps[0]?.id !== stepId)) throw new OperationRefusal("state-conflict", "The assistant must launch the first stage of the task it created");
		return state;
	}
	/** Assemble project-backed launch preparation and ports for the shared start operation.
	*/
	async start(context, taskId, stepId, attemptId, modelOverride, signal, kind, onLaunch) {
		let newRun;
		let originalAssignment;
		const currentAssignment = async () => {
			const state = await this.currentState(context, taskId, stepId, signal);
			if (modelOverride === null && originalAssignment) {
				const assigned = state.process.steps.find((step) => step.id === stepId).model;
				if (!sameModel(assigned, originalAssignment)) throw withUiMessage(new OperationRefusal("version-conflict", "The stage model assignment changed during launch preparation"), ownMessage({ key: "reasonTheStageModelAssignmentChangedDuringLaunchPreparation" }));
			}
			return state;
		};
		const result = await startRun({
			store: this.store,
			runtime: this.runtime,
			reader: this.reader,
			validate: async (_context, _taskId, request, signal) => {
				const state = await currentAssignment();
				const step = state.process.steps.find((step) => step.id === request.stepId);
				if (state.status !== "open" || !step || currentStepOf(state) !== request.stepId || state.stepStates.find((step) => step.id === request.stepId)?.status !== "current") throw withUiMessage(new OperationRefusal("state-conflict", "Only the current running stage can start an executor"), ownMessage({ key: "reasonOnlyTheCurrentRunningStageCanStartAnExecutor" }));
				if (await this.hasCallerActivity(context, signal)) throw withUiMessage(new OperationRefusal("state-conflict", "An executor is already active for this task"), ownMessage({ key: "reasonAnExecutorIsAlreadyActiveForThisTask" }));
				for (const run of await readRuns(this.ctx.fs, context.projectRoot, taskId, signal)) if (await this.isActive(run, context)) throw withUiMessage(new OperationRefusal("state-conflict", "An executor is already active for this task"), ownMessage({ key: "reasonAnExecutorIsAlreadyActiveForThisTask" }));
				originalAssignment = structuredClone(request.modelOverride ?? step.model);
				return this.resolveModel(originalAssignment, signal);
			},
			validateDispatch: async (_context, _taskId, ownRun, signal) => {
				await currentAssignment();
				if (await this.hasCallerActivity(context, signal)) throw withUiMessage(new OperationRefusal("state-conflict", "An executor is already active for this task"), ownMessage({ key: "reasonAnExecutorIsAlreadyActiveForThisTask" }));
				for (const run of await readRuns(this.ctx.fs, context.projectRoot, taskId, signal)) if (run.id !== ownRun.id && await this.isActive(run, context)) throw withUiMessage(new OperationRefusal("state-conflict", "An executor is already active for this task"), ownMessage({ key: "reasonAnExecutorIsAlreadyActiveForThisTask" }));
			},
			/** Verify the saved prompt and assignment, preserving the route of a legacy task before registration.
			*/
			prepare: async (_context, _taskId, attemptId, request, model, admission, signal) => {
				let promptWritePending = false;
				try {
					await inputPrompt(this.ctx.fs, context.projectRoot, taskId, stepId, signal, void 0, void 0, {
						submitting() {
							promptWritePending = true;
						},
						confirmed() {
							promptWritePending = false;
						}
					});
				} catch (error) {
					if (error instanceof OperationRefusal) throw error;
					if (error !== null && typeof error === "object" && "code" in error && ["FS_NOT_OBSERVED", "FS_STALE_VERSION"].includes(String(error.code))) throw new OperationRefusal("version-conflict", error instanceof Error ? error.message : String(error), { cause: error });
					if (promptWritePending) {
						const path = `.aicraft/tasks/${taskId}/${stepId}/input-prompt.md`;
						const detail = error instanceof Error ? error.message : String(error);
						throw withUiMessage(new OperationUncertainty(`Publication of the generated assignment at ${path} is not confirmed: ${detail}`, {
							workspaceId: context.workspaceId,
							taskId,
							attemptId,
							operation: "material",
							path
						}, { cause: error }), ownMessage({
							key: "outcomeUnknownMaterial",
							params: { path },
							details: [detail]
						}));
					}
					throw error;
				}
				const outputPath = `.aicraft/tasks/${taskId}/${stepId}`;
				const prompt = await readMaterial(this.ctx.fs, context.projectRoot, `${outputPath}/input-prompt.md`, signal);
				if (!prompt.text.trim()) throw withUiMessage(new OperationRefusal("invalid-input", `The saved prompt is empty. Edit and save ${outputPath}/input-prompt.md before starting an executor.`), ownMessage({
					key: "reasonTheSavedPromptIsEmptyEditAndSaveValue0InputPromptMdBeforeStart",
					params: { value0: outputPath }
				}));
				const state = await currentAssignment();
				const content = [{
					type: "text",
					text: prompt.text
				}];
				const { target: processTarget, info: saved } = await savedProcessFile(this.ctx.fs, context.projectRoot, taskId, signal);
				if (!saved) {
					const processText = JSON.stringify(state.process, null, 2) + "\n";
					try {
						await diagnosticPublication(() => writeConfirmed(this.ctx.fs, processTarget, processText, { kind: "createIfAbsent" }, signal, {
							mode: "workspace-write",
							workspaceRoot: context.projectRoot
						}, {
							readSignal: signal,
							refusal: (error, category) => category === "access-denied" ? new OperationRefusal(category, error instanceof Error ? error.message : String(error), { cause: error }) : error
						}), processTarget, "writeText");
					} catch (error) {
						if (error instanceof OperationRefusal) throw error;
						if (error !== null && typeof error === "object" && "code" in error && ["FS_NOT_OBSERVED", "FS_STALE_VERSION"].includes(String(error.code))) throw new OperationRefusal("version-conflict", error instanceof Error ? error.message : String(error), { cause: error });
						const path = `.aicraft/tasks/${taskId}/process.json`;
						const detail = error instanceof Error ? error.message : String(error);
						throw withUiMessage(new OperationUncertainty(`Publication of the saved process at ${path} is not confirmed: ${detail}`, {
							workspaceId: context.workspaceId,
							taskId,
							attemptId,
							operation: "material",
							path
						}, { cause: error }), ownMessage({
							key: "outcomeUnknownMaterial",
							params: { path },
							details: [detail]
						}));
					}
				}
				const run = {
					id: `run-${randomUUID()}`,
					taskId,
					stepId,
					attemptId,
					callerSessionId: context.callerSessionId,
					sessionId: admission.sessionId,
					request,
					model,
					status: "starting",
					startedAt: (/* @__PURE__ */ new Date()).toISOString(),
					finishedAt: null,
					outputPath,
					error: null,
					dispatch: {
						phase: "registered",
						messageId: null,
						reason: null
					},
					initialTurn: {
						turn: null,
						messageId: this.runtime.prepareMessage(admission, content)
					},
					promptVersion: prompt.version,
					promptSha256: createHash("sha256").update(prompt.text).digest("hex"),
					executionBackend: {
						kind,
						providerName: kind === "spawn-in-process" ? "spawn" : null
					}
				};
				newRun = run;
				const stepIndex = state.process.steps.findIndex((step) => step.id === stepId);
				const step = state.process.steps[stepIndex];
				return {
					run,
					content,
					admission,
					originalModel: originalAssignment,
					sessionTitle: `${stepIndex + 1}. ${step.title}`
				};
			}
		}, context, taskId, attemptId, {
			stepId,
			modelOverride
		}, signal, kind);
		if (newRun && result.operationStatus === "confirmed") onLaunch?.(newRun);
		return result;
	}
	/** Connect the run store and native reader to the shared observation operation.
	*/
	observe(context, taskId, selector, signal, expectedWorkspaceId, messageRef) {
		return diagnosticOperation({ path: "src/dsh-integration/execution/compose.ts" }, {
			projectPath: context.projectRoot,
			taskId
		}, () => observeRun(this.store, this.reader, context, taskId, selector, signal, expectedWorkspaceId, messageRef));
	}
	/**
	* Persist established initial-turn outcomes; unreadable sources do not invent interruption.
	*/
	async settle(context, run, recovery = false, taskId = run.taskId) {
		const signal = new AbortController().signal;
		await this.store.transaction(context, taskId, signal, async (writer) => {
			const { runs, preparationIssue } = await writer.read();
			if (preparationIssue) return;
			const saved = runs.find((item) => item.id === run.id);
			if (!saved || !["starting", "running"].includes(saved.status)) return;
			const observed = await this.reader.observe(context, saved, signal);
			if (observed.initialOutcome.state === "unknown") {
				if (!recovery || observed.availability.executor.state !== "available" || observed.activity.selected.state !== "inactive" || observed.initialOutcome.evidence?.kind !== "no-turn-end") return;
				await writer.save({
					...saved,
					status: "interrupted",
					finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
					error: "The saved run has no completed DSH turn",
					errorMessage: { key: "reasonTheSavedRunHasNoCompletedDSHTurn" }
				});
			} else await writer.save({
				...saved,
				status: observed.initialOutcome.state,
				finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
				error: observed.initialOutcome.reason ?? null,
				errorMessage: observed.initialOutcome.reasonMessage
			});
		});
	}
	/** Reconcile saved launches for the established open task using validated state and history.
	*/
	async reconcile(cwd) {
		this.runtime.reconcileResources();
		const signal = new AbortController().signal;
		const { openTasks, issues } = await readTaskStates(this.ctx.fs, cwd, signal);
		if (issues.length || openTasks.length !== 1) return;
		const taskId = openTasks[0].taskIdentifier;
		let runs;
		try {
			const history = await readHistory(this.ctx.fs, cwd, taskId, signal);
			if (history.preparationIssue) return;
			runs = history.runs;
		} catch {
			signal.throwIfAborted();
			return;
		}
		const context = {
			workspaceId: "",
			projectRoot: cwd,
			source: "panel",
			callId: "reconcile",
			callerSessionId: null,
			callerRef: null,
			permissions: {
				mode: "workspace-write",
				workspaceRoot: cwd
			}
		};
		for (const run of runs) if (["starting", "running"].includes(run.status)) await this.settle(context, run, true, taskId);
	}
};
//#endregion
//#region .build/host/step-execution/runs.js
/**
* FILE: plugin/src/step-execution/runs.ts
* DESCRIPTION: Retain the execution controller facade while composing application ports in the integration module
*/
/** Await native activity providers before admitting a task mutation.
* START_METHOD_hasActiveRun
*/
async function hasActiveRun(runs, isActive) {
	return diagnosticOperation({
		path: "src/step-execution/runs.ts",
		method: "hasActiveRun"
	}, {}, async () => {
		for (const run of runs) if (await isActive(run)) return true;
		return false;
	});
}
//#endregion
//#region .build/host/step-execution/models.js
/**
* FILE: plugin/src/step-execution/models.ts
* DESCRIPTION: Save task step model assignments after native validation
*/
/**
* START_METHOD_setStepModel
* Persist a task-specific model assignment without changing project templates.
*/
async function setStepModel(fs, waitMs, isActive, cwd, taskId, stepId, input, signal, resolveModel) {
	return diagnosticOperation({
		path: "src/step-execution/models.ts",
		method: "setStepModel"
	}, {
		projectPath: cwd,
		taskId,
		stepId
	}, async () => {
		await changeAssignment(fs, waitMs, isActive, cwd, taskId, stepId, signal, () => {
			const model = validate(modelAssignmentSchema, input);
			return async (step) => {
				await resolveModel(model, signal);
				step.model = model;
			};
		});
	});
}
/** Fence a task step assignment with the project lock and saved process version.*/
async function changeAssignment(fs, waitMs, isActive, cwd, taskId, stepId, signal, validateChange) {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId) || !/^[a-z][a-z0-9-]*$/.test(stepId)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Invalid task or step ID"), ownMessage({ key: "reasonInvalidTaskOrStepID" })));
	const change = validateChange();
	await targetFor(fs, cwd, `.aicraft/tasks/${taskId}/process.json`, signal);
	await withFileLock(join(cwd, ".aicraft"), async () => {
		const snapshot = await readTaskSnapshot(fs, cwd, signal);
		if (snapshot.kind !== "task" || snapshot.tasks[0]?.id !== taskId) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Only the open, unambiguous task can be changed"), ownMessage({ key: "reasonOnlyTheOpenUnambiguousTaskCanBeChanged" })));
		const path = `.aicraft/tasks/${taskId}/process.json`;
		const target = await targetFor(fs, cwd, path, signal);
		const info = await fs.lstat(path, { cwd }, signal);
		if (info && info.type !== "file") throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Task process must be a regular file"), ownMessage({ key: "reasonTaskProcessMustBeARegularFile" })));
		const conflict = () => diagnosticRejection(withUiMessage(new OperationRefusal("version-conflict", "Task process changed while loading; refresh before saving"), ownMessage({ key: "reasonTaskProcessChangedWhileLoadingRefreshBeforeSaving" })));
		const state = await readTaskState(fs, cwd, taskId, signal, (source, version) => {
			if (source === path && version !== info?.version) throw conflict();
		});
		if (await hasActiveRun(await readRuns(fs, cwd, taskId, signal), isActive)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Wait for the task executor before changing its model"), ownMessage({ key: "reasonWaitForTheTaskExecutorBeforeChangingItsModel" })));
		const index = state.process.steps.findIndex((step) => step.id === stepId);
		if (index < 0) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Step is missing from the task process"), ownMessage({ key: "reasonStepIsMissingFromTheTaskProcess" })));
		const step = state.process.steps[index];
		await change(step);
		if ((await targetFor(fs, cwd, path, signal)).targetKey !== target.targetKey) throw conflict();
		const content = JSON.stringify(state.process, null, 2) + "\n";
		await diagnosticPublication(() => writeConfirmed(fs, target, content, info ? {
			kind: "replaceIfVersion",
			version: info.version
		} : { kind: "createIfAbsent" }, signal, {
			mode: "workspace-write",
			workspaceRoot: cwd
		}, { readSignal: signal }), target, "writeText");
	}, { waitMs });
}
//#endregion
//#region .build/host/task-management/commands.js
/**
* FILE: plugin/src/task-management/commands.ts
* DESCRIPTION: Apply explicit task creation and lifecycle commands
*/
/** Both preflight and final checks treat every existing entry as occupied.
*/
async function assertFreeTaskId(fs, cwd, id, signal, staged = false, owner) {
	const path = `.aicraft/tasks/${id}`;
	let entry;
	try {
		const collection = await taskCollection(fs, cwd, signal, owner);
		if (!collection && !staged) return;
		if (collection && collection.info.type !== "directory") throw withUiMessage(new OperationRefusal("state-conflict", ".aicraft/tasks must be a directory"), ownMessage({ key: "taskDirectoryRequired" }));
		if (!collection) throw withUiMessage(/* @__PURE__ */ new Error("Cannot resolve task directory"), ownMessage({ key: "taskReadSourceUnavailable" }));
		entry = await fs.lstat(path, { cwd }, signal);
		if (!entry) await confirmAbsent(fs, cwd, path, collection.target, signal, owner);
	} catch (error) {
		throw creationFailureReason(error, path);
	}
	if (entry) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", `Task directory "${id}" already exists. Choose another Task ID.`), ownMessage({
		key: "reasonTaskDirectoryValue0AlreadyExistsChooseAnotherTaskID",
		params: { value0: id }
	})));
}
/**
* START_METHOD_createTask
* Create one task after rechecking project restrictions under a writer lock.
* @param fs - DSH filesystem.
* @param subprocess - Git command provider.
* @param cwd - Canonical local project directory.
* @param request - Developer requirements and selected process.
* @param config - Operation limits.
* @param signal - Caller cancellation.
* @returns Confirmation of the published task, without a second read.
*/
async function createTask(fs, subprocess, cwd, request, config, signal, readProject, preparation) {
	return diagnosticOperation({
		path: "src/task-management/commands.ts",
		method: "createTask"
	}, { projectPath: cwd }, async () => {
		let operationError;
		let publicationStarted = false;
		let confirmation;
		try {
			let input;
			try {
				input = validate(requestSchema, request, { taskIdentifier: "taskId" });
			} catch (error) {
				if (!(error instanceof z.ZodError)) throw error;
				throw new OperationRefusal("invalid-input", error.message, { cause: error });
			}
			return await withFileLock(join(cwd, ".aicraft"), async () => {
				try {
					signal.throwIfAborted();
					const id = input.taskIdentifier;
					const path = `.aicraft/tasks/${id}`;
					const destination = await targetFor(fs, cwd, path, signal).catch((error) => {
						throw creationFailureReason(error, path);
					});
					await assertFreeTaskId(fs, cwd, id, signal);
					const before = await readProject(fs, subprocess, cwd, config, signal, "creation");
					if (!before.processes.some((item) => item.id === input.processId)) throw diagnosticRejection(withUiMessage(new OperationRefusal("not-found", `The selected process "${input.processId}" does not exist`), ownMessage({
						key: "reasonTheSelectedProcessDoesNotExist",
						details: [input.processId]
					})));
					const route = await readProcessForTask(fs, cwd, input.processId, signal);
					diagnosticAccepted({
						...input,
						taskId: id
					});
					const staging = `tasks/.creating-${randomUUID()}`;
					const stagingPath = join(cwd, ".aicraft", staging);
					const prepared = {
						taskIdentifier: id,
						title: input.title,
						initialState: {
							status: "open",
							stepStates: route.steps.map((step, index) => ({
								id: step.id,
								status: index === 0 ? "current" : "pending"
							}))
						}
					};
					try {
						await createText(fs, cwd, `${staging}/request.md`, `${input.requestText}\n`, signal);
						if (preparation) await createText(fs, cwd, `${staging}/runs.json`, initialHistory(preparation), signal);
						for (const step of route.steps) await createText(fs, cwd, `${staging}/${step.id}/.gitkeep`, "", signal);
						await createText(fs, cwd, `${staging}/process.json`, JSON.stringify(route, null, 2) + "\n", signal);
						await createText(fs, cwd, `${staging}/state.json`, serializeState({
							taskType: input.processId,
							taskIdentifier: id,
							taskTitle: input.title,
							status: "open",
							...before.branch ? { createdBranch: before.branch } : {},
							stepStates: prepared.initialState.stepStates
						}), signal);
						signal.throwIfAborted();
						await withSourceAccess(fs, cwd, signal, async (access) => {
							await assertFreeTaskId(fs, cwd, id, signal, true, access);
							if ((await targetFor(fs, cwd, path, signal)).targetKey !== destination.targetKey) throw withUiMessage(new OperationRefusal("dependency-unavailable", `Cannot resolve task directory ${path}`), ownMessage({
								key: "taskReadSourceUnavailable",
								details: [path]
							}));
							const publishedPath = fs.processPath(destination);
							await diagnosticPublication(async () => {
								publicationStarted = true;
								await rename(stagingPath, publishedPath);
								confirmation = prepared;
							}, publishedPath, "rename");
						});
					} catch (error) {
						try {
							await withSourceAccess(fs, cwd, void 0, () => diagnosticPublication(() => rm(stagingPath, {
								recursive: true,
								force: true
							}), stagingPath, "rm"));
						} catch (cleanupError) {
							diagnosticEvent("task.creation-cleanup-failed", { error: cleanupError instanceof Error ? {
								name: cleanupError.name,
								message: cleanupError.message,
								stack: cleanupError.stack
							} : { message: String(cleanupError) } });
							throw new AggregateError([error, cleanupError], error instanceof Error ? error.message : String(error), { cause: error });
						}
						throw error;
					}
					return prepared;
				} catch (error) {
					operationError = error;
					throw error;
				}
			}, { waitMs: config.lockWaitMs });
		} catch (error) {
			if (confirmation) {
				diagnosticEvent("task.creation-lock-release-failed", { error: error instanceof Error ? {
					name: error.name,
					message: error.message,
					stack: error.stack
				} : { message: String(error) } });
				return confirmation;
			}
			const failure = operationError && operationError !== error ? new AggregateError([operationError, error], operationError instanceof Error ? operationError.message : String(operationError), { cause: operationError }) : error;
			if (!publicationStarted) {
				signal.throwIfAborted();
				const reason = operationError ?? failure;
				const refusal = creationFailureReason(reason);
				if (failure !== reason) refusal.cause = failure;
				throw diagnosticRejection(new TaskCreationRefusal(request.taskIdentifier, refusal, reason instanceof OpenTaskConflict));
			}
			throw failure;
		}
	});
}
/**
* START_METHOD_updateTask
* Apply one explicit task command; preserve process and all stage materials.
* @param fs - DSH filesystem provider.
* @param subprocess - Git command provider.
* @param cwd - Canonical project directory.
* @param taskId - Exact open task identity from the caller's view.
* @param operation - Stage selection, completion, or separate task closure.
* @param stepId - Stage identity for goto/return/complete/skip; null for closure.
* @param config - Operation limits.
* @param signal - Caller cancellation.
* @param fromStepId - Source stage for an explicit return.
* @param isActive - Shared executor check including live native chat continuations.
* @returns Updated project state.
*/
async function updateTask(fs, subprocess, cwd, taskId, operation, stepId, config, signal, fromStepId, isActive, readProject, progress, callerActivity, expected) {
	return diagnosticOperation({
		path: "src/task-management/commands.ts",
		method: "updateTask"
	}, {
		projectPath: cwd,
		taskId,
		stepId
	}, async () => {
		validate(z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/), taskId);
		return withFileLock(join(cwd, ".aicraft"), async () => {
			signal.throwIfAborted();
			const before = await readProject(fs, subprocess, cwd, config, signal);
			if (operation === "reopen") {
				if (before.task.kind !== "empty") throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "Finish the open task before reopening another task; refresh if the project is invalid or ambiguous"), ownMessage({ key: "reasonFinishTheOpenTaskBeforeReopeningAnotherTaskRefreshIfTheProject" })));
				if (!before.task.allTasks.some((task) => task.id === taskId && task.status !== "open")) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "The closed task was not found"), ownMessage({ key: "reasonTheClosedTaskWasNotFound" })));
				if (await hasActiveRun(before.task.allTasks.flatMap((task) => task.runs ?? []), isActive)) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "Wait for the active executor to finish before reopening a task"), ownMessage({ key: "reasonWaitForTheActiveExecutorToFinishBeforeReopeningATask" })));
			} else if (before.task.kind !== "task" || before.task.tasks[0]?.id !== taskId) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "The current task changed or is ambiguous; refresh the project"), ownMessage({ key: "reasonTheCurrentTaskChangedOrIsAmbiguousRefreshTheProject" })));
			const path = `.aicraft/tasks/${taskId}/state.json`;
			const target = await targetFor(fs, cwd, path, signal);
			const info = await fs.stat(target, signal);
			if (!info || info.type !== "file") throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "The task state file is missing"), ownMessage({ key: "reasonTheTaskStateFileIsMissing" })));
			const state = {
				...await readTaskState(fs, cwd, taskId, signal, (source, version) => {
					if (source === path && version !== info.version) throw withUiMessage(new OperationRefusal("version-conflict", "The file changed while reading; reload it"), ownMessage({
						key: "reasonTheFileChangedWhileReadingReloadIt",
						details: [path]
					}));
				}),
				runs: await readRuns(fs, cwd, taskId, signal)
			};
			progress?.lastConfirmed?.({
				taskId,
				status: state.status,
				currentStep: state.stepStates.find((step) => step.status === "current")?.id ?? null
			});
			if (expected && actualCurrentStep(state) !== expected.expectedStep) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "The current stage changed from expectedStep; the original request was not applied"), ownMessage({ key: "reasonTheCurrentStageChangedFromExpectedStepTheOriginalRequestWasNot" })));
			if (operation !== "reopen" && state.status !== "open") throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "The task is already closed"), ownMessage({ key: "reasonTheTaskIsAlreadyClosed" })));
			if (await callerActivity?.()) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "Wait for the active executor to finish before changing the task"), ownMessage({ key: "reasonWaitForTheActiveExecutorToFinishBeforeChangingTheTask" })));
			if (await hasActiveRun(state.runs, isActive)) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "Wait for the active executor to finish before changing the task"), ownMessage({ key: "reasonWaitForTheActiveExecutorToFinishBeforeChangingTheTask" })));
			const current = currentStepOf(state);
			if (operation === "reopen") state.status = "open";
			else if (operation === "close") state.status = "completed";
			else {
				const targetIndex = state.process.steps.findIndex((step) => step.id === stepId);
				if (targetIndex < 0 || stepId === null) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "The requested step is not in the saved process"), ownMessage({ key: "reasonTheRequestedStepIsNotInTheSavedProcess" })));
				const selected = state.stepStates.find((step) => step.id === stepId);
				if (selected.status === "cancelled" && ["goto", "return"].includes(operation)) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "Cancelled steps cannot be selected"), ownMessage({ key: "reasonCancelledStepsCannotBeSelected" })));
				if (operation === "return") {
					if (fromStepId !== current || state.stepStates.find((step) => step.id === fromStepId)?.status !== "current") throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "Only the current running step can return to an earlier step"), ownMessage({ key: "reasonOnlyTheCurrentRunningStepCanReturnToAnEarlierStep" })));
					if (targetIndex >= state.process.steps.findIndex((step) => step.id === fromStepId)) throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "Return requires an earlier step that is not cancelled"), ownMessage({ key: "reasonReturnRequiresAnEarlierStepThatIsNotCancelled" })));
				}
				if (operation === "goto") {
					for (const step of state.stepStates) if (step.status === "current") step.status = "pending";
					selected.status = "current";
				} else if (operation === "complete" || operation === "skip") {
					if (current !== stepId || state.stepStates.find((step) => step.id === stepId)?.status !== "current") throw diagnosticRejection(withUiMessage(new OperationRefusal("state-conflict", "Only the current running step can be completed or skipped"), ownMessage({ key: "reasonOnlyTheCurrentRunningStepCanBeCompletedOrSkipped" })));
					state.stepStates.find((step) => step.id === stepId).status = operation === "complete" ? "done" : "skipped";
					const next = state.process.steps.slice(targetIndex + 1).find((step) => state.stepStates.find((item) => item.id === step.id)?.status === "pending");
					if (next) state.stepStates.find((step) => step.id === next.id).status = "current";
				} else if (operation === "return") {
					for (const [index, step] of state.process.steps.entries()) {
						const previous = state.stepStates.find((item) => item.id === step.id);
						if (previous.status === "cancelled" || previous.status === "skipped") continue;
						if (index > targetIndex || previous.status === "current") previous.status = "pending";
					}
					state.stepStates.find((step) => step.id === stepId).status = "current";
				}
			}
			if (operation !== "reopen") {
				const { target: processTarget, info: saved } = await savedProcessFile(fs, cwd, taskId, signal);
				if (!saved) {
					const processText = JSON.stringify(state.process, null, 2) + "\n";
					progress?.submitting();
					await diagnosticPublication(() => writeConfirmed(fs, processTarget, processText, { kind: "createIfAbsent" }, signal, {
						mode: "workspace-write",
						workspaceRoot: cwd
					}, { readSignal: signal }), processTarget, "writeText");
				}
			}
			progress?.submitting();
			const text = serializeState(state);
			await diagnosticPublication(() => writeConfirmed(fs, target, text, {
				kind: "replaceIfVersion",
				version: info.version
			}, signal, {
				mode: "workspace-write",
				workspaceRoot: cwd
			}, { readSignal: signal }), target, "writeText");
			progress?.confirmed({
				taskId,
				operation,
				status: state.status,
				stepStates: state.stepStates.map((step) => ({ ...step }))
			});
			return readProject(fs, subprocess, cwd, config, signal);
		}, { waitMs: config.lockWaitMs });
	});
}
async function createText(fs, cwd, path, content, signal) {
	await writeProjectText(fs, await targetFor(fs, cwd, `.aicraft/${path}`, signal), content, { kind: "createIfAbsent" }, signal, {
		mode: "workspace-write",
		workspaceRoot: cwd
	});
}
//#endregion
//#region .build/host/work-materials/cleanup.js
/**
* FILE: plugin/src/work-materials/cleanup.ts
* DESCRIPTION: Delete confirmed step outputs while preserving prompt and task records
*/
/**
* START_METHOD_deleteStepMaterials
* Clear only the selected step's files, keeping task state and executor history.
*/
async function deleteStepMaterials(fs, waitMs, isActive, cwd, taskId, stepId, signal) {
	return diagnosticOperation({
		path: "src/work-materials/cleanup.ts",
		method: "deleteStepMaterials"
	}, {
		projectPath: cwd,
		taskId,
		stepId
	}, async () => {
		if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId) || !/^[a-z][a-z0-9-]*$/.test(stepId)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Invalid task or step ID"), ownMessage({ key: "reasonInvalidTaskOrStepID" })));
		await targetFor(fs, cwd, `.aicraft/tasks/${taskId}/${stepId}`, signal);
		await withFileLock(join(cwd, ".aicraft"), async () => {
			signal.throwIfAborted();
			const snapshot = await readTaskSnapshot(fs, cwd, signal);
			if (snapshot.kind !== "task" || snapshot.tasks[0]?.id !== taskId) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Only the open, unambiguous task can be changed"), ownMessage({ key: "reasonOnlyTheOpenUnambiguousTaskCanBeChanged" })));
			const state = {
				...await readTaskState(fs, cwd, taskId, signal),
				runs: await readRuns(fs, cwd, taskId, signal)
			};
			if (!state.process.steps.some((step) => step.id === stepId)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Step is missing from the task process"), ownMessage({ key: "reasonStepIsMissingFromTheTaskProcess" })));
			if (await hasActiveRun(state.runs, isActive)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Stop the task executor before deleting step artifacts"), ownMessage({ key: "reasonStopTheTaskExecutorBeforeDeletingStepArtifacts" })));
			await withSourceAccess(fs, cwd, signal, async () => {
				const path = `.aicraft/tasks/${taskId}/${stepId}`;
				const target = await targetFor(fs, cwd, path, signal);
				const info = await fs.lstat(path, { cwd }, signal);
				if (!info) return;
				if (info.type !== "directory") throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Step artifacts must be a regular directory"), ownMessage({ key: "reasonStepArtifactsMustBeARegularDirectory" })));
				const hostPath = fileURLToPath(fs.fileUrl(target));
				if (fs.processPathFromHostPath(hostPath) !== fs.processPath(target)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("This filesystem does not support local artifact deletion"), ownMessage({ key: "reasonThisFilesystemDoesNotSupportLocalArtifactDeletion" })));
				for (const name of await readdir(hostPath)) {
					if (name === ".gitkeep" || name === "input-prompt.md") continue;
					signal.throwIfAborted();
					await diagnosticPublication(() => rm(join(hostPath, name), { recursive: true }), join(hostPath, name), "rm");
				}
			});
		}, { waitMs });
	});
}
//#endregion
//#region .build/host/dsh-integration/git.js
/**
* FILE: plugin/src/dsh-integration/git.ts
* DESCRIPTION: Read optional Git branch and worktree metadata
*/
/**
* Read complete optional Git metadata without inventing a branch on truncated output.
*/
async function git(subprocess, cwd, args, config, signal) {
	const executable = await subprocess.resolveExecutable("git");
	const runSignal = AbortSignal.any([signal, AbortSignal.timeout(config.gitTimeoutMs)]);
	const handle = subprocess.spawn({
		argv: [executable, ...args],
		cwd,
		signal: runSignal,
		graceMs: config.gitGraceMs,
		stdio: {
			stdin: "ignore",
			stdout: { maxBytes: 32768 },
			stderr: { maxBytes: 32768 }
		}
	});
	const outcome = await handle.done;
	runSignal.throwIfAborted();
	if (outcome.exitCode !== 0) return null;
	const output = handle.collected.stdout?.readFrom(0);
	if (!output || output.lossy) throw withUiMessage(/* @__PURE__ */ new Error("Could not read complete Git output"), ownMessage({ key: "reasonCouldNotReadCompleteGitOutput" }));
	return output.text.trim();
}
/**
* START_METHOD_gitDirectory
* Per-worktree metadata directory; HEAD lives here even when .git is a file.
*/
async function gitDirectory(subprocess, cwd, config, signal) {
	try {
		return await git(subprocess, cwd, ["rev-parse", "--absolute-git-dir"], config, signal);
	} catch {
		signal.throwIfAborted();
		return null;
	}
}
/**
* START_METHOD_currentBranch
* Read the branch as a reminder; missing Git never blocks project operations.
*/
async function currentBranch(subprocess, cwd, config, signal) {
	try {
		return await git(subprocess, cwd, [
			"symbolic-ref",
			"--quiet",
			"--short",
			"HEAD"
		], config, signal);
	} catch {
		signal.throwIfAborted();
		return null;
	}
}
//#endregion
//#region .build/host/dsh-integration/project-view.js
/**
* FILE: plugin/src/dsh-integration/project-view.ts
* DESCRIPTION: Compose project readiness, task data, history and material counts
*/
/**
* START_METHOD_readProject
* Read preparation, current branch, process choices and the current task.
* @param fs - DSH filesystem.
* @param subprocess - DSH process provider for read-only Git commands.
* @param cwd - Canonical local project directory.
* @param config - Operation limits.
* @param signal - Caller cancellation.
* @returns Project readiness and task state.
*/
async function readProject(fs, subprocess, cwd, config, signal, purpose) {
	return diagnosticOperation({
		path: "src/dsh-integration/project-view.ts",
		method: "readProject"
	}, { projectPath: cwd }, async () => {
		const { task, restriction, collectionMissing } = await projectTasks(fs, cwd, signal);
		const branch = await currentBranch(subprocess, cwd, config, signal);
		let readiness;
		try {
			const result = await readProjectReadiness(fs, cwd, signal, restriction);
			if (collectionMissing) await verifyMissingCollection(fs, cwd, signal);
			if (purpose === "creation" && result.refusal) throw diagnosticRejection(result.refusal);
			readiness = result.readiness;
		} catch (error) {
			signal.throwIfAborted();
			if (purpose !== "creation" || !(restriction instanceof OpenTaskConflict) || error === restriction) throw error;
			throw diagnosticRejection(new OpenTaskConflict(creationFailureReason(error)));
		}
		const result = {
			...readiness,
			branch,
			executionIssue: null,
			task
		};
		if (task.kind === "task") {
			const current = task.tasks[0];
			const step = current.steps.find((item) => item.id === current.currentStep);
			if (step) try {
				await readExecutionInputs(fs, cwd, current.id, step.role, signal);
			} catch (error) {
				signal.throwIfAborted();
				result.executionIssue = error instanceof Error ? error.message : String(error);
				result.executionIssueMessage = messageOf(error) ?? externalMessage("executionInputsUnavailable", error);
			}
		}
		return result;
	});
}
/**
* Add history and material counts, projecting owner-reported issues to the panel's text format.
*/
async function readTaskView(fs, cwd, signal) {
	return (await projectTasks(fs, cwd, signal)).task;
}
/** Retain typed history failures through the creation decision, projecting only panel fields for Remote.
*/
async function projectTasks(fs, cwd, signal) {
	const snapshot = await readTaskSnapshot(fs, cwd, signal, false);
	const allTasks = [];
	const issues = [...snapshot.issues];
	for (const task of snapshot.allTasks) {
		const path = `.aicraft/tasks/${task.id}/runs.json`;
		let history = {
			runs: null,
			preparation: null
		};
		try {
			const { runs, preparation, preparationIssue } = await readHistory(fs, cwd, task.id, signal);
			history = {
				runs,
				preparation,
				...preparationIssue ? { preparationIssue: preparationIssue.uiMessage } : {}
			};
		} catch (error) {
			signal.throwIfAborted();
			const issue = taskReadIssue(error, `${path}: `);
			const descriptor = messageOf(error);
			const heading = ownMessage({
				key: "runHistoryReadFailed",
				params: { path }
			});
			issue.uiMessage = descriptor ? {
				...heading,
				related: messageParts(descriptor)
			} : {
				...heading,
				details: [error instanceof Error ? error.message : String(error)]
			};
			issues.push(issue);
		}
		const steps = await Promise.all(task.steps.map(async (step) => ({
			...step,
			...await artifactSummary(fs, cwd, `.aicraft/tasks/${task.id}/${step.id}`, signal)
		})));
		allTasks.push({
			...task,
			...history,
			steps
		});
	}
	const tasks = allTasks.filter((task) => task.status === "open");
	return {
		task: {
			kind: issues.length ? "invalid" : snapshot.kind,
			ambiguous: snapshot.openTasks.length > 1,
			tasks: issues.length ? [] : tasks,
			allTasks,
			issues: issues.map((issue) => issue.message),
			issueMessages: issues.map((issue) => issue.uiMessage)
		},
		collectionMissing: snapshot.collectionMissing,
		restriction: creationRestriction({
			openTasks: snapshot.openTasks,
			issues
		})
	};
}
//#endregion
//#region .build/host/dsh-integration/assistant-profile.js
/** Only a readable profile can establish which settings are missing.
*/
function assistantValues(source) {
	if (!source || typeof source !== "object") return;
	const { assistantModel: route, assistantInstruction } = source;
	if (typeof assistantInstruction !== "string" || !route || typeof route !== "object") return;
	const { kind, provider, model, reasoningEffort } = route;
	const missing = [];
	let assistantModel;
	if (kind === "unset") {
		assistantModel = { kind };
		missing.push("assistantModel");
	} else {
		if (kind !== "selected" || typeof provider !== "string" || !provider.trim() || typeof model !== "string" || !model.trim() || reasoningEffort !== null && (typeof reasoningEffort !== "string" || !reasoningEffort.trim())) return;
		assistantModel = {
			kind,
			provider,
			model,
			reasoningEffort
		};
	}
	if (!assistantInstruction.trim()) missing.push("assistantInstruction");
	return Object.freeze({
		assistantModel: Object.freeze(assistantModel),
		assistantInstruction,
		missing: Object.freeze(missing)
	});
}
//#endregion
//#region .build/host/dsh-integration/task-assistants.js
/** Hold authority only for the lifetime of the actual DSH agent.
*/
var TaskAssistants = class {
	live = /* @__PURE__ */ new Map();
	subscribers = /* @__PURE__ */ new Set();
	/** Bind by instance, session and project even across Cordis tracing boundaries.
	*/
	caller(ctx, context, agent) {
		const assistant = context.callerSessionId && this.live.get(context.callerSessionId);
		if (!assistant) return;
		if (!agent || nativeIdentity(agent) !== nativeIdentity(assistant.agent) || nativeIdentity(ctx.agents.get(agent.session.id)) !== nativeIdentity(agent) || agent.session.id !== context.callerSessionId || assistant.workspaceId !== context.workspaceId || agent.session.header.cwd !== context.projectRoot || resolveProject(ctx, context.workspaceId, context.projectRoot) !== context.projectRoot) throw new OperationRefusal("access-denied", "The original task assistant or its project is no longer available");
		return assistant;
	}
	/** Create and attach one named chat, with the instruction confined to its unpublished scope.
	*/
	async open(ctx, config, workspaceId, mainDirectory, clientId, title, signal, profileOwner, resolveModel, own) {
		const callId = randomUUID();
		const sessionId = brandString("session-" + randomUUID());
		let submitted = false, initializationFailed = false, attached = false;
		let instance;
		let off;
		try {
			if (![
				workspaceId,
				clientId,
				title
			].every((value) => typeof value === "string" && value.trim())) throw new OperationRefusal("invalid-input", "Workspace, client ID and assistant title are required");
			const cwd = resolveProject(ctx, workspaceId, mainDirectory);
			const settings = () => assistantValues({
				assistantModel: config.assistantModel.get(),
				assistantInstruction: config.assistantInstruction.get()
			});
			const initial = settings();
			if (!initial || initial.assistantModel.kind !== "selected" || initial.missing.length) throw withUiMessage(new OperationRefusal("dependency-unavailable", "Task assistant settings are unavailable or incomplete"), ownMessage({ key: "assistantReadFailed" }));
			const route = initial.assistantModel;
			const services = () => [
				ctx.agents,
				ctx.agentPresets,
				ctx.llm,
				ctx.workspaceRegistry,
				ctx.get("profileContext"),
				ctx.get("agentLoop"),
				ctx.get("sessionPersistence"),
				ctx.get("sessionTitle")
			].map(nativeIdentity);
			const owners = services();
			const profile = profileOwner();
			if (!profile) throw unavailableEdtPresetProfile();
			if (owners.some((owner) => !owner)) throw withUiMessage(new OperationRefusal("dependency-unavailable", "Required DSH services are unavailable"), ownMessage({ key: "assistantServices" }));
			if ((await ctx.fs.lstat(".", { cwd }, signal))?.type !== "directory") throw withUiMessage(new OperationRefusal("dependency-unavailable", "The project directory is unavailable"), ownMessage({ key: "reasonTheFilesystemProviderCannotReadThisProject" }));
			const enabled = await profile.launchPermission();
			if (enabled == null) throw unavailableEdtPresetPermission();
			const preset = enabled ? "aicraft-edt-mcp" : "standard";
			const { broken } = await ctx.agentPresets.resolve(preset);
			if (broken !== void 0) throw withUiMessage(new OperationRefusal("dependency-unavailable", "Assistant preset unavailable: " + broken), ownMessage({
				key: "assistantPreset",
				details: [preset, String(broken)]
			}));
			const model = await resolveModel(route);
			const selected = {
				provider: model.provider,
				model: model.model,
				...model.reasoningEffort === null ? {} : { reasoningEffort: ReasoningEffortId(model.reasoningEffort) }
			};
			const workspace = () => {
				if (resolveProject(ctx, workspaceId, mainDirectory) !== cwd) throw withUiMessage(new OperationRefusal("state-conflict", "The project directory changed"), ownMessage({ key: "assistantWrongProject" }));
				return ctx.workspaceRegistry.get(brandString(workspaceId));
			};
			off = ctx.on("agent/created", async ({ agent, signal: creation }) => {
				if (agent.session.id !== sessionId) return;
				try {
					if (nativeIdentity(agent) !== nativeIdentity(instance)) throw withUiMessage(/* @__PURE__ */ new Error("The task assistant identity changed"), ownMessage({ key: "assistantUnverified" }));
					await attachSession(workspace(), sessionId, creation);
					attached = true;
				} catch (error) {
					initializationFailed = true;
					throw error;
				}
			});
			const { pending } = await profile.fenceLaunch(signal, enabled, async (verify) => {
				await verify();
				signal.throwIfAborted();
				if (profile !== profileOwner()) throw unavailableEdtPresetProfile();
				if (services().some((service, i) => service !== owners[i])) throw withUiMessage(new OperationRefusal("dependency-unavailable", "Required DSH services changed"), ownMessage({ key: "assistantServices" }));
				workspace();
				const current = settings();
				if (!current || current.assistantModel.kind !== "selected" || !sameModel(route, current.assistantModel) || current.assistantInstruction !== initial.assistantInstruction) throw withUiMessage(new OperationRefusal("version-conflict", "The task assistant settings changed before creation"), ownMessage({ key: "assistantConflict" }));
				diagnosticAccepted({
					workspaceId,
					sessionId
				});
				submitted = true;
				const pending = own(sessionId, signal, (signal) => ctx.agents.create({
					sessionId,
					meta: {
						cwd,
						agentPreset: preset
					},
					agentOptions: selected,
					signal,
					setup: async (agentCtx, agent) => {
						instance = agent;
						try {
							const pinned = ctx.sessionTitle.rename(agent.session, title);
							if (pinned.title !== title || pinned.source.kind !== "user") throw withUiMessage(/* @__PURE__ */ new Error("Assistant title was not pinned"), ownMessage({ key: "assistantUnverified" }));
							await ctx.agentPresets.mount(agentCtx, preset);
							installModelSelection(agentCtx);
							agent.session.append("model/selection", selected);
							agentCtx.systemPrompt.section({
								name: "aicraft-task-assistant",
								interpolate: false,
								order: agentCtx.systemPrompt.getSectionOrder("MCP_SERVERS"),
								text: "<task-creation-assistant>\n" + initial.assistantInstruction + "\n</task-creation-assistant>"
							});
							agentCtx.effect(() => () => {
								this.live.delete(sessionId);
							}, "aicraft: task assistant authority");
						} catch (error) {
							initializationFailed = true;
							throw error;
						}
					}
				}));
				pending.catch(() => void 0);
				return { pending };
			});
			const agent = (await pending).agent;
			if (!attached || agent.session.id !== sessionId || agent.session.header.cwd !== cwd || nativeIdentity(instance) !== nativeIdentity(agent) || nativeIdentity(ctx.agents.get(sessionId)) !== nativeIdentity(agent) || !workspace().sessionIds.includes(sessionId)) throw withUiMessage(/* @__PURE__ */ new Error("Could not confirm the published assistant and its project"), ownMessage({ key: "assistantUnverified" }));
			this.live.set(sessionId, {
				agent,
				workspaceId,
				clientId,
				creating: false,
				preparation: {
					sessionId,
					startedAt: new Date(agent.session.header.createdAt).toISOString(),
					model
				}
			});
			diagnosticEvent("assistant.opened", {
				workspaceId,
				sessionId
			});
			return {
				operationStatus: "confirmed",
				value: {
					workspaceId,
					assistantSessionId: sessionId
				}
			};
		} catch (error) {
			const problem = operationProblem({ callId }, error);
			if (submitted && !initializationFailed && (attached || !ctx.agents || ctx.agents.get(sessionId))) return {
				operationStatus: "unknown",
				problem: {
					...problem,
					code: "outcome-unknown"
				}
			};
			return {
				operationStatus: "rejected",
				problem: {
					...problem,
					code: error instanceof OperationRefusal ? error.code : "dependency-unavailable"
				}
			};
		} finally {
			off?.();
		}
	}
	/** Retain only the confirmed task address for replay.*/
	created(assistant, taskId) {
		const event = {
			kind: "created",
			workspaceId: assistant.workspaceId,
			assistantSessionId: assistant.preparation.sessionId,
			taskId
		};
		assistant.created = event;
		for (const subscriber of this.subscribers) subscriber(assistant.clientId, event);
	}
	/** Notify the originating client of a fresh accepted launch only.*/
	launched(assistant, run) {
		const event = {
			...assistant.created,
			kind: "launched",
			runId: run.id,
			sessionId: run.sessionId
		};
		for (const subscriber of this.subscribers) subscriber(assistant.clientId, event);
	}
	/** Subscribe before the initial snapshot and release the pending wait on cancellation.
	*/
	async *follow(clientId, signal) {
		if (!clientId.trim()) throw new OperationRefusal("invalid-input", "A client ID is required");
		if (signal.aborted) return;
		const queue = [];
		let wake;
		const receive = (client, event) => {
			if (client !== clientId) return;
			queue.push(event);
			wake?.();
		};
		const stop = () => {
			this.subscribers.delete(receive);
			wake?.();
		};
		this.subscribers.add(receive);
		signal.addEventListener("abort", stop, { once: true });
		try {
			yield {
				kind: "ready",
				created: [...this.live.values()].flatMap((item) => item.clientId === clientId && item.created ? [item.created] : [])
			};
			while (!signal.aborted) if (queue.length) yield queue.shift();
			else await new Promise((resolve) => {
				wake = resolve;
			});
		} finally {
			signal.removeEventListener("abort", stop);
			stop();
		}
	}
};
//#endregion
//#region .build/host/dsh-integration/project-watch.js
/**
* FILE: plugin/src/dsh-integration/project-watch.ts
* DESCRIPTION: Watch project files and native executor activity with owned cleanup
*/
/** One bounded invalidation queue and directory-watch tree per visible project. */
var ProjectWatch = class {
	ctx;
	config;
	owners = /* @__PURE__ */ new Map();
	constructor(ctx, config) {
		this.ctx = ctx;
		this.config = config;
		ctx.effect(() => async () => {
			const owners = [...this.owners];
			for (const [owner] of owners) owner.abort();
			await Promise.all(owners.map(([, close]) => close()));
		}, "aicraft: project watches");
	}
	/**
	* START_METHOD_ProjectWatch.follow
	* follow operation.
	*/
	async *follow(cwd, taskId, caller) {
		yield* diagnosticStream({
			path: "src/dsh-integration/project-watch.ts",
			method: "ProjectWatch.follow"
		}, {
			projectPath: cwd,
			taskId
		}, async function* () {
			if (taskId !== null && !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("Invalid task identifier"), ownMessage({ key: "reasonInvalidTaskIdentifier" })));
			const owner = new AbortController(), signal = AbortSignal.any([caller, owner.signal]);
			const watches = /* @__PURE__ */ new Map();
			const previousEntries = /* @__PURE__ */ new Map();
			const dirty = /* @__PURE__ */ new Set(), paths = /* @__PURE__ */ new Set(), sessions = /* @__PURE__ */ new Map();
			const completed = /* @__PURE__ */ new Map();
			const nativeActivity = /* @__PURE__ */ new Map();
			let initializing = true;
			let knownSessions = /* @__PURE__ */ new Set(), failure, wake;
			let timer, gitRoot = null;
			let cleanup;
			const finish = () => cleanup ??= (async () => {
				clearTimeout(timer);
				wake?.();
				await Promise.all([...watches.values()].map((watch) => watch.close()));
				watches.clear();
			})();
			this.owners.set(owner, finish);
			const cancel = () => {
				finish().catch((error) => {
					failure = error;
				});
			};
			signal.addEventListener("abort", cancel, { once: true });
			const notify = () => {
				if (timer === void 0) timer = setTimeout(() => {
					timer = void 0;
					wake?.();
					wake = void 0;
				}, 200);
			};
			const changed = (directory, error) => {
				if (signal.aborted) return;
				if (error) failure = error;
				dirty.add(directory);
				notify();
			};
			const relevant = (path) => path === ".aicraft" || path.startsWith(".aicraft/") || path === ".git" || path === "$git/HEAD" || path === "$git/commondir";
			const descend = (path) => path === ".aicraft" || path === ".aicraft/config" || path.startsWith(".aicraft/config/") || path === ".aicraft/tasks" || /^\.aicraft\/tasks\/[^/]+$/.test(path) || taskId !== null && path.startsWith(`.aicraft/tasks/${taskId}/`) || path === ".aicraft/knowledge-base";
			const drop = async (path, remember = false) => {
				if (!remember) {
					for (const name of previousEntries.keys()) if (name === path || name.startsWith(path + "/")) previousEntries.delete(name);
				}
				for (const [name, watch] of [...watches]) if (name === path || name.startsWith(path + "/")) {
					if (remember) previousEntries.set(name, watch.entries);
					else previousEntries.delete(name);
					watches.delete(name);
					await watch.close();
				}
			};
			const sync = async (directory, initial = false, depth = 0) => {
				signal.throwIfAborted();
				if (depth > 24) return;
				const path = directory === "$git" ? gitRoot : directory || ".";
				if ((await this.ctx.fs.lstat(path, { cwd }, signal))?.type !== "directory") {
					await drop(directory);
					return;
				}
				const target = await this.ctx.fs.resolve(path, {
					cwd,
					signal
				});
				if (directory !== "$git") {
					const root = await this.ctx.fs.resolve(cwd, { signal });
					if (!this.ctx.fs.contains(root, target)) throw diagnosticRejection(withUiMessage(/* @__PURE__ */ new Error("AICraft watch directory is outside the project"), ownMessage({ key: "reasonAICraftWatchDirectoryIsOutsideTheProject" })));
				}
				let watch = watches.get(directory);
				if (!watch) {
					const close = await this.ctx.fs.watch(target, (error) => changed(directory, error), signal);
					if (signal.aborted) {
						await close();
						return;
					}
					watch = {
						close,
						entries: previousEntries.get(directory) ?? /* @__PURE__ */ new Map()
					};
					previousEntries.delete(directory);
					watches.set(directory, watch);
				}
				const entries = /* @__PURE__ */ new Map(), children = [];
				for (const entry of await this.ctx.fs.listDir(target, signal)) {
					if (directory === ".aicraft/knowledge-base") {
						const child = `${directory}/${entry.name}`;
						const metadata = await this.ctx.fs.lstat(child, { cwd }, signal);
						if (isKnowledgeFile(entry.name, metadata?.type)) entries.set(child, String(metadata.version));
						continue;
					}
					if (entry.name.startsWith(".creating-") || entry.name.endsWith(".lock") || entry.name === ".gitkeep") continue;
					const child = directory ? `${directory}/${entry.name}` : entry.name;
					if (!relevant(child) || directory === "$git" && !["HEAD", "commondir"].includes(entry.name)) continue;
					const metadata = await this.ctx.fs.lstat(directory === "$git" ? `${gitRoot}/${entry.name}` : child, { cwd }, signal);
					if (!metadata || metadata.type === "symlink" || metadata.type === "other") continue;
					entries.set(child, metadata.type === "directory" ? `directory:${metadata.version}` : String(metadata.version));
					if (metadata.type === "directory" && descend(child)) children.push(child);
				}
				if (!initial) {
					for (const name of /* @__PURE__ */ new Set([...watch.entries.keys(), ...entries.keys()])) if (watch.entries.get(name) !== entries.get(name)) {
						const wasDirectory = watch.entries.get(name)?.startsWith("directory:");
						const isDirectory = entries.get(name)?.startsWith("directory:");
						if (wasDirectory && isDirectory) {
							await drop(name, true);
							if (name === ".aicraft/knowledge-base") paths.add(name);
						} else {
							paths.add(name);
							if (wasDirectory) await drop(name);
						}
					}
				}
				watch.entries = entries;
				for (const child of children) if (!watches.has(child)) await sync(child, initial, depth + 1);
			};
			/**
			* Resolve activity from validated task state and history, independently of the route and title.
			*/
			const activities = async () => {
				initializing = true;
				let runs = [];
				try {
					if (taskId !== null) {
						if (await this.ctx.fs.lstat(`.aicraft/tasks/${taskId}/state.json`, { cwd }, signal)) {
							await readSavedTaskState(this.ctx.fs, cwd, taskId, signal);
							const history = await readHistory(this.ctx.fs, cwd, taskId, signal);
							runs = history.preparation ? [...history.runs, history.preparation] : history.runs;
						}
					}
				} catch {
					signal.throwIfAborted();
				} finally {
					initializing = false;
				}
				knownSessions = new Set(runs.map((run) => run.sessionId));
				return runs.map((run) => {
					const agent = this.ctx.agents.get(brandString(run.sessionId));
					return nativeActivity.get(run.sessionId) ?? {
						id: run.sessionId,
						running: agent ? agent.status !== "idle" : run.status === "starting" || run.status === "running",
						revision: String(agent?.session.seq ?? run.finishedAt ?? run.startedAt)
					};
				});
			};
			const off = this.ctx.on("session/event", (session, event) => {
				if (taskId === null || !knownSessions.has(session.id) && !nativeActivity.has(session.id) && !(initializing && session.header.cwd === cwd) || !["turn/start", "turn/end"].includes(event.type)) return;
				const activity = {
					id: session.id,
					running: event.type === "turn/start",
					revision: String(event.seq + 1)
				};
				if (!activity.running) completed.set(session.id, activity);
				nativeActivity.set(session.id, activity);
				sessions.set(session.id, activity);
				notify();
			});
			signal.addEventListener("abort", off, { once: true });
			try {
				await sync("", true);
				gitRoot = await gitDirectory(this.ctx.subprocess, cwd, this.config, signal);
				if (gitRoot) await sync("$git", true);
				yield {
					kind: "ready",
					paths: [],
					counts: [],
					sessions: await activities()
				};
				while (!signal.aborted) {
					if (timer !== void 0 || !dirty.size && !sessions.size && !failure) await new Promise((resolve) => {
						wake = resolve;
						if (signal.aborted) resolve();
					});
					signal.throwIfAborted();
					if (failure) throw failure;
					const directories = [...dirty].sort((a, b) => a.length - b.length);
					dirty.clear();
					for (const directory of directories) if (watches.has(directory)) await sync(directory);
					if ([...paths].some((path) => path === ".git" || path.startsWith(".git/"))) {
						await drop("$git");
						gitRoot = await gitDirectory(this.ctx.subprocess, cwd, this.config, signal);
						if (gitRoot) await sync("$git", true);
						paths.add("$git/HEAD");
					}
					const changedPaths = [...paths];
					paths.clear();
					const taskPath = `.aicraft/tasks/${taskId}`;
					if (taskId !== null && changedPaths.some((path) => path === taskPath || path === `${taskPath}/runs.json` || path === `${taskPath}/state.json` || path === `${taskPath}/process.json` || path === ".aicraft/config" || path === ".aicraft/config/processes" || /^\.aicraft\/config\/processes\/[^/]+\.jsonc$/.test(path))) {
						for (const activity of await activities()) if (!sessions.has(activity.id)) sessions.set(activity.id, activity);
					}
					const counts = [];
					const stepIds = new Set(changedPaths.map((path) => path.match(/^\.aicraft\/tasks\/([^/]+)\/([^/]+)(?:\/|$)/)).filter((match) => match && match[1] === taskId && !match[2].includes(".")).map((match) => match[2]));
					for (const stepId of stepIds) {
						const summary = await artifactSummary(this.ctx.fs, cwd, `.aicraft/tasks/${taskId}/${stepId}`, signal);
						counts.push({
							taskId,
							stepId,
							count: summary.artifactCount,
							issue: summary.artifactIssue,
							...summary.artifactIssueMessage ? { issueMessage: summary.artifactIssueMessage } : {}
						});
					}
					const activity = [...sessions.values()].filter((item) => knownSessions.has(item.id)).flatMap((item) => {
						const end = completed.get(item.id);
						return end && item.running ? [end, item] : [item];
					});
					sessions.clear();
					completed.clear();
					if (changedPaths.length || activity.length) yield {
						kind: "change",
						paths: changedPaths,
						counts,
						sessions: activity,
						...changedPaths.some((path) => path.startsWith("$git/")) ? { branch: await currentBranch(this.ctx.subprocess, cwd, this.config, signal) } : {}
					};
				}
			} finally {
				owner.abort();
				off();
				signal.removeEventListener("abort", off);
				signal.removeEventListener("abort", cancel);
				try {
					await finish();
				} finally {
					this.owners.delete(owner);
				}
			}
		}.bind(this));
	}
};
//#endregion
//#region .build/host/dsh-integration/presentation-errors.js
/**
* FILE: plugin/src/dsh-integration/presentation-errors.ts
* DESCRIPTION: Preserve owner-provided message descriptors through native Remote failures
*/
/**
* Retain native codes and payloads; serialize metadata only for an explicitly described own error.
*/
function presentationFailure(error) {
	const uiMessage = messageOf(error);
	if (!uiMessage) return error;
	const existing = remoteErrorOf(error);
	if (existing) return new RemoteError(existing.code, existing.message, {
		...existing.details,
		uiMessage
	}, { cause: error });
	return new RemoteError("gateway/internal", error instanceof Error ? error.message : String(error), { uiMessage }, { cause: error });
}
/** Adapt unary and stream errors without changing inputs, values, cancellation or publication semantics.
*/
function presentationErrors(method, _context) {
	return function(...args) {
		try {
			const value = method.apply(this, args);
			if (value instanceof Promise) return value.catch((error) => {
				throw presentationFailure(error);
			});
			if (value && typeof value === "object" && Symbol.asyncIterator in value) return (async function* () {
				try {
					yield* value;
				} catch (error) {
					throw presentationFailure(error);
				}
			})();
			return value;
		} catch (error) {
			throw presentationFailure(error);
		}
	};
}
//#endregion
//#region .build/host/mcp-access/edt-mcp-group.js
/**
* FILE: plugin/src/mcp-access/edt-mcp-group.ts
* DESCRIPTION: Own the EDT-MCP manager scope and publish its connection-owned capabilities
*/
var __rewriteRelativeImportExtension = function(path, preserveJsx) {
	if (typeof path === "string" && /^\.\.?\//.test(path)) return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function(m, tsx, d, ext, cm) {
		return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : d + ext + "." + cm.toLowerCase() + "js";
	});
	return path;
};
/** Relay registrations only while their owning native client instance is alive.*/
var Captures = class {
	values = /* @__PURE__ */ new Map();
	/** Tie one captured registration to its actual Cordis caller's lifetime.*/
	register(ctx, name, value, refresh) {
		return ctx.effect(() => {
			this.values.set(name, value);
			refresh();
			return () => {
				if (this.values.get(name) === value) this.values.delete(name);
				refresh();
			};
		}, `AICraft MCP capture: ${name}`);
	}
};
/** Create one native manager in a scope no chat inherits.*/
async function mountEdtMcpGroup(ctx, access, host) {
	const managerEntry = host.resolve("@deepseek-ai/dsh-mcp-manager");
	const [{ default: Manager }, { createScope }] = await Promise.all([import(__rewriteRelativeImportExtension(pathToFileURL(managerEntry).href)), import(__rewriteRelativeImportExtension(pathToFileURL(host.resolve("@deepseek-ai/dsh-scope")).href))]);
	const key = {};
	const group = createScope(ctx, key);
	const resources = new Captures();
	const prompts = new Captures();
	const toolOwners = /* @__PURE__ */ new WeakMap();
	const refresh = () => access.schedule();
	class LocalTools extends Service {
		constructor(ctx) {
			super(ctx, "tools");
		}
		/** Keep the native scoped registration and attribute it to the calling MCP client fiber.
		*/
		register(definition) {
			const owner = this.ctx.fiber.config?.serverName;
			if (typeof owner !== "string") throw new Error("MCP tool registration has no server owner");
			const caller = this.ctx.isolate("tools", ctx[symbols.isolate].tools);
			toolOwners.set(definition, owner);
			return caller.get("tools").register(definition);
		}
	}
	class LocalResources extends Service {
		constructor(ctx) {
			super(ctx, "mcpResources");
		}
		/** Capture the native MCP client's provider in the private group.*/
		register(name, provider) {
			return resources.register(this.ctx, name, provider, refresh);
		}
	}
	class LocalPrompt extends Service {
		constructor(ctx) {
			super(ctx, "systemPrompt");
		}
		/** Preserve the host prompt section order for the native client's registration.*/
		getSectionOrder(name) {
			return ctx.systemPrompt.getSectionOrder(name);
		}
		/** Capture the connection's literal instruction in the private group.*/
		section(section) {
			return prompts.register(this.ctx, section.name, section, refresh);
		}
	}
	try {
		const isolated = group.ctx.isolate("mcpManager").isolate("mcpClientHost").isolate("mcpResources").isolate("systemPrompt").isolate("tools");
		await isolated.plugin(LocalTools);
		await isolated.plugin(LocalResources);
		await isolated.plugin(LocalPrompt);
		await isolated.plugin(Manager);
		const manager = isolated.get("mcpManager");
		const ambient = ctx.get("mcpManager");
		const client = isolated.get("mcpClientHost");
		const profileClient = ctx.get("mcpClientHost");
		const original = (service) => Reflect.get(service, symbols.original) ?? service;
		if (!manager || !ambient || original(manager) === original(ambient) || !client || !profileClient || original(client) === original(profileClient)) throw new Error("The MCP group manager or client host was not isolated");
		const detach = access.connect(ctx, key, ambient, resources, prompts, toolOwners);
		return {
			manager,
			ambient,
			/** Withdraw chat publications before disposing the isolated manager.*/
			async dispose() {
				detach();
				await group.dispose();
			}
		};
	} catch (error) {
		await group.dispose();
		throw error;
	}
}
/** Project active native registrations into the supported agents' own scopes.*/
var EdtMcpAccess = class {
	group;
	views = /* @__PURE__ */ new Set();
	servers = /* @__PURE__ */ new Set();
	scheduled = false;
	/** Observe the native registrations backing every publication.*/
	connect(ctx, key, ambient, resources, prompts, toolOwners) {
		const group = {
			ctx,
			key,
			ambient,
			resources,
			prompts,
			toolOwners
		};
		this.group = group;
		const stop = ctx.on("tools/change", () => this.schedule());
		const lifetime = new AbortController();
		(async () => {
			for await (const _ of ambient.watch(lifetime.signal)) this.schedule();
		})().catch(() => {
			if (!lifetime.signal.aborted && this.group === group) this.setServers([]);
		});
		return () => {
			stop();
			lifetime.abort();
			if (this.group === group) {
				this.group = void 0;
				this.setServers([]);
			}
		};
	}
	/** Follow the lifetime of one native Standard Mode or EDT-MCP agent.*/
	attach(ctx) {
		const view = {
			ctx,
			tools: /* @__PURE__ */ new Map(),
			resources: /* @__PURE__ */ new Map()
		};
		const disposePrompt = ctx.systemPrompt.section({
			name: "aicraft-mcp-servers",
			order: ctx.systemPrompt.getSectionOrder("MCP_SERVERS"),
			interpolate: false,
			text: (context) => this.views.has(view) ? this.instructions(context) : ""
		});
		this.views.add(view);
		const detach = () => {
			this.views.delete(view);
			this.withdraw(view.tools);
			this.withdraw(view.resources);
			disposePrompt();
		};
		try {
			this.refresh(view);
		} catch (error) {
			detach();
			throw error;
		}
		return detach;
	}
	/** Revoke synchronously so a closed publication cannot admit a later call.*/
	setServers(servers) {
		this.servers = new Set(servers);
		this.refreshViews();
	}
	/** Clear all publications if the native registries cannot apply the current selection.*/
	refreshViews() {
		try {
			for (const view of this.views) this.refresh(view);
		} catch (error) {
			this.servers.clear();
			for (const view of this.views) this.refresh(view);
			throw error;
		}
	}
	/** Coalesce native tool churn without allowing stale definitions to execute.*/
	schedule() {
		if (this.scheduled) return;
		this.scheduled = true;
		queueMicrotask(() => {
			this.scheduled = false;
			try {
				this.refreshViews();
			} catch (error) {
				this.group?.ctx.logger.warn(`AICraft could not publish the MCP group: ${String(error)}`);
			}
		});
	}
	/** Remove obsolete publications by their original source while retaining live siblings.*/
	withdraw(publications, desired) {
		for (const [key, publication] of publications) {
			if (desired?.get(key) === publication.source) continue;
			publications.delete(key);
			publication.dispose();
		}
	}
	/** Report scoped tools shadowed by another registration without inferring the owner from its name.
	*/
	toolConflicts() {
		const group = this.group;
		if (!this.servers.size || !group) return void 0;
		const tools = group.ctx.tools;
		const names = tools.getAll(group.key).filter((tool) => {
			const ambient = tools.get(tool.name);
			const owner = group.toolOwners.get(tool);
			return owner !== void 0 && this.servers.has(owner) && ambient && ambient !== tool;
		}).map((tool) => tool.name).sort();
		return names.length ? names : void 0;
	}
	/** Keep one source across profile changes so DSH can supersede saved instructions even after restart.
	* Native MCP text already includes the server heading.
	*/
	instructions(context) {
		const group = this.group;
		if (!group || !this.servers.size) return "";
		const visible = this.visibleServers(group.ambient);
		const blocks = [];
		for (const name of [...visible].sort()) {
			const section = group.prompts.values.get(`mcp:${name}`);
			if (!section) continue;
			const text = typeof section.text === "string" ? section.text : section.text(context);
			if (text.trim()) blocks.push(text.trim());
		}
		return blocks.join("\n\n");
	}
	/** Give a configured profile server precedence across all group capabilities.*/
	visibleServers(ambient) {
		const visible = new Set(this.servers);
		for (const row of ambient.list()) if (row.configured) visible.delete(row.name);
		return visible;
	}
	/** Bind the current capability identity and withdraw stale or colliding ones.*/
	refresh(view) {
		const group = this.group;
		if (!this.servers.size || !group) {
			this.withdraw(view.tools);
			this.withdraw(view.resources);
			return;
		}
		const visible = this.visibleServers(group.ambient);
		const tools = new Map(group.ctx.tools.getAll(group.key).filter((tool) => {
			const owner = group.toolOwners.get(tool);
			return owner !== void 0 && visible.has(owner) && !group.ctx.tools.get(tool.name);
		}).map((tool) => [tool.name, tool]));
		const resources = new Map([...group.resources.values].filter(([name]) => visible.has(name)));
		this.withdraw(view.tools, tools);
		this.withdraw(view.resources, resources);
		for (const [name, source] of tools) {
			if (view.tools.has(name)) continue;
			const owner = group.toolOwners.get(source);
			const exposed = {
				...source,
				/** Recheck live ownership and access before a retained tool invocation.*/
				execute: (args, execution) => {
					if (!this.servers.has(owner) || view.tools.get(name) !== publication || group.ctx.tools.get(name) || group.ambient.list().some((row) => row.name === owner && row.configured) || group.ctx.tools.get(name, group.key) !== source || !execution.agent || group.ctx.tools.get(name, execution.agent) !== exposed) throw new Error("This MCP tool is no longer available");
					return source.execute(args, execution);
				}
			};
			const publication = {
				source,
				dispose: view.ctx.tools.register(exposed)
			};
			view.tools.set(name, publication);
		}
		for (const [name, source] of resources) {
			if (view.resources.has(name)) continue;
			const publication = {
				source,
				dispose: view.ctx.get("mcpResources").register(name, { 
				/** Recheck live ownership and access before reading a retained resource.*/
request: (...args) => {
					if (!this.servers.has(name) || view.resources.get(name) !== publication || group.resources.values.get(name) !== source || group.ambient.list().some((row) => row.name === name && row.configured)) throw new Error("This MCP resource server is no longer available");
					return source.request(...args);
				} })
			};
			view.resources.set(name, publication);
		}
	}
};
//#endregion
//#region .build/host/mcp-access/instance.js
/** One lifetime per group even when DSH supplies the same profile again.*/
var McpInstance = class {
	access = new EdtMcpAccess();
	grants = /* @__PURE__ */ new Map();
	removed = /* @__PURE__ */ new WeakSet();
	group;
	closed = false;
	profile;
	revoked = Promise.withResolvers();
	opening;
	ready;
	constructor(ctx, host, changed) {
		this.opening = this.open(ctx, host, changed);
		this.ready = Promise.race([this.opening, this.revoked.promise]);
	}
	/** Keep a late mount private until disposal.*/
	async open(ctx, host, changed) {
		const group = await mountEdtMcpGroup(ctx, this.access, host);
		this.group = group;
		if (this.closed) return;
		this.profile = new McpProfile(ctx, group.manager, group.ambient, this.access, changed);
		await this.profile.start();
	}
	/** Reserve before waiting so disposal and duplicate delivery share one grant.*/
	async attach(agent, preset) {
		if (this.closed || this.removed.has(agent) || preset !== "standard" && preset !== "aicraft-edt-mcp") return;
		const grant = this.grants.get(agent) ?? {};
		this.grants.set(agent, grant);
		await this.ready;
		if (this.grants.get(agent) === grant && !grant.detach) grant.detach = this.access.attach(agent.ctx);
	}
	/** Withdraw the exact native instance.*/
	remove(agent) {
		this.removed.add(agent);
		const grant = this.grants.get(agent);
		this.grants.delete(agent);
		grant?.detach?.();
	}
	/** Revoke before the first wait, then drain the mount and its own registrations.*/
	async dispose() {
		this.closed = true;
		this.revoked.resolve();
		for (const agent of this.grants.keys()) this.remove(agent);
		try {
			if (this.profile) await this.profile.dispose();
			else await this.opening;
		} finally {
			try {
				await this.group?.dispose();
			} finally {
				await this.profile?.closeTransport();
			}
		}
	}
};
//#endregion
//#region .build/host/dsh-integration/mcp-binding.js
/** Route DSH events and invalidate consumers on source changes.*/
var McpBinding = class {
	current;
	observers = /* @__PURE__ */ new Set();
	/** Subscribe before enumerating native instances on each binding.*/
	install(ctx) {
		ctx.effect(() => {
			const created = ctx.on("agent/created", async ({ agent }) => {
				await this.forward(ctx, agent);
			});
			const removed = ctx.on("agent/disposed", ({ agent }) => this.current?.remove(agent));
			return () => {
				created();
				removed();
			};
		}, "aicraft: chat MCP access");
		ctx.inject([
			"profileContext",
			"mcpManager",
			"credentials",
			"tools",
			"systemPrompt"
		], (owner) => {
			owner.effect(() => {
				const instance = this.bind(owner);
				instance.ready.catch(async (error) => {
					owner.logger.warn("AICraft could not open the MCP group: %s", error);
					await this.unbind(instance);
				}).catch((error) => owner.logger.error(error));
				return () => this.unbind(instance);
			}, "aicraft: profile MCP connections");
		});
	}
	/** Await the replacement as well if a native creation straddles reconfiguration.*/
	async forward(ctx, agent) {
		let instance;
		do {
			instance = this.current;
			await instance?.attach(agent, ctx.agentPresets.composedPreset(agent.ctx));
		} while (instance !== this.current && ctx.agents.get(agent.session.id) === agent);
	}
	/** Replace the group even if its native context is reused.*/
	bind(owner) {
		if (this.current) throw new Error("The previous MCP binding is still active");
		const instance = new McpInstance(owner, hostRequire(), () => this.notify());
		this.current = instance;
		this.notify();
		for (const agent of owner.agents.list()) this.forward(owner, agent).catch((error) => owner.logger.warn("AICraft could not attach MCP access: %s", error));
		return instance;
	}
	/** Clear identity synchronously before waiting for native cleanup.*/
	async unbind(instance) {
		if (this.current !== instance) return;
		this.current = void 0;
		const cleanup = instance.dispose();
		this.notify();
		await cleanup;
	}
	notify() {
		for (const notify of this.observers) notify();
	}
	/** Invalidate material discovery on source and settings changes.*/
	observe(notify) {
		this.observers.add(notify);
		return () => {
			this.observers.delete(notify);
		};
	}
	/** Follow the active source across asynchronous startup.*/
	async wait() {
		let instance;
		do {
			instance = this.current;
			await instance?.ready;
		} while (instance !== this.current);
	}
};
//#endregion
//#region .build/host/dsh-integration/service.js
/**
* FILE: plugin/src/dsh-integration/service.ts
* DESCRIPTION: Route shared panel and agent operations to domain owners
*/
var __runInitializers = function(thisArg, initializers, value) {
	var useValue = arguments.length > 2;
	for (var i = 0; i < initializers.length; i++) value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
	return useValue ? value : void 0;
};
var __esDecorate = function(ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
	function accept(f) {
		if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected");
		return f;
	}
	var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
	var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
	var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
	var _, done = false;
	for (var i = decorators.length - 1; i >= 0; i--) {
		var context = {};
		for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
		for (var p in contextIn.access) context.access[p] = contextIn.access[p];
		context.addInitializer = function(f) {
			if (done) throw new TypeError("Cannot add initializers after decoration has completed");
			extraInitializers.push(accept(f || null));
		};
		var result = (0, decorators[i])(kind === "accessor" ? {
			get: descriptor.get,
			set: descriptor.set
		} : descriptor[key], context);
		if (kind === "accessor") {
			if (result === void 0) continue;
			if (result === null || typeof result !== "object") throw new TypeError("Object expected");
			if (_ = accept(result.get)) descriptor.get = _;
			if (_ = accept(result.set)) descriptor.set = _;
			if (_ = accept(result.init)) initializers.unshift(_);
		} else if (_ = accept(result)) if (kind === "field") initializers.unshift(_);
		else descriptor[key] = _;
	}
	if (target) Object.defineProperty(target, contextIn.name, descriptor);
	done = true;
};
/**
* Server operations shared by the AICraft panel and actual agent callers.
*/
let AicraftService = (() => {
	let _classSuper = TypertRemoteService;
	let _instanceExtraInitializers = [];
	let _readMcpProfile_decorators;
	let _readEdtMcpSkills_decorators;
	let _changeMcpProfile_decorators;
	let _mcpPanelChanges_decorators;
	let _openTaskAssistant_decorators;
	let _taskAssistantChanges_decorators;
	let _changes_decorators;
	let _status_decorators;
	let _projects_decorators;
	let _task_decorators;
	let _statistics_decorators;
	let _costStatus_decorators;
	let _project_decorators;
	let _materials_decorators;
	let _material_decorators;
	let _projectRules_decorators;
	let _saveMaterial_decorators;
	let _setStepModel_decorators;
	let _deleteStepMaterials_decorators;
	let _settings_decorators;
	let _saveProcess_decorators;
	let _saveRole_decorators;
	let _deleteRole_decorators;
	let _stepPrompt_decorators;
	let _defaultStepPrompt_decorators;
	let _startStep_decorators;
	let _run_decorators;
	let _prepare_decorators;
	let _createTask_decorators;
	let _completeStep_decorators;
	let _goToStep_decorators;
	let _returnStep_decorators;
	let _skipStep_decorators;
	let _closeTask_decorators;
	let _reopenTask_decorators;
	return class AicraftService extends _classSuper {
		static {
			const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
			_readMcpProfile_decorators = [Remote];
			_readEdtMcpSkills_decorators = [Remote];
			_changeMcpProfile_decorators = [Remote];
			_mcpPanelChanges_decorators = [Remote({ mode: "stream" })];
			_openTaskAssistant_decorators = [Remote];
			_taskAssistantChanges_decorators = [Remote({ mode: "stream" })];
			_changes_decorators = [Remote({ mode: "stream" }), presentationErrors];
			_status_decorators = [Remote, presentationErrors];
			_projects_decorators = [Remote, presentationErrors];
			_task_decorators = [Remote, presentationErrors];
			_statistics_decorators = [Remote, presentationErrors];
			_costStatus_decorators = [Remote, presentationErrors];
			_project_decorators = [Remote, presentationErrors];
			_materials_decorators = [Remote, presentationErrors];
			_material_decorators = [Remote, presentationErrors];
			_projectRules_decorators = [Remote, presentationErrors];
			_saveMaterial_decorators = [Remote, presentationErrors];
			_setStepModel_decorators = [Remote, presentationErrors];
			_deleteStepMaterials_decorators = [Remote, presentationErrors];
			_settings_decorators = [Remote, presentationErrors];
			_saveProcess_decorators = [Remote, presentationErrors];
			_saveRole_decorators = [Remote, presentationErrors];
			_deleteRole_decorators = [Remote, presentationErrors];
			_stepPrompt_decorators = [Remote, presentationErrors];
			_defaultStepPrompt_decorators = [Remote, presentationErrors];
			_startStep_decorators = [Remote, presentationErrors];
			_run_decorators = [Remote, presentationErrors];
			_prepare_decorators = [Remote, presentationErrors];
			_createTask_decorators = [Remote, presentationErrors];
			_completeStep_decorators = [Remote, presentationErrors];
			_goToStep_decorators = [Remote, presentationErrors];
			_returnStep_decorators = [Remote, presentationErrors];
			_skipStep_decorators = [Remote, presentationErrors];
			_closeTask_decorators = [Remote, presentationErrors];
			_reopenTask_decorators = [Remote, presentationErrors];
			__esDecorate(this, null, _readMcpProfile_decorators, {
				kind: "method",
				name: "readMcpProfile",
				static: false,
				private: false,
				access: {
					has: (obj) => "readMcpProfile" in obj,
					get: (obj) => obj.readMcpProfile
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _readEdtMcpSkills_decorators, {
				kind: "method",
				name: "readEdtMcpSkills",
				static: false,
				private: false,
				access: {
					has: (obj) => "readEdtMcpSkills" in obj,
					get: (obj) => obj.readEdtMcpSkills
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _changeMcpProfile_decorators, {
				kind: "method",
				name: "changeMcpProfile",
				static: false,
				private: false,
				access: {
					has: (obj) => "changeMcpProfile" in obj,
					get: (obj) => obj.changeMcpProfile
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _mcpPanelChanges_decorators, {
				kind: "method",
				name: "mcpPanelChanges",
				static: false,
				private: false,
				access: {
					has: (obj) => "mcpPanelChanges" in obj,
					get: (obj) => obj.mcpPanelChanges
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _openTaskAssistant_decorators, {
				kind: "method",
				name: "openTaskAssistant",
				static: false,
				private: false,
				access: {
					has: (obj) => "openTaskAssistant" in obj,
					get: (obj) => obj.openTaskAssistant
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _taskAssistantChanges_decorators, {
				kind: "method",
				name: "taskAssistantChanges",
				static: false,
				private: false,
				access: {
					has: (obj) => "taskAssistantChanges" in obj,
					get: (obj) => obj.taskAssistantChanges
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _changes_decorators, {
				kind: "method",
				name: "changes",
				static: false,
				private: false,
				access: {
					has: (obj) => "changes" in obj,
					get: (obj) => obj.changes
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _status_decorators, {
				kind: "method",
				name: "status",
				static: false,
				private: false,
				access: {
					has: (obj) => "status" in obj,
					get: (obj) => obj.status
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _projects_decorators, {
				kind: "method",
				name: "projects",
				static: false,
				private: false,
				access: {
					has: (obj) => "projects" in obj,
					get: (obj) => obj.projects
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _task_decorators, {
				kind: "method",
				name: "task",
				static: false,
				private: false,
				access: {
					has: (obj) => "task" in obj,
					get: (obj) => obj.task
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _statistics_decorators, {
				kind: "method",
				name: "statistics",
				static: false,
				private: false,
				access: {
					has: (obj) => "statistics" in obj,
					get: (obj) => obj.statistics
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _costStatus_decorators, {
				kind: "method",
				name: "costStatus",
				static: false,
				private: false,
				access: {
					has: (obj) => "costStatus" in obj,
					get: (obj) => obj.costStatus
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _project_decorators, {
				kind: "method",
				name: "project",
				static: false,
				private: false,
				access: {
					has: (obj) => "project" in obj,
					get: (obj) => obj.project
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _materials_decorators, {
				kind: "method",
				name: "materials",
				static: false,
				private: false,
				access: {
					has: (obj) => "materials" in obj,
					get: (obj) => obj.materials
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _material_decorators, {
				kind: "method",
				name: "material",
				static: false,
				private: false,
				access: {
					has: (obj) => "material" in obj,
					get: (obj) => obj.material
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _projectRules_decorators, {
				kind: "method",
				name: "projectRules",
				static: false,
				private: false,
				access: {
					has: (obj) => "projectRules" in obj,
					get: (obj) => obj.projectRules
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _saveMaterial_decorators, {
				kind: "method",
				name: "saveMaterial",
				static: false,
				private: false,
				access: {
					has: (obj) => "saveMaterial" in obj,
					get: (obj) => obj.saveMaterial
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _setStepModel_decorators, {
				kind: "method",
				name: "setStepModel",
				static: false,
				private: false,
				access: {
					has: (obj) => "setStepModel" in obj,
					get: (obj) => obj.setStepModel
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _deleteStepMaterials_decorators, {
				kind: "method",
				name: "deleteStepMaterials",
				static: false,
				private: false,
				access: {
					has: (obj) => "deleteStepMaterials" in obj,
					get: (obj) => obj.deleteStepMaterials
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _settings_decorators, {
				kind: "method",
				name: "settings",
				static: false,
				private: false,
				access: {
					has: (obj) => "settings" in obj,
					get: (obj) => obj.settings
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _saveProcess_decorators, {
				kind: "method",
				name: "saveProcess",
				static: false,
				private: false,
				access: {
					has: (obj) => "saveProcess" in obj,
					get: (obj) => obj.saveProcess
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _saveRole_decorators, {
				kind: "method",
				name: "saveRole",
				static: false,
				private: false,
				access: {
					has: (obj) => "saveRole" in obj,
					get: (obj) => obj.saveRole
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _deleteRole_decorators, {
				kind: "method",
				name: "deleteRole",
				static: false,
				private: false,
				access: {
					has: (obj) => "deleteRole" in obj,
					get: (obj) => obj.deleteRole
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _stepPrompt_decorators, {
				kind: "method",
				name: "stepPrompt",
				static: false,
				private: false,
				access: {
					has: (obj) => "stepPrompt" in obj,
					get: (obj) => obj.stepPrompt
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _defaultStepPrompt_decorators, {
				kind: "method",
				name: "defaultStepPrompt",
				static: false,
				private: false,
				access: {
					has: (obj) => "defaultStepPrompt" in obj,
					get: (obj) => obj.defaultStepPrompt
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _startStep_decorators, {
				kind: "method",
				name: "startStep",
				static: false,
				private: false,
				access: {
					has: (obj) => "startStep" in obj,
					get: (obj) => obj.startStep
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _run_decorators, {
				kind: "method",
				name: "run",
				static: false,
				private: false,
				access: {
					has: (obj) => "run" in obj,
					get: (obj) => obj.run
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _prepare_decorators, {
				kind: "method",
				name: "prepare",
				static: false,
				private: false,
				access: {
					has: (obj) => "prepare" in obj,
					get: (obj) => obj.prepare
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _createTask_decorators, {
				kind: "method",
				name: "createTask",
				static: false,
				private: false,
				access: {
					has: (obj) => "createTask" in obj,
					get: (obj) => obj.createTask
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _completeStep_decorators, {
				kind: "method",
				name: "completeStep",
				static: false,
				private: false,
				access: {
					has: (obj) => "completeStep" in obj,
					get: (obj) => obj.completeStep
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _goToStep_decorators, {
				kind: "method",
				name: "goToStep",
				static: false,
				private: false,
				access: {
					has: (obj) => "goToStep" in obj,
					get: (obj) => obj.goToStep
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _returnStep_decorators, {
				kind: "method",
				name: "returnStep",
				static: false,
				private: false,
				access: {
					has: (obj) => "returnStep" in obj,
					get: (obj) => obj.returnStep
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _skipStep_decorators, {
				kind: "method",
				name: "skipStep",
				static: false,
				private: false,
				access: {
					has: (obj) => "skipStep" in obj,
					get: (obj) => obj.skipStep
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _closeTask_decorators, {
				kind: "method",
				name: "closeTask",
				static: false,
				private: false,
				access: {
					has: (obj) => "closeTask" in obj,
					get: (obj) => obj.closeTask
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			__esDecorate(this, null, _reopenTask_decorators, {
				kind: "method",
				name: "reopenTask",
				static: false,
				private: false,
				access: {
					has: (obj) => "reopenTask" in obj,
					get: (obj) => obj.reopenTask
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			if (_metadata) Object.defineProperty(this, Symbol.metadata, {
				enumerable: true,
				configurable: true,
				writable: true,
				value: _metadata
			});
		}
		config = __runInitializers(this, _instanceExtraInitializers);
		/** Project identity and filesystem operations are provided by DSH. */
		static inject = [
			"workspaceRegistry",
			"fs",
			"subprocess",
			"agents",
			"agentPresets",
			"sessionQuery",
			"sessionTitle",
			"llm",
			"sessionProjections"
		];
		mcp = new McpBinding();
		/** Route settings and launch admission to the same group.*/
		get mcpProfile() {
			return this.mcp.current?.profile;
		}
		runs;
		statisticsController;
		projectWatch;
		assistants = new TaskAssistants();
		callers = /* @__PURE__ */ new WeakMap();
		/**
		* @param ctx - Owning Cordis plugin context.
		* @param config - Validated operation limits.
		*/
		constructor(ctx, config) {
			super(ctx, "aicraft");
			this.config = config;
			this.statisticsController = new StatisticsController(ctx, config.lockWaitMs);
			this.applyCostPreference(config.calculateDeepSeekCost.get());
			this.runs = new ExecutionApplication(ctx, config, (agent) => this.statisticsController.track(agent), (model, signal) => resolveModel(ctx, model, signal), (ref) => this.callers.get(ref), () => this.mcpProfile);
			this.projectWatch = new ProjectWatch(ctx, config);
			this.mcp.install(ctx);
		}
		/** Publish operations only after the owned accounting registration is ready.
		*/
		async [Service.init]() {
			await this.statisticsController.ready;
		}
		/** Wait for the bound group before preparing a chat.*/
		async waitForSkillProfile() {
			await this.mcp.wait();
		}
		/** Read the confirmed selection synchronously at a native turn boundary.*/
		packagedSkillAvailability() {
			return this.mcpProfile?.skillAvailability() ?? noPackagedSkills;
		}
		/** Invalidate cached skill discovery after the confirmed selection changes.*/
		observeSkillAvailability(notify) {
			return this.mcp.observe(notify);
		}
		/**
		* START_METHOD_readMcpProfile
		* Read the active DSH profile and optionally reconcile one of its actions.
		*/
		async readMcpProfile(actionId) {
			const id = actionIdSchema.safeParse(actionId).data;
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "readMcpProfile"
			}, {}, async () => {
				diagnosticAccepted({ actionId: id });
				const result = await (this.mcpProfile?.read(id) ?? {
					revision: "",
					mode: false,
					presetEnabled: false,
					edtPresetAllowed: null,
					connections: [],
					disableNames: [],
					outcome: "unavailable",
					reason: "profile"
				});
				const actionResult = id ? result.actionResult ?? {
					id,
					outcome: "unknown"
				} : void 0;
				diagnosticEvent("operation.result", {
					outcome: result.outcome,
					reason: result.reason,
					actionId: id,
					actionOutcome: actionResult?.outcome
				});
				return {
					...result,
					actionResult
				};
			}, (result) => result.outcome === "unavailable" ? "operation.failed" : "operation.completed");
		}
		/**
		* START_METHOD_readEdtMcpSkills
		* Report the packaged skill catalog regardless of the current permission.
		*/
		async readEdtMcpSkills() {
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "readEdtMcpSkills"
			}, {}, () => readEdtMcpSkills(this.ctx));
		}
		/**
		* START_METHOD_changeMcpProfile
		* Apply one revision-fenced profile setting.
		*/
		async changeMcpProfile(action) {
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "changeMcpProfile"
			}, {}, async () => {
				const id = actionIdSchema.safeParse(action.id).data;
				const result = await (this.mcpProfile?.change(action) ?? {
					revision: "",
					mode: false,
					presetEnabled: false,
					edtPresetAllowed: null,
					connections: [],
					disableNames: [],
					outcome: "unavailable",
					reason: "profile",
					delivery: id ? {
						id,
						status: "refused",
						reason: "profile"
					} : void 0,
					actionResult: id ? {
						id,
						outcome: "unknown"
					} : void 0
				});
				const { actionResult, delivery } = result;
				diagnosticEvent("operation.result", {
					actionId: actionResult?.id,
					outcome: actionResult?.outcome,
					reason: actionResult?.reason,
					deliveryStatus: delivery?.status,
					deliveryReason: delivery?.status === "refused" ? delivery.reason : void 0
				});
				return result;
			}, (result) => {
				if (result.delivery?.status === "refused") return "operation.rejected";
				const actionResult = result.actionResult;
				if (actionResult?.outcome === "confirmed") return "operation.completed";
				if (actionResult?.outcome === "rejected" && actionResult.reason !== "operation" && actionResult.reason !== "credentials") return "operation.rejected";
				return "operation.failed";
			});
		}
		/** Stream the current profile's display snapshot without accepting a project or profile path.
		*/
		async *mcpPanelChanges(signal) {
			if (signal.aborted) return;
			const profile = this.mcpProfile;
			if (profile) yield* profile.follow(signal);
			else {
				yield { state: "unavailable" };
				if (!signal.aborted) await once(signal, "abort");
			}
		}
		/** Create one named assistant chat for this panel.*/
		openTaskAssistant(workspaceId, mainDirectory, clientId, title, signal) {
			return diagnosticOperation({ path: "src/dsh-integration/service.ts" }, { workspaceId }, () => this.assistants.open(this.ctx, this.config, workspaceId, mainDirectory, clientId, title, signal, () => this.mcpProfile, (model) => resolveModel(this.ctx, model, signal), (id, owner, create) => this.runs.createAssistant(id, owner, create)), (result) => result.operationStatus === "confirmed" ? "operation.completed" : result.operationStatus === "rejected" ? "operation.rejected" : "operation.failed");
		}
		/** Observe confirmations independently of the visible project.*/
		taskAssistantChanges(clientId, signal) {
			return this.assistants.follow(clientId, signal);
		}
		/**
		* START_METHOD_AicraftService.changes
		* One event-driven project subscription, independent of the selected chat.
		*/
		changes(workspaceId, mainDirectory, taskId, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.changes"
			}, {
				workspaceId,
				taskId
			}, () => this.projectPath(workspaceId, mainDirectory));
			return this.projectWatch.follow(cwd, taskId, signal);
		}
		/**
		* START_METHOD_AicraftService.status
		* Confirm that the AICraft server service is reachable.
		* @returns The stable connection status.
		*/
		status() {
			return "connected";
		}
		/**
		* START_METHOD_AicraftService.projects
		* Inspect project directories for icons in the workspace picker.
		* @param signal - Caller cancellation.
		* @returns Presence information for every registered workspace.
		*/
		projects(signal) {
			return Promise.all(this.ctx.workspaceRegistry.list().map(async (workspace) => {
				const mainDirectory = this.ctx.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId);
				try {
					if (remoteDirectory(this.ctx, mainDirectory)) return {
						workspaceId: workspace.id,
						mainDirectory,
						remote: true,
						hasAicraft: false
					};
					const hasAicraft = await hasAicraftProject(this.ctx.fs, this.projectPath(workspace.id, mainDirectory), signal);
					return {
						workspaceId: workspace.id,
						mainDirectory,
						hasAicraft
					};
				} catch (error) {
					signal.throwIfAborted();
					if (error instanceof Error && (error.name === "AbortError" || "code" in error && error.code === "FS_ABORTED")) throw error;
					const reason = messageOf(error) ?? externalMessage("projectReadFailed", error);
					const source = resolve(mainDirectory, ".aicraft");
					throw withUiMessage(new Error(`${source}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }), {
						...reason,
						details: [source, ...reason.details ?? []]
					});
				}
			}));
		}
		/**
		* START_METHOD_AicraftService.task
		* Read task state for an explicitly selected DSH project.
		* @param workspaceId - Registered DSH Workspace identity, never an arbitrary path.
		* @param signal - Caller cancellation injected by Remote API.
		* @returns The project's current task snapshot.
		*/
		async task(workspaceId, mainDirectory, signal) {
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.task"
			}, { workspaceId }, async () => {
				return readTaskView(this.ctx.fs, this.projectPath(workspaceId, mainDirectory), signal);
			});
		}
		/**
		* START_METHOD_AicraftService.statistics
		* Fetch derived task or executor-tree statistics separately from project/UI loading.
		*/
		statistics(workspaceId, mainDirectory, taskId, sessionId, includeCost, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.statistics"
			}, {
				workspaceId,
				taskId,
				sessionId
			}, () => this.projectPath(workspaceId, mainDirectory));
			return this.statisticsController.read(cwd, taskId, sessionId, signal, includeCost);
		}
		/** Apply the confirmed choice published by the configuration owner.*/
		applyCostPreference(enabled) {
			this.statisticsController.setCostEnabled(enabled).catch((error) => this.ctx.get("logger")?.warn(`AICraft cost projection could not be updated: ${String(error)}`));
		}
		/**
		* START_METHOD_AicraftService.costStatus
		* Read the current tariff for this profile using the server clock.
		*/
		costStatus(signal) {
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.costStatus"
			}, {}, async () => {
				signal.throwIfAborted();
				return tariffStatus(Date.now(), this.statisticsController.costChoice);
			});
		}
		projectPath(workspaceId, mainDirectory) {
			return resolveProject(this.ctx, workspaceId, mainDirectory);
		}
		/**
		* Keep actual caller identity and the common outcome in the existing diagnostic channel.
		*/
		forCall(context, execute, subject = {}) {
			return diagnosticContext({
				workspaceId: context.workspaceId,
				projectPath: context.projectRoot,
				callId: context.callId,
				callerSessionId: context.callerSessionId,
				taskId: void 0,
				stepId: void 0,
				runId: void 0,
				sessionId: void 0,
				...subject
			}, () => diagnosticOperation({ path: "src/dsh-integration/service.ts" }, {}, async () => {
				const result = await execute();
				if (typeof result === "object" && result !== null && "operationStatus" in result) {
					const value = result;
					diagnosticEvent("operation.result", {
						outcome: value.operationStatus,
						...value.problem ? { problem: value.problem } : {},
						...value.refreshIssue ? { refreshIssue: value.refreshIssue } : {}
					});
				}
				return result;
			}));
		}
		/** Build trusted references from the actual tool execution, never model parameters.
		*/
		contextForAgent(workspaceId, agent, callId, standing) {
			const policy = this.ctx.get("execHostPolicy");
			const owner = this.ctx.workspaceRegistry.resolveBySession(agent.session.id);
			if (owner && owner.id !== workspaceId || policy && policy.currentHost(agent.session).kind !== "local") throw new OperationRefusal("access-denied", "The caller must belong to the original local project");
			const projectRoot = this.projectPath(workspaceId, agent.session.header.cwd);
			if (!agent.session.header.cwd || resolve(agent.session.header.cwd) !== resolve(projectRoot) || resolve(standing.workspaceRoot) !== resolve(projectRoot)) throw withUiMessage(new OperationRefusal("access-denied", "The actual caller and standing policy must belong to the registered project"), ownMessage({ key: "reasonTheActualCallerAndStandingPolicyMustBelongToTheRegisteredProje" }));
			const callerRef = {};
			this.callers.set(callerRef, agent);
			return {
				workspaceId,
				projectRoot,
				source: "agent",
				callId,
				callerSessionId: agent.session.id,
				callerRef,
				permissions: {
					mode: standing.mode,
					workspaceRoot: standing.workspaceRoot
				}
			};
		}
		/**
		* Build trusted panel context for the registered project without inventing a caller session.
		*/
		panelContext(workspaceId, mainDirectory) {
			const projectRoot = this.projectPath(workspaceId, mainDirectory);
			return {
				workspaceId,
				projectRoot,
				source: "panel",
				callId: randomUUID(),
				callerSessionId: null,
				callerRef: null,
				permissions: {
					mode: "workspace-write",
					workspaceRoot: projectRoot
				}
			};
		}
		/** Return an established address refusal before invoking the owner of the mutation.
		*/
		panelOperation(workspaceId, mainDirectory, execute) {
			let context;
			try {
				context = this.panelContext(workspaceId, mainDirectory);
			} catch (error) {
				if (!(error instanceof OperationRefusal)) throw error;
				const callId = randomUUID();
				return diagnosticOperation({ path: "src/dsh-integration/service.ts" }, {
					workspaceId,
					callId
				}, async () => {
					const problem = operationProblem({ callId }, error);
					diagnosticEvent("operation.result", {
						outcome: "rejected",
						problem
					});
					return {
						operationStatus: "rejected",
						problem
					};
				}, () => "operation.rejected");
			}
			return execute(context);
		}
		/**
		* Select only a fully read, unambiguous open task without history or material projections.
		*/
		async openTaskForAgent(context, signal, { allowEmpty = false, legacyTitles = "always" } = {}) {
			const snapshot = await readTaskSnapshot(this.ctx.fs, context.projectRoot, signal, false, legacyTitles);
			const refusal = taskSnapshotRefusal(snapshot);
			if (refusal) throw refusal;
			const task = snapshot.tasks[0];
			if (!task && !allowEmpty) throw withUiMessage(new OperationRefusal("not-found", "No task is open in the calling project"), ownMessage({ key: "reasonNoTaskIsOpenInTheCallingProject" }));
			return task;
		}
		/** Expose only established query outcomes. DSH retains cancellation and delivery failures.
		*/
		agentReadResult(context, read) {
			return this.forCall(context, async () => {
				try {
					return {
						operationStatus: "confirmed",
						value: await read()
					};
				} catch (error) {
					if (!(error instanceof OperationRefusal)) throw error;
					return {
						operationStatus: "rejected",
						problem: operationProblem(context, error)
					};
				}
			});
		}
		/** Request a complete catalog in the caller's registered project.
		*/
		listTemplatesForAgent(context, signal) {
			return this.agentReadResult(context, () => listProcessTemplates(this.ctx.fs, context.projectRoot, signal));
		}
		/** Project only the agreed definition fields, preserving stage order and optional description.
		*/
		readTemplateForAgent(context, processId, signal) {
			return this.agentReadResult(context, async () => {
				const { id, definition } = await readProcessTemplate(this.ctx.fs, context.projectRoot, processId, signal);
				return {
					id,
					name: definition.name,
					language: definition.language,
					steps: definition.steps.map(({ id, title, description, role, model }) => ({
						id,
						title,
						...description === void 0 ? {} : { description },
						role,
						model: {
							provider: model.provider,
							model: model.model,
							reasoningEffort: model.reasoningEffort
						}
					}))
				};
			});
		}
		/** Return the shared publication outcome before any independent project refresh.
		*/
		createTaskForAgent(context, request, signal) {
			return this.forCall(context, async () => {
				try {
					const assistant = this.assistants.caller(this.ctx, context, this.callers.get(context.callerRef));
					if (assistant?.created || assistant?.creating) throw new OperationRefusal("state-conflict", "This task assistant is already associated with a creation request");
					if (assistant) assistant.creating = true;
					try {
						const value = await createTask(this.ctx.fs, this.ctx.subprocess, context.projectRoot, request, this.config, signal, readProject, assistant?.preparation);
						if (assistant) this.assistants.created(assistant, value.taskIdentifier);
						return {
							operationStatus: "confirmed",
							value
						};
					} finally {
						if (assistant) assistant.creating = false;
					}
				} catch (error) {
					signal.throwIfAborted();
					if (error instanceof TaskCreationRefusal || error instanceof OperationRefusal) {
						const problem = operationProblem(context, error);
						return {
							operationStatus: "rejected",
							problem: {
								...problem,
								message: `This request did not create a task. ${problem.message}`
							}
						};
					}
					if (error instanceof Error && (error.name === "AbortError" || "code" in error && error.code === "FS_ABORTED")) throw error;
					return {
						operationStatus: "unknown",
						problem: operationProblem(context, new Error("Could not confirm task creation after a file system error.", { cause: error })),
						verification: {
							operation: "task",
							workspaceId: context.workspaceId,
							taskId: request.taskIdentifier
						}
					};
				}
			}, { taskId: request.taskIdentifier });
		}
		/** Select only the requested task's public fields without reconciling runs.
		*/
		getTaskForAgent(context, taskId, signal) {
			return this.agentReadResult(context, async () => {
				const task = await lookupTask(this.ctx.fs, context.projectRoot, taskId, signal);
				return {
					taskId: task.taskId,
					title: task.title,
					status: task.status,
					stepStates: task.stepStates.map(({ id, status }) => ({
						id,
						status
					}))
				};
			});
		}
		/**
		* Read the actual current stage; the panel's last-done selection is irrelevant.
		*/
		stepForAgent(context, signal) {
			return this.forCall(context, () => readResult(context, async () => (await this.openTaskForAgent(context, signal, { legacyTitles: "on-conflict" })).steps.find((step) => step.status === "current")?.id ?? null));
		}
		/**
		* Read the unchanged framework description from its settings owner.
		*/
		readHelpDescription() {
			return aicraftIntroduction;
		}
		/**
		* Read the mandatory explanation independently of task or execution state.
		*/
		readHelpResultNotes() {
			return agentResultNotes;
		}
		/**
		* Return fresh help for the trusted actual caller without reading or admitting task work.
		*/
		helpForAgent(context, catalog, signal) {
			return this.forCall(context, () => readResult(context, async () => {
				signal.throwIfAborted();
				const agent = context.callerRef && this.callers.get(context.callerRef);
				if (!agent || agent.session.id !== context.callerSessionId) throw withUiMessage(new OperationRefusal("access-denied", "AICraft help requires the actual calling agent"), ownMessage({ key: "reasonAICraftHelpRequiresTheActualCallingAgent" }));
				const result = readAgentHelp(() => this.readHelpDescription(), () => catalog(agent), () => this.readHelpResultNotes());
				signal.throwIfAborted();
				return result;
			}));
		}
		/** The same task-state owner serves panel and actual agent callers.
		*/
		changeTask(context, taskId, operation, stepId, signal, fromStepId, expected) {
			return this.forCall(context, async () => {
				return mutationResult(context, {
					workspaceId: context.workspaceId,
					taskId,
					operation: "task"
				}, (progress) => updateTask(this.ctx.fs, this.ctx.subprocess, context.projectRoot, taskId, operation, stepId, this.config, signal, fromStepId, (run) => this.runs.isActive(run, context), readProject, progress, () => this.runs.hasCallerActivity(context, signal), expected));
			}, {
				taskId,
				stepId: stepId ?? void 0
			});
		}
		/**
		* START_METHOD_AicraftService.project
		* Read project readiness, process choices, current branch and task state.
		* @param workspaceId - Registered DSH project identity.
		* @param signal - Caller cancellation.
		* @returns Project state suitable for creation controls.
		*/
		async project(workspaceId, mainDirectory, signal) {
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.project"
			}, { workspaceId }, async () => {
				const cwd = this.projectPath(workspaceId, mainDirectory);
				await this.runs.reconcile(cwd);
				return readProject(this.ctx.fs, this.ctx.subprocess, cwd, this.config, signal);
			});
		}
		/**
		* Read the open task ID and all saved stages with their actual states.
		*/
		projectForAgent(context, signal) {
			return this.forCall(context, () => readResult(context, async () => {
				const task = await this.openTaskForAgent(context, signal, { allowEmpty: true });
				return {
					openTaskId: task?.id ?? null,
					steps: task?.steps.map((step) => ({
						id: step.id,
						description: step.description ?? `Execute the assignment for stage '${step.id}' using role '${step.role}'.`,
						status: step.status
					})) ?? []
				};
			}));
		}
		/**
		* Apply a guarded agent transition through the common task owner and original selected task.
		*/
		async moveStepForAgent(context, action, expectedStep, targetStep, signal) {
			return this.forCall(context, async () => {
				const selected = await readResult(context, async () => {
					if (![
						"complete",
						"skip",
						"goto",
						"return"
					].includes(action) || action !== "goto" && expectedStep === null || (["goto", "return"].includes(action) ? !targetStep : targetStep !== void 0)) throw withUiMessage(new OperationRefusal("invalid-input", "expectedStep and targetStep do not match the selected action"), ownMessage({ key: "reasonExpectedStepAndTargetStepDoNotMatchTheSelectedAction" }));
					return await this.openTaskForAgent(context, signal);
				});
				if (selected.operationStatus !== "confirmed") return selected;
				return this.changeTask(context, selected.value.id, action, action === "complete" || action === "skip" ? expectedStep : targetStep, signal, action === "return" ? expectedStep : void 0, { expectedStep });
			});
		}
		/**
		* Resolve the open task once before the shared owner rechecks its identity under lock.
		*/
		async closeTaskForAgent(context, signal) {
			return this.forCall(context, async () => {
				const selected = await readResult(context, async () => await this.openTaskForAgent(context, signal));
				if (selected.operationStatus !== "confirmed") return selected;
				return this.changeTask(context, selected.value.id, "close", null, signal);
			});
		}
		/**
		* START_METHOD_AicraftService.materials
		* List documents in the selected project, independently of the chat session.
		*/
		materials(workspaceId, mainDirectory, taskId, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.materials"
			}, {
				workspaceId,
				taskId
			}, () => this.projectPath(workspaceId, mainDirectory));
			return listMaterials(this.ctx.fs, cwd, taskId, signal);
		}
		/**
		* START_METHOD_AicraftService.material
		* Read one project material without modifying it.
		*/
		async material(workspaceId, mainDirectory, path, signal) {
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.material"
			}, { workspaceId }, async () => {
				const cwd = this.projectPath(workspaceId, mainDirectory);
				const document = await readMaterial(this.ctx.fs, cwd, path, signal);
				const snapshot = await readTaskSnapshot(this.ctx.fs, cwd, signal, false);
				return {
					...document,
					readOnly: snapshot.openTasks.length > 1
				};
			});
		}
		/**
		* START_METHOD_AicraftService.projectRules
		* Open shared project rules, adopting the current filename on explicit request.
		*/
		projectRules(workspaceId, mainDirectory, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.projectRules"
			}, { workspaceId }, () => this.projectPath(workspaceId, mainDirectory));
			return openProjectRules(this.ctx.fs, cwd, this.config.lockWaitMs, signal);
		}
		/**
		* START_METHOD_AicraftService.saveMaterial
		* Save existing Markdown with an optimistic file version guard.
		*/
		saveMaterial(workspaceId, mainDirectory, path, text, version, signal) {
			return this.panelOperation(workspaceId, mainDirectory, (context) => this.saveMaterialForCall(context, path, text, version, signal));
		}
		/** Connect versioned material saving to the common mutation result.
		*/
		saveMaterialForCall(context, path, text, version, signal) {
			return this.forCall(context, async () => {
				return mutationResult(context, {
					workspaceId: context.workspaceId,
					taskId: "",
					operation: "material",
					path
				}, (progress) => saveMaterial(this.ctx.fs, context.projectRoot, path, text, version, this.config.lockWaitMs, signal, progress));
			}, {});
		}
		/**
		* START_METHOD_AicraftService.setStepModel
		* Save the model used by subsequent runs of this task step.
		*/
		async setStepModel(workspaceId, mainDirectory, taskId, stepId, model, signal) {
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.setStepModel"
			}, {
				workspaceId,
				taskId,
				stepId
			}, async () => {
				const cwd = this.projectPath(workspaceId, mainDirectory);
				await setStepModel(this.ctx.fs, this.config.lockWaitMs, this.runs.isActive, cwd, taskId, stepId, model, signal, (model, signal) => resolveModel(this.ctx, model, signal));
				return readProject(this.ctx.fs, this.ctx.subprocess, cwd, this.config, signal);
			});
		}
		/**
		* START_METHOD_AicraftService.deleteStepMaterials
		* Delete step outputs only after the panel's explicit confirmation.
		*/
		async deleteStepMaterials(workspaceId, mainDirectory, taskId, stepId, signal) {
			return diagnosticOperation({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.deleteStepMaterials"
			}, {
				workspaceId,
				taskId,
				stepId
			}, async () => {
				const cwd = this.projectPath(workspaceId, mainDirectory);
				await deleteStepMaterials(this.ctx.fs, this.config.lockWaitMs, this.runs.isActive, cwd, taskId, stepId, signal);
				return readProject(this.ctx.fs, this.ctx.subprocess, cwd, this.config, signal);
			});
		}
		/**
		* START_METHOD_AicraftService.settings
		* Read editable project process templates and available roles.
		*/
		settings(workspaceId, mainDirectory, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.settings"
			}, { workspaceId }, () => this.projectPath(workspaceId, mainDirectory));
			return readSettings(this.ctx.fs, cwd, signal);
		}
		/**
		* START_METHOD_AicraftService.saveProcess
		* Persist a project process template without changing existing tasks.
		*/
		saveProcess(workspaceId, mainDirectory, id, definition, version, templateLanguage, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.saveProcess"
			}, { workspaceId }, () => this.projectPath(workspaceId, mainDirectory));
			return saveProcess(this.ctx.fs, cwd, id, definition, version, this.config.lockWaitMs, signal, templateLanguage);
		}
		/**
		* START_METHOD_AicraftService.saveRole
		* Save project role instructions without replacing stale edits.
		*/
		saveRole(workspaceId, mainDirectory, id, text, version, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.saveRole"
			}, { workspaceId }, () => this.projectPath(workspaceId, mainDirectory));
			return saveRole(this.ctx.fs, cwd, id, text, version, this.config.lockWaitMs, signal);
		}
		/**
		* START_METHOD_AicraftService.deleteRole
		* Remove the selected role instruction after version and access checks.
		*/
		deleteRole(workspaceId, mainDirectory, id, version, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.deleteRole"
			}, { workspaceId }, () => this.projectPath(workspaceId, mainDirectory));
			return deleteRole(this.ctx.fs, cwd, id, version, this.config.lockWaitMs, signal);
		}
		/**
		* START_METHOD_AicraftService.stepPrompt
		* Read or create the editable step prompt, preserving the owner's publication outcome at the Remote boundary.
		*/
		async stepPrompt(workspaceId, mainDirectory, taskId, stepId, signal) {
			const context = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.stepPrompt"
			}, {
				workspaceId,
				taskId,
				stepId
			}, () => this.panelContext(workspaceId, mainDirectory));
			const path = `.aicraft/tasks/${taskId}/${stepId}/input-prompt.md`;
			const result = await mutationResult(context, {
				workspaceId,
				taskId,
				operation: "material",
				path
			}, async (progress) => {
				const text = await openStepPrompt(this.ctx.fs, this.config.lockWaitMs, context.projectRoot, taskId, stepId, signal, void 0, {
					submitting: () => progress.submitting(),
					confirmed: (document) => progress.confirmed(document.text),
					lastConfirmed: (state) => progress.lastConfirmed?.(state)
				});
				progress.confirmed(text);
			});
			if (result.operationStatus === "confirmed") return result.value;
			throw new RemoteError("aicraft/prompt-not-confirmed", result.operationStatus === "unknown" ? `${result.problem.message} Outcome unknown. Check the original assignment at ${path}; do not repeat the change.` : result.problem.message, result);
		}
		/**
		* START_METHOD_AicraftService.defaultStepPrompt
		* Generate default editor text without saving; preserve the loaded file version.
		*/
		defaultStepPrompt(workspaceId, mainDirectory, taskId, stepId, version, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.defaultStepPrompt"
			}, {
				workspaceId,
				taskId,
				stepId
			}, () => this.projectPath(workspaceId, mainDirectory));
			return defaultStepPrompt(this.ctx.fs, this.config.lockWaitMs, cwd, taskId, stepId, version, signal);
		}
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
		startStep(workspaceId, mainDirectory, taskId, stepId, model, attemptId, signal) {
			return this.panelOperation(workspaceId, mainDirectory, (context) => this.runs.start(context, taskId, stepId, attemptId, model, signal, "standalone"));
		}
		/**
		* START_METHOD_AicraftService.startStepForAgent
		* Authorized agent entry using the selected native launch kind.
		*/
		async startStepForAgent(context, expectedStep, attemptId, signal, kind = "spawn-in-process") {
			return this.forCall(context, async () => {
				const selected = await readResult(context, async () => await this.openTaskForAgent(context, signal));
				if (selected.operationStatus !== "confirmed") return selected;
				let assistant;
				try {
					assistant = this.assistants.caller(this.ctx, context, this.callers.get(context.callerRef));
				} catch (error) {
					if (!(error instanceof OperationRefusal)) throw error;
					return {
						operationStatus: "rejected",
						problem: operationProblem(context, error)
					};
				}
				if (assistant && (kind !== "standalone" || assistant.created?.taskId !== selected.value.id)) return {
					operationStatus: "rejected",
					problem: operationProblem(context, new OperationRefusal("state-conflict", !assistant.created ? "The task assistant has no confirmed task" : kind !== "standalone" ? "The task assistant requires standalone=true" : "The open task differs from the task created by this assistant"))
				};
				const original = assistant ? {
					...context,
					assistantTaskId: assistant.created.taskId
				} : context;
				return this.forCall(original, () => this.runs.start(original, selected.value.id, expectedStep, attemptId, null, signal, kind, assistant ? (run) => this.assistants.launched(assistant, run) : void 0), {
					taskId: selected.value.id,
					stepId: expectedStep
				});
			});
		}
		/** START_METHOD_AicraftService.run
		* Read one attempt without reconciliation or execution.
		*/
		run(workspaceId, mainDirectory, taskId, runId, attemptId, expectedWorkspaceId, messageRef, signal) {
			const context = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.run"
			}, {
				workspaceId,
				taskId,
				runId: runId ?? void 0
			}, () => this.panelContext(workspaceId, mainDirectory));
			return this.observeRunForCall(context, taskId, runId, attemptId, expectedWorkspaceId, messageRef, signal);
		}
		/** Route either transport to the shared saved-attempt observation.
		*/
		observeRunForCall(context, taskId, runId, attemptId, expectedWorkspaceId, messageRef, signal) {
			return this.forCall(context, async () => {
				return this.runs.observe(context, taskId, {
					...runId === null ? {} : { runId },
					...attemptId === null ? {} : { attemptId }
				}, signal, expectedWorkspaceId ?? void 0, messageRef ?? void 0);
			}, {
				taskId,
				runId: runId ?? void 0
			});
		}
		/**
		* Read one original attempt of the selected open task without choosing a later run.
		*/
		async checkRunForAgent(context, runId, attemptId, signal) {
			return this.forCall(context, async () => {
				const selected = await readResult(context, async () => {
					if (runId === void 0 === (attemptId === void 0)) throw withUiMessage(new OperationRefusal("invalid-input", "Specify exactly one runId or attemptId"), ownMessage({ key: "reasonSpecifyExactlyOneRunIdOrAttemptId" }));
					return await this.openTaskForAgent(context, signal);
				});
				if (selected.operationStatus !== "confirmed") return selected;
				const result = await this.observeRunForCall(context, selected.value.id, runId ?? null, attemptId ?? null, null, null, signal);
				if (result.operationStatus !== "confirmed") return result;
				const observed = result.value;
				if (observed.availability.executor.state === "unavailable" || !observed.activity.selected.complete) {
					const reason = observed.availability.executor.reason ?? (observed.activity.selected.reasons.join("; ") || "The executor source could not be completely observed");
					return {
						operationStatus: "unknown",
						problem: operationProblem(context, new Error(reason)),
						verification: {
							workspaceId: context.workspaceId,
							taskId: selected.value.id,
							operation: "run",
							...runId === void 0 ? { attemptId } : { runId }
						},
						lastConfirmedState: {
							runId: observed.link.id,
							stepId: observed.link.stepId,
							...observed.link.dispatch === void 0 || observed.link.dispatch.phase === "accepted" || observed.availability.executor.state === "available" ? { sessionId: observed.link.sessionId } : {},
							initialAssignmentStatus: observed.initialOutcome.state,
							conversationActivity: observed.activity.selected.state
						}
					};
				}
				return result;
			});
		}
		/**
		* START_METHOD_AicraftService.prepare
		* Prepare missing project files without overwriting existing materials.
		* @param workspaceId - Registered DSH project identity.
		* @param signal - Caller cancellation.
		* @returns Updated project state.
		*/
		prepare(workspaceId, mainDirectory, request, signal) {
			const cwd = diagnosticAdmission({
				path: "src/dsh-integration/service.ts",
				method: "AicraftService.prepare"
			}, { workspaceId }, () => this.projectPath(workspaceId, mainDirectory));
			return prepareProject(this.ctx.fs, this.ctx.subprocess, cwd, this.config, signal, request, readProject);
		}
		/**
		* START_METHOD_AicraftService.createTask
		* Create one open task in the selected project.
		* @param workspaceId - Registered DSH project identity.
		* @param request - Task title, selected process and requirements.
		* @param signal - Caller cancellation.
		* @returns Publication confirmation; full project state is read separately.
		*/
		async createTask(workspaceId, mainDirectory, request, signal) {
			try {
				let cwd;
				try {
					cwd = diagnosticAdmission({
						path: "src/dsh-integration/service.ts",
						method: "AicraftService.createTask"
					}, {
						workspaceId,
						taskId: request.taskIdentifier
					}, () => this.projectPath(workspaceId, mainDirectory));
				} catch (error) {
					if (!(error instanceof OperationRefusal)) throw error;
					throw new TaskCreationRefusal(request.taskIdentifier, error, false);
				}
				return await createTask(this.ctx.fs, this.ctx.subprocess, cwd, request, this.config, signal, readProject);
			} catch (error) {
				throw creationFailure(error);
			}
		}
		/**
		* START_METHOD_AicraftService.workspaceForAgent
		* Resolve the registered project matching the calling agent's working directory.
		*/
		workspaceForAgent(agent) {
			return workspaceForAgent(this.ctx, agent);
		}
		/**
		* START_METHOD_AicraftService.completeStep
		* Complete the current step and select the next pending stage without closing the task.
		* @param workspaceId - Registered project.
		* @param taskId - Current task identity.
		* @param stepId - Current running stage.
		* @param signal - Caller cancellation.
		* @returns Updated project state.
		*/
		completeStep(workspaceId, mainDirectory, taskId, stepId, signal) {
			return this.panelOperation(workspaceId, mainDirectory, (context) => this.changeTask(context, taskId, "complete", stepId, signal));
		}
		/**
		* START_METHOD_AicraftService.goToStep
		* Select a step without resetting the other stages; the previous current stage becomes pending.
		*/
		goToStep(workspaceId, mainDirectory, taskId, stepId, signal) {
			return this.panelOperation(workspaceId, mainDirectory, (context) => this.changeTask(context, taskId, "goto", stepId, signal));
		}
		/**
		* START_METHOD_AicraftService.returnStep
		* Return from a row to an eligible earlier step, preserving excluded stages and materials.
		*/
		returnStep(workspaceId, mainDirectory, taskId, fromStepId, stepId, signal) {
			return this.panelOperation(workspaceId, mainDirectory, (context) => this.changeTask(context, taskId, "return", stepId, signal, fromStepId));
		}
		/**
		* START_METHOD_AicraftService.skipStep
		* Skip the current step and select the next pending stage, keeping all materials.
		*/
		skipStep(workspaceId, mainDirectory, taskId, stepId, signal) {
			return this.panelOperation(workspaceId, mainDirectory, (context) => this.changeTask(context, taskId, "skip", stepId, signal));
		}
		/**
		* START_METHOD_AicraftService.closeTask
		* Close a task without deleting materials or performing Git mutations.
		* @param workspaceId - Registered project.
		* @param taskId - Current task identity.
		* @param signal - Caller cancellation.
		* @returns Updated project state.
		*/
		closeTask(workspaceId, mainDirectory, taskId, signal) {
			return this.panelOperation(workspaceId, mainDirectory, (context) => this.changeTask(context, taskId, "close", null, signal));
		}
		/**
		* START_METHOD_AicraftService.reopenTask
		* Reopen a closed task without resetting stages, artifacts or executor history.
		*/
		reopenTask(workspaceId, mainDirectory, taskId, signal) {
			return this.panelOperation(workspaceId, mainDirectory, (context) => this.changeTask(context, taskId, "reopen", null, signal));
		}
	};
})();
/**
* START_METHOD_resolveModel
* Resolve the explicit model assignment with DSH without substituting a default route.
*/
async function resolveModel(ctx, assignment, signal) {
	return diagnosticOperation({
		path: "src/dsh-integration/service.ts",
		method: "resolveModel"
	}, {}, async () => {
		const selection = {
			provider: assignment.provider,
			model: assignment.model,
			...assignment.reasoningEffort === null ? {} : { reasoningEffort: ReasoningEffortId(assignment.reasoningEffort) }
		};
		const resolved = await ctx.llm.resolveCallConfig(selection, signal);
		return {
			provider: resolved.provider,
			model: resolved.model,
			reasoningEffort: resolved.reasoningEffort ?? null
		};
	});
}
/** Translate only a refusal proven by the task publication owner.
*/
function creationFailure(error) {
	if (error instanceof TaskCreationRefusal) return new RemoteError("aicraft/task-not-created", error.message, {
		taskIdentifier: error.taskIdentifier,
		outcome: "not-created",
		...error.blockedByOpenTasks ? { blockedByOpenTasks: true } : {},
		...messageOf(error) ? { uiMessage: messageOf(error) } : {}
	}, { cause: error });
	return error;
}
//#endregion
//#region .build/host/dsh-integration/config.js
/**
* FILE: plugin/src/dsh-integration/config.ts
* DESCRIPTION: Define profile appearance and deployment limits for Git reads and project writer locks
*/
/** Resolve old profiles without writing a migration.*/
const projectSelection = Schema.union([
	Schema.object({ kind: Schema.const("unset") }),
	Schema.object({ kind: Schema.const("cleared") }),
	Schema.object({
		kind: Schema.const("project"),
		workspaceId: Schema.string().required()
	})
]).default({ kind: "unset" });
/** Store a deliberate empty selection separately from model defaults.*/
const assistantModel = Schema.union([Schema.object({ kind: Schema.const("unset") }), Schema.object({
	kind: Schema.const("selected"),
	provider: Schema.string().required(),
	model: Schema.string().required(),
	reasoningEffort: Schema.union([Schema.string(), Schema.const(null)]).default(null)
})]).default({ kind: "unset" });
/** Declare the profile preference and validate operation limits before plugin activation.*/
const Config = Schema.object({
	/** Persist the live profile appearance preference.*/
	oneCDark: Schema.boolean().default(false).volatile(),
	/** Persist a single opt-in choice for the DSH profile.*/
	calculateDeepSeekCost: Schema.boolean().default(false).volatile(),
	/** Persist explicit panel selection in the profile.*/
	projectSelection: projectSelection.volatile(),
	assistantModel: assistantModel.volatile(),
	assistantInstruction: Schema.string().default("").volatile(),
	gitTimeoutMs: Schema.natural().min(1).max(2147483647).default(1e4),
	gitGraceMs: Schema.natural().min(1).max(2147483647).default(1e3),
	lockWaitMs: Schema.natural().min(1).max(2147483647).default(1e4)
});
//#endregion
//#region .build/host/index.js
/** Stable AICraft server plugin name. */
const name = "dsh-aicraft";
/**
* START_METHOD_apply
* Install the AICraft server service.
* @param ctx - Owning Cordis plugin context.
* @param config - Validated deployment limits.
*/
function apply(ctx, config) {
	ctx.inject(["settings"], (owner) => {
		owner.effect(() => owner.settings.configure({ auto: false }), "aicraft: custom settings page");
	});
	ctx.plugin(AicraftService, config);
	ctx.on("loader/volatile-update", (paths) => {
		if (paths.some((path) => path[0] === "calculateDeepSeekCost")) ctx.get("aicraft")?.applyCostPreference(config.calculateDeepSeekCost.get());
	});
	ctx.inject(["agentPresets"], installEdtMcpPreset);
	ctx.inject([
		"tools",
		"aicraft",
		"sandboxPolicy"
	], registerAgentTools);
	console.log("[dsh-aicraft] plugin loaded");
}
//#endregion
export { AicraftService, Config, apply, diagnosticContext, diagnosticRunSettlement, name, observeDiagnostics };
