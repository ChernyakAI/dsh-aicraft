/**
 * FILE: plugin/src/client/selection-styles.ts
 * DESCRIPTION: Align persistent selectors and their portaled choices
 */
export const selectionStyles = `
.aicraft-assignment[role="dialog"] {
  display: flex; flex-direction: column; box-sizing: border-box;
  width: min(940px, 92vw); max-width: 100%; height: min(680px, 80dvh);
  padding: clamp(12px, 2vw, 24px); gap: 16px;
}
.aicraft-assignment header { display: flex; gap: 10px; align-items: center; font-size: 18px; font-weight: 600; }
.aicraft-assignment header button { margin-left: auto; }
.aicraft-assignment-body {
  display: flex; flex-direction: column; flex: 1; min-height: 0;
  background: var(--dsw-specific-input-major);
  padding: 16px; gap: 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 20px;
}
.aicraft-assignment-body:focus-within { border-color: var(--dsw-alias-label-secondary); }
.aicraft-assignment-body textarea {
  flex: 1; min-height: 0; resize: none; overflow: auto; overflow-wrap: anywhere;
  color: var(--dsw-alias-label-primary); background: transparent; border: 0; outline: none; font: inherit; font-size: 16px; line-height: 1.55;
}
.aicraft-assignment-body textarea::placeholder { color: var(--dsw-alias-label-tertiary); }
.aicraft-assignment[role="dialog"] .aicraft-assignment-body button {
  display: grid; place-items: center; align-self: flex-end; width: 36px; height: 36px;
  padding: 0; border: 0; border-radius: 50%; corner-shape: round; cursor: pointer;
  background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground);
}
.aicraft-assignment[role="dialog"] .aicraft-assignment-body button:hover:enabled { background: var(--dsw-alias-button-primary-hover); }
.aicraft-assignment[role="dialog"] .aicraft-assignment-body button:disabled { background: var(--dsw-alias-button-primary-dimmed); cursor: default; }
.aicraft-assignment-body button:focus-visible { outline-style: solid; outline-offset: 3px; }

.aicraft-selection-rows {
  display: grid;
  grid-template-columns: max-content minmax(0, var(--aicraft-picker-width)) repeat(2, var(--aicraft-selection-control-size));
  align-items: center;
  gap: 8px;
}
.aicraft-ui-selection-label { min-width: 56px; white-space: nowrap; }
button.aicraft-ui-selection-action {
  width: var(--aicraft-selection-control-size);
  height: var(--aicraft-selection-control-size);
  padding: 0;
  border-radius: var(--aicraft-control-radius);
}
button.aicraft-ui-bordered { border: 1px solid var(--aicraft-border, #8090a060); }
button.aicraft-ui-refresh { flex: 0 0 var(--aicraft-selection-control-size); }
.aicraft-ui-refresh-icon { display: inline-flex; }
.aicraft-ui-selection-divider {
  grid-column: 1 / -1;
  width: 100%;
  border: 0;
  border-top: 1px solid var(--aicraft-border-subtle, #8090a040);
  margin: 6px 0;
}
.aicraft-ui-picker { flex: 0 1 var(--aicraft-picker-width); min-width: 0; }
.aicraft-ui-picker-grid { display: grid; }
.aicraft-ui-task-grid { grid-template-columns: minmax(0, 1fr); }
button.aicraft-ui-picker-button {
  width: 100%;
  height: var(--aicraft-selection-control-size);
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border-radius: var(--aicraft-control-radius);
  color: inherit;
  background: transparent;
  text-align: left;
}
button.aicraft-ui-task-button { min-width: 0; }
.aicraft-ui-choice { display: flex; align-items: center; gap: 8px; }
.aicraft-ui-task-choice { max-width: 360px; }
.aicraft-ui-choice-text { flex: 1; min-width: 0; }
.aicraft-ui-ellipsis { overflow: hidden; text-overflow: ellipsis; }
.aicraft-ui-single-line { white-space: nowrap; }
.aicraft-ui-task-title { display: block; }
.aicraft-ui-task-date { display: block; font-size: 11px; opacity: 0.65; }
.aicraft-ui-task-status { display: inline-flex; flex-shrink: 0; }
`

/** Share one menu surface and clip the scrolling history below the two actions.
 */
export const taskMenuStyles = `
.aicraft-task-menu.aicraft-text-surface > [role="presentation"] {
  max-height: 260px;
  overflow: clip;
  row-gap: 6px;
}
.aicraft-task-list { overflow-y: auto; }
.aicraft-task-list > .aicraft-ui-selection-divider { margin-top: 0; }
.aicraft-assistant-link {
  font: inherit;
  background: transparent;
  color: var(--dsw-alias-link);
  border: 0;
  padding: 0;
  cursor: pointer;
  text-decoration: underline;
}
.aicraft-assistant-link:disabled { opacity: .6; cursor: default; }
.aicraft-task-entry {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--aicraft-action-gap);
}
.aicraft-task-entry button {
  display: inline-flex;
  align-items: center;
  height: var(--aicraft-selection-control-size);
  box-sizing: border-box;
  padding: 0 10px;
  white-space: nowrap;
  font-size: var(--aicraft-body-size);
  color: var(--dsw-alias-label-primary);
  background: transparent;
  border-radius: var(--aicraft-control-radius);
  cursor: pointer;
}
.aicraft-task-entry button:disabled { opacity: .4; cursor: default; }
.aicraft-task-entry button > svg { opacity: 1; }
.aicraft-task-entry button:enabled:is(:hover, :focus-visible),
.aicraft-task-list [role="menuitem"][aria-current="page"] {
  background: var(--dsw-alias-interactive-bg-hover);
}
.aicraft-task-list [role="menuitem"] {
  height: 52px;
  box-sizing: border-box;
}
`
