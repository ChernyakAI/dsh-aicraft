/**
 * FILE: plugin/src/client/execution-statistics.tsx
 * DESCRIPTION: Display derived execution usage and cost
 */
import { notice, noticeText, messageText, type Notice, type Translator } from './messages.ts'
import { IconArchiveOutlineRegular, Modal, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { Fragment, useEffect,useState } from 'react'
import type { ExecutionStatistics as Statistics,StatisticsBucket,StatisticsModel,TimingAvailability } from '../types.ts'
import { addTotals } from '../execution-accounting/totals.ts'
import type { StatisticsCost, StatisticsTotals } from '../execution-accounting/types.ts'

export interface StatisticsProps {
  t: Translator
  workspaceId: string
  taskId: string
  active: boolean
  revision: string
  includeCost: boolean
  costEpoch: number
  load(workspaceId:string,taskId:string,sessionId:string|null,signal:AbortSignal,includeCost:boolean):Promise<Statistics>
  steps: readonly { id: string; title: string }[]
  archivedSessionIds: readonly string[]
  title?: string
}
const number=(n:number)=>new Intl.NumberFormat('en-US',{ notation:'compact',maximumFractionDigits:2 }).format(n)
const duration=(ms:number,t:Translator)=>{
  const seconds=Math.max(0,Math.round(ms/1000)),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60)
  return [hours ? t('hours', { value: hours }) : '', hours || minutes ? t('minutes', { value: minutes }) : '', t('seconds', { value: seconds % 60 })].filter(Boolean).join(' ')
}
const money=(n:number)=>n>0&&n<1000?'<$0.000001':new Intl.NumberFormat('en-US',{ style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:6 }).format(n/1e9)
/**
 * Metrics have their own asynchronous lifecycle; they never block project, table or chat rendering.
 */
export function ExecutionStatistics({ t,workspaceId,taskId,active,revision,load,title,steps,archivedSessionIds,includeCost,costEpoch }
:StatisticsProps){
  const [statistics,setStatistics]=useState<{ data: Statistics; costEpoch: number }|null>(null)
  const [error,setError]=useState<Notice | null>(null),[details,setDetails]=useState(false)
  useEffect(()=>{
    if(!active)return
    const abort=new AbortController()
    const read=async()=>{
      try{
        const next=await load(workspaceId,taskId,null,abort.signal,includeCost)
        if(!abort.signal.aborted){setStatistics({ data: next, costEpoch });setError(null)}
      }catch(e){if(!abort.signal.aborted)setError(notice(e, { key: 'uiStatisticsTemporarilyUnavailable' }))}

    }
    void read()
    return()=>abort.abort()
  },[workspaceId,taskId,active,revision,load,includeCost,costEpoch])
  const s = statistics?.data
  const showCost = Boolean(s && includeCost && statistics?.costEpoch === costEpoch && s.costState !== 'disabled')
  const deepSeek = showCost ? s?.cost?.buckets.filter(bucket => bucket.provider === 'deepseek-official') ?? [] : []
  const dsCost = showCost ? deepSeek.reduce((sum, { cost }) => sum + cost.uncachedCost + cost.cacheCost + cost.outputCost, 0) : undefined
  const dsMoney = dsCost === undefined ? undefined : dsCost > 0 && dsCost < 1000 ? '<0.000001$'
    : `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(dsCost / 1e9)}$`
  const displayedCost = s?.costState !== 'unavailable' ? dsMoney
    : dsMoney !== undefined && deepSeek.some(bucket => bucket.cost.priced > 0) ? dsMoney : t('na')
  return <section aria-label={title??t('runStatistics')} style={{ fontSize:12,lineHeight:1.7,marginTop:title?0:8,overflowWrap:'anywhere' }}>
    <div style={{ display:'flex',alignItems:'baseline',flexWrap:'wrap',gap:'0 8px',opacity:.8 }}>
      <span>{t('totalTaskTime')} {s?timed(s.elapsedMs,s.timing.elapsed,t):error?t('na'):t('calculating')}.</span>
      {showCost&&<span>{t('uiCost')} {displayedCost}
      </span>}
      <button type="button" disabled={!s} onClick={()=>setDetails(true)} style={{ border:0,padding:0,background:'none',
        color:'inherit',font:'inherit',textDecoration:'underline',cursor:s?'pointer':'default' }}>{t('detailedUsage')}</button>
    </div>
    {error&&<p role="alert" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{noticeText(t,error)}</p>}
    {details&&s&&<><style>{'.aicraft-statistics-dialog { width: min(960px, 100%); max-height: 100%; }'}</style><Modal className="aicraft-statistics-dialog aicraft-text-surface" open title={t('taskStatistics')} closeLabel={t('close')} onClose={()=>setDetails(false)}>
      <StatisticsDetails t={t} statistics={s} showCost={showCost} error={error} steps={steps} archivedSessionIds={archivedSessionIds}/>
    </Modal></>}
  </section>
}

