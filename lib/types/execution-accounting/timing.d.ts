/**
 * FILE: plugin/src/execution-accounting/timing.ts
 * DESCRIPTION: Fold owned native timing boundaries and confirmed model attribution
 */
import { z } from 'zod';
import type { SessionEvent } from '@deepseek-ai/dsh-session/types';
export declare const routeSchema: z.ZodObject<{
    provider: z.ZodString;
    model: z.ZodString;
}, z.core.$strip>;
export declare const ownTimingSchema: z.ZodObject<{
    llm: z.ZodObject<{
        ms: z.ZodNumber;
        count: z.ZodNumber;
        missing: z.ZodBoolean;
    }, z.core.$strip>;
    tools: z.ZodObject<{
        ms: z.ZodNumber;
        count: z.ZodNumber;
        missing: z.ZodBoolean;
    }, z.core.$strip>;
    elapsedMissing: z.ZodBoolean;
    unattributedLlmMs: z.ZodNumber;
    unattributedToolMs: z.ZodNumber;
    llmDistributionIncomplete: z.ZodBoolean;
    toolDistributionIncomplete: z.ZodBoolean;
    models: z.ZodArray<z.ZodObject<{
        provider: z.ZodString;
        model: z.ZodString;
        llm: z.ZodObject<{
            ms: z.ZodNumber;
            count: z.ZodNumber;
            missing: z.ZodBoolean;
        }, z.core.$strip>;
        tools: z.ZodObject<{
            ms: z.ZodNumber;
            count: z.ZodNumber;
            missing: z.ZodBoolean;
        }, z.core.$strip>;
        llmDistributionIncomplete: z.ZodBoolean;
    }, z.core.$strip>>;
    step: z.ZodNullable<z.ZodObject<{
        turn: z.ZodNumber;
        step: z.ZodNumber;
        start: z.ZodNumber;
        closed: z.ZodBoolean;
        routes: z.ZodArray<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        unknown: z.ZodBoolean;
    }, z.core.$strip>>;
    calls: z.ZodArray<z.ZodObject<{
        turn: z.ZodNumber;
        step: z.ZodNumber;
        id: z.ZodString;
        start: z.ZodNullable<z.ZodNumber>;
        route: z.ZodNullable<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        closed: z.ZodBoolean;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type OwnTiming = z.infer<typeof ownTimingSchema>;
type Route = z.infer<typeof routeSchema>;
export declare const emptyTiming: () => OwnTiming;
/** Consume owned boundaries; native recovery results never supply a missing finish timestamp.
 * Recovery for inherited calls has no owned pending call and contributes no measurement.
 */
export declare function foldTiming(previous: OwnTiming, event: SessionEvent, currentRoute: Route | null): OwnTiming;
export {};
