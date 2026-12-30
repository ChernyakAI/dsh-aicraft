/**
 * FILE: plugin/src/client/tariff-indicator.tsx
 * DESCRIPTION: Display the server tariff while the AICraft panel is visible
 */
import { IconWarningTriangleOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { TariffModel, type TariffFacts, type TariffPorts } from './logic/tariff-model.ts'
import { noticeText, type Translator } from './messages.ts'
const labels = { peak: 'Peak', 'off-peak': 'Off Peak', unavailable: 'N/A' }
const colors = {
  peak: 'var(--aicraft-warning, #e8b45d)',
  'off-peak': 'var(--aicraft-success, #22a06b)',
  unavailable: 'var(--aicraft-muted, #8b9098)',
}

/** Render the tariff and synchronously bridge browser document visibility.*/
export function TariffIndicator({ t, load, visible, connected, costEnabled, epoch }: {
  t: Translator
  load: TariffPorts['readCostStatus']
} & Omit<TariffFacts, 'documentVisible'>) {
  const [model] = useState(() => new TariffModel({ readCostStatus: load }))
  const { status, error } = useSyncExternalStore(model.subscribe, model.getSnapshot)
  useLayoutEffect(() => {
    const update = () => model.update({ visible, connected, costEnabled, epoch, documentVisible: document.visibilityState === 'visible' })
    document.addEventListener('visibilitychange', update)
    update()
    return () => document.removeEventListener('visibilitychange', update)
  }, [model, visible, connected, costEnabled, epoch])
  useLayoutEffect(() => () => model.dispose(), [model])
  if (error) return <div role="alert">{noticeText(t, error)}</div>
  if (!status) return null
  const mode = status.mode
  return <div data-aicraft-tariff={mode} className="aicraft-ui-tariff" style={{ color: colors[mode] }}>
    <span aria-hidden="true" className="aicraft-ui-tariff-icon"><IconWarningTriangleOutlineRegular size={14} /></span>
    <span>{t('tariffMode', { mode: labels[mode] })}</span>
  </div>
}