const tokens=(value:number,unknown:number,requests:number,t:Translator)=>value>0||!unknown||requests>unknown?number(value):t('na')
const priced=(s:StatisticsCost)=>s.priced>0
const cost=(s:StatisticsCost,requests:number,t:Translator)=>priced(s)?money(s.uncachedCost+s.cacheCost+s.outputCost):s.local===requests&&requests>0&&!s.unknownPrice?t('local'):t('na')
/**
 * Render available model usage and tariff labels with the existing unavailable-value notation.
 */
function StatisticsDetails({ t,statistics:s,showCost,error,steps,archivedSessionIds }:{
  t: Translator
  statistics: Statistics
  showCost: boolean
  error: Notice|null
  steps: StatisticsProps['steps']
  archivedSessionIds: readonly string[]
}){
  const models=s.models
  const deepseek=showCost?s.cost?.buckets.filter(b=>b.provider==='deepseek-official')??[]:[]
  const tableStyle={ width:'100%',borderCollapse:'collapse' as const,fontSize:12,textAlign:'left' as const }
  const cellStyle={ padding:'8px',borderBottom:'1px solid var(--aicraft-border-subtle, #8090a030)',verticalAlign:'top' as const }
  return <div style={{ maxHeight:'70vh',overflow:'auto' }}>
    <p>{t('totalTaskTime')} {timed(s.elapsedMs,s.timing.elapsed,t)}{s.running?' · '+t('running'):''}</p>
    <h3 style={{ fontSize:14 }}>{t('uiModels')}</h3>
    <div style={{ overflowX:'auto' }}><table style={tableStyle}>
      <thead><tr>{[t('modelProvider'),t('requests'),t('tokens'),t('input'),t('output'),t('cacheHit'),...(showCost?[t('estimatedCost')]:[]),
        t('modelTime'),t('toolTime')].map(h=><th key={h} style={cellStyle}>{h}</th>)}
      <th style={cellStyle}>
        <Tooltip label={t('statisticsSpeedHint')} side="bottom" portal maxWidth={340} openOnClick>
          <button type="button" style={{ border: 0, padding: 0, background: 'none', color: 'inherit', font: 'inherit',
            cursor: 'help', textDecorationLine: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: '0.2em' }}>
            tok/s
          </button>
        </Tooltip>
      </th>
      </tr></thead>
      <tbody>{models.map(b=><tr key={JSON.stringify([b.provider,b.model])}>
        <td style={cellStyle}>{b.model}<br/><span style={{ opacity:.65 }}>{b.provider}</span></td>
        <MetricCells t={t} totals={b.totals} showCost={showCost} price={showCost?b.cost:undefined}/>
        <td style={cellStyle}>{timed(b.llmMs,b.timing.llm,t)}</td>
        <td style={cellStyle}>{timed(b.toolMs,b.timing.tools,t)}</td>
        <td style={cellStyle}><GenerationSpeed value={b.generationSpeed}/></td>
      </tr>)}</tbody>
      <tfoot><tr style={{ fontWeight:600 }}><td style={cellStyle}>{t('uiTotal')}</td><MetricCells t={t} totals={s} showCost={showCost} price={showCost?s.cost:undefined}/>
        <td style={cellStyle}>{timed(s.llmMs,s.timing.llm,t)}</td><td style={cellStyle}>{timed(s.toolMs,s.timing.tools,t)}</td>
        <td style={cellStyle}>—</td></tr></tfoot>
    </table></div>
    {!s.requests&&<p>{t('uiNoRecordedModelRequests')}</p>}
    {deepseek.length>0&&<><h3 style={{ fontSize:14,marginTop:20 }}>{t('uiDeepSeekCostBreakdown')}</h3>
      <div style={{ overflowX:'auto' }}><table style={tableStyle}>
        <thead><tr>{[t('model'),t('tariffPeriod'),t('uncachedInput'),t('cachedInput'),t('output'),t('uiTotal')]
          .map(label=><th key={label} style={cellStyle}>{label}</th>)}</tr></thead>
        <tbody>{deepseek.map(b=><tr key={JSON.stringify([b.provider,b.model,b.period])}>
          <td style={cellStyle}>{b.model}</td><td style={cellStyle}>{tariffPeriod(b,t)}</td>
          <TariffCells t={t} bucket={b}/>
        </tr>)}</tbody>
      </table></div>
      <p style={{ opacity:
        .65 }}>{t('statisticsTariffs')}</p>
    </>}
    <details><summary style={{ cursor:'pointer',marginTop:20 }}>{t('chatBreakdown')}</summary>
      {!s.chats.length?<p>{t('noStatisticsChats')}</p>:<div style={{ overflowX:'auto' }}><table style={tableStyle}>
        <thead><tr>{[t('modelProvider'),...(showCost?[t('tariffPeriod')]:[]),t('modelToolTime'),t('requests'),t('tokens'),t('inputCacheHit'),
          t('output'),...(showCost?[t('estimatedCost')]:[])].map(label=><th key={label} style={cellStyle}>{label}</th>)}</tr></thead>
        <tbody>{s.chats.map((chat)=>{
          const buckets=showCost?chat.cost?.buckets??[]:[]
          const models=chat.models.map(model=>({ model,
            rows:chatUsageRows(model,buckets.filter(b=>b.provider===model.provider&&b.model===model.model)) }))
          const compact=models.length===1&&models[0].rows.length===1?models[0]:undefined
          const onlyModel=compact?.model
          const sameRunModel=onlyModel?.provider===chat.run.model.provider&&onlyModel?.model===chat.run.model.model
          const effort=sameRunModel?(chat.run.model.reasoningEffort??t('reasoningDefault')):t('na')
          const bucket=compact?.rows[0].bucket
          const period=bucket&&bucket.totals.requests===chat.requests&&bucket.cost.local!==bucket.totals.requests
            ?tariffPeriod(bucket,t):'—'
          return <Fragment key={chat.sessionId}>
            <tr data-statistics-chat={chat.sessionId} style={{ fontWeight:600 }}>
              <td style={cellStyle}>#{chat.run.number} · {steps.find(step=>step.id===chat.run.stepId)?.title??chat.run.stepId}
                {archivedSessionIds.includes(chat.sessionId)&&<span role="img" aria-label={t('statisticsArchived')}
                  title={t('statisticsArchived')} style={{ display:'inline-flex',marginLeft:4 }}><IconArchiveOutlineRegular size={12}/></span>}
                {onlyModel&&<small style={{ display:'block',fontWeight:400,opacity:.75 }}>
                  {onlyModel.provider} / {onlyModel.model} / {effort}</small>}
              </td>
              {showCost&&<td style={cellStyle}>{period}</td>}
              <td style={cellStyle}><ModelToolTime t={t} statistics={chat}/></td>
              <MetricCells t={t} totals={chat} combinedInput showCost={showCost} price={showCost?chat.cost:undefined}/>
            </tr>
            {!compact&&models.map(({ model, rows })=><ChatModelRows key={JSON.stringify([model.provider,model.model])}
              t={t} model={model} showCost={showCost} rows={rows}/>)}
          </Fragment>
        })}</tbody>
      </table></div>}
    </details>
    <p style={{ opacity: .65 }}>{t('statisticsHint')}{showCost&&' '+t('statisticsCostHint')}</p>
    {s.incomplete.map((line,index)=><p key={index} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{messageText(t,s.incompleteMessages?.[index],line)}</p>)}
    {error&&<p style={{ opacity:.65 }}>{t('uiStatisticsTemporarilyUnavailable')}</p>}
  </div>
}

