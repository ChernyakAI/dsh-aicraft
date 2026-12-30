import { type AssistantSettingsPorts } from './assistant-settings.tsx';
import { type ComponentProps } from 'react';
import { AppearancePage } from './appearance-settings.tsx';
import { CostSettingsPage } from './cost-settings.tsx';
import { McpSettings } from './mcp-settings.tsx';
/** Keep section geometry together without observing profile data a second time.
 */
export declare function SettingsPage({ settings, cost, locale, mcp, assistant }: ComponentProps<typeof AppearancePage> & {
    assistant: AssistantSettingsPorts;
    cost: ComponentProps<typeof CostSettingsPage>['settings'];
    mcp: ComponentProps<typeof McpSettings>['port'];
}): import("react").JSX.Element;
