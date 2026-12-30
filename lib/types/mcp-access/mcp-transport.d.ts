import type { Connection, McpProfileRow } from './mcp-profile-data.ts';
export interface Route {
    readonly url: string;
    readonly headers: Record<string, string>;
    readonly issue?: McpProfileRow['exchangeIssue'];
    revoke(): Promise<void>;
}
/** Bind a new capability to one immutable external destination per registration.
 */
export declare class McpTransport {
    private readonly resolve;
    private readonly routes;
    private readonly server;
    private host?;
    private closed;
    constructor(resolve: (ref: string) => Promise<{
        value: string;
    } | undefined>);
    /** Prepare the native client's local configuration under the profile lock.*/
    prepare(row: Connection): Promise<Route>;
    /** Check the unmerged headers before reading any credential.*/
    private accept;
    /** Make exactly one request with the host's Fetch policy. Never expose a redirect or an upstream exception.
     */
    private forward;
    /** Invalidate first, then drain even a request waiting on the credential store.*/
    private revoke;
    /** Stop authorizing requests synchronously, retaining the port until manager shutdown.*/
    shutdown(): void;
    /** Release the port after all private clients have stopped.*/
    close(): Promise<void>;
}
