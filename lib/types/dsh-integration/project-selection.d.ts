/**
 * FILE: plugin/src/dsh-integration/project-selection.ts
 * DESCRIPTION: Define the profile-owned project selection value
 */
/** Profile selection is distinct from the open panel context.*/
export type ProjectSelection = Readonly<{
    kind: 'unset';
} | {
    kind: 'cleared';
} | {
    kind: 'project';
    workspaceId: string;
}>;
