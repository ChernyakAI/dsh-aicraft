/**
 * FILE: plugin/src/mcp-access/mcp-policy.ts
 * DESCRIPTION: Shared recipient and HTTP consent rules for a draft and a confirmed MCP connection
 */
import type { Connection, McpProfileAction, McpProfileRow } from './mcp-profile-data.ts'

export type AccessIssue = 'recipientRequired' | 'httpDataRequired' | 'httpTokenRequired'
export type Authorization = 'none' | 'saved' | 'new'
export type TokenMode = 'keep' | 'useSaved' | 'replace' | 'clear'

/** Classify the original authority before URL normalization can expand the local exception.
 */
export function transport(url: string) {
  const match = /^https?:\/\/([^/?#]+)\//i.exec(url)
  if (!match || /\s|\\|\$\{/.test(url)) return
  try {
    const parsed = new URL(url)
    if (parsed.username || parsed.password || parsed.hash) return
    if (parsed.protocol === 'https:') return 'https'
    const host = match[1].replace(/:\d*$/, '').toLowerCase()
    return host === parsed.hostname && ['localhost', '127.0.0.1', '[::1]'].includes(host) ? 'local' : 'http'
  } catch { return }
}

type Choice = Pick<McpProfileRow, 'url' | 'httpAllowed' | 'hasToken' | 'accessIssue' | 'tokenRecipientUrl'>

/** Keep the former URL only when it actually selected this reference.*/
export function savedChoice({ url, tokenRef, binding }: Connection): Choice {
  const paired = binding && binding.tokenRef === tokenRef
  const matches = paired && binding.url === url
  const http = transport(url) === 'http'
  const httpAllowed = !!(http && matches && binding.httpAccepted)
  const choice: Choice = { url, hasToken: !!tokenRef, httpAllowed }
  if (tokenRef && !matches) {
    choice.accessIssue = 'recipientRequired'
    if (paired) choice.tokenRecipientUrl = binding.url
  } else if (http && !httpAllowed) {
    choice.accessIssue = tokenRef ? 'httpTokenRequired' : 'httpDataRequired'
  }
  return choice
}

/** Compute choices without receiving any secret. Clearing can narrow an existing grant.
 */
export function exchangeChoice(previous: Choice | undefined, url: string, mode: TokenMode | '') {
  const recipient = previous?.accessIssue === 'recipientRequired' ? previous.tokenRecipientUrl : previous?.url
  const changed = !!previous?.hasToken && recipient !== url
  const authorization: Authorization = mode === 'replace' ? 'new' : mode === 'clear' || !previous?.hasToken ? 'none' : 'saved'
  const http = transport(url) === 'http'
  const inherited = !!previous?.httpAllowed && previous.url === url && mode !== 'replace'
  return { changed, authorization, http, inherited }
}

/** Validate the actual Remote selection before allocating a key or persisting an intent.
 */
export function saveIssue(action: McpProfileAction, previous?: Connection): AccessIssue | 'operation' | 'token' | undefined {
  const { tokenMode: mode = 'keep', token, httpConsent: consent } = action
  if (!['keep', 'useSaved', 'replace', 'clear'].includes(mode)) return 'operation'
  if (mode === 'replace' ? typeof token !== 'string' || !/^[\x21-\x7e]+$/.test(token) : token !== undefined) return 'token'
  const { changed, authorization, http, inherited } = exchangeChoice(previous && savedChoice(previous), action.url!, mode)
  if (changed && mode === 'keep') return 'recipientRequired'
  if (mode === 'useSaved' && !changed) return 'operation'
  if (consent !== undefined) {
    if (!http) return 'operation'
    if (consent && Object.keys(consent).length === 4 && consent.actionId === action.id
      && consent.url === action.url && consent.name === action.name && consent.authorization === authorization) return
  } else if (!http || inherited) return
  return authorization === 'none' ? 'httpDataRequired' : 'httpTokenRequired'
}

/** Bind only a validated save, never an externally changed row.*/
export function bindConnection(row: Connection, httpAccepted: boolean): Connection {
  if (!row.tokenRef && !httpAccepted) return row
  return { ...row, binding: { url: row.url, tokenRef: row.tokenRef, httpAccepted } }
}