const cellStyle={ padding:8,borderBottom:'1px solid var(--aicraft-border-subtle, #8090a030)',verticalAlign:'top' as const }
/** Format comparable completed responses with the DSH rounding rule and independent availability.
 */
function GenerationSpeed({ value }:{ value:StatisticsModel['generationSpeed'] }){
  const speed=value.durationMs>0?value.outputTokens*1000/value.durationMs:0
  const formatted=String(speed>=10?Math.round(speed):Math.round(speed*10)/10)
  return <span>{value.availability==='unavailable'?'N/A':formatted}</span>
}
/** Show measurement availability without converting a missing sample into zero.*/
function timed(ms:number,timing:TimingAvailability,t:Translator){
  return <span>{timeValue(ms,timing,t)}</span>
}
const timeValue=(ms:number,timing:TimingAvailability,t:Translator)=>timing.availability==='unavailable'?t('na'):duration(ms,t)
/** Pair model/tool durations while retaining each measurement's own availability.
 */
function ModelToolTime({ t,statistics:s }:{
  t:Translator
  statistics:{
    llmMs:number
    toolMs:number
    timing:{ llm:TimingAvailability;tools:TimingAvailability }
  }
}){
  return <span style={{ whiteSpace:'nowrap' }}>{timeValue(s.llmMs,s.timing.llm,t)} / {timeValue(s.toolMs,s.timing.tools,t)}</span>
}
/** Share available usage and price cells without changing independent missing-value decisions.
 * Compact chat rows pair full input with its independently known cache-hit ratio.
 */
