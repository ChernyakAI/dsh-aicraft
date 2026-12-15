/**
 * FILE: plugin/src/execution-accounting/statistics.ts
 * DESCRIPTION: Track executor accounting and serve derived statistics
 */
import { ownMessage, withUiMessage } from '../ui-message.ts'
import { diagnosticEvent, diagnosticPublication, diagnosticOperation, diagnosticRejection } from '../dsh-integration/diagnostics.ts'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import type { FsVersion } from '@deepseek-ai/dsh-fs'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type { } from '@deepseek-ai/dsh-session-query'
import type { } from '@deepseek-ai/dsh-subagent'
import { join } from 'node:path'
import { z } from 'zod'
import { readRuns } from '../step-execution/history.ts'
import { readTaskState } from '../task-management/queries.ts'
import type { ExecutionStatistics } from '../types.ts'
import { readMaterial,targetFor } from '../work-materials/materials.ts'
import { accountingProjection, costProjection, record, type AccountingState } from './accounting.ts'

const trackingSchema=z.object({ version:z.literal(1),sessions:z.array(z.object({ id:z.string(),children:z.array(z.object({
  id:z.string(),local:z.boolean(),provider:z.string() })) })) })
type Tracking = z.infer<typeof trackingSchema>

import { aggregateStatistics, type SessionContribution } from './aggregate.ts'
import { SessionSource, type CachedPacket } from './session-source.ts'

/** Host-owned persisted folds and bounded query admission, independent of panel rendering. */
export class StatisticsController {
  readonly ready: Promise<ProjectionHandle<AccountingState>>
  private readonly attached=new WeakSet<Agent>()
  private readonly packets=new Map<string,CachedPacket>()
  private readonly source:SessionSource
  private releaseCost: (() => Promise<void>) | undefined
  private costReady = false
  private costTransition = Promise.resolve()
  private costEnabled = false
  private costGeneration = 0
  private readers=0
  private readonly waiting:Array<()=>void>=[]
  constructor(private readonly ctx:Context,private readonly lockWaitMs=10000){
    this.source=new SessionSource(ctx)
    this.ready=ctx.sessionProjections.register(accountingProjection)
    ctx.effect(() => () => this.setCostEnabled(false), 'aicraft: release cost projection')
    ctx.on('agent/disposed',({ agent })=>{
      this.attached.delete(agent)
    })
    // Lifecycle events travel through the tree root; attribution uses the direct creator.
    ctx.on('subagent/start',async(info)=>{
      const owner=ctx.agents.get(info.parentSessionId)
      if(!owner||!this.attached.has(owner))return
      const cwd=owner.session.header.cwd
      if(!cwd)return
      await this.ready
      await this.tracking(cwd,(value)=>{
        const session=value.sessions.find(item=>item.id===info.parentSessionId)!
        if(!session.children.some(child=>child.id===info.id))session.children.push({ id:info.id,local:info.local,provider:info.provider })
      })
    })
    ctx.on('agent/created',async({ agent })=>{
      const projection=await this.ready
      const cwd=agent.session.header.cwd
      // A side conversation inherits the original history without a delegation.
      if(!cwd||agent.session.header.origin==='side')return
      const parent=agent.session.header.parentSession,owner=parent?ctx.agents.get(parent):undefined
      if(agent.session.header.origin==='subagent'&&owner&&this.attached.has(owner)){await this.track(agent);return}
      let saved:Tracking
      try{saved=await this.tracking(cwd)}catch(error){ctx.get('logger')?.warn(`AICraft accounting metadata unavailable: ${String(error)}`);return}
      if(saved.sessions.some(item=>item.id===agent.session.id)||projection.stateOf(agent.session).tracked)await this.track(agent)
    })
  }
  /**
   * START_METHOD_StatisticsController.setCostEnabled
   * Apply the profile choice and release registrations before a subsequent event can drive them.
   */
  setCostEnabled(enabled: boolean): Promise<void> {
    return diagnosticOperation({ path: 'src/execution-accounting/statistics.ts', method: 'StatisticsController.setCostEnabled' }, {}, async () => {
      if (enabled === this.costEnabled) return
      this.costEnabled = enabled
      const generation = ++this.costGeneration
      this.packets.clear()
      diagnosticEvent('accounting.cost.preference', { enabled, generation })
      const release = this.releaseCost
      this.releaseCost = undefined
      this.costReady = false
      const released = release?.()
      if (release) diagnosticEvent('accounting.cost.detached', { generation })
      this.costTransition = this.costTransition.catch(() => {}).then(async () => {
        await released
        if (!enabled || generation !== this.costGeneration) return
        const registration = this.ctx.sessionProjections.register(costProjection)
        // DSH installs synchronously and exposes the release on the callable thenable.
        // Retain it immediately so a disable during handoff can stop the fold synchronously.
        this.releaseCost = registration as typeof registration & (() => Promise<void>)
        await registration
        if (generation !== this.costGeneration) return
        this.costReady = true
        diagnosticEvent('accounting.cost.attached', { generation })
      }).catch(async (error) => {
        if (generation === this.costGeneration && this.releaseCost) {
          const dispose = this.releaseCost
          this.releaseCost = undefined
          await dispose()
        }
        diagnosticEvent('accounting.cost.transition-failed', { generation })
        throw error
      })
      await this.costTransition
    })
  }
  // END_METHOD_StatisticsController.setCostEnabled

