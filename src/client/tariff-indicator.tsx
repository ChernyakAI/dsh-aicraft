/**
 * FILE: plugin/src/client/tariff-indicator.tsx
 * DESCRIPTION: Display the server tariff while the AICraft panel is visible
 */
import { IconWarningTriangleOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useState } from 'react'
import type { TariffStatus } from '../types.ts'
import { notice, noticeText, type Notice, type Translator } from './messages.ts'

type VisibleTariff = Exclude<TariffStatus, { mode: 'disabled' }>
const labels = { peak: 'Peak', 'off-peak': 'Off Peak', unavailable: 'N/A' }
const colors = {
  peak: 'var(--aicraft-warning, #e8b45d)',
  'off-peak': 'var(--aicraft-success, #22a06b)',
  unavailable: 'var(--aicraft-muted, #8b9098)',
}

/** Track one request and its next boundary for a confirmed visible choice.*/
export function TariffIndicator({ t, load, active, epoch }: {
  t: Translator
  load(signal: AbortSignal): Promise<TariffStatus>
  active: boolean
  epoch: number
}) {
  const [view, setView] = useState<{ epoch: number; status?: VisibleTariff; error?: Notice } | null>(null)
  useEffect(() => {
    if (!active) { setView(null); return }
    let timer: ReturnType<typeof setTimeout> | undefined
    let pending: AbortController | undefined
    const stop = () => { clearTimeout(timer); pending?.abort() }
    const read = async () => {
      stop()
      setView(null)
      if (document.visibilityState !== 'visible') return
      const abort = pending = new AbortController()
      const start = performance.now()
      try {
        const status = await load(abort.signal)
        if (abort.signal.aborted || status.mode === 'disabled') return
        const delay = status.nextCheckAt - status.evaluatedAt - (performance.now() - start)
        if (delay > 0) setView({ epoch, status })
        timer = setTimeout(() => { void read() }, Math.max(0, delay))
      } catch (error) {
        if (!abort.signal.aborted) setView({ epoch, error: notice(error, { key: 'tariffReadError' }) })
      }
    }
    const refresh = () => { void read() }
    document.addEventListener('visibilitychange', refresh)
    refresh()
    return () => { stop(); document.removeEventListener('visibilitychange', refresh) }
  }, [active, epoch, load])
  if (!active || view?.epoch !== epoch) return null
  if (view.error) return <div role="alert">{noticeText(t, view.error)}</div>
  if (!view.status) return null
  const mode = view.status.mode
  return <div data-aicraft-tariff={mode} style={{ display: 'flex', alignItems: 'center', gap: 6, color: colors[mode] }}>
    <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}><IconWarningTriangleOutlineRegular size={14} /></span>
    <span>{t('tariffMode', { mode: labels[mode] })}</span>
  </div>
}
