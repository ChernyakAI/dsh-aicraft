import { ProcessSettingsModel, type ProcessInputs } from './logic/process-settings-model.ts';
import type { RoleSettingsPorts } from './logic/role-settings-model.ts';
import type { Translator } from './messages.ts';
import type { ModelCatalogPorts } from './logic/model-catalog.ts';
import { type ReactNode } from 'react';
interface Props extends ProcessInputs {
    t: Translator;
    editors: Map<string, ProcessSettingsModel>;
    externalRevision: number;
    workspaceId: string;
    back: ReactNode;
    saveRole: RoleSettingsPorts['saveRole'];
    deleteRole: RoleSettingsPorts['deleteRole'];
    modelCatalog: ModelCatalogPorts['modelCatalog'];
}
/**
 * Form editor for project templates; existing task processes are left intact.
 */
export declare function ProcessSettings({ t, editors, externalRevision, workspaceId, back, saveRole, deleteRole, modelCatalog, ...inputs }: Props): import("react").JSX.Element;
export {};
