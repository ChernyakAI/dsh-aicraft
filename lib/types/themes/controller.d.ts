/**
 * FILE: plugin/src/themes/controller.ts
 * DESCRIPTION: Coordinate confirmed profile choices and the lifetime of client themes
 */
import type { AppearanceSnapshot } from '../dsh-integration/profile-snapshot.ts';
declare const styles: {
    select: string;
    controls: string;
};
type Release = () => void;
/** Describe one registration without running any platform actions.*/
export interface Palette {
    id: string;
    colorScheme: 'dark' | 'light';
    tokens: Record<string, string>;
    styles: readonly (keyof typeof styles)[];
}
interface Profile {
    getSnapshot(): AppearanceSnapshot;
    subscribe(listener: () => void): Release;
    setOneCDark(value: boolean): Promise<boolean>;
}
/** Expose only accepted facts, row availability and explicit changes to both views.*/
export interface ThemeView extends Profile {
    getSnapshot(): AppearanceSnapshot & {
        bridgeAvailable: boolean;
    };
}
/** Client effects owned by one binding to the native service.*/
export interface ThemeHost {
    register(palette: Palette): Release;
    active(): string;
    apply(id: string): void;
    observe(listener: () => void): Release;
    style(css: string, picker: boolean): void;
    bridge(available: (value: boolean) => void, choose: (action: () => void) => void): Release;
}
/** Keep the current target across unrelated profile changes and service replacements.
 */
export declare function createThemes(profile: Profile): {
    view: ThemeView;
    attach: (host: ThemeHost) => Release;
    select: (palette: Palette) => void;
    dispose: () => void;
};
export {};
