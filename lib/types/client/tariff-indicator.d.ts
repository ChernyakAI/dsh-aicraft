import { type TariffFacts, type TariffPorts } from './logic/tariff-model.ts';
import { type Translator } from './messages.ts';
/** Render the tariff and synchronously bridge browser document visibility.*/
export declare function TariffIndicator({ t, load, visible, connected, costEnabled, epoch }: {
    t: Translator;
    load: TariffPorts['readCostStatus'];
} & Omit<TariffFacts, 'documentVisible'>): import("react").JSX.Element | null;
