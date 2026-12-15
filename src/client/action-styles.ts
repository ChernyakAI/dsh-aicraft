/**
 * FILE: plugin/src/client/action-styles.ts
 * DESCRIPTION: Shared outline variants for task actions and destructive confirmations
 */
// Qualify both variants with button so native outline rules cannot win by load order.
/** Share the task action class with the panel height measurement.
 */
export const taskActionClass = 'aicraft-task-action'
export const taskActionStyles = `
button.${taskActionClass} {
  border: 1px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-interactive-bg-hover);
  box-shadow: 0 1px 2px #0000000c;
  transition: background-color 120ms, box-shadow 120ms, transform 80ms;
}
button.${taskActionClass}:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
  box-shadow: 0 2px 4px #00000014;
}
button.${taskActionClass}:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: none;
}
`

/** Distinguish destructive confirmations from adjacent cancel buttons.
 */
export const confirmationClass = 'aicraft-destructive-confirm'
export const confirmationStyles = `
button.${confirmationClass} {
  color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent);
  background: var(--dsw-alias-interactive-bg-hover-danger);
}
button.${confirmationClass}:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 18%, transparent);
}
button.${confirmationClass}:active:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent);
}
`
