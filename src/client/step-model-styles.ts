/**
 * FILE: plugin/src/client/step-model-styles.ts
 * DESCRIPTION: Style the model and reasoning choices in both step dialogs
 */
export const stepModelStyles = `
.aicraft-ui-step-model-hint { opacity: 0.65; }
.aicraft-ui-step-model-label { display: block; margin-bottom: 8px; }
.aicraft-ui-step-model-effort { margin-top: 12px; }
select.aicraft-ui-step-model-field {
  width: 100%;
  padding: var(--aicraft-settings-field-padding);
  color: inherit;
  background: transparent;
}
.aicraft-ui-step-model-warning { color: var(--aicraft-warning, var(--dsw-alias-label-primary)); }
`
