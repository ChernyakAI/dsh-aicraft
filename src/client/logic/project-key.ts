/**
 * FILE: plugin/src/client/logic/project-key.ts
 * DESCRIPTION: Keep the original workspace and main directory together across panel and editor lifetimes
 */

/** Local identity for a panel operation or draft.*/
export function projectKey(workspaceId: string, mainDirectory: string): string {
  return JSON.stringify([workspaceId, mainDirectory])
}

/** Recover the two Remote arguments without looking up a newer directory.*/
export function projectAddress(key: string): [string, string] {
  return JSON.parse(key)
}
