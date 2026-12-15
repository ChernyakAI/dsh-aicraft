/**
 * FILE: plugin/src/project-settings/identifier.ts
 * DESCRIPTION: Shared whole-string identifier syntax for forms and commands
 */
export const settingsIdPattern = /^[a-z][a-z0-9-]*$/
export const settingsIdHtmlPattern = String.raw`[a-z][a-z0-9\-]*`
