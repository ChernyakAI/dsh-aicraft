/**
 * FILE: plugin/src/client/stage-styles.ts
 * DESCRIPTION: Stage table, step menu and return dialog
 */
export const stageStyles = `
.aicraft-ui-return-target { display: grid; gap: 8px; margin-bottom: 16px; }
.aicraft-ui-stage-frame {
  border: 1px solid var(--aicraft-border-subtle, #8090a030);
  border-radius: var(--aicraft-table-radius);
  overflow-x: auto;
}
.aicraft-ui-stage-table {
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;
  text-align: left;
  font-size: var(--aicraft-body-size);
}
.aicraft-ui-stage-head { background: var(--aicraft-stage-header, var(--aicraft-header, #8090a00c)); }
.aicraft-ui-status-heading { width: 30px; }
.aicraft-ui-heading { padding: 10px; font-weight: 500; opacity: 0.7; overflow-wrap: normal; white-space: normal; }
.aicraft-ui-actions-heading { white-space: nowrap; }
.aicraft-ui-stage-row { border-top: 1px solid var(--aicraft-border-subtle, #8090a030); }
.aicraft-ui-cell { padding: 8px 10px; }
.aicraft-ui-status-cell { vertical-align: middle; }
.aicraft-ui-status { display: flex; width: 16px; height: 16px; }
.aicraft-ui-stage-title { font-weight: 600; }
.aicraft-ui-assignment { overflow-wrap: anywhere; }
.aicraft-ui-model { font-size: var(--aicraft-caption-size); opacity: 0.65; }
.aicraft-ui-count { text-align: center; font-variant-numeric: tabular-nums; }
button.aicraft-ui-artifacts {
  padding: 0 4px;
  height: auto;
  min-height: 0;
  color: var(--dsw-alias-link);
  text-decoration: underline;
  font-size: inherit;
}
.aicraft-ui-actions-cell { width: 40px; }
`

/** Keep the separators visible when the menu shrinks.
 */
export const stepMenuStyles = `
.aicraft-step-menu [role="separator"] {
  height: 1px;
  min-height: 1px;
  flex-shrink: 0;
  background: var(--dsw-alias-border-l3);
}
`
