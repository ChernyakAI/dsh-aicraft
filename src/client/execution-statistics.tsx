/**
 * FILE: plugin/src/client/execution-statistics.tsx
 * DESCRIPTION: Display derived execution usage and cost
 */
import { messageClass } from './shared-styles.ts'
import { noticeText, additionalMessage, type Translator } from './messages.ts'
import type { Notice } from './notice.ts'
import { messageOf, type UiMessage } from '../ui-message.ts'
import { StatisticsModel as TaskStatisticsModel, type StatisticsFacts, type StatisticsPorts } from './logic/statistics-model.ts'
import { IconArchiveOutlineRegular, Modal, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { Fragment, useLayoutEffect,useState,useSyncExternalStore } from 'react'
import type { ExecutionStatistics as Statistics,StatisticsBucket,StatisticsModel,TimingAvailability } from '../types.ts'
import { chatUsageRows, totalCost, deepSeekBuckets, deepSeekCost, tariffCategories, type ChatUsageRow } from '../execution-accounting/breakdown.ts'
import type { StatisticsAggregate, StatisticsCost, StatisticsTotals } from '../execution-accounting/types.ts'

const cellClass = 'aicraft-ui-statistics-cell'

export interface StatisticsProps {
  t: Translator
  workspaceId: string
  taskId: string
  facts: StatisticsFacts
  load: StatisticsPorts['statistics']
  steps: readonly { id: string; title: string }[]
  archivedSessionIds: readonly string[]
  title?: string
  preparationIssue?: UiMessage
}
const number=(n:number)=>new Intl.NumberFormat('en-US',{ notation:'compact',maximumFractionDigits:2 }).format(n)
const duration=(ms:number,t:Translator)=>{
  const seconds=Math.max(0,Math.round(ms/1000)),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60)
  return [hours ? t('hours', { value: hours }) : '', hours || minutes ? t('minutes', { value: minutes }) : '', t('seconds', { value: seconds % 60 })].filter(Boolean).join(' ')
}
const money=(n:number)=>n>0&&n<1000?'<$0.000001':new Intl.NumberFormat('en-US',{ style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:6 }).format(n/1e9)
const priced=(s:StatisticsCost)=>s.priced>0
/** Confirm zero spending only from complete monetary data without recorded requests.
 */
const withoutSpending=(s:StatisticsAggregate)=>s.costState==='enabled'&&!s.coverageIncomplete&&s.requests===0
/**
 * Metrics have their own asynchronous lifecycle; they never block project, table or chat rendering.
 */
export function ExecutionStatistics({ t,workspaceId,taskId,facts,load,title,steps,archivedSessionIds,preparationIssue }: StatisticsProps){
  const [model] = useState(() => new TaskStatisticsModel(workspaceId, taskId, { statistics: load }))
  const { data: s, error, showCost } = useSyncExternalStore(model.subscribe, model.getSnapshot)
  const [details,setDetails] = useState(false)
  useLayoutEffect(() => { model.update(facts) }, [model, facts])
  useLayoutEffect(() => () => model.dispose(), [model])
  const deepSeek = showCost ? deepSeekBuckets(s?.cost?.buckets ?? []) : []
  const dsCost = showCost ? deepSeekCost(deepSeek) : undefined
  const dsMoney = dsCost === undefined ? undefined : dsCost > 0 && dsCost < 1000 ? '<0.000001$'
    : `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(dsCost / 1e9)}$`
  const displayedCost = s && (deepSeek.some(bucket => priced(bucket.cost)) || withoutSpending(s)) ? dsMoney : t('na')
  const errorMessage = error && messageOf(error.value)
  const visibleError = error && (!preparationIssue || !errorMessage || additionalMessage(t, preparationIssue, errorMessage))
  return <section aria-label={title??t('runStatistics')} className="aicraft-ui-statistics-summary" style={{ marginTop: title ? 0 : 8 }}>
    <div className="aicraft-ui-statistics-line">
      <span>{t('totalTaskTime')} {s?timed(s.elapsedMs,s.timing.elapsed,t):error?t('na'):t('calculating')}.</span>
      {showCost&&<span>{t('uiCost')} {displayedCost}
      </span>}
      <button type="button" disabled={!s} onClick={()=>setDetails(true)}
        className="aicraft-ui-statistics-open" style={{ cursor: s ? 'pointer' : 'default' }}>{t('detailedUsage')}</button>
    </div>
    {visibleError&&<p role="alert" className={messageClass}>{noticeText(t,error)}</p>}
    {details&&s&&<Modal className="aicraft-statistics-dialog aicraft-text-surface" open title={t('taskStatistics')} closeLabel={t('close')}
      onClose={()=>setDetails(false)}>
      <StatisticsDetails t={t} statistics={s} showCost={showCost} error={visibleError ? error : null} steps={steps}
        archivedSessionIds={archivedSessionIds} preparationIssue={preparationIssue}/>
    </Modal>}
  </section>
}

