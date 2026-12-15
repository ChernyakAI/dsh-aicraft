/**
 * FILE: plugin/src/dsh-integration/appearance-controller.tsx
 * DESCRIPTION: Bind theme operations, document styles and the original appearance row to DSH
 */
import type { Context } from '@deepseek-ai/cordis';
import type { ThemeHost, ThemeView } from '../themes/controller.ts';
/** Connect the client theme operations to the host and document.*/
export declare function themeHost(ctx: Context, settings: ThemeView): ThemeHost;
