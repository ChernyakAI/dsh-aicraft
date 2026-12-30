/**
 * FILE: plugin/src/client/shared-styles.ts
 * DESCRIPTION: Shared panel dimensions and control styles, including portal content
 */
export declare const messageClass = "aicraft-ui-message";
export declare const compactClass = "aicraft-ui-compact";
export declare const dialogActionsClass = "aicraft-ui-dialog-actions";
export declare const settingsFieldClass = "aicraft-ui-settings-field";
export declare const invalidFieldClass = "aicraft-ui-invalid-field";
/** Let themes override related measurements without changing the default color roles.
 */
export declare const sharedStyles = "\n:root {\n  --aicraft-selection-control-size: 40px;\n  --aicraft-picker-width: 300px;\n  --aicraft-control-radius: 7px;\n  --aicraft-action-gap: 8px;\n  --aicraft-caption-size: 12px;\n  --aicraft-settings-field-radius: 6px;\n  --aicraft-settings-field-padding: 8px;\n  --aicraft-table-radius: 10px;\n  --aicraft-body-size: 13px;\n  --aicraft-panel-inline-padding: 20px;\n  --aicraft-compact-control-size: 28px;\n  --aicraft-role-width: 720px;\n  --aicraft-role-height: 700px;\n  --aicraft-role-text-min-height: 120px;\n  --aicraft-settings-cell-padding: 6px 8px;\n  --aicraft-settings-heading-padding: 8px;\n  --aicraft-settings-action-cell-padding: 4px 2px;\n  --aicraft-settings-field-gap: 12px;\n  --aicraft-settings-actions-offset: 16px;\n  --aicraft-settings-section-offset: 24px;\n  --aicraft-settings-heading-offset: 8px;\n  --aicraft-process-id-offset: 12px;\n  --aicraft-process-hint-offset: 4px;\n}\n.aicraft-ui-message { white-space: pre-wrap; overflow-wrap: anywhere; }\nbutton.aicraft-ui-compact { width: var(--aicraft-compact-control-size); padding: 0; }\n.aicraft-ui-dialog-actions { display: flex; justify-content: flex-end; gap: var(--aicraft-action-gap); }\n.aicraft-ui-settings-field {\n  width: 100%;\n  box-sizing: border-box;\n  padding: var(--aicraft-settings-field-padding);\n  border: 1px solid var(--aicraft-border, #8090a050);\n  border-radius: var(--aicraft-settings-field-radius);\n  background: transparent;\n  color: inherit;\n  font: inherit;\n}\n.aicraft-ui-invalid-field { border-color: var(--aicraft-error, #dc4545); }\n";
