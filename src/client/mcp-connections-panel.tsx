/**
 * FILE: plugin/src/client/mcp-connections-panel.tsx
 * DESCRIPTION: Lay out the task footer according to the current profile's MCP mode
 */
import { McpPanelModel, type McpFacts, type McpPorts, type McpSnapshot } from './logic/mcp-panel-model.ts'
import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Translator } from './messages.ts'

/** Keep the common footer and observe MCP only while its task view is active.
 */
export function TaskFooter({ t, follow, visible, taskOpen, taskSelected, children }: {
  t: Translator
  follow: McpPorts['followMcpPanel']
  children: ReactNode
} & McpFacts): ReactNode {
  const [model] = useState(() => new McpPanelModel({ followMcpPanel: follow }))
  const { active, mode, rows, unavailable } = useSyncExternalStore(model.subscribe, model.getSnapshot)
  useLayoutEffect(() => { model.update({ visible, taskOpen, taskSelected }) }, [model, visible, taskOpen, taskSelected])
  useLayoutEffect(() => () => model.dispose(), [model])
  const modeOff = !active || mode === 'disabled'
  return <div className="aicraft-task-footer" style={{
    gridTemplateColumns: modeOff ? 'minmax(0, 1fr)' : 'minmax(0, 2fr) minmax(0, 1fr)',
  }}>
    {children}
    {!modeOff && <McpConnectionsPanel t={t} rows={rows} unavailable={unavailable} />}
  </div>
}

/** Render the connection rows and diagnostics when there is something to show.
 */
function McpConnectionsPanel({ t, rows, unavailable }: {
  t: Translator
  rows: McpSnapshot['rows']
  unavailable: boolean
}): ReactNode {
  if (rows.length === 0 && !unavailable) return null
  return <section aria-label={t('mcpConnections')} className="aicraft-mcp-panel">
    <strong className="aicraft-ui-mcp-title">{t('mcpConnections')}:</strong>
    <div className="aicraft-mcp-panel-scroll">
      {unavailable && <div role="status">{t('mcpProfileUnavailable')}</div>}
      {rows.length > 0 && <ul aria-label={t('mcpConnections')} className="aicraft-ui-mcp-list">
        {rows.map(row => <li key={row.name} className="aicraft-ui-mcp-row">
          <span role="img" aria-label={t(row.enabled ? 'mcpPanelEnabled' : 'mcpPanelDisabled')}
            className="aicraft-ui-mcp-dot"
            style={{ backgroundColor: row.enabled ? 'var(--dsw-alias-state-success-primary)' : 'var(--aicraft-muted, #8b9098)' }} />
          <span className="aicraft-ui-mcp-name">
            <span>{row.name}</span>{' '}
            <span className="aicraft-ui-mcp-count"
              aria-label={t('mcpPanelToolCount', { count: row.toolCount ?? '—' })}>({row.toolCount ?? '—'})</span>
          </span>
        </li>)}
      </ul>}
    </div>
  </section>
}
