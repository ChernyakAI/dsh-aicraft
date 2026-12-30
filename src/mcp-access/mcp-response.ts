/**
 * FILE: plugin/src/mcp-access/mcp-response.ts
 * DESCRIPTION: Forward MCP responses and sanitize failures before they reach the native client
 */
import { once } from 'node:events'
import type { ServerResponse } from 'node:http'

/** Apply the DSH redaction convention to decoded text, including nested error data.
 */
function redact(text: string, token?: string) {
  return token ? text.replaceAll(encodeURIComponent(token), '[redacted]').replaceAll(token, '[redacted]') : text
}

/** Classify each envelope the native client dispatches, including arrays in a single HTTP response.
 */
function failed(item: unknown) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid MCP message')
  if ('error' in item) return true
  const result = 'result' in item && item.result
  return !!result && typeof result === 'object' && 'isError' in result && result.isError === true
}

/** Preserve RPC identities and successful data. Never dispatch a partially checked array.
 */
function message(text: string, token?: string, httpError = false): string {
  const value = JSON.parse(text)
  if (!token) return text
  const encode = (item: unknown, original?: string) => {
    if (!httpError && !failed(item)) return original ?? JSON.stringify(item)
    return JSON.stringify(item, function (key, part) {
      if (this === item && (key === 'id' || key === 'jsonrpc')) return part
      return typeof part === 'string' ? redact(part, token) : part
    })
  }
  if (Array.isArray(value)) return '[' + value.map(item => encode(item)).join(',') + ']'
  return encode(value, text)
}

/** Decode UTF-8 once and dispatch complete events only. Preserve id, retry, event, comments and empty priming events.
 */
export async function* mcpEvents(chunks: AsyncIterable<Uint8Array>, token?: string) {
  const decoder = new TextDecoder()
  let line = '', cr = false
  let data: string[] = []
  for await (const chunk of chunks) {
    const text = decoder.decode(chunk, { stream: true })
    let start = 0
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      const skip = cr && c === '\n'
      cr = c === '\r'
      if (!cr && c !== '\n') continue
      line += text.slice(start, i)
      start = i + 1
      if (skip) continue
      if (!line) {
        if (data.length) {
          const payload = data.join('\n')
          const clean = payload ? message(payload, token) : ''
          yield clean.split('\n').map(part => 'data: ' + part + '\n').join('')
          data = []
        }
        yield '\n'
      } else if (line === 'data' || line.startsWith('data:')) {
        data.push(line.slice(5).replace(/^ /, ''))
      } else {
        yield line + '\n'
      }
      line = ''
    }
    line += text.slice(start)
  }
}

/** Respect stream backpressure and keep the status that drives session and protocol negotiation.
 */
export async function deliver(response: Response, local: ServerResponse, signal: AbortSignal, token?: string) {
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  local.statusCode = response.status
  for (const name of ['content-type', 'mcp-session-id', 'mcp-protocol-version']) {
    const value = response.headers.get(name)
    if (value !== null) local.setHeader(name, value)
  }
  if (!response.body) {
    local.end()
  } else if (response.ok && type === 'text/event-stream') {
    local.flushHeaders()
    for await (const event of mcpEvents(response.body, token)) {
      if (!local.write(event)) await once(local, 'drain', { signal })
    }
    local.end()
  } else {
    const text = await response.text()
    if (text && type === 'application/json') local.end(message(text, token, !response.ok))
    else if (!response.ok) local.end(redact(text, token))
    else local.end()
  }
}
