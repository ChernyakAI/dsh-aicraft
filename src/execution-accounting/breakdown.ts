/**
 * FILE: plugin/src/execution-accounting/breakdown.ts
 * DESCRIPTION: Compute browser-compatible usage contributions and numerical cost breakdown
 */
import type { StatisticsModel, StatisticsBucket, StatisticsCost, StatisticsTotals } from './types.ts'
import { addTotals } from './totals.ts'
/** Sum known monetary components in integer nanodollars.*/
export const totalCost=(cost:StatisticsCost)=>cost.uncachedCost+cost.cacheCost+cost.outputCost
/** Select official-provider buckets without mixing other providers.*/
export const deepSeekBuckets=(buckets:readonly StatisticsBucket[])=>buckets.filter(bucket=>bucket.provider==='deepseek-official')
/** Sum available official-provider costs for the summary.*/
export const deepSeekCost=(buckets:readonly StatisticsBucket[])=>deepSeekBuckets(buckets).reduce((sum,bucket)=>sum+totalCost(bucket.cost),0)
/** Pair period counters and their own monetary components.*/
export function tariffCategories(bucket:StatisticsBucket){
  const { totals:s,cost:price }=bucket
  return [
    { key:'uncached',value:s.input-s.cacheRead,unknown:s.unknownCache||s.unknownUsage,amount:price.uncachedCost },
    { key:'cached',value:s.cacheRead,unknown:s.unknownCache,amount:price.cacheCost },
    { key:'output',value:s.output,unknown:s.unknownOutput,amount:price.outputCost },
    { key:'total',value:s.total,unknown:s.unknownUsage,amount:totalCost(price) },
  ]
}
export interface ChatUsageRow { totals: StatisticsTotals; bucket?: StatisticsBucket; price?: StatisticsCost }

/** Keep the usage outside the tariff buckets in a separate row without assigning it a period.
 */
export function chatUsageRows(model:StatisticsModel,chatBuckets:readonly StatisticsBucket[],includeCost = true):ChatUsageRow[]{
  const buckets=includeCost?chatBuckets.filter(bucket=>bucket.provider===model.provider&&bucket.model===model.model):[]
  if(!buckets.length)return [{ totals:model.totals,price:includeCost?model.cost:undefined }]
  const rows:ChatUsageRow[]=buckets.map(bucket=>({ totals:bucket.totals,bucket,price:bucket.cost }))
  const remainder=buckets.reduce((totals,bucket)=>addTotals(totals,bucket.totals,-1),model.totals)
  if(remainder.requests>0)rows.push({ totals:remainder })
  return rows
}
