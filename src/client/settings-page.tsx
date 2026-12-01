/**
 * FILE: plugin/src/client/settings-page.tsx
 * DESCRIPTION: Compose the profile settings sections with one shared layout
 */
import type { ComponentProps } from 'react'
import { AppearancePage } from './appearance-settings.tsx'
import { CostSettingsPage } from './cost-settings.tsx'
import { McpSettings } from './mcp-settings.tsx'

/** Keep section geometry together without observing profile data a second time.
 */
export function SettingsPage({ settings, locale, mcp }: ComponentProps<typeof AppearancePage> & {
  mcp: ComponentProps<typeof McpSettings>['port']
}) {
  return <div className="aicraft-settings-page">
    <style>{`
      .aicraft-settings-page { box-sizing: border-box; width: 100%; max-width: 768px; padding: 24px; font-size: 14px; }
      .aicraft-settings-page > section > h2 { margin: 0 0 16px; font-size: 18px; line-height: 26px; font-weight: 600; }
      .aicraft-settings-name { font-size: 14px; line-height: 22px; font-weight: 600; }
      .aicraft-settings-divider { margin: 24px 0; border: 0; border-top: .5px solid var(--dsw-alias-border-l2); }
      .aicraft-settings-row { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
      .aicraft-settings-row > :first-child { min-width: 0; }
      .aicraft-settings-page .aicraft-settings-hint { margin: 4px 0 0; font-size: 12px; line-height: 18px; font-weight: 400;
        color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
      .aicraft-settings-page [role=switch][aria-checked=true] {
        background: var(--aicraft-settings-switch-on, var(--dsw-alias-brand-primary)); }
    `}</style>
    <CostSettingsPage settings={settings} locale={locale} />
    <hr className="aicraft-settings-divider" />
    <AppearancePage settings={settings} locale={locale} />
    <hr className="aicraft-settings-divider" />
    <McpSettings port={mcp} locale={locale} />
  </div>
}
