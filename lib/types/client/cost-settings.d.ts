import type { ProfileSettings } from '../dsh-integration/appearance-settings.tsx';
import type { LocaleSource } from '../dsh-integration/client-locale.tsx';
/** Show the effective cost preference and report save and read outcomes independently.
 */
export declare function CostSettingsPage({ settings, locale }: {
    settings: Pick<ProfileSettings, 'subscribe' | 'getCostSnapshot' | 'setCalculateCost'>;
    locale: LocaleSource;
}): import("react").JSX.Element;
