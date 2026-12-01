import { r as bundledSkillSources, t as loadEdtSkillProvider } from "./edt-mcp-skills-DOFKT5sv.js";
import Schema from "@deepseek-ai/schemastery";
//#region .build/host/dsh-integration/edt-mcp-context.js
const inject = [
	"systemPrompt",
	"aicraft",
	"agents",
	"skills"
];
const Config = Schema.object({ compositionError: Schema.string() });
const instruction = `Ты работаешь с проектами на платформе «1С:Предприятие 8»: конфигурациями, расширениями, внешними отчётами и обработками. Выполняй задание своей роли.

Прежде чем предлагать или вносить изменения, выясни, где находится нужный объект: в основной конфигурации, в расширении или во внешнем файле. Если задача требует проверки в запущенной 1С, уточни, какая информационная база предназначена для этой проверки. В результате отдельно укажи, что подтверждено по исходникам и что проверено в запущенном приложении.`;
/**
* Share the confirmed turn selection between the native registry and prompt assembly.
*/
async function apply(ctx, config) {
	if (config.compositionError) throw new Error(config.compositionError);
	const { FileSystemSkillProvider } = await loadEdtSkillProvider();
	await ctx.aicraft.waitForSkillProfile();
	const activeTurns = /* @__PURE__ */ new WeakMap();
	/** Prefer the confirmed snapshot captured for the active turn.*/
	const available = (scope) => (scope && activeTurns.get(scope)) ?? ctx.aicraft.packagedSkillAvailability();
	/** Use the native scope forwarded to both lookup operations.*/
	const lookupScope = (options) => options.scope;
	const invalidators = /* @__PURE__ */ new Map();
	for (const { connectionType, ...source } of bundledSkillSources) ctx.skills.registerProvider((control) => {
		invalidators.set(connectionType, control.invalidate);
		const provider = new FileSystemSkillProvider(ctx, control, {
			...source,
			includeDefaultRoots: false,
			watch: false
		});
		return {
			name: provider.name,
			async list(options) {
				const snapshot = available(lookupScope(options));
				return snapshot.materials && snapshot[connectionType] ? provider.list(options) : [];
			},
			async get(candidate, options) {
				const snapshot = available(lookupScope(options));
				return snapshot.materials && snapshot[connectionType] ? provider.get(candidate, options) : void 0;
			}
		};
	});
	ctx.effect(() => ctx.aicraft.observeSkillAvailability(() => {
		for (const invalidate of invalidators.values()) invalidate();
	}), "aicraft: packaged skill selection");
	ctx.on("session/event", (session, event) => {
		if (event.type !== "turn/start" && event.type !== "turn/end") return;
		const agent = ctx.agents.get(session.id);
		if (agent?.session !== session) return;
		const before = available(agent);
		if (event.type === "turn/start") activeTurns.set(agent, ctx.aicraft.packagedSkillAvailability());
		else activeTurns.delete(agent);
		const after = available(agent);
		for (const { connectionType } of bundledSkillSources) if (before.materials !== after.materials || before[connectionType] !== after[connectionType]) invalidators.get(connectionType)?.();
	});
	ctx.systemPrompt.section({
		name: "aicraft-edt-mcp",
		order: ctx.systemPrompt.getSectionOrder("MCP_SERVERS"),
		interpolate: false,
		text: ({ scope }) => {
			const snapshot = available(scope);
			if (!snapshot.materials) return "";
			return snapshot["edt-mcp"] ? instruction + "\n\nЕсли в беседе доступен EDT-MCP, используй его инструменты для работы с проектом 1С, когда они нужны для задания. EDT-MCP может показывать дополнительные группы инструментов по запросу. Если нужного инструмента нет в списке, обратись к навыку `edt-mcp-project-session`, чтобы проверить, можно ли раскрыть его группу." : instruction;
		}
	});
}
//#endregion
export { Config, apply, inject };
