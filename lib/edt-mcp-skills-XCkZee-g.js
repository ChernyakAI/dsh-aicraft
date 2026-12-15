import { createRequire } from "node:module";
import { join } from "node:path";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
//#region .build/host/dsh-integration/edt-mcp-preset.js
var __rewriteRelativeImportExtension$1 = function(path, preserveJsx) {
	if (typeof path === "string" && /^\.\.?\//.test(path)) return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function(m, tsx, d, ext, cm) {
		return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : d + ext + "." + cm.toLowerCase() + "js";
	});
	return path;
};
const preset = {
	id: "aicraft-edt-mcp",
	name: "Работа через EDT-MCP",
	description: "General guidance for working with 1C and bundled EDT-MCP and Vanessa Automation skills. Materials are available when “Connect tools for 1C” and “Use the preconfigured preset” are enabled. Skills require an enabled connection of their type."
};
/** Use the same packaged roots for the native registry and the settings catalog.*/
const bundledSkillSources = [{
	connectionType: "edt-mcp",
	providerName: "aicraft-edt-mcp-bundled",
	bundledSkillDir: fileURLToPath(new URL("../skills/edt-mcp", import.meta.url))
}, {
	connectionType: "vanessa-automation",
	providerName: "aicraft-vanessa-automation-bundled",
	bundledSkillDir: fileURLToPath(new URL("../skills/vanessa-automation", import.meta.url))
}];
/** Resolve runtime components from the running DSH entry point.*/
function hostRequire() {
	if (!process.argv[1]) throw new Error("The DSH host has no entry point for package resolution");
	return createRequire(realpathSync(process.argv[1]));
}
/** Retain the stock condition expressions and their original DSH package resolution base.*/
async function standardDefinition() {
	const webManifest = hostRequire().resolve("@deepseek-ai/dsh-web-app/package.json");
	const baseUrl = pathToFileURL(webManifest).href;
	const { parseEntryYaml } = await import(__rewriteRelativeImportExtension$1(pathToFileURL(createRequire(webManifest).resolve("@deepseek-ai/cordis-plugin-include")).href));
	const patch = parseEntryYaml(await readFile(new URL("./presets/standard.patch.yml", baseUrl), "utf8"));
	if (!Array.isArray(patch)) throw new Error("The shipped Standard Mode patch is not an entry list");
	const plugins = patch.flatMap((change) => Array.isArray(change?.insert) ? change.insert : []).find((row) => row?.name === "@deepseek-ai/dsh-agent-preset" && row.config?.id === "standard")?.config.plugins;
	if (!Array.isArray(plugins) || !plugins.length) throw new Error("The shipped Standard Mode declaration has no plugins");
	return {
		baseUrl,
		plugins
	};
}
/** Register a restorable preset independently of its launch permission.*/
function installEdtMcpPreset(ctx) {
	ctx.effect(async function* () {
		const component = {
			id: "aicraft-edt-mcp-context",
			name: new URL("./edt-mcp-context.js", import.meta.url).href
		};
		let baseUrl = component.name;
		let composition;
		try {
			const standard = await standardDefinition();
			baseUrl = standard.baseUrl;
			composition = [...standard.plugins, component];
		} catch (error) {
			composition = [{
				...component,
				config: { compositionError: error instanceof Error ? error.message : String(error) }
			}];
		}
		try {
			yield await ctx.extend({ baseUrl }).agentPresets.register({
				...preset,
				plugins: composition
			});
		} catch (error) {
			ctx.logger.warn(`Could not compose the EDT-MCP preset: ${error instanceof Error ? error.message : String(error)}`);
		}
	}, "aicraft: EDT-MCP preset");
}
//#endregion
//#region .build/host/dsh-integration/edt-mcp-skills.js
var __rewriteRelativeImportExtension = function(path, preserveJsx) {
	if (typeof path === "string" && /^\.\.?\//.test(path)) return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function(m, tsx, d, ext, cm) {
		return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : d + ext + "." + cm.toLowerCase() + "js";
	});
	return path;
};
/** Resolve the same native package-only provider for the preset and the settings catalog.*/
async function loadEdtSkillProvider() {
	const entry = createRequire(hostRequire().resolve("@deepseek-ai/dsh-web-app/package.json")).resolve("@deepseek-ai/dsh-skill-filesystem");
	const { FileSystemSkillProvider } = await import(__rewriteRelativeImportExtension(pathToFileURL(entry).href));
	return {
		FileSystemSkillProvider,
		entry
	};
}
/**
* Discover the installed package independently of any chat and retain rejected-file diagnostics.
*/
async function readEdtMcpSkills(ctx) {
	const { FileSystemSkillProvider, entry } = await loadEdtSkillProvider();
	const yaml = createRequire(entry)("yaml");
	const result = /* @__PURE__ */ new Map();
	for (const { connectionType, ...source } of bundledSkillSources) {
		const issues = [];
		const commonRulesWarning = connectionType === "edt-mcp" ? `skill file ${join(source.bundledSkillDir, "COMMON.md")} ignored: missing YAML frontmatter` : void 0;
		const scope = ctx.plugin(function packagedSkillDiscovery() {});
		let provider;
		try {
			provider = new FileSystemSkillProvider((await scope).ctx.extend({ logger: { warn(message) {
				if (message !== commonRulesWarning) issues.push(message);
			} } }), {
				signal: new AbortController().signal,
				invalidate() {}
			}, {
				...source,
				includeDefaultRoots: false,
				watch: false
			});
			const observation = await provider.list({});
			if (issues.length || !Array.isArray(observation) && !observation.complete) throw new Error(issues.join("\n") || "The native packaged skill discovery is incomplete");
			for (const { name, description, path } of Array.isArray(observation) ? observation : observation.candidates) {
				if (path === void 0) throw new Error(`Packaged skill ${name} has no file path`);
				const text = await readFile(path, "utf8");
				const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
				if (!frontmatter) throw new Error(`Skill frontmatter changed during discovery: ${path}`);
				const link = z.object({
					name: z.literal(name),
					description: z.literal(description),
					repository: z.url({ protocol: /^https?$/ }).optional()
				}).parse(yaml.parse(frontmatter[1]));
				if (result.has(name)) throw new Error(`Duplicate packaged skill ${name}`);
				result.set(name, {
					name,
					description,
					...link.repository === void 0 ? {} : { repository: link.repository }
				});
			}
		} finally {
			try {
				await provider?.dispose();
			} finally {
				await scope.dispose();
			}
		}
	}
	return [...result.values()].sort((left, right) => left.name.localeCompare(right.name));
}
//#endregion
export { installEdtMcpPreset as a, hostRequire as i, readEdtMcpSkills as n, bundledSkillSources as r, loadEdtSkillProvider as t };
