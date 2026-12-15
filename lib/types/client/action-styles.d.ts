/**
 * FILE: plugin/src/client/action-styles.ts
 * DESCRIPTION: Shared outline variants for task actions and destructive confirmations
 */
/** Share the task action class with the panel height measurement.
 */
export declare const taskActionClass = "aicraft-task-action";
export declare const taskActionStyles = "\nbutton.aicraft-task-action {\n  border: 1px solid var(--dsw-alias-border-l3);\n  background: var(--dsw-alias-interactive-bg-hover);\n  box-shadow: 0 1px 2px #0000000c;\n  transition: background-color 120ms, box-shadow 120ms, transform 80ms;\n}\nbutton.aicraft-task-action:hover:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-active);\n  box-shadow: 0 2px 4px #00000014;\n}\nbutton.aicraft-task-action:active:not(:disabled) {\n  transform: translateY(1px);\n  box-shadow: none;\n}\n";
/** Distinguish destructive confirmations from adjacent cancel buttons.
 */
export declare const confirmationClass = "aicraft-destructive-confirm";
export declare const confirmationStyles = "\nbutton.aicraft-destructive-confirm {\n  color: var(--dsw-alias-state-error-primary);\n  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent);\n  background: var(--dsw-alias-interactive-bg-hover-danger);\n}\nbutton.aicraft-destructive-confirm:hover:not(:disabled) {\n  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 18%, transparent);\n}\nbutton.aicraft-destructive-confirm:active:not(:disabled) {\n  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent);\n}\n";
