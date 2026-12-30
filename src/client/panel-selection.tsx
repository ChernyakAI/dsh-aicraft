/**
 * FILE: plugin/src/client/panel-selection.tsx
 * DESCRIPTION: Render the persistent project and task controls
 */
import type { WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button, IconListPenOutlineRegular, IconRefreshOutlineRegular, IconSettingsOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ProjectView } from 'dsh-aicraft/types'
import type { PanelSnapshot } from './logic/panel-model.ts'
import type { Translator } from './messages.ts'
import { ProjectPicker,TaskPicker } from './pickers.tsx'

interface SelectionProps extends Pick<PanelSnapshot, 'projectId' | 'projectPresence' | 'operation' | 'settingsDirty' | 'manualRefreshing'> {
  t: Translator
  workspaces: readonly WorkspaceView[]
  allTasks: ProjectView['task']['allTasks']
  taskId: string
  canSelectProject: boolean
  canSelectTask: boolean
  canCreate: boolean
  canAssist: boolean
  assist(): void
  canOpenSettings: boolean
  canOpenRequest: boolean
  canRefresh: boolean
  selectProject(id: string): void
  selectTask(id: string): void
  openSettings(): void
  openRequest(): void
  create(): void
  refresh(): void
}

/** Show the same two rows during reads, commands and navigation.
 */
export function PanelSelection({ t, workspaces, projectPresence, projectId, allTasks, taskId, operation, settingsDirty,
  manualRefreshing, canSelectProject, canSelectTask, assist, canAssist, canOpenRequest, canOpenSettings, canCreate, canRefresh,
  selectProject, selectTask, openSettings, openRequest, create, refresh }: SelectionProps) {
  const refreshControl = <Button type="button" variant="ghost" title={operation !== 'idle'
    ? t('refreshBusyOperation') : settingsDirty ? t('refreshUnsavedChanges') : manualRefreshing ? t('loadingTask') : t('refresh')}
  aria-label={t('refresh')} aria-busy={manualRefreshing} disabled={!canRefresh}
  onClick={refresh} className="aicraft-ui-selection-action aicraft-ui-bordered aicraft-ui-refresh">
    <span aria-hidden="true" className={manualRefreshing ? 'aicraft-ui-refresh-icon aicraft-refreshing' : 'aicraft-ui-refresh-icon'}>
      <IconRefreshOutlineRegular size={18} />
    </span>
  </Button>
  return <div className="aicraft-selection-rows">
    <label htmlFor="aicraft-project" className="aicraft-ui-selection-label">{t('project')}:</label>
    <ProjectPicker projects={workspaces} presence={projectPresence} selectedId={projectId ?? ''} disabled={!canSelectProject} t={t} select={selectProject} />
    <Button variant="ghost" title={t('settings')} aria-label={t('settings')}
      disabled={!canOpenSettings}
      onClick={openSettings} className="aicraft-ui-selection-action aicraft-ui-bordered">
      <IconSettingsOutlineRegular size={18} />
    </Button>
    <span aria-hidden="true" />
    <hr className="aicraft-ui-selection-divider" />
    <span className="aicraft-ui-selection-label">{t('taskPicker')}:</span>
    <TaskPicker tasks={allTasks} selectedId={taskId}
      disabled={!canSelectTask} assist={assist} canAssist={canAssist} t={t} create={create} canCreate={canCreate} select={selectTask} />
    <Button type="button" variant="outline" title={t('uiTaskRequest')} aria-label={t('uiTaskRequest')}
      disabled={!canOpenRequest} onClick={openRequest} className="aicraft-ui-selection-action">
      <IconListPenOutlineRegular size={18} />
    </Button>
    {refreshControl}
  </div>
}
