/**
 * FILE: plugin/src/dsh-integration/appearance-controller.tsx
 * DESCRIPTION: Register OneC Dark and mount global AICraft settings, including MCP, outside panel lifetime
 */
import type { Context } from '@deepseek-ai/cordis';
import type { AppearanceSettings } from './appearance-settings.tsx';
/** Connect native profile settings to presentation without changing task or editor owners.*/
export declare function mountAppearance(ctx: Context, settings: AppearanceSettings): () => void;