  /** Give the tariff service the same choice and generation as task statistics.*/
  get costChoice() { return { enabled: this.costEnabled, generation: this.costGeneration } }

  /** Keep project accounting metadata separate from session logs. */
  private async tracking(cwd:string,update?:(value:Tracking)=>void):Promise<Tracking>{
    return diagnosticOperation({ path: 'src/execution-accounting/statistics.ts' }, { projectPath: cwd }, async () => {
      const path='.aicraft/accounting.json',signal=new AbortController().signal
      const read=async()=>{
        const info=await this.ctx.fs.lstat(path,{ cwd })
        if(!info)return { value:{ version:1,sessions:[] } as Tracking,version:null }
        const doc=await readMaterial(this.ctx.fs,cwd,path,new AbortController().signal)
        return { value:trackingSchema.parse(JSON.parse(doc.text)),version:doc.version }
      }
      if(!update)return (await read()).value
      await targetFor(this.ctx.fs,cwd,path,signal)
      return withFileLock(join(cwd,path),async()=>{
        const target=await targetFor(this.ctx.fs,cwd,path,signal)
        const { value,version }=await read()
        update(value)
        await diagnosticPublication(() => this.ctx.fs.writeText(target,JSON.stringify(value,null,2)+'\n',version===null?{ kind:'createIfAbsent' }:{ kind:'replaceIfVersion',version:version as FsVersion },undefined,{ mode:'workspace-write',workspaceRoot:cwd }), target, 'writeText')
        return value
      },{ waitMs:this.lockWaitMs })

    })
  }
  /**
   * START_METHOD_StatisticsController.track
   * Track only AICraft executors and their native descendants; never append custom chat events.
   */
  async track(agent:Agent):Promise<void>{
    return diagnosticOperation({ path: 'src/execution-accounting/statistics.ts', method: 'StatisticsController.track' }, { sessionId: agent.session.id }, async () => {
      await this.ready
      if(this.attached.has(agent))return
      const cwd=agent.session.header.cwd
      if(!cwd)throw diagnosticRejection(withUiMessage(new Error('AICraft accounting requires the session project directory'), ownMessage({ key: 'reasonAICraftAccountingRequiresTheSessionProjectDirectory' })))
      const id=agent.session.id
      this.attached.add(agent)
      try{await this.tracking(cwd,(value)=>{if(!value.sessions.some(item=>item.id===id))value.sessions.push({ id,children:[] })})}
      catch(error){this.attached.delete(agent);throw error}

    })
  }
  // END_METHOD_StatisticsController.track

