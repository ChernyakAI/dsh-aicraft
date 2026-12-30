/**
 * FILE: plugin/src/client/panel-styles.ts
 * DESCRIPTION: Lay out the panel shell, messages, stage controls and footer context
 */
export const panelStyles = `
.aicraft-ui-panel { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; width: 100%; }
.aicraft-panel-shell { flex: 1 1 0; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; }
.aicraft-ui-content { display: flex; flex-direction: column; height: 100%; min-height: min-content; }
.aicraft-panel-scroll { flex: 1 0 0; overflow-y: auto; scrollbar-gutter: stable; }
/* The measured task minimum includes two fixed 20px vertical insets. */
.aicraft-ui-task-body { padding: 20px var(--aicraft-panel-inline-padding); width: 100%; box-sizing: border-box; }
button.aicraft-init-project {
  margin-top: 14px;
  height: 40px;
  border-radius: var(--aicraft-control-radius);
  white-space: nowrap;
}
.aicraft-ui-tabs { max-width: 300px; margin: 14px 0; }
.aicraft-ui-connection-error { color: var(--aicraft-error, #dc4545); margin: 16px 0; }
.aicraft-ui-loading { font-size: var(--aicraft-caption-size); opacity: 0.65; }
.aicraft-ui-stages { margin-top: 24px; }
.aicraft-ui-stage-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  flex-wrap: wrap;
}
.aicraft-ui-task-actions {
  display: flex;
  align-items: center;
  gap: var(--aicraft-action-gap);
  margin-left: auto;
  flex-shrink: 0;
}
.aicraft-task-footer-context { font-size: var(--aicraft-caption-size); line-height: 1.5; text-align: left; }
.aicraft-ui-caption { font-weight: 600; }
.aicraft-ui-path { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aicraft-ui-branch { display: flex; min-width: 0; }
.aicraft-ui-branch-caption { flex-shrink: 0; white-space: pre; }
.aicraft-ui-branch-name { min-width: 0; }
.aicraft-ui-branch-warning {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  column-gap: 6px;
  color: var(--aicraft-error, var(--dsw-alias-state-error-primary, #dc2626));
}
.aicraft-ui-warning-icon { display: inline-flex; }
`
