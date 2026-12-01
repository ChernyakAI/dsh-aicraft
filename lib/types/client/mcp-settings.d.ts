import type { LocaleSource } from '../dsh-integration/client-locale.tsx';
import type { McpProfileAction, McpProfileView } from '../dsh-integration/mcp-profile-data.ts';
import type { BundledEdtMcpSkill } from '../dsh-integration/mcp-profile-data.ts';
interface ProfilePort {
    read(actionId?: string): Promise<McpProfileView>;
    change(action: McpProfileAction): Promise<McpProfileView>;
    skills(): Promise<BundledEdtMcpSkill[]>;
}
/**
 * Render confirmed choices, live statuses, and actions fenced by the revision the user saw.
 */
export declare function McpSettings({ port, locale }: {
    port: ProfilePort;
    locale: LocaleSource;
}): import("react").JSX.Element;
export {};
