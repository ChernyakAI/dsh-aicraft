/**
 * FILE: plugin/src/client/logic/project-key.ts
 * DESCRIPTION: Keep the original workspace and main directory together across panel and editor lifetimes
 */
/** Local identity for a panel operation or draft.*/
export declare function projectKey(workspaceId: string, mainDirectory: string): string;
/** Recover the two Remote arguments without looking up a newer directory.*/
export declare function projectAddress(key: string): [string, string];
