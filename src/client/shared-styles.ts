/**
 * FILE: plugin/src/client/shared-styles.ts
 * DESCRIPTION: Shared panel dimensions and control styles, including portal content
 */
export const messageClass = 'aicraft-ui-message'
export const compactClass = 'aicraft-ui-compact'
export const dialogActionsClass = 'aicraft-ui-dialog-actions'
export const settingsFieldClass = 'aicraft-ui-settings-field'
export const invalidFieldClass = 'aicraft-ui-invalid-field'

/** Let themes override related measurements without changing the default color roles.
 */
export const sharedStyles = `
:root {
  --aicraft-selection-control-size: 40px;
  --aicraft-picker-width: 300px;
  --aicraft-control-radius: 7px;
  --aicraft-action-gap: 8px;
  --aicraft-caption-size: 12px;
  --aicraft-settings-field-radius: 6px;
  --aicraft-settings-field-padding: 8px;
  --aicraft-table-radius: 10px;
  --aicraft-body-size: 13px;
  --aicraft-panel-inline-padding: 20px;
  --aicraft-compact-control-size: 28px;
  --aicraft-role-width: 720px;
  --aicraft-role-height: 700px;
  --aicraft-role-text-min-height: 120px;
  --aicraft-settings-cell-padding: 6px 8px;
  --aicraft-settings-heading-padding: 8px;
  --aicraft-settings-action-cell-padding: 4px 2px;
  --aicraft-settings-field-gap: 12px;
  --aicraft-settings-actions-offset: 16px;
  --aicraft-settings-section-offset: 24px;
  --aicraft-settings-heading-offset: 8px;
  --aicraft-process-id-offset: 12px;
  --aicraft-process-hint-offset: 4px;
}
.${messageClass} { white-space: pre-wrap; overflow-wrap: anywhere; }
button.${compactClass} { width: var(--aicraft-compact-control-size); padding: 0; }
.${dialogActionsClass} { display: flex; justify-content: flex-end; gap: var(--aicraft-action-gap); }
.${settingsFieldClass} {
  width: 100%;
  box-sizing: border-box;
  padding: var(--aicraft-settings-field-padding);
  border: 1px solid var(--aicraft-border, #8090a050);
  border-radius: var(--aicraft-settings-field-radius);
  background: transparent;
  color: inherit;
  font: inherit;
}
.${invalidFieldClass} { border-color: var(--aicraft-error, #dc4545); }
`
