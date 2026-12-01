/**
 * FILE: plugin/src/execution-accounting/generation.ts
 * DESCRIPTION: Fold comparable owned final-response tokens and decode durations
 */
import { z } from 'zod';
import type { SessionEvent } from '@deepseek-ai/dsh-session/types';
import type { UiMessage } from '../ui-message.ts';
import type { GenerationSpeed } from './types.ts';
declare const reasonSchema: z.ZodEnum<{
    output: "output";
    route: "route";
    boundary: "boundary";
    first: "first";
}>;
export declare const ownGenerationSchema: z.ZodObject<{
    route: z.ZodNullable<z.ZodObject<{
        provider: z.ZodString;
        model: z.ZodString;
    }, z.core.$strip>>;
    step: z.ZodNullable<z.ZodObject<{
        turn: z.ZodNumber;
        step: z.ZodNumber;
        started: z.ZodBoolean;
        first: z.ZodNullable<z.ZodNumber>;
        closed: z.ZodBoolean;
        routes: z.ZodArray<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        unknown: z.ZodBoolean;
    }, z.core.$strip>>;
    models: z.ZodArray<z.ZodObject<{
        provider: z.ZodString;
        model: z.ZodString;
        outputTokens: z.ZodNumber;
        durationMs: z.ZodNumber;
        samples: z.ZodNumber;
        reasons: z.ZodArray<z.ZodEnum<{
            output: "output";
            route: "route";
            boundary: "boundary";
            first: "first";
        }>>;
    }, z.core.$strip>>;
    reasons: z.ZodArray<z.ZodEnum<{
        output: "output";
        route: "route";
        boundary: "boundary";
        first: "first";
    }>>;
}, z.core.$strip>;
export type OwnGeneration = z.infer<typeof ownGenerationSchema>;
type Reason = z.infer<typeof reasonSchema>;
export declare const emptyGeneration: () => OwnGeneration;
export declare const emptyGenerationSpeed: () => GenerationSpeed;
/** Keep retry's first output, ignore inherited measurements and close each final contribution once.
 * Routing before the first output is context; routing afterwards constrains attribution.
 */
export declare function foldGeneration(previous: OwnGeneration, event: SessionEvent, owned: boolean): OwnGeneration;
/** Translate fold facts into locale-independent reasons; presentation owns the actual language.
 */
export declare function generationReasons(reasons: Reason[]): UiMessage[];
/** Finalize only comparable sums; coverage and final-message gaps never disappear in aggregation.
 */
export declare function finishGenerationSpeed(value: GenerationSpeed): GenerationSpeed;
export {};
