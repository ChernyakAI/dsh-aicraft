import type { Translator } from './messages.ts';
import type { PanelFace } from './panel-ports.ts';
interface FooterProps extends Pick<PanelFace, 'followMcpPanel' | 'readCostStatus'> {
    t: Translator;
    projectPath?: string;
    branch?: string | null;
    taskId?: string;
    taskBranch?: string | null;
    visible: boolean;
    connected: boolean;
    costEnabled: boolean;
    costEpoch: number;
    taskOpen: boolean;
}
/** Keep context available even without a task, a tariff or an active MCP stream.
 */
export declare function PanelFooter({ t, projectPath, branch, taskId, taskBranch, visible, connected, costEnabled, costEpoch, taskOpen, followMcpPanel, readCostStatus }: FooterProps): import("react").JSX.Element;
export {};
