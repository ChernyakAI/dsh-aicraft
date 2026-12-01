import type { AppearanceSettings } from '../dsh-integration/appearance-settings.tsx';
import type { LocaleSource } from '../dsh-integration/client-locale.tsx';
/** Show the effective cost preference and report save and read outcomes independently.
 */
export declare function CostSettingsPage({ settings, locale }: {
    settings: AppearanceSettings;
    locale: LocaleSource;
}): import("react").JSX.Element;
