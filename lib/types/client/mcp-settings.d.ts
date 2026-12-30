import type { LocaleSource } from '../dsh-integration/client-locale.tsx';
import type { McpProfileAction, McpProfileView } from '../mcp-access/mcp-profile-data.ts';
import type { BundledEdtMcpSkill } from '../mcp-access/mcp-profile-data.ts';
interface ProfilePort {
    read(actionId?: string): Promise<McpProfileView>;
    change(action: McpProfileAction): Promise<McpProfileView>;
    skills(): Promise<BundledEdtMcpSkill[]>;
}
/** Share the profile's own diagnostic keys with the assistant entry.*/
export declare const mcpReasons: {
    readonly recipientRequired: "mcpRecipient";
    readonly httpDataRequired: "mcpRequireData";
    readonly httpTokenRequired: "mcpRequireToken";
    readonly profile: "mcpProfileUnavailable";
    readonly invalidDocument: "mcpInvalidDocument";
    readonly stale: "mcpStale";
    readonly external: "mcpStale";
    readonly mode: "mcpEnableFirst";
    readonly name: "mcpInvalidName";
    readonly url: "mcpInvalidUrl";
    readonly occupied: "mcpOccupied";
    readonly token: "mcpInvalidToken";
    readonly credentials: "mcpCredentialsUnavailable";
    readonly registration: "mcpRegistration";
    readonly cleanup: "mcpCleanup";
    readonly removalUnknown: "mcpCleanup";
    readonly restore: "mcpRestore";
    readonly pending: "mcpPending";
    readonly pendingConflict: "mcpPendingConflict";
    readonly operation: "mcpOperationFailed";
};
/**
 * Render confirmed choices, live statuses, and actions fenced by the revision the user saw.
 */
export declare function McpSettings({ port, locale }: {
    port: ProfilePort;
    locale: LocaleSource;
}): import("react").JSX.Element;
export {};
