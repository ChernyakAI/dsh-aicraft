/**
 * FILE: plugin/src/mcp-access/instance.ts
 * DESCRIPTION: Own one isolated group and the pending and active grants to its agents
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { EdtMcpAccess, mountEdtMcpGroup } from './edt-mcp-group.ts'
import { McpProfile } from './mcp-profile.ts'

/** One lifetime per group even when DSH supplies the same profile again.*/
export class McpInstance {
  private readonly access = new EdtMcpAccess()
  private readonly grants = new Map<Agent, { detach?: () => void }>()
  private readonly removed = new WeakSet<Agent>()
  private group?: Awaited<ReturnType<typeof mountEdtMcpGroup>>
  private closed = false
  profile?: McpProfile
  private readonly revoked = Promise.withResolvers<void>()
  private readonly opening: Promise<void>
  readonly ready: Promise<void>

  constructor(ctx: Context, host: NodeJS.Require, changed: () => void) {
    this.opening = this.open(ctx, host, changed)
    this.ready = Promise.race([this.opening, this.revoked.promise])
  }

  /** Keep a late mount private until disposal.*/
  private async open(ctx: Context, host: NodeJS.Require, changed: () => void) {
    const group = await mountEdtMcpGroup(ctx, this.access, host)
    this.group = group
    if (this.closed) return
    this.profile = new McpProfile(ctx, group.manager, group.ambient, this.access, changed)
    await this.profile.start()
  }

  /** Reserve before waiting so disposal and duplicate delivery share one grant.*/
  async attach(agent: Agent, preset: string | undefined) {
    if (this.closed || this.removed.has(agent) || (preset !== 'standard' && preset !== 'aicraft-edt-mcp')) return
    const grant: { detach?: () => void } = this.grants.get(agent) ?? {}
    this.grants.set(agent, grant)
    await this.ready
    if (this.grants.get(agent) === grant && !grant.detach) grant.detach = this.access.attach(agent.ctx)
  }

  /** Withdraw the exact native instance.*/
  remove(agent: Agent) {
    this.removed.add(agent)
    const grant = this.grants.get(agent)
    this.grants.delete(agent)
    grant?.detach?.()
  }

  /** Revoke before the first wait, then drain the mount and its own registrations.*/
  async dispose() {
    this.closed = true
    this.revoked.resolve()
    for (const agent of this.grants.keys()) this.remove(agent)
    try {
      if (this.profile) await this.profile.dispose()
      else await this.opening
    } finally {
      try { await this.group?.dispose() }
      finally { await this.profile?.closeTransport() }
    }
  }
}
