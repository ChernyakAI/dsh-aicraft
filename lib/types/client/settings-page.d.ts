/**
 * FILE: plugin/src/client/settings-page.tsx
 * DESCRIPTION: Compose the profile settings sections with one shared layout
 */
import type { ComponentProps } from 'react';
import { AppearancePage } from './appearance-settings.tsx';
import { CostSettingsPage } from './cost-settings.tsx';
import { McpSettings } from './mcp-settings.tsx';
/** Keep section geometry together without observing profile data a second time.
 */
export declare function SettingsPage({ settings, cost, locale, mcp }: ComponentProps<typeof AppearancePage> & {
    cost: ComponentProps<typeof CostSettingsPage>['settings'];
    mcp: ComponentProps<typeof McpSettings>['port'];
}): import("react").JSX.Element;
