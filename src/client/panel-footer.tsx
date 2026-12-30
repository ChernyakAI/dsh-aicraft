/**
 * FILE: plugin/src/client/panel-footer.tsx
 * DESCRIPTION: Render the common context, branch warning and tariff alongside MCP
 */
import { IconWarningTriangleOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { Translator } from './messages.ts'
import type { PanelFace } from './panel-ports.ts'
import { TaskFooter } from './mcp-connections-panel.tsx'
import { TariffIndicator } from './tariff-indicator.tsx'

interface FooterProps extends Pick<PanelFace, 'followMcpPanel' | 'readCostStatus'> {
  t: Translator
  projectPath?: string
  branch?: string | null
  taskId?: string
  taskBranch?: string | null
  visible: boolean
  connected: boolean
  costEnabled: boolean
  costEpoch: number
  taskOpen: boolean
}

/** Keep context available even without a task, a tariff or an active MCP stream.
 */
export function PanelFooter({ t, projectPath, branch, taskId, taskBranch, visible, connected,
  costEnabled, costEpoch, taskOpen, followMcpPanel, readCostStatus }: FooterProps) {
  const taskPath = taskId !== undefined ? `.aicraft/tasks/${taskId}` : null
  const branchMismatch = Boolean(branch && taskBranch && taskBranch !== branch)
  const projectPathCaption = `${t('projectPath')}:`
  const branchCaption = `${t('branch')}:`
  const projectPathLabel = projectPath !== undefined ? `${projectPathCaption} ${projectPath}` : null
  const taskPathLabel = taskPath ? t('taskPathLabel', { path: taskPath }) : null
  const mainBranchColor = branch === 'main' || branch === 'master'
    ? 'var(--aicraft-branch, #ad6262)' : undefined
  /** Keep the caption visible and use the same full name for the clipped value and its tooltip.
   */
  const footerBranchRow = (caption: string, name: string, color?: string) => <div title={name} className="aicraft-ui-branch" style={{ color }}>
    <strong className="aicraft-ui-caption aicraft-ui-branch-caption">{caption}{' '}</strong>
    <span className="aicraft-ui-path aicraft-ui-branch-name">{name}</span>
  </div>
  return <TaskFooter t={t} follow={followMcpPanel} visible={visible} taskOpen={taskOpen} taskSelected={taskId !== undefined}>
    <div className="aicraft-task-footer-context">
      {projectPathLabel && <span title={projectPathLabel} className="aicraft-ui-path">
        <strong className="aicraft-ui-caption">{projectPathCaption}</strong>{' '}{projectPath}
      </span>}
      {taskPathLabel && <span title={taskPathLabel} className="aicraft-ui-path">
        <strong className="aicraft-ui-caption">{t('taskPathLabel', { path: '' })}</strong>{taskPath}
      </span>}
      {branch && (branchMismatch && taskBranch
        ? <div role="status" className="aicraft-ui-branch-warning">
          <span aria-hidden="true" className="aicraft-ui-warning-icon"><IconWarningTriangleOutlineRegular size={14} /></span>
          <div>
            {footerBranchRow(branchCaption, branch)}
            {footerBranchRow(`${t('createdBranch')}:`, taskBranch)}
          </div>
        </div>
        : footerBranchRow(branchCaption, branch, mainBranchColor))}
      <TariffIndicator t={t} load={readCostStatus} visible={visible} connected={connected} costEnabled={costEnabled} epoch={costEpoch} />
    </div>
  </TaskFooter>
}
