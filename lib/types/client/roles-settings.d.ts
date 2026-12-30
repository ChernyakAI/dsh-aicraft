import type { ProcessSettingsModel } from './logic/process-settings-model.ts';
import { type RoleInputs } from './logic/role-settings-model.ts';
import type { Translator } from './messages.ts';
interface Props extends RoleInputs {
    t: Translator;
    process: ProcessSettingsModel;
}
/** Shared role instructions and confirmed deletion, without changing process drafts.
 */
export declare function RolesSettings({ t, process, ...inputs }: Props): import("react").JSX.Element;
export {};
