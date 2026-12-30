/**
 * FILE: plugin/src/client/statistics-styles.ts
 * DESCRIPTION: Share presentation across the task summary, usage tables and chat breakdown
 */
export const statisticsStyles = `
.aicraft-ui-statistics-summary { font-size: var(--aicraft-caption-size); line-height: 1.7; overflow-wrap: anywhere; }
.aicraft-ui-statistics-line { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 8px; opacity: 0.8; }
button.aicraft-ui-statistics-open, button.aicraft-ui-statistics-speed {
  border: 0;
  padding: 0;
  background: none;
  color: inherit;
  font: inherit;
}
button.aicraft-ui-statistics-open { text-decoration: underline; }
button.aicraft-ui-statistics-speed {
  cursor: help;
  text-decoration-line: underline;
  text-decoration-style: dotted;
  text-underline-offset: 0.2em;
}
.aicraft-statistics-dialog[role="dialog"] { width: min(960px, 100%); max-height: 100%; }
.aicraft-ui-statistics-body { max-height: 70vh; overflow: auto; }
.aicraft-ui-statistics-title { font-size: 14px; }
.aicraft-ui-statistics-break, .aicraft-ui-statistics-chats { margin-top: 20px; }
.aicraft-ui-statistics-chats { cursor: pointer; }
.aicraft-ui-statistics-scroll { overflow-x: auto; }
.aicraft-ui-statistics-table { width: 100%; border-collapse: collapse; font-size: var(--aicraft-caption-size); text-align: left; }
.aicraft-ui-statistics-cell { padding: 8px; border-bottom: 1px solid var(--aicraft-border-subtle, #8090a030); vertical-align: top; }
.aicraft-ui-statistics-nested { padding-left: 20px; }
.aicraft-ui-statistics-total { font-weight: 600; }
.aicraft-ui-statistics-muted { opacity: 0.65; }
.aicraft-ui-statistics-archived { display: inline-flex; margin-left: 4px; }
.aicraft-ui-statistics-model, .aicraft-ui-statistics-price { display: block; opacity: 0.75; }
.aicraft-ui-statistics-model { font-weight: 400; }
.aicraft-ui-statistics-nowrap { white-space: nowrap; }
`
