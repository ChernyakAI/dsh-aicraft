/**
 * FILE: plugin/src/dsh-integration/mcp-binding.ts
 * DESCRIPTION: Bind the current DSH context and forward native agent events to its MCP group
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { McpInstance } from '../mcp-access/instance.ts'
import { hostRequire } from './edt-mcp-preset.ts'

/** Route DSH events and invalidate consumers on source changes.*/
export class McpBinding {
  current?: McpInstance
  private readonly observers = new Set<() => void>()

  /** Subscribe before enumerating native instances on each binding.*/
  install(ctx: Context) {
    ctx.effect(() => {
      const created = ctx.on('agent/created', async ({ agent }) => { await this.forward(ctx, agent) })
      const removed = ctx.on('agent/disposed', ({ agent }) => this.current?.remove(agent))
      return () => { created(); removed() }
    }, 'aicraft: chat MCP access')
    ctx.inject(['profileContext', 'mcpManager', 'credentials', 'tools', 'systemPrompt'], (owner) => {
      owner.effect(() => {
        const instance = this.bind(owner)
        // Cordis waits for async effect setup before disposal. Install teardown immediately.
        void instance.ready.catch(async (error) => {
          owner.logger.warn('AICraft could not open the MCP group: %s', error)
          await this.unbind(instance)
        }).catch(error => owner.logger.error(error))
        return () => this.unbind(instance)
      }, 'aicraft: profile MCP connections')
    })
  }

  /** Await the replacement as well if a native creation straddles reconfiguration.*/
  private async forward(ctx: Context, agent: Agent) {
    let instance
    do {
      instance = this.current
      await instance?.attach(agent, ctx.agentPresets.composedPreset(agent.ctx))
    } while (instance !== this.current && ctx.agents.get(agent.session.id) === agent)
  }

  /** Replace the group even if its native context is reused.*/
  bind(owner: Context) {
    if (this.current) throw new Error('The previous MCP binding is still active')
    const instance = new McpInstance(owner, hostRequire(), () => this.notify())
    this.current = instance
    this.notify()
    for (const agent of owner.agents.list()) {
      void this.forward(owner, agent).catch(error => owner.logger.warn('AICraft could not attach MCP access: %s', error))
    }
    return instance
  }

  /** Clear identity synchronously before waiting for native cleanup.*/
  async unbind(instance: McpInstance) {
    if (this.current !== instance) return
    this.current = undefined
    const cleanup = instance.dispose()
    this.notify()
    await cleanup
  }

  private notify() { for (const notify of this.observers) notify() }

  /** Invalidate material discovery on source and settings changes.*/
  observe(notify: () => void) {
    this.observers.add(notify)
    return () => { this.observers.delete(notify) }
  }

  /** Follow the active source across asynchronous startup.*/
  async wait() {
    let instance
    do {
      instance = this.current
      await instance?.ready
    } while (instance !== this.current)
  }
}