  /**
   * START_METHOD_StatisticsController.read
   * Validate the requested root; retain saved descendants even when their parent packet is unavailable.
   */
  async read(cwd:string,taskId:string,sessionId:string|null,signal:AbortSignal, includeCost = true):Promise<ExecutionStatistics>{
    return diagnosticOperation({ path: 'src/execution-accounting/statistics.ts', method: 'StatisticsController.read' }, { projectPath: cwd, taskId: taskId, sessionId: sessionId }, async () => {
      const generation = this.costGeneration
      const wantsCost = includeCost && this.costEnabled
      await this.ready
      if (wantsCost && generation === this.costGeneration) {
        // Registration has its own diagnostic operation. A failure there leaves base accounting usable.
        await this.costTransition.catch(() => {})
        signal.throwIfAborted()
      }
      const currentCost = () => wantsCost && generation === this.costGeneration && this.costReady
      if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(taskId))throw diagnosticRejection(withUiMessage(new Error('Invalid task identifier'), ownMessage({ key: 'reasonInvalidTaskIdentifier' })))
      await readTaskState(this.ctx.fs,cwd,taskId,signal)
      const task={ runs:await readRuns(this.ctx.fs,cwd,taskId,signal) }
      const ordered=task.runs.map((run,index)=>({ run,number:index+1 }))
        .filter(({ run })=>sessionId===null||run.sessionId===sessionId)
        .sort((a,b)=>Date.parse(b.run.startedAt)-Date.parse(a.run.startedAt)||b.number-a.number)
      const selected=ordered.filter((item,index)=>ordered.findIndex(other=>other.run.sessionId===item.run.sessionId)===index)
      const roots=selected.map(({ run })=>run.sessionId)
      if(sessionId!==null&&!roots.includes(sessionId))throw diagnosticRejection(withUiMessage(new Error('The session does not belong to this task'), ownMessage({ key: 'reasonTheSessionDoesNotBelongToThisTask' })))
      let tracking:Tracking={ version:1,sessions:[] }
      let trackingUnavailable=false
      try{tracking=await this.tracking(cwd)}catch{trackingUnavailable=true}
      const values=new Map<string,SessionContribution>(),stack=[...roots].reverse()
      while(stack.length){
        signal.throwIfAborted()
        const id=stack.pop()!
        if(values.has(id))continue
        let packet:Awaited<ReturnType<StatisticsController['observe']>>=null
        try{packet=await this.observe(cwd,id,signal,generation,currentCost)}catch(error){if(signal.aborted)throw error}
        signal.throwIfAborted()
        const saved=tracking.sessions.find(item=>item.id===id)
        const value:SessionContribution={ state:packet?.state??null, cost: packet?.cost,live:packet?.live??false,children:[],reasons:[] }
        values.set(id,value)
        const children=new Map<string,{ local:boolean }>()
        if(!packet)value.reasons.push({ key:'reasonSomeSessionStatisticsAreUnavailable' })
        else{
          if(!packet.state.tracked&&!saved)value.reasons.push({ key:'reasonEarlierSubagentUsageMayBeMissing' })
          if(trackingUnavailable)value.reasons.push({ key:'reasonDelegationAccountingMetadataIsUnavailable' })
          for(const child of packet.state.children)children.set(child.id,{ local:child.local })
          if(!Array.isArray(packet.catalog))value.reasons.push({ key:'reasonSubagentDiscoveryIsUnavailable' })
          else for(const item of packet.catalog){const child=record(item);if(typeof child.id==='string'&&!children.has(child.id))children.set(child.id,{ local:true })}
        }
        for(const child of saved?.children??[])children.set(child.id,{ local:child.local })
        for(const [child,info] of children){
          if(info.local){value.children.push(child);stack.push(child)}
          else value.reasons.push({ key:'reasonExternalSubagentUsageIsUnavailable' })
        }
      }
      const reachable=(root:string)=>{
        const ids=new Set<string>(),pending=[root]
        while(pending.length){const id=pending.pop()!;if(ids.has(id))continue;ids.add(id);pending.push(...values.get(id)!.children)}
        return ids
      }
      const now=Date.now()
      const costState = currentCost() ? 'enabled' : includeCost && this.costEnabled ? 'unavailable' : 'disabled'
      const aggregate=aggregateStatistics(new Set(values.keys()),new Set(roots),values,now,costState)
      return { ...aggregate,pricingGeneration:this.costGeneration,chats:sessionId!==null?[]:selected.map(({ run,number })=>({
        sessionId:run.sessionId,run:{ id:run.id,stepId:run.stepId,number,startedAt:run.startedAt,status:run.status,model:run.model },
        ...aggregateStatistics(reachable(run.sessionId),new Set([run.sessionId]),values,now,costState),
      })) }

    })
  }
  // END_METHOD_StatisticsController.read

  /** Keep completed folds in one bounded LRU. An incomplete money packet can be read again.*/
  private async observe(cwd:string,id:string,signal:AbortSignal,generation = this.costGeneration,currentCost:()=>boolean = () => false){
    if(this.readers>=2)await new Promise<void>(resolve=>this.waiting.push(resolve))
    else this.readers++
    const includeCost = currentCost()
    const key=JSON.stringify([cwd,id,generation,includeCost])
    try{
      signal.throwIfAborted()
      const result=await this.source.read(cwd,id,signal,this.packets.get(key),currentCost)
      signal.throwIfAborted()
      this.packets.delete(key)
      if(result.packet&&result.stamp&&generation===this.costGeneration&&(!includeCost||result.packet.cost)){
        this.packets.set(key,{ stamp:result.stamp,packet:result.packet })
        if(this.packets.size>128)this.packets.delete(this.packets.keys().next().value!)
      }
      return result.packet
    }catch(error){this.packets.delete(key);throw error}
    finally{const next=this.waiting.shift();if(next)next();else this.readers--}
  }
}
