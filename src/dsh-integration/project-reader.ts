/**
 * FILE: plugin/src/dsh-integration/project-reader.ts
 * DESCRIPTION: Server dependencies for reading a project snapshot
 */
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type Subprocess from '@deepseek-ai/dsh-subprocess'
import type { ProjectConfig } from './config.ts'
import type { ProjectView } from './types.ts'
/**
 * Composition callback supplied by the server integration.
 */
export type ProjectReader = (
  fs: FileSystem,
  subprocess: Subprocess,
  cwd: string,
  config: ProjectConfig,
  signal: AbortSignal,
  purpose?: 'creation',
) => Promise<ProjectView>
