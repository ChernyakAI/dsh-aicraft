/**
 * FILE: plugin/src/client/messages.ts
 * DESCRIPTION: Render retained presentation facts using the current translator
 */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import { type UiMessage } from '../ui-message.ts';
import { type Notice } from './notice.ts';
export type Translator = PropsLocale<'aicraft'>['t'];
/** Render only new causes, retaining the file of a newly exposed secondary constraint.
 */
export declare function additionalMessage(t: Translator, shown: UiMessage | undefined, message: UiMessage | undefined, original?: string): string;
/**
 * Translate a known descriptor; unknown keys use an action explanation and the original diagnostic.
 */
export declare function messageText(t: Translator, message: UiMessage | undefined, original?: string | null): string;
/**
 * Render a retained failure at display time, preserving structured reasons and original external details.
 */
export declare function noticeText(t: Translator, retained: Notice | null): string;