const tokens=(value:number,unknown:number,requests:number,t:Translator)=>value>0||!unknown||requests>unknown?number(value):t('na')
const cost=(s:StatisticsCost,requests:number,t:Translator)=>priced(s)?money(totalCost(s)):s.local===requests&&requests>0&&!s.unknownPrice?t('local'):t('na')
/**
 * Render available model usage and tariff labels with the existing unavailable-value notation.
 */
function StatisticsDetails({ t,statistics:s,showCost,error,steps,archivedSessionIds,preparationIssue }:{
  t: Translator
  statistics: Statistics
  showCost: boolean
  error: Notice|null
  steps: StatisticsProps['steps']
  archivedSessionIds: readonly string[]
  preparationIssue?: UiMessage
}){
  const models=s.models
  const deepseek=showCost?deepSeekBuckets(s.cost?.buckets??[]):[]
  return <div className="aicraft-ui-statistics-body">
    <p>{t('totalTaskTime')} {timed(s.elapsedMs,s.timing.elapsed,t)}{s.running?' · '+t('running'):''}</p>
    <h3 className="aicraft-ui-statistics-title">{t('uiModels')}</h3>
    <div className="aicraft-ui-statistics-scroll"><table className="aicraft-ui-statistics-table">
      <thead><tr>{[t('modelProvider'),t('requests'),t('tokens'),t('input'),t('output'),t('cacheHit'),...(showCost?[t('estimatedCost')]:[]),
        t('modelTime'),t('toolTime')].map(h=><th key={h} className={cellClass}>{h}</th>)}
      <th className={cellClass}>
        <Tooltip label={t('statisticsSpeedHint')} side="bottom" portal maxWidth={340} openOnClick>
          <button type="button" className="aicraft-ui-statistics-speed">
            tok/s
          </button>
        </Tooltip>
      </th>
      </tr></thead>
      <tbody>{models.map(b=><tr key={JSON.stringify([b.provider,b.model])}>
        <td className={cellClass}>{b.model}<br/><span className="aicraft-ui-statistics-muted">{b.provider}</span></td>
        <MetricCells t={t} totals={b.totals} showCost={showCost} price={showCost?b.cost:undefined}/>
        <td className={cellClass}>{timed(b.llmMs,b.timing.llm,t)}</td>
        <td className={cellClass}>{timed(b.toolMs,b.timing.tools,t)}</td>
        <td className={cellClass}><GenerationSpeed value={b.generationSpeed}/></td>
      </tr>)}</tbody>
      <tfoot><tr className="aicraft-ui-statistics-total"><td className={cellClass}>{t('uiTotal')}</td>
        <MetricCells t={t} totals={s} showCost={showCost} price={showCost?s.cost:undefined} zeroCost={withoutSpending(s)}/>
        <td className={cellClass}>{timed(s.llmMs,s.timing.llm,t)}</td><td className={cellClass}>{timed(s.toolMs,s.timing.tools,t)}</td>
        <td className={cellClass}>—</td></tr></tfoot>
    </table></div>
    {!s.requests&&<p>{t('uiNoRecordedModelRequests')}</p>}
    {deepseek.length>0&&<><h3 className="aicraft-ui-statistics-title aicraft-ui-statistics-break">{t('uiDeepSeekCostBreakdown')}</h3>
      <div className="aicraft-ui-statistics-scroll"><table className="aicraft-ui-statistics-table">
        <thead><tr>{[t('model'),t('tariffPeriod'),t('uncachedInput'),t('cachedInput'),t('output'),t('uiTotal')]
          .map(label=><th key={label} className={cellClass}>{label}</th>)}</tr></thead>
        <tbody>{deepseek.map(b=><tr key={JSON.stringify([b.provider,b.model,b.period])}>
          <td className={cellClass}>{b.model}</td><td className={cellClass}>{tariffPeriod(b,t)}</td>
          <TariffCells t={t} bucket={b}/>
        </tr>)}</tbody>
      </table></div>
      <p className="aicraft-ui-statistics-muted">{t('statisticsTariffs')}</p>
    </>}
    <details><summary className="aicraft-ui-statistics-chats">{t('chatBreakdown')}</summary>
      {!s.chats.length?<p>{t('noStatisticsChats')}</p>:<div className="aicraft-ui-statistics-scroll"><table className="aicraft-ui-statistics-table">
        <thead><tr>{[t('modelProvider'),...(showCost?[t('tariffPeriod')]:[]),t('modelToolTime'),t('requests'),t('tokens'),t('inputCacheHit'),
          t('output'),...(showCost?[t('estimatedCost')]:[])].map(label=><th key={label} className={cellClass}>{label}</th>)}</tr></thead>
        <tbody>{s.chats.map((chat)=>{
          const buckets=showCost?chat.cost?.buckets??[]:[]
          const models=chat.models.map(model=>({ model,
            rows:chatUsageRows(model,buckets,showCost) }))
          const compact=models.length===1&&models[0].rows.length===1?models[0]:undefined
          const onlyModel=compact?.model
          const link = 'run' in chat ? chat.run : chat.preparation
          const label = 'run' in chat ? '#' + chat.run.number + ' · ' + (steps.find(step => step.id === chat.run.stepId)?.title ?? chat.run.stepId)
            : t('taskPreparation')
          const sameRunModel=onlyModel?.provider===link.model.provider&&onlyModel?.model===link.model.model
          const effort=sameRunModel?(link.model.reasoningEffort??t('reasoningDefault')):t('na')
          const bucket=compact?.rows[0].bucket
          const period=bucket&&bucket.totals.requests===chat.requests&&bucket.cost.local!==bucket.totals.requests
            ?tariffPeriod(bucket,t):'—'
          return <Fragment key={chat.sessionId}>
            <tr data-statistics-chat={chat.sessionId} className="aicraft-ui-statistics-total">
              <td className={cellClass}>{label}
                {archivedSessionIds.includes(chat.sessionId)&&<span role="img" aria-label={t('statisticsArchived')}
                  title={t('statisticsArchived')} className="aicraft-ui-statistics-archived"><IconArchiveOutlineRegular size={12}/></span>}
                {onlyModel&&<small className="aicraft-ui-statistics-model">
                  {onlyModel.provider} / {onlyModel.model} / {effort}</small>}
              </td>
              {showCost&&<td className={cellClass}>{period}</td>}
              <td className={cellClass}><ModelToolTime t={t} statistics={chat}/></td>
              <MetricCells t={t} totals={chat} combinedInput showCost={showCost} price={showCost?chat.cost:undefined}
                zeroCost={withoutSpending(chat)}/>
            </tr>
            {!compact&&models.map(({ model, rows })=><ChatModelRows key={JSON.stringify([model.provider,model.model])}
              t={t} model={model} showCost={showCost} rows={rows}/>)}
          </Fragment>
        })}</tbody>
      </table></div>}
    </details>
    <p className="aicraft-ui-statistics-muted">{t('statisticsHint')}{showCost&&' '+t('statisticsCostHint')}</p>
    {s.incomplete.map((line,index)=>{
      const text = additionalMessage(t, preparationIssue, s.incompleteMessages?.[index], line)
      return text && <p key={index} className={messageClass}>{text}</p>
    })}
    {error&&<p className="aicraft-ui-statistics-muted">{t('uiStatisticsTemporarilyUnavailable')}</p>}
  </div>
}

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
  return <span className="aicraft-ui-statistics-nowrap">{timeValue(s.llmMs,s.timing.llm,t)} / {timeValue(s.toolMs,s.timing.tools,t)}</span>
}
/** Share available usage and price cells without changing independent missing-value decisions.
 * Compact chat rows pair full input with its independently known cache-hit ratio.
 * Aggregate rows pass zeroCost when complete monetary data confirms no spending.
 */
