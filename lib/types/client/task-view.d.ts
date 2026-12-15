/**
 * FILE: plugin/src/client/task-view.tsx
 * DESCRIPTION: Render task steps and explicit stage actions
 */
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types';
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { RunModel, StepView, TaskView } from 'dsh-aicraft/types';
import { type ReactNode } from 'react';
import { type Translator } from './messages.ts';
/** Open only the original conversation selected from one saved run.
 */
export declare function CallerConversation({ t, sessionId, open }: {
    t: Translator;
    sessionId: string | null | undefined;
    open(): void;
}): ReactNode;
/** Keep the separators visible when the menu shrinks.
 */
export declare const stepMenuStyles = "\n.aicraft-step-menu [role=\"separator\"] {\n  height: 1px;\n  min-height: 1px;\n  flex-shrink: 0;\n  background: var(--dsw-alias-border-l3);\n}\n";
/**
 * Compact stage commands using the same menu and button primitives as DSH.
 */
export declare function StepActions({ blocked, step, previousSteps, returnTo, current, disabled, busy, setModel, prompt, run, runWithModel, modelCatalog, t, select }: {
    blocked: boolean;
    step: StepView;
    previousSteps: StepView[];
    returnTo(stepId: string): Promise<void>;
    current: boolean;
    disabled: boolean;
    busy: boolean;
    setModel(model: RunModel): Promise<void>;
    prompt(): void;
    run(): void;
    modelCatalog(): Promise<ModelCatalog>;
    runWithModel(model: RunModel): void;
    t: PropsLocale<'aicraft'>['t'];
    select(kind: 'goto' | 'skip' | 'complete'): void;
}): ReactNode;
/**
 * Render task steps independently of project loading and panel state.
 */
export declare function TaskStages({ task, busy, t, showStageMaterials, actions }: {
    task: TaskView;
    busy: boolean;
    t: PropsLocale<'aicraft'>['t'];
    showStageMaterials(stepId: string): void;
    actions(step: StepView): ReactNode;
}): ReactNode;
