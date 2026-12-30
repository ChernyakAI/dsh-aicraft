/**
 * FILE: plugin/src/client/settings-styles.ts
 * DESCRIPTION: Project configuration, process steps and role instructions
 */

/** Keep settings controls independent of the panel layout, including native modal content.
 */
export const settingsStyles = `
.aicraft-ui-settings-root { font-size: var(--aicraft-body-size); }
.aicraft-ui-settings-back { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0; }
.aicraft-ui-settings-general {
  border-top: 1px solid var(--aicraft-border-subtle, #8090a030);
  border-bottom: 1px solid var(--aicraft-border-subtle, #8090a030);
  padding: 12px 0;
  margin-bottom: 16px;
}
.aicraft-ui-settings-general-title { margin: 0 0 8px; }
button.aicraft-ui-settings-rules {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  color: var(--dsw-alias-link);
  text-decoration: underline;
}
.aicraft-ui-settings-bar, .aicraft-ui-settings-heading { display: flex; align-items: center; gap: var(--aicraft-action-gap); }
.aicraft-ui-settings-heading { margin-bottom: var(--aicraft-settings-heading-offset); }
.aicraft-ui-settings-title { flex: 1; margin: 0; }
.aicraft-ui-settings-muted, .aicraft-ui-settings-assignment, .aicraft-ui-settings-index { opacity: 0.65; }
.aicraft-ui-settings-error { color: var(--aicraft-error, #dc4545); }
.aicraft-ui-settings-fields, .aicraft-ui-settings-steps { border: 0; padding: 0; margin: 0; }
.aicraft-ui-settings-pair { display: flex; flex-wrap: wrap; gap: 16px; align-items: start; margin-bottom: 16px; }
.aicraft-ui-settings-choice { flex: 1 1 240px; min-width: 0; }
.aicraft-ui-settings-template { display: block; margin-bottom: 16px; }
.aicraft-ui-settings-label { display: block; margin-bottom: var(--aicraft-settings-field-gap); }
.aicraft-ui-settings-actions { margin-top: var(--aicraft-settings-actions-offset); }
.aicraft-ui-settings-save { display: flex; flex-wrap: wrap; gap: var(--aicraft-action-gap); margin-top: 16px; }

.aicraft-ui-settings-steps, .aicraft-ui-settings-roles { margin-top: var(--aicraft-settings-section-offset); }
.aicraft-ui-settings-steps { min-width: 0; }
.aicraft-ui-settings-scroll, .aicraft-ui-role-frame {
  border: 1px solid var(--aicraft-border-subtle, #8090a030);
  border-radius: var(--aicraft-table-radius);
}
.aicraft-ui-settings-scroll { overflow-x: auto; margin-bottom: 12px; }
.aicraft-ui-role-frame { overflow: hidden; }
.aicraft-ui-settings-step-table, .aicraft-ui-role-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  text-align: left;
}
.aicraft-ui-settings-step-table { min-width: 640px; }
.aicraft-ui-settings-head { background: var(--aicraft-header, #8090a00c); }
.aicraft-ui-settings-index { width: 24px; padding: var(--aicraft-settings-heading-padding); }
.aicraft-ui-settings-step-heading, .aicraft-ui-role-heading { padding: var(--aicraft-settings-heading-padding); font-weight: 500; }
.aicraft-ui-settings-step-heading { overflow-wrap: normal; }
.aicraft-ui-settings-assignee { width: 18%; }
.aicraft-ui-settings-model { width: 25%; }
.aicraft-ui-settings-commands { width: calc(4 * var(--aicraft-compact-control-size)); white-space: nowrap; }
.aicraft-ui-role-id { width: 35%; }
.aicraft-ui-role-commands { width: calc(2 * var(--aicraft-compact-control-size) + 8px); }
.aicraft-ui-settings-row { border-top: 1px solid var(--aicraft-border-subtle, #8090a030); }
.aicraft-ui-settings-cell {
  padding: var(--aicraft-settings-cell-padding);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.aicraft-ui-settings-name { font-weight: 600; }
.aicraft-ui-settings-assignment { font-size: var(--aicraft-caption-size); }
.aicraft-ui-settings-action-cell { padding: var(--aicraft-settings-action-cell-padding); }
.aicraft-ui-settings-buttons { display: flex; }

/* Center the initial size once in the available area; resizing must not recenter the card. */
[role="presentation"]:has(> .aicraft-role-dialog) {
  align-items: flex-start;
  justify-content: flex-start;
  padding-left: max(24px, calc((100vw - var(--aicraft-role-width)) / 2));
  padding-top: max(24px, var(--dsh-frame-overlay-top, 24px), calc((100dvh - var(--aicraft-role-height)) / 2));
}
.aicraft-role-dialog[role="dialog"] {
  width: min(var(--aicraft-role-width), 100%);
  height: min(var(--aicraft-role-height), 100%);
  min-width: min(360px, 100%);
  min-height: min(440px, 100%);
  max-width: 100%;
  max-height: 100%;
  resize: both;
  overflow: auto;
}
.aicraft-role-content { flex: 1; min-height: 0; overflow: auto; }
.aicraft-role-content > :last-child { flex: 1; min-height: 0; }
.aicraft-role-form { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.aicraft-role-form > :not([role="tabpanel"]) { flex-shrink: 0; }
.aicraft-ui-role-mode { width: 220px; margin-bottom: var(--aicraft-settings-field-gap); }
.aicraft-ui-role-text {
  flex: 1 0 var(--aicraft-role-text-min-height);
  min-height: var(--aicraft-role-text-min-height);
  overflow: auto;
  display: flex;
  flex-direction: column;
}
.aicraft-ui-role-editor {
  flex: 1;
  resize: none;
  min-height: var(--aicraft-role-text-min-height);
  font-family: monospace;
  line-height: 1.6;
}
.aicraft-ui-role-discard {
  border: 1px solid var(--aicraft-border, #8090a050);
  border-radius: 7px;
  padding: 10px;
  margin-top: 12px;
}
`