function MetricCells({ t,totals:s,combinedInput=false,showCost,price,zeroCost=false }:{
  t:Translator
  totals:StatisticsTotals
  combinedInput?:boolean
  showCost:boolean
  price?:StatisticsCost
  zeroCost?:boolean
}){
  const priceText = zeroCost ? money(0) : showCost && price ? cost(price,s.requests,t) : t('na')
  const cache=s.knownCacheInput>0?`${new Intl.NumberFormat('en-US',{ maximumFractionDigits:1 })
    .format(s.knownCacheRead/s.knownCacheInput*100)}%`:t('na')
  const tokenCell=(value:number,key:string,unknown=s.unknownUsage)=><td key={key} className={cellClass}>
    {tokens(value,unknown,s.requests,t)}
  </td>
  return <><td className={cellClass}>{number(s.requests)}</td>
    {tokenCell(s.total,'total')}
    {combinedInput?<td className={cellClass}>
      <span className="aicraft-ui-statistics-nowrap">{tokens(s.input,s.unknownUsage,s.requests,t)} ({cache})</span>
    </td>:tokenCell(s.input,'input')}
    {tokenCell(s.output,'output',s.unknownOutput)}
    {!combinedInput&&<td className={cellClass}>{cache}</td>}
    {showCost&&<td className={cellClass}>{priceText}</td>}</>
}
/** Keep each period on one row; its category cells carry tokens and cost together.
 */
