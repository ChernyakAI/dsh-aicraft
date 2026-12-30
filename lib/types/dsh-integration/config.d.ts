/**
 * FILE: plugin/src/dsh-integration/config.ts
 * DESCRIPTION: Define profile appearance and deployment limits for Git reads and project writer locks
 */
import Schema from '@deepseek-ai/schemastery';
import type { AssistantModel } from './assistant-profile.ts';
import type { ProjectSelection } from './project-selection.ts';
/** Execution limits supplied by the plugin configuration. */
export interface ProjectConfig {
    gitTimeoutMs: number;
    gitGraceMs: number;
    lockWaitMs: number;
}
/** Profile appearance and deployment limits.*/
export type Config = ReturnType<typeof Config>;
/** Declare the profile preference and validate operation limits before plugin activation.*/
export declare const Config: Schema<Schemastery.ObjectS<NoInfer<{
    /** Persist the live profile appearance preference.*/
    oneCDark: Schema<boolean, boolean, "volatile-defined">;
    /** Persist a single opt-in choice for the DSH profile.*/
    calculateDeepSeekCost: Schema<boolean, boolean, "volatile-defined">;
    /** Persist explicit panel selection in the profile.*/
    projectSelection: Schema<NoInfer<ProjectSelection>, NoInfer<ProjectSelection>, "volatile">;
    assistantModel: Schema<NoInfer<AssistantModel>, NoInfer<AssistantModel>, "volatile">;
    assistantInstruction: Schema<string, string, "volatile-defined">;
    gitTimeoutMs: Schema<number, number, "defined">;
    gitGraceMs: Schema<number, number, "defined">;
    lockWaitMs: Schema<number, number, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    /** Persist the live profile appearance preference.*/
    oneCDark: Schema<boolean, boolean, "volatile-defined">;
    /** Persist a single opt-in choice for the DSH profile.*/
    calculateDeepSeekCost: Schema<boolean, boolean, "volatile-defined">;
    /** Persist explicit panel selection in the profile.*/
    projectSelection: Schema<NoInfer<ProjectSelection>, NoInfer<ProjectSelection>, "volatile">;
    assistantModel: Schema<NoInfer<AssistantModel>, NoInfer<AssistantModel>, "volatile">;
    assistantInstruction: Schema<string, string, "volatile-defined">;
    gitTimeoutMs: Schema<number, number, "defined">;
    gitGraceMs: Schema<number, number, "defined">;
    lockWaitMs: Schema<number, number, "defined">;
}>>, "plain">;
