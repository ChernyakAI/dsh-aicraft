import type { AppearanceSettings } from '../dsh-integration/appearance-settings.tsx';
import type { LocaleSource } from '../dsh-integration/client-locale.tsx';
/**
 * Render read availability and retained outcomes with the caller's pending-message policy.
 */
export declare function AppearanceStatus({ settings, locale, showPending }: {
    settings: AppearanceSettings;
    locale: LocaleSource;
    showPending: boolean;
}): import("react").JSX.Element;
/** Global settings remain usable with no project, task, or session.*/
export declare function AppearancePage({ settings, locale }: {
    settings: AppearanceSettings;
    locale: LocaleSource;
}): import("react").JSX.Element;
