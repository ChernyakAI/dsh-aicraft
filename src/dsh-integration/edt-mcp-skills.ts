/**
 * FILE: plugin/src/dsh-integration/edt-mcp-skills.ts
 * DESCRIPTION: Read the installed preset's packaged skill metadata
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SkillCandidate, SkillDefinition, SkillLookupOptions, SkillProviderControl, SkillProviderObservation } from '@deepseek-ai/dsh-skill'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { bundledSkillSources, hostRequire } from './edt-mcp-preset.ts'
import type { BundledEdtMcpSkill } from '../mcp-access/mcp-profile-data.ts'

/** Resolve the same native package-only provider for the preset and the settings catalog.*/
export async function loadEdtSkillProvider() {
  const host = hostRequire()
  const web = createRequire(host.resolve('@deepseek-ai/dsh-web-app/package.json'))
  const entry = web.resolve('@deepseek-ai/dsh-skill-filesystem')
  const { FileSystemSkillProvider } = await import(pathToFileURL(entry).href) as {
    FileSystemSkillProvider: new (ctx: Context, control: SkillProviderControl,
      config: { providerName: string; bundledSkillDir: string; includeDefaultRoots: boolean; watch: boolean }) => {
      name: string
      list(options: SkillLookupOptions): Promise<SkillCandidate[] | SkillProviderObservation>
      get(candidate: SkillCandidate, options: SkillLookupOptions): Promise<SkillDefinition | undefined>
      dispose(): Promise<void>
    }
  }
  return { FileSystemSkillProvider, entry }
}

/**
 * Discover the installed package independently of any chat and retain rejected-file diagnostics.
 */
export async function readEdtMcpSkills(ctx: Context): Promise<BundledEdtMcpSkill[]> {
  const { FileSystemSkillProvider, entry } = await loadEdtSkillProvider()
  const yaml = createRequire(entry)('yaml') as { parse(source: string): unknown }
  const result = new Map<string, BundledEdtMcpSkill>()
  for (const { connectionType, ...source } of bundledSkillSources) {
    const issues: string[] = []
    // DSH also examines COMMON.md, the EDT-MCP skills' shared resource.
    const commonRulesWarning = connectionType === 'edt-mcp'
      ? `skill file ${join(source.bundledSkillDir, 'COMMON.md')} ignored: missing YAML frontmatter`
      : undefined
    // The native provider registers environment dependencies separately from its file watchers.
    const scope = ctx.plugin(function packagedSkillDiscovery() {})
    let provider: InstanceType<typeof FileSystemSkillProvider> | undefined
    try {
      const discovery = (await scope).ctx.extend({ logger: { warn(message: string) {
        if (message !== commonRulesWarning) issues.push(message)
      } } })
      provider = new FileSystemSkillProvider(discovery, { signal: new AbortController().signal, invalidate() {} },
        { ...source, includeDefaultRoots: false, watch: false })
      const observation = await provider.list({})
      if (issues.length || !Array.isArray(observation) && !observation.complete) {
        throw new Error(issues.join('\n') || 'The native packaged skill discovery is incomplete')
      }
      for (const { name, description, path } of Array.isArray(observation) ? observation : observation.candidates) {
        if (path === undefined) throw new Error(`Packaged skill ${name} has no file path`)
        const text = await readFile(path, 'utf8')
        const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
        if (!frontmatter) throw new Error(`Skill frontmatter changed during discovery: ${path}`)
        const link = z.object({ name: z.literal(name), description: z.literal(description),
          repository: z.url({ protocol: /^https?$/ }).optional() }).parse(yaml.parse(frontmatter[1]!))
        if (result.has(name)) throw new Error(`Duplicate packaged skill ${name}`)
        result.set(name, { name, description, ...(link.repository === undefined ? {} : { repository: link.repository }) })
      }
    } finally {
      try { await provider?.dispose() }
      finally { await scope.dispose() }
    }
  }
  return [...result.values()].sort((left, right) => left.name.localeCompare(right.name))
}