function TariffCells({ t,bucket:b }:{ t:Translator;bucket:StatisticsBucket }){
  const { totals:s, cost:price }=b
  const categories=tariffCategories(b)
  return <>{categories.map(category=><td key={category.key} data-tariff-category={category.key} className={cellClass}>
    <span data-tariff-tokens>{tokens(category.value,category.unknown,s.requests,t)}</span>
    <small data-tariff-cost className="aicraft-ui-statistics-price">{priced(price)?money(category.amount):t('na')}</small>
  </td>)}</>
}
const tariffPeriod=(b:StatisticsBucket,t:Translator)=>b.period==='peak'?t('peak'):b.period==='off-peak'?t('offPeak'):t('unavailable')
/** Display model identity and timing once across the usage rows of that model.
 */
function ChatModelRows({ t,model,rows,showCost }:{ t:Translator;model:StatisticsModel;rows:ChatUsageRow[];showCost:boolean }){
  return <>{rows.map(({ totals,bucket,price },index)=><tr key={bucket?.period??'base'} data-statistics-model={model.model} data-statistics-period={bucket?.period}>
    {index===0&&<td rowSpan={rows.length} className={`${cellClass} aicraft-ui-statistics-nested`}>{model.model}<br/>{model.provider}</td>}
    {showCost&&<td className={cellClass}>{bucket&&bucket.cost.local!==bucket.totals.requests?tariffPeriod(bucket,t):'—'}</td>}
    {index===0&&<td rowSpan={rows.length} className={cellClass}><ModelToolTime t={t} statistics={model}/></td>}
    <MetricCells t={t} totals={totals} combinedInput showCost={showCost} price={price}/>
  </tr>)}</>
}
