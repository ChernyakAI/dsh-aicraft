/**
 * FILE: plugin/src/client/panel-ports.ts
 * DESCRIPTION: Compose the operation ports supplied to the panel by DSH integration
 */
import type { MaterialDocument } from 'dsh-aicraft/types';
import type { OperationResult } from '../types.ts';
import type { CostPreferenceSnapshot, ProjectSelectionSnapshot } from '../dsh-integration/profile-snapshot.ts';
import type { PanelCommandPorts, PanelProjectPorts } from './logic/panel-model.ts';
import type { ProjectObservationPorts } from './logic/project-observation.ts';
import type { TaskCreationPorts } from './logic/task-creation.ts';
import type { ExecutorStartPorts, ExecutorCheckPorts } from './logic/executor-launch.ts';
import type { JournalPorts } from './logic/journal-model.ts';
import type { MaterialsReadPorts } from './logic/materials-model.ts';
import type { StatisticsPorts } from './logic/statistics-model.ts';
import type { TariffPorts } from './logic/tariff-model.ts';
import type { McpPorts } from './logic/mcp-panel-model.ts';
import type { ProcessSettingsPorts } from './logic/process-settings-model.ts';
import type { RoleSettingsPorts } from './logic/role-settings-model.ts';
import type { AssistantPorts } from './logic/assistant-entry.ts';
import type { ModelCatalogPorts } from './logic/model-catalog.ts';
/** React bridge subscriptions. */
interface PanelReactSubscriptions {
    /** Observe platform recovery independently of an AICraft snapshot. */
    useConnectionGeneration(): number | null;
    /** Observe saved selection without changing the open panel.*/
    useProjectSelection(): ProjectSelectionSnapshot;
    useCostPreference(): CostPreferenceSnapshot;
}
/** Read and save panel materials. */
interface MaterialsPorts extends MaterialsReadPorts {
    /** Client save port passed to TaskRequestDialog's document editor.*/
    saveMaterial(workspaceId: string, path: string, text: string, version: string, signal: AbortSignal): Promise<OperationResult<MaterialDocument>>;
}
/** Operations supplied by DSH integration to the panel, with shared mutation outcomes.
 */
export interface PanelFace extends PanelReactSubscriptions, PanelProjectPorts, ProjectObservationPorts, PanelCommandPorts, TaskCreationPorts, ExecutorStartPorts, ExecutorCheckPorts, StatisticsPorts, TariffPorts, MaterialsPorts, ProcessSettingsPorts, RoleSettingsPorts, ModelCatalogPorts, JournalPorts, McpPorts {
    assistant: AssistantPorts;
}
export {};