function MetricCells({ t,totals:s,combinedInput=false,showCost,price }:{
  t:Translator
  totals:StatisticsTotals
  combinedInput?:boolean
  showCost:boolean
  price?:StatisticsCost
}){
  const priceText = showCost && price ? cost(price,s.requests,t) : t('na')
  const cache=s.knownCacheInput>0?`${new Intl.NumberFormat('en-US',{ maximumFractionDigits:1 })
    .format(s.knownCacheRead/s.knownCacheInput*100)}%`:t('na')
  const tokenCell=(value:number,key:string,unknown=s.unknownUsage)=><td key={key} style={cellStyle}>
    {tokens(value,unknown,s.requests,t)}
  </td>
  return <><td style={cellStyle}>{number(s.requests)}</td>
    {tokenCell(s.total,'total')}
    {combinedInput?<td style={cellStyle}>
      <span style={{ whiteSpace:'nowrap' }}>{tokens(s.input,s.unknownUsage,s.requests,t)} ({cache})</span>
    </td>:tokenCell(s.input,'input')}
    {tokenCell(s.output,'output',s.unknownOutput)}
    {!combinedInput&&<td style={cellStyle}>{cache}</td>}
    {showCost&&<td style={cellStyle}>{priceText}</td>}</>
}
/** Keep each period on one row; its category cells carry tokens and cost together.
 */
function TariffCells({ t,bucket:b }:{ t:Translator;bucket:StatisticsBucket }){
  const { totals:s, cost:price }=b
  const categories=[
    { key:'uncached',value:s.input-s.cacheRead,unknown:s.unknownCache||s.unknownUsage,amount:price.uncachedCost },
    { key:'cached',value:s.cacheRead,unknown:s.unknownCache,amount:price.cacheCost },
    { key:'output',value:s.output,unknown:s.unknownOutput,amount:price.outputCost },
    { key:'total',value:s.total,unknown:s.unknownUsage,amount:price.uncachedCost+price.cacheCost+price.outputCost },
  ]
  return <>{categories.map(category=><td key={category.key} data-tariff-category={category.key} style={cellStyle}>
    <span data-tariff-tokens>{tokens(category.value,category.unknown,s.requests,t)}</span>
    <small data-tariff-cost style={{ display:'block',opacity:.75 }}>{priced(price)?money(category.amount):t('na')}</small>
  </td>)}</>
}
const tariffPeriod=(b:StatisticsBucket,t:Translator)=>b.period==='peak'?t('peak'):b.period==='off-peak'?t('offPeak'):t('unavailable')
interface ChatUsageRow { totals: StatisticsTotals; bucket?: StatisticsBucket; price?: StatisticsCost }

/** Keep the usage outside the tariff buckets in a separate row without assigning it a period.
 */
function chatUsageRows(model:StatisticsModel,buckets:StatisticsBucket[]):ChatUsageRow[]{
  if(!buckets.length)return [{ totals:model.totals,price:model.cost }]
  const rows:ChatUsageRow[]=buckets.map(bucket=>({ totals:bucket.totals,bucket,price:bucket.cost }))
  const remainder=buckets.reduce((totals,bucket)=>addTotals(totals,bucket.totals,-1),model.totals)
  if(remainder.requests>0)rows.push({ totals:remainder })
  return rows
}

/** Display model identity and timing once across the usage rows of that model.
 */
function ChatModelRows({ t,model,rows,showCost }:{ t:Translator;model:StatisticsModel;rows:ChatUsageRow[];showCost:boolean }){
  return <>{rows.map(({ totals,bucket,price },index)=><tr key={bucket?.period??'base'} data-statistics-model={model.model} data-statistics-period={bucket?.period}>
    {index===0&&<td rowSpan={rows.length} style={{ ...cellStyle,paddingLeft:20 }}>{model.model}<br/>{model.provider}</td>}
    {showCost&&<td style={cellStyle}>{bucket&&bucket.cost.local!==bucket.totals.requests?tariffPeriod(bucket,t):'—'}</td>}
    {index===0&&<td rowSpan={rows.length} style={cellStyle}><ModelToolTime t={t} statistics={model}/></td>}
    <MetricCells t={t} totals={totals} combinedInput showCost={showCost} price={price}/>
  </tr>)}</>
}
