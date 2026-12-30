/**
 * FILE: plugin/src/client/form-styles.ts
 * DESCRIPTION: Project initialization, task creation and the request dialog frame
 */
export const formStyles = `
.aicraft-ui-initialize { margin-top: 20px; font-size: var(--aicraft-body-size); }
.aicraft-ui-init-hint { opacity: 0.65; }
.aicraft-ui-init-fields { border: 0; margin: 0; padding: 0; }
.aicraft-ui-init-label { display: block; margin-bottom: 16px; }
.aicraft-ui-process-id { margin-bottom: var(--aicraft-process-id-offset); }
.aicraft-ui-id-label { display: block; }
.aicraft-ui-process-hint { margin: var(--aicraft-process-hint-offset) 0 0; font-size: var(--aicraft-caption-size); }
.aicraft-ui-init-actions { display: flex; gap: var(--aicraft-action-gap); margin-top: 16px; }
.aicraft-ui-create { margin-top: 24px; }
.aicraft-ui-create-heading { font-size: 16px; }
.aicraft-ui-create-field {
  width: 100%;
  padding: 10px;
  border-radius: var(--aicraft-control-radius);
  border: 1px solid var(--aicraft-border, #8090a060);
  color: inherit;
  background: transparent;
  box-sizing: border-box;
  margin: 8px 0 16px;
}
.aicraft-ui-task-id { margin-bottom: 8px; }
.aicraft-ui-task-hint { font-size: var(--aicraft-caption-size); margin: 0 0 16px; }
.aicraft-ui-request { resize: vertical; }
.aicraft-request-dialog[role="dialog"] { width: min(850px, 100%); max-height: 100%; }
.aicraft-ui-request-body { height: min(55vh, 500px); min-height: 0; }
`
