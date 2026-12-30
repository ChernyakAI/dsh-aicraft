/**
 * FILE: plugin/src/mcp-access/mcp-policy.ts
 * DESCRIPTION: Shared recipient and HTTP consent rules for a draft and a confirmed MCP connection
 */
import type { Connection, McpProfileAction, McpProfileRow } from './mcp-profile-data.ts';
export type AccessIssue = 'recipientRequired' | 'httpDataRequired' | 'httpTokenRequired';
export type Authorization = 'none' | 'saved' | 'new';
export type TokenMode = 'keep' | 'useSaved' | 'replace' | 'clear';
/** Classify the original authority before URL normalization can expand the local exception.
 */
export declare function transport(url: string): "local" | "https" | "http" | undefined;
type Choice = Pick<McpProfileRow, 'url' | 'httpAllowed' | 'hasToken' | 'accessIssue' | 'tokenRecipientUrl'>;
/** Keep the former URL only when it actually selected this reference.*/
export declare function savedChoice({ url, tokenRef, binding }: Connection): Choice;
/** Compute choices without receiving any secret. Clearing can narrow an existing grant.
 */
export declare function exchangeChoice(previous: Choice | undefined, url: string, mode: TokenMode | ''): {
    changed: boolean;
    authorization: Authorization;
    http: boolean;
    inherited: boolean;
};
/** Validate the actual Remote selection before allocating a key or persisting an intent.
 */
export declare function saveIssue(action: McpProfileAction, previous?: Connection): AccessIssue | 'operation' | 'token' | undefined;
/** Bind only a validated save, never an externally changed row.*/
export declare function bindConnection(row: Connection, httpAccepted: boolean): Connection;
export {};
