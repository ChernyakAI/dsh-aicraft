/**
 * FILE: plugin/src/dsh-integration/edt-mcp-group.ts
 * DESCRIPTION: Own the EDT-MCP manager scope and publish its connection-owned capabilities
 */
import { Service, symbols, type Context, type Plugin } from '@deepseek-ai/cordis'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { pathToFileURL } from 'node:url'
import { hostRequire } from './edt-mcp-preset.ts'
import type { McpManager } from './mcp-profile.ts'

type PromptSection = Parameters<Context['systemPrompt']['section']>[0]
interface ResourceProvider {
  request(...args: unknown[]): Promise<unknown>
}
interface Resources {
  register(server: string, provider: ResourceProvider): () => void
}
interface Publication<T> {
  source: T
  dispose: () => void
}
interface View {
  ctx: Context
  tools: Map<string, Publication<ToolDefinition>>
  resources: Map<string, Publication<ResourceProvider>>
  prompts: Map<string, Publication<PromptSection>>
}

/** Relay registrations only while their owning native client instance is alive.*/
class Captures<T> {
  readonly values = new Map<string, T>()

  /** Tie one captured registration to its actual Cordis caller's lifetime.*/
  register(ctx: Context, name: string, value: T, refresh: () => void): () => void {
    return ctx.effect(() => {
      this.values.set(name, value)
      refresh()
      return () => {
        if (this.values.get(name) === value) this.values.delete(name)
        refresh()
      }
    }, `AICraft MCP capture: ${name}`)
  }
}

/** Create one native manager in a scope no chat inherits.*/
export async function mountEdtMcpGroup(ctx: Context, access: EdtMcpAccess) {
  const host = hostRequire()
  const managerEntry = host.resolve('@deepseek-ai/dsh-mcp-manager')
  const [{ default: Manager }, { createScope }] = await Promise.all([
    import(pathToFileURL(managerEntry).href) as Promise<{ default: Plugin }>,
    import(pathToFileURL(host.resolve('@deepseek-ai/dsh-scope')).href) as Promise<{
      createScope(ctx: Context, key: object): { ctx: Context; dispose(): Promise<void> }
    }>,
  ])
  const key = {}
  const group = createScope(ctx, key)
  const resources = new Captures<ResourceProvider>()
  const prompts = new Captures<PromptSection>()
  const toolOwners = new WeakMap<ToolDefinition, string>()
  const refresh = () => access.schedule()
  class LocalTools extends Service {
    constructor(ctx: Context) { super(ctx, 'tools') }
    /** Keep the native scoped registration and attribute it to the calling MCP client fiber.
     */
    register(definition: ToolDefinition): () => void {
      const owner: unknown = this.ctx.fiber.config?.serverName
      if (typeof owner !== 'string') throw new Error('MCP tool registration has no server owner')
      const caller = this.ctx.isolate('tools', ctx[symbols.isolate].tools)
      toolOwners.set(definition, owner)
      return caller.get('tools')!.register(definition)
    }
  }
  class LocalResources extends Service {
    constructor(ctx: Context) { super(ctx, 'mcpResources') }
    /** Capture the native MCP client's provider in the private group.*/
    register(name: string, provider: ResourceProvider) { return resources.register(this.ctx, name, provider, refresh) }
  }
  class LocalPrompt extends Service {
    constructor(ctx: Context) { super(ctx, 'systemPrompt') }
    /** Preserve the host prompt section order for the native client's registration.*/
    getSectionOrder(name: Parameters<Context['systemPrompt']['getSectionOrder']>[0]) {
      return ctx.systemPrompt.getSectionOrder(name)
    }
    /** Capture the connection's literal instruction in the private group.*/
    section(section: PromptSection) { return prompts.register(this.ctx, section.name, section, refresh) }
  }
  try {
    const isolated = group.ctx.isolate('mcpManager').isolate('mcpResources').isolate('systemPrompt').isolate('tools')
    await isolated.plugin(LocalTools)
    await isolated.plugin(LocalResources)
    await isolated.plugin(LocalPrompt)
    await isolated.plugin(Manager)
    const manager = isolated.get('mcpManager') as McpManager | undefined
    const ambient = ctx.get('mcpManager') as McpManager | undefined
    if (!manager || !ambient
      || (Reflect.get(manager, symbols.original) ?? manager) === (Reflect.get(ambient, symbols.original) ?? ambient)) {
      throw new Error('The MCP group manager was not isolated')
    }
    const detach = access.connect(ctx, key, ambient, resources, prompts, toolOwners)
    return {
      manager,
      ambient,
      /** Withdraw chat publications before disposing the isolated manager.*/
      async dispose() {
        detach()
        await group.dispose()
      },
    }
  } catch (error) {
    await group.dispose()
    throw error
  }
}

/** Project active native registrations into the supported agents' own scopes.*/
export class EdtMcpAccess {
  private group?: {
    ctx: Context
    key: object
    ambient: McpManager
    resources: Captures<ResourceProvider>
    prompts: Captures<PromptSection>
    toolOwners: WeakMap<ToolDefinition, string>
  }
  private readonly views = new Set<View>()
  private servers = new Set<string>()
  private scheduled = false

