/**
 * FILE: plugin/src/dsh-integration/edt-mcp-preset.ts
 * DESCRIPTION: Declare the EDT-MCP preset using the installed Standard Mode composition
 */
import type { Context } from '@deepseek-ai/cordis';
/** Use the same packaged roots for the native registry and the settings catalog.*/
export declare const bundledSkillSources: readonly [{
    readonly connectionType: "edt-mcp";
    readonly providerName: "aicraft-edt-mcp-bundled";
    readonly bundledSkillDir: string;
}, {
    readonly connectionType: "vanessa-automation";
    readonly providerName: "aicraft-vanessa-automation-bundled";
    readonly bundledSkillDir: string;
}];
/** Resolve runtime components from the running DSH entry point.*/
export declare function hostRequire(): NodeJS.Require;
/** Register a restorable preset independently of its launch permission.*/
export declare function installEdtMcpPreset(ctx: Context): void;
