import type { TariffStatus } from '../types.ts';
import { type Translator } from './messages.ts';
/** Track one request and its next boundary for a confirmed visible choice.*/
export declare function TariffIndicator({ t, load, active, epoch }: {
    t: Translator;
    load(signal: AbortSignal): Promise<TariffStatus>;
    active: boolean;
    epoch: number;
}): import("react").JSX.Element | null;