  /** Observe the native registrations backing every publication.*/
  connect(ctx: Context, key: object, ambient: McpManager, resources: Captures<ResourceProvider>, prompts: Captures<PromptSection>,
    toolOwners: WeakMap<ToolDefinition, string>): () => void {
    const group = { ctx, key, ambient, resources, prompts, toolOwners }
    this.group = group
    const stop = ctx.on('tools/change', () => this.schedule())
    const lifetime = new AbortController()
    void (async () => {
      for await (const _ of ambient.watch(lifetime.signal)) this.schedule()
    })().catch(() => {
      if (!lifetime.signal.aborted && this.group === group) this.setServers([])
    })
    return () => {
      stop()
      lifetime.abort()
      if (this.group === group) {
        this.group = undefined
        this.setServers([])
      }
    }
  }

  /** Follow the lifetime of one native Standard Mode or EDT-MCP agent.*/
  attach(ctx: Context): () => void {
    const view: View = { ctx, tools: new Map(), resources: new Map(), prompts: new Map() }
    this.views.add(view)
    this.refresh(view)
    return () => {
      this.views.delete(view)
      this.withdraw(view.tools)
      this.withdraw(view.resources)
      this.withdraw(view.prompts)
    }
  }

  /** Revoke synchronously so a closed publication cannot admit a later call.*/
  setServers(servers: Iterable<string>): void {
    this.servers = new Set(servers)
    this.refreshViews()
  }

  /** Clear all publications if the native registries cannot apply the current selection.*/
  private refreshViews(): void {
    try {
      for (const view of this.views) this.refresh(view)
    } catch (error) {
      this.servers.clear()
      for (const view of this.views) this.refresh(view)
      throw error
    }
  }

  /** Coalesce native tool churn without allowing stale definitions to execute.*/
  schedule(): void {
    if (this.scheduled) return
    this.scheduled = true
    queueMicrotask(() => {
      this.scheduled = false
      try { this.refreshViews() }
      catch (error) { this.group?.ctx.logger.warn(`AICraft could not publish the MCP group: ${String(error)}`) }
    })
  }

  /** Remove obsolete publications by their original source while retaining live siblings.*/
  private withdraw<T>(publications: Map<string, Publication<T>>, desired?: ReadonlyMap<string, T>): void {
    for (const [key, publication] of publications) {
      if (desired?.get(key) === publication.source) continue
      publications.delete(key)
      publication.dispose()
    }
  }

  /** Report scoped tools shadowed by another registration without inferring the owner from its name.
   */
  toolConflicts(): string[] | undefined {
    const group = this.group
    if (!this.servers.size || !group) return undefined
    const tools = group.ctx.tools
    const names = tools.definitions(group.key).filter((tool) => {
      const ambient = tools.get(tool.name)
      const owner = group.toolOwners.get(tool)
      return owner !== undefined && this.servers.has(owner) && ambient && ambient !== tool
    }).map(tool => tool.name).sort()
    return names.length ? names : undefined
  }

  /** Bind the current capability identity and withdraw stale or colliding ones.*/
  private refresh(view: View): void {
    const group = this.group
    if (!this.servers.size || !group) {
      this.withdraw(view.tools)
      this.withdraw(view.resources)
      this.withdraw(view.prompts)
      return
    }
    const ambient = new Set(group.ambient.list().filter(row => row.configured).map(row => row.name))
    const visibleServer = (name: string) => this.servers.has(name) && !ambient.has(name)
    const tools = new Map(group.ctx.tools.definitions(group.key).filter((tool) => {
      const owner = group.toolOwners.get(tool)
      return owner !== undefined && visibleServer(owner) && !group.ctx.tools.get(tool.name)
    }).map(tool => [tool.name, tool]))
    const resources = new Map([...group.resources.values].filter(([name]) => visibleServer(name)))
    const prompts = new Map([...group.prompts.values].filter(([name]) => visibleServer(name.slice('mcp:'.length))))
    this.withdraw(view.tools, tools)
    this.withdraw(view.resources, resources)
    this.withdraw(view.prompts, prompts)
    for (const [name, source] of tools) {
      if (view.tools.has(name)) continue
      const owner = group.toolOwners.get(source)!
      const publication = { source, dispose: view.ctx.tools.register({
        ...source,
        /** Recheck live ownership and access before a retained tool invocation.*/
        execute: (args, execution) => {
          if (!this.servers.has(owner) || view.tools.get(name) !== publication || group.ctx.tools.get(name)
            || group.ambient.list().some(row => row.name === owner && row.configured)
            || group.ctx.tools.get(name, group.key) !== source) throw new Error('This MCP tool is no longer available')
          return source.execute(args, execution)
        },
      }) }
      view.tools.set(name, publication)
    }
    for (const [name, source] of resources) {
      if (view.resources.has(name)) continue
      const native = view.ctx.get('mcpResources') as Resources
      const publication = { source, dispose: native.register(name, {
        /** Recheck live ownership and access before reading a retained resource.*/
        request: (...args) => {
          if (!this.servers.has(name) || view.resources.get(name) !== publication || group.resources.values.get(name) !== source
            || group.ambient.list().some(row => row.name === name && row.configured)) throw new Error('This MCP resource server is no longer available')
          return source.request(...args)
        },
      }) }
      view.resources.set(name, publication)
    }
    for (const [name, source] of prompts) {
      if (view.prompts.has(name)) continue
      view.prompts.set(name, { source, dispose: view.ctx.systemPrompt.section(source) })
    }
  }
}
