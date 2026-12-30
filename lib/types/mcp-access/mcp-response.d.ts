import type { ServerResponse } from 'node:http';
/** Decode UTF-8 once and dispatch complete events only. Preserve id, retry, event, comments and empty priming events.
 */
export declare function mcpEvents(chunks: AsyncIterable<Uint8Array>, token?: string): AsyncGenerator<string, void, unknown>;
/** Respect stream backpressure and keep the status that drives session and protocol negotiation.
 */
export declare function deliver(response: Response, local: ServerResponse, signal: AbortSignal, token?: string): Promise<void>;
