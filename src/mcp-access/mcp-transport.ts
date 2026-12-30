/**
 * FILE: plugin/src/mcp-access/mcp-transport.ts
 * DESCRIPTION: One private loopback endpoint for the native MCP manager of a profile
 */
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { buffer } from 'node:stream/consumers'
import type { Connection, McpProfileRow } from './mcp-profile-data.ts'
import { savedChoice } from './mcp-policy.ts'
import { deliver } from './mcp-response.ts'

const keyHeader = 'x-aicraft-mcp-key'
const requestHeaders = new Set(['accept', 'content-type', 'mcp-method', 'mcp-name', 'mcp-protocol-version', 'mcp-session-id', 'last-event-id'])
const trustErrors = new Set([
  'UNABLE_TO_GET_ISSUER_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'CERT_NOT_YET_VALID', 'CERT_HAS_EXPIRED',
  'CERT_REVOKED', 'CERT_UNTRUSTED', 'CERT_REJECTED', 'INVALID_CA', 'INVALID_PURPOSE', 'CERT_SIGNATURE_FAILURE',
  'PATH_LENGTH_EXCEEDED', 'CA_MD_TOO_WEAK', 'EE_KEY_TOO_SMALL', 'CA_KEY_TOO_SMALL',
])

/** Keep only established transport failures on this registration.*/
function tlsIssue(error: unknown): McpProfileRow['exchangeIssue'] {
  const code = ((error as Error)?.cause as NodeJS.ErrnoException | undefined)?.code
  if (code === 'ERR_TLS_CERT_ALTNAME_INVALID') return 'tlsName'
  if (code && trustErrors.has(code)) return 'tlsTrust'
}

export interface Route {
  readonly url: string
  readonly headers: Record<string, string>
  readonly issue?: McpProfileRow['exchangeIssue']
  revoke(): Promise<void>
}

interface Destination {
  readonly url: string
  readonly tokenRef?: string
  readonly requests: Map<AbortController, Promise<void>>
  issue?: McpProfileRow['exchangeIssue']
}

/** Bind a new capability to one immutable external destination per registration.
 */
export class McpTransport {
  private readonly routes = new Map<string, Destination>()
  private readonly server = createServer((request, response) => this.accept(request, response))
  private host?: string
  private closed = false

  constructor(private readonly resolve: (ref: string) => Promise<{ value: string } | undefined>) {}

  /** Prepare the native client's local configuration under the profile lock.*/
  async prepare(row: Connection): Promise<Route> {
    if (this.closed || savedChoice(row).accessIssue) throw new Error('MCP registration denied')
    if (!this.host) {
      this.server.listen(0, '127.0.0.1')
      await once(this.server, 'listening')
      const address = this.server.address()
      if (!address || typeof address === 'string' || this.closed) throw new Error('MCP listener unavailable')
      this.host = '127.0.0.1:' + address.port
    }
    const key = randomBytes(32).toString('hex')
    const destination: Destination = { url: row.url, tokenRef: row.tokenRef, requests: new Map() }
    this.routes.set(key, destination)
    return {
      url: 'http://' + this.host + '/mcp',
      headers: { [keyHeader]: key },
      get issue() { return destination.issue },
      revoke: () => this.revoke(key, destination),
    }
  }

  /** Check the unmerged headers before reading any credential.*/
  private accept(request: IncomingMessage, response: ServerResponse) {
    const headers = request.headersDistinct
    const keys = headers[keyHeader]
    const destination = keys?.length === 1 && this.routes.get(keys[0])
    if (!destination || this.closed || !this.host || headers.host?.length !== 1 || headers.host[0] !== this.host
      || headers.origin || headers.authorization || headers.upgrade || request.url !== '/mcp'
      || (request.method !== 'GET' && request.method !== 'POST')) {
      response.writeHead(403).end()
      return
    }
    const controller = new AbortController()
    response.once('close', () => controller.abort())
    const operation = this.forward(request, response, destination, controller.signal).catch(() => {
      controller.abort()
      if (response.headersSent) response.destroy()
      else response.writeHead(502).end()
    }).finally(() => destination.requests.delete(controller))
    destination.requests.set(controller, operation)
  }

  /** Make exactly one request with the host's Fetch policy. Never expose a redirect or an upstream exception.
   */
  private async forward(request: IncomingMessage, response: ServerResponse, destination: Destination, signal: AbortSignal) {
    let body: Uint8Array<ArrayBuffer> | undefined
    if (request.method === 'POST') {
      const stop = () => request.destroy()
      signal.addEventListener('abort', stop, { once: true })
      try { body = new Uint8Array(await buffer(request)) }
      finally { signal.removeEventListener('abort', stop) }
    }
    signal.throwIfAborted()
    const headers = new Headers()
    // The native client already encodes x-mcp-header arguments. Forward only its protocol fields.
    for (const [name, value] of Object.entries(request.headers)) {
      const parameter = request.headers['mcp-method'] === 'tools/call' && /^mcp-param-.+/.test(name)
      if (typeof value === 'string' && (requestHeaders.has(name) || parameter)) headers.set(name, value)
    }
    let token: string | undefined
    if (destination.tokenRef) {
      token = (await this.resolve(destination.tokenRef))?.value
      if (!token || !/^[\x21-\x7e]+$/.test(token)) throw new Error('MCP credential unavailable')
      headers.set('authorization', 'Bearer ' + token)
    }
    signal.throwIfAborted()
    if (this.closed || (/^https:/i.test(destination.url) && process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0')) {
      throw new Error('MCP transport unavailable')
    }
    let upstream: Response
    try {
      upstream = await fetch(destination.url, { method: request.method, headers, body, redirect: 'manual', signal })
    } catch (error) {
      const issue = tlsIssue(error)
      if (!signal.aborted && issue) destination.issue = issue
      throw new Error('MCP request failed')
    }
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      if (!signal.aborted) destination.issue = 'redirect'
      await upstream.body?.cancel()
      response.writeHead(502).end()
      return
    }
    await deliver(upstream, response, signal, token)
  }

  /** Invalidate first, then drain even a request waiting on the credential store.*/
  private async revoke(key: string, destination: Destination) {
    this.routes.delete(key)
    for (const controller of destination.requests.keys()) controller.abort()
    await Promise.all(destination.requests.values())
  }

  /** Stop authorizing requests synchronously, retaining the port until manager shutdown.*/
  shutdown() {
    this.closed = true
    for (const destination of this.routes.values()) {
      for (const controller of destination.requests.keys()) controller.abort()
    }
  }

  /** Release the port after all private clients have stopped.*/
  async close() {
    if (!this.server.listening) return
    const done = once(this.server, 'close')
    this.server.close()
    this.server.closeAllConnections()
    await done
  }
}
