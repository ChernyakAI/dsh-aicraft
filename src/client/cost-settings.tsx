/**
 * FILE: plugin/src/client/cost-settings.tsx
 * DESCRIPTION: Present the profile-wide cost preference and its confirmed state
 */
import { useSyncExternalStore } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AppearanceSettings } from '../dsh-integration/appearance-settings.tsx'
import type { LocaleSource } from '../dsh-integration/client-locale.tsx'
import { notice, noticeText } from './messages.ts'

/** Show the effective cost preference and report save and read outcomes independently.
 */
export function CostSettingsPage({ settings, locale }: { settings: AppearanceSettings; locale: LocaleSource }) {
  const state = useSyncExternalStore(settings.subscribe, settings.getCostSnapshot)
  const { t } = useSyncExternalStore(locale.subscribe, locale.getSnapshot)
  const reconciled = state.status === 'ready' && state.reconciled && state.enabled !== undefined
  const outcome = state.writeOutcome === 'unknown' ? state.status === 'unavailable' ? 'costUnknown'
    : reconciled ? state.enabled ? 'costReconciledOn' : 'costReconciledOff' : 'costChecking'
    : state.writeOutcome === 'rejected' ? 'costRejected' : state.writeOutcome === 'pending' ? 'costSaving' : null
  return <section className="aicraft-text-surface" aria-label={t('costGeneral')}>
    <h2>{t('costGeneral')}</h2>
    <div className="aicraft-settings-row">
      <span className="aicraft-settings-name">{t('calculateDeepSeekCost')}</span>
      <Switch label={t('calculateDeepSeekCost')} checked={state.enabled === true}
        disabled={state.status !== 'ready' || !state.writable || state.writeOutcome === 'pending'
        || state.writeOutcome === 'unknown' && !state.reconciled}
        onChange={(enabled) => { void settings.setCalculateCost(enabled) }} />
    </div>
    <p className="aicraft-settings-hint">{t('costSettingsHint')}</p>
    {state.status === 'loading' && <p role="status">{t('costLoading')}</p>}
    {state.status === 'unavailable' && <p role="alert">{state.readReason === undefined ? t('costUnavailable')
      : noticeText(t, notice(state.readReason, { key: 'costUnavailable' }))}</p>}
    {outcome && <p role={state.writeOutcome === 'pending' || reconciled ? 'status' : 'alert'}>
      {state.reason === undefined ? t(outcome) : noticeText(t, notice(state.reason, { key: outcome }))}
    </p>}
  </section>
}
