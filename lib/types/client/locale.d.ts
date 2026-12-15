/**
 * FILE: plugin/src/client/locale.ts
 * DESCRIPTION: Expose complete dictionaries and the typed DSH namespace
 */
import type { en } from './locales/en.ts';
export { en } from './locales/en.ts';
export { zh } from './locales/zh.ts';
export { ru } from './locales/ru.ts';
export { ja } from './locales/ja.ts';
export { es } from './locales/es.ts';
export { fr } from './locales/fr.ts';
export { de } from './locales/de.ts';
export { pt } from './locales/pt.ts';
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface LocaleNamespaceMap {
        /** AICraft presentation copy. */
        aicraft: keyof typeof en;
    }
}
