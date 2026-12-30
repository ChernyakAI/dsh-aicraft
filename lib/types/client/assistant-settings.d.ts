import type { AssistantPorts } from './logic/assistant-entry.ts';
import { type Translator } from './messages.ts';
export type AssistantSettingsPorts = Pick<AssistantPorts, 'profile' | 'modelCatalog' | 'defaults'>;
type Props = {
    t: Translator;
    settings: AssistantSettingsPorts;
    close(): void;
};
/** Apply each explicit selection once and wait for reconciliation before continuing the original entry.
 */
export declare function AssistantSettings({ settings, t, close }: Props): import("react").JSX.Element;
export {};
