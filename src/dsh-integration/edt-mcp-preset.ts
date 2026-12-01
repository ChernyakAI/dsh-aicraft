/**
 * FILE: plugin/src/dsh-integration/edt-mcp-preset.ts
 * DESCRIPTION: Declare the EDT-MCP preset using the installed Standard Mode composition
 */
import type { Context } from '@deepseek-ai/cordis'
import type { PresetDefinition } from '@deepseek-ai/dsh-agent-preset-registry'
import { realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const preset = { id: 'aicraft-edt-mcp', name: 'Работа через EDT-MCP',
  description: 'General guidance for working with 1C and bundled EDT-MCP and Vanessa Automation skills. Materials are available when “Connect tools for 1C” and “Use the preconfigured preset” are enabled. Skills require an enabled connection of their type.' } as const

/** Use the same packaged roots for the native registry and the settings catalog.*/
export const bundledSkillSources = [
  { connectionType: 'edt-mcp', providerName: 'aicraft-edt-mcp-bundled',
    bundledSkillDir: fileURLToPath(new URL('../skills/edt-mcp', import.meta.url)) },
  { connectionType: 'vanessa-automation', providerName: 'aicraft-vanessa-automation-bundled',
    bundledSkillDir: fileURLToPath(new URL('../skills/vanessa-automation', import.meta.url)) },
] as const

/** Resolve runtime components from the running DSH entry point.*/
export function hostRequire() {
  if (!process.argv[1]) throw new Error('The DSH host has no entry point for package resolution')
  return createRequire(realpathSync(process.argv[1]))
}

/** Retain the stock condition expressions and their original DSH package resolution base.*/
async function standardDefinition() {
  const host = hostRequire()
  const webManifest = host.resolve('@deepseek-ai/dsh-web-app/package.json')
  const baseUrl = pathToFileURL(webManifest).href
  const web = createRequire(webManifest)
  const include = web.resolve('@deepseek-ai/cordis-plugin-include')
  const { entryListSchema } = await import(pathToFileURL(include).href)
  const yaml = createRequire(include)('js-yaml') as { load(source: string, options: { schema: unknown }): unknown }
  const patch = yaml.load(await readFile(new URL('./presets/standard.patch.yml', baseUrl), 'utf8'), { schema: entryListSchema })
  if (!Array.isArray(patch)) throw new Error('The shipped Standard Mode patch is not an entry list')
  const entry = patch.flatMap(change => Array.isArray(change?.insert) ? change.insert : [])
    .find(row => row?.name === '@deepseek-ai/dsh-agent-preset' && row.config?.id === 'standard')
  const plugins: PresetDefinition['plugins'] | undefined = entry?.config.plugins
  if (!Array.isArray(plugins) || !plugins.length) throw new Error('The shipped Standard Mode declaration has no plugins')
  return { baseUrl, plugins }
}

/** Register a restorable preset independently of its launch permission.*/
export function installEdtMcpPreset(ctx: Context): void {
  ctx.effect(async function* () {
    const component = { id: 'aicraft-edt-mcp-context', name: new URL('./edt-mcp-context.js', import.meta.url).href }
    let baseUrl = component.name
    let composition: PresetDefinition['plugins']
    try {
      const standard = await standardDefinition()
      baseUrl = standard.baseUrl
      composition = [...standard.plugins, component]
    } catch (error) {
      composition = [{ ...component, config: { compositionError: error instanceof Error ? error.message : String(error) } }]
    }
    try {
      yield await ctx.extend({ baseUrl }).agentPresets.register({
        ...preset,
        plugins: composition,
      })
    } catch (error) {
      ctx.logger.warn(`Could not compose the EDT-MCP preset: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, 'aicraft: EDT-MCP preset')
}
