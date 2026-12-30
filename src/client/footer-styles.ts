/**
 * FILE: plugin/src/client/footer-styles.ts
 * DESCRIPTION: Style the common footer, tariff line and independently scrolling MCP list
 */
export const footerStyles = `
.aicraft-task-footer {
  display: grid;
  flex: 0 0 auto;
  gap: 12px;
  box-sizing: border-box;
  padding: 5px var(--aicraft-panel-inline-padding);
  border-top: 2px solid var(--dsw-alias-border-l3);
  background: var(--aicraft-header, color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent));
  color: var(--dsw-alias-label-secondary);
}
.aicraft-ui-tariff { display: flex; align-items: center; gap: 6px; }
.aicraft-ui-tariff-icon { display: inline-flex; flex-shrink: 0; }
.aicraft-mcp-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  max-height: 6lh;
  font-size: 11px;
  line-height: 1.4;
  text-align: right;
}
.aicraft-ui-mcp-title { align-self: flex-end; font-weight: 500; }
.aicraft-mcp-panel-scroll { overflow-y: auto; min-height: 0; }
.aicraft-ui-mcp-list { list-style: none; margin: 0; padding: 0; }
.aicraft-ui-mcp-row { display: flex; justify-content: flex-end; align-items: center; gap: 5px; padding-block: 1px; }
.aicraft-ui-mcp-dot { width: 6px; height: 6px; flex-shrink: 0; border-radius: 50%; }
.aicraft-ui-mcp-name { min-width: 0; overflow-wrap: anywhere; }
.aicraft-ui-mcp-count { white-space: nowrap; }
`
