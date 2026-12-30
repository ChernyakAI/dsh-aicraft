/**
 * FILE: plugin/src/client/notice.ts
 * DESCRIPTION: Retain operation results independently of the current translator
 */
import type { UiMessage } from '../ui-message.ts';
/** Local messages retain the original failure, including unknown outcomes and nested causes. */
export interface Notice {
    value: unknown;
    context?: UiMessage;
}
/**
 * Retain an asynchronous result without freezing its language.
 */
export declare function notice(value: unknown, context?: UiMessage): Notice;
/**
 * Capture diagnostic data for an immutable model snapshot, retaining Error's own message and cause.
 */
export declare function snapshotNotice(value: unknown): Readonly<Notice>;
