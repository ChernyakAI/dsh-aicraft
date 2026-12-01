/**
 * FILE: plugin/src/dsh-integration/edt-mcp-context.ts
 * DESCRIPTION: Contribute turn-scoped instructions and packaged skills to EDT-MCP
 */
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
export declare const inject: string[];
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    compositionError: z<string, string, "plain">;
}>>, Schemastery.ObjectT<NoInfer<{
    compositionError: z<string, string, "plain">;
}>>, "plain">;
/**
 * Share the confirmed turn selection between the native registry and prompt assembly.
 */
export declare function apply(ctx: Context, config: {
    compositionError?: string;
}): Promise<void>;
