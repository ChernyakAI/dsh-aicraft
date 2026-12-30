/**
 * FILE: plugin/src/client/settings-page.tsx
 * DESCRIPTION: Compose the profile settings sections with one shared layout
 */
import { Button, IconTrashOutlineRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { AssistantVersion } from '../dsh-integration/assistant-profile.ts'
import { confirmationClass } from './action-styles.ts'
import { compactClass, messageClass } from './shared-styles.ts'
import { notice } from './notice.ts'
import { noticeText } from './messages.ts'
import { AssistantSettings, type AssistantSettingsPorts } from './assistant-settings.tsx'
import { useState, useSyncExternalStore, type ComponentProps } from 'react'
import { AppearancePage } from './appearance-settings.tsx'
import { CostSettingsPage } from './cost-settings.tsx'
import { McpSettings } from './mcp-settings.tsx'

/** Keep section geometry together without observing profile data a second time.
 */
export function SettingsPage({ settings, cost, locale, mcp, assistant }: ComponentProps<typeof AppearancePage> & {
  assistant: AssistantSettingsPorts
  cost: ComponentProps<typeof CostSettingsPage>['settings']
  mcp: ComponentProps<typeof McpSettings>['port']
}) {
  const [configuring, configure] = useState(false)
  const { t } = useSyncExternalStore(locale.subscribe, locale.getSnapshot)
  const { profile } = assistant
  const snapshot = useSyncExternalStore(profile.subscribe, profile.getAssistantSnapshot)
  const { values, writable, generation, revision } = snapshot
  const [question, ask] = useState<AssistantVersion | null>(null)
  const busy = snapshot.reset === 'pending'
  const issue = snapshot.reset && snapshot.reset !== 'pending' && notice(snapshot.reset.reason,
    { key: snapshot.reset.operationStatus === 'unknown' ? 'assistantResetUnknown' : 'assistantResetRejected' })
  const available = writable && !busy && values && (values.assistantModel.kind !== 'unset' || values.assistantInstruction !== '')
  /** Use the revision the user saw when requesting the reset.*/
  const reset = () => {
    if (!question || busy) return
    ask(null)
    void profile.writeAssistant(question, 'reset')
  }
  return <div className="aicraft-settings-page">
    <style>{`
      .aicraft-settings-page { box-sizing: border-box; width: 100%; max-width: 768px; padding: 24px; font-size: 14px; }
      .aicraft-settings-page > section > h2 { margin: 0 0 16px; font-size: 18px; line-height: 26px; font-weight: 600; }
      .aicraft-assistant-description { margin: 0 0 10px; line-height: 1.55; overflow-wrap: anywhere; }
      .aicraft-assistant-actions { display: flex; align-items: center; gap: 8px; padding-top: 2px; }
      .aicraft-settings-name { font-size: 14px; line-height: 22px; font-weight: 600; }
      .aicraft-settings-divider { margin: 24px 0; border: 0; border-top: .5px solid var(--dsw-alias-border-l2); }
      .aicraft-settings-row { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
      .aicraft-settings-row > :first-child { min-width: 0; }
      .aicraft-settings-page .aicraft-settings-hint { margin: 4px 0 0; font-size: 12px; line-height: 18px; font-weight: 400;
        color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
    `}</style>
    <section className="aicraft-text-surface" aria-label={t('assistantName')}>
      <h2>{t('assistantName')}</h2>
      <p className="aicraft-assistant-description">{t('assistantPurpose')}</p>
      <p className="aicraft-assistant-description">{t('assistantLocation')}</p>
      <div className="aicraft-assistant-actions">
        <button className="aicraft-assistant-link" type="button" role="link" disabled={busy}
          onClick={() => configure(true)}>{t('assistantConfigure')}</button>
        <Button type="button" variant="ghost" size="sm" className={compactClass} disabled={!available}
          title={t('assistantReset')} aria-label={t('assistantReset')}
          onClick={() => { if (available && revision !== undefined) ask({ generation, revision }) }}>
          <IconTrashOutlineRegular size={16} />
        </Button>
      </div>
      {question && question.generation === generation && <Modal open className="aicraft-text-surface" title={t('assistantResetQuestion')}
        closeLabel={t('close')} onClose={() => ask(null)} footer={<>
          <Button variant="ghost" onClick={() => ask(null)}>{t('cancel')}</Button>
          <Button variant="outline" className={confirmationClass} onClick={reset}>{t('assistantConfirmReset')}</Button>
        </>}><p>{t('assistantResetHint')}</p></Modal>}
      {issue && <p role="alert" className={messageClass}>{noticeText(t, issue)}</p>}
      {snapshot.status === 'unavailable' && !configuring && <p role="alert" className={messageClass}>
        {noticeText(t, notice(snapshot.readReason, { key: 'assistantReadFailed' }))}
      </p>}
      {configuring && <AssistantSettings t={t} settings={assistant} close={() => configure(false)}/>}
    </section>
    <hr className="aicraft-settings-divider" />
    <CostSettingsPage settings={cost} locale={locale} />
    <hr className="aicraft-settings-divider" />
    <AppearancePage settings={settings} locale={locale} />
    <hr className="aicraft-settings-divider" />
    <McpSettings port={mcp} locale={locale} />
  </div>
}
