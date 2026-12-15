/**
 * FILE: plugin/src/dsh-integration/file-write.ts
 * DESCRIPTION: Confirm one DSH file write without repeating an uncertain publication
 */
import type { FileSystem, FsVersion, FsTarget, FsWriteIntent } from '@deepseek-ai/dsh-fs'

/** Classify established DSH refusals without interpreting error messages.
 */
export function fileWriteRefusal(error: unknown): 'version-conflict' | 'access-denied' | undefined {
  if (error === null || typeof error !== 'object' || !('code' in error)) return undefined
  switch (error.code) {
    case 'FS_NOT_OBSERVED': case 'FS_STALE_VERSION': return 'version-conflict'
    case 'FS_PERMISSION_DENIED': case 'FS_SANDBOX_DENIED': return 'access-denied'
  }
}

/** Confirm exact UTF-8 bytes under the caller's existing lock and verification policy.
 * A failed verification preserves the original write error. Receipt writes may use a
 * different cancellation signal from verification; neither signal is replaced here.
 */
export async function writeConfirmed(
  fs: FileSystem,
  target: FsTarget,
  text: string,
  intent: FsWriteIntent,
  signal: AbortSignal | undefined,
  access: Parameters<FileSystem['writeText']>[4],
  options: {
    readSignal?: AbortSignal
    verify?: (read: (limit?: number) => Promise<void>) => Promise<FsVersion>
    refusal?: (error: unknown, category: 'version-conflict' | 'access-denied') => unknown
  } = {},
): Promise<{ version: FsVersion | undefined }> {
  const prepared = new TextEncoder().encode(text)
  try {
    const result = await fs.writeText(target, text, intent, signal, access)
    return { version: result.version }
  } catch (error) {
    const category = fileWriteRefusal(error)
    if (category) throw options.refusal ? options.refusal(error, category) : error
    try {
      const readSignal = options.readSignal
      const read = async (limit = prepared.length + 1) => {
        readSignal?.throwIfAborted()
        const bytes = await fs.readBytes(target, readSignal, limit)
        readSignal?.throwIfAborted()
        if (bytes.length !== prepared.length || !bytes.every((byte, index) => byte === prepared[index])) throw error
      }
      let version: FsVersion | undefined
      if (options.verify) version = await options.verify(read)
      else await read()
      return { version }
    } catch { throw error }
  }
}
