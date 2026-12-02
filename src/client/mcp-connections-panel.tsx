/**
 * FILE: plugin/src/client/mcp-connections-panel.tsx
 * DESCRIPTION: Lay out the task footer according to the current profile's MCP mode
 */
import type { McpPanelSnapshot } from 'dsh-aicraft/types'
import { useEffect, useState, type ReactNode } from 'react'
import type { Translator } from './messages.ts'

/** Keep the common footer and observe MCP only while its task view is active.
 */
export function TaskFooter({ t, follow, active, children }: {
  t: Translator
  follow(signal: AbortSignal): AsyncIterable<McpPanelSnapshot>
  active: boolean
  children: ReactNode
}): ReactNode {
  const [snapshot, setSnapshot] = useState<McpPanelSnapshot>()
  useEffect(() => {
    if (!active) { setSnapshot(undefined); return }
    const controller = new AbortController()
    const { signal } = controller
    /** Apply full snapshots; the adapter owns recovery and the view keeps its last value.
     */
    const read = async () => {
      try {
        for await (const next of follow(signal)) {
          if (signal.aborted) return
          setSnapshot(next)
        }
      } catch {
        // Keep the last snapshot when the observation is cancelled or closed.
      }
    }
    void read()
    return () => controller.abort()
  }, [follow, active])

  const modeOff = !active || snapshot?.state === 'available' && !snapshot.mode
  const rows = snapshot?.state === 'available' && snapshot.mode ? snapshot.connections : []
  return <div className="aicraft-task-footer" style={{
    display: 'grid', gridTemplateColumns: modeOff ? 'minmax(0, 1fr)' : 'minmax(0, 2fr) minmax(0, 1fr)',
    flex: '0 0 auto', gap: 12, boxSizing: 'border-box', padding: '5px 20px',
    borderTop: '2px solid var(--dsw-alias-border-l3)',
    background: 'var(--aicraft-header, color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent))',
    color: 'var(--dsw-alias-label-secondary)',
  }}>
    {children}
    {!modeOff && <McpConnectionsPanel t={t} rows={rows} unavailable={snapshot?.state === 'unavailable'} />}
  </div>
}

/** Render the connection rows and diagnostics when there is something to show.
 */
function McpConnectionsPanel({ t, rows, unavailable }: {
  t: Translator
  rows: Extract<McpPanelSnapshot, { state: 'available' }>['connections']
  unavailable: boolean
}): ReactNode {
  if (rows.length === 0 && !unavailable) return null
  return <section aria-label={t('mcpConnections')} className="aicraft-mcp-panel"
    style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, maxHeight: '6lh',
      fontSize: 11, lineHeight: 1.4, textAlign: 'right' }}>
    <strong style={{ alignSelf: 'flex-end', fontWeight: 500 }}>{t('mcpConnections')}:</strong>
    <div style={{ overflowY: 'auto', minHeight: 0 }} className="aicraft-mcp-panel-scroll">
      {unavailable && <div role="status">{t('mcpProfileUnavailable')}</div>}
      {rows.length > 0 && <ul aria-label={t('mcpConnections')} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map(row => <li key={row.name} style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 5, paddingBlock: 1 }}>
          <span role="img" aria-label={t(row.enabled ? 'mcpPanelEnabled' : 'mcpPanelDisabled')}
            style={{ width: 6, height: 6, flexShrink: 0, borderRadius: '50%',
              backgroundColor: row.enabled ? 'var(--dsw-alias-state-success-primary)' : 'var(--aicraft-muted, #8b9098)' }} />
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <span>{row.name}</span>{' '}
            <span style={{ whiteSpace: 'nowrap' }}
              aria-label={t('mcpPanelToolCount', { count: row.toolCount ?? '—' })}>({row.toolCount ?? '—'})</span>
          </span>
        </li>)}
      </ul>}
    </div>
  </section>
}
