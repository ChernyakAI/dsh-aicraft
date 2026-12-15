/**
 * FILE: plugin/src/task-management/identifier.ts
 * DESCRIPTION: Shared whole-string identifier syntax for forms and commands
 */
export const taskIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/
export const taskIdHtmlPattern = String.raw`[a-zA-Z0-9][a-zA-Z0-9_\-]{0,127}`
