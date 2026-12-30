/**
 * FILE: plugin/src/client/pickers.tsx
 * DESCRIPTION: Select registered projects and saved tasks
 */
import type { WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { IconCheckCircleOutlineRegular,IconCheckOutlineRegular,IconChevronDownOutlineRegular,IconListPenOutlineRegular,IconStopFillRegular,Menu,MenuItemButton,Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ProjectPresence,TaskView } from 'dsh-aicraft/types'
import { useState,type ReactNode } from 'react'

/** Use DSH's standard menu so project entries can carry the sidebar icon.
 */
export function ProjectPicker({ projects, presence, selectedId, disabled, t, select }: {
  projects: readonly WorkspaceView[]
  presence: readonly Readonly<ProjectPresence>[]
  selectedId: string
  disabled: boolean
  t: PropsLocale<'aicraft'>['t']
  select(id: string): void
}): ReactNode {
  const [open, setOpen] = useState(false)
  const selected = projects.find(project => project.workspaceId === selectedId)
  const hasProject = (id: string): boolean => presence.some(item => item.workspaceId === id && item.hasAicraft)
  return <div className="aicraft-ui-picker">
    <div className="aicraft-ui-picker-grid">
      <Menu listClassName="aicraft-text-surface" open={open && !disabled} portal autoFocus selection="fill" selectedId={selectedId} onClose={() => setOpen(false)}
        onSelect={(id) => { select(id); setOpen(false) }}
        items={[{ id: '', label: t('chooseProject'), icon: selectedId === '' ? <IconCheckOutlineRegular size={14} /> : <span /> }, ...projects.map(project => ({
          id: project.workspaceId,
          icon: selectedId === project.workspaceId ? <IconCheckOutlineRegular size={14} /> : <span />,
          label: <span className="aicraft-ui-choice">
            <span className="aicraft-ui-choice-text aicraft-ui-ellipsis">{project.title}</span>
            {hasProject(project.workspaceId) && <AicraftIcon size={18} />}
          </span>,
        }))]}
        anchor={<button id="aicraft-project" type="button" disabled={disabled} aria-label={t('project')} aria-haspopup="menu" aria-expanded={open && !disabled}
          onClick={() => setOpen(value => !value)} className="aicraft-ui-picker-button aicraft-ui-bordered">
          <span className="aicraft-ui-choice-text aicraft-ui-ellipsis aicraft-ui-single-line">{selected?.title ?? t('chooseProject')}</span>
          {selected && hasProject(selected.workspaceId) && <AicraftIcon size={18} />}
          <IconChevronDownOutlineRegular size={16} />
        </button>} />
    </div>
  </div>
}

/** Keep both creation actions in the menu's keyboard order above the scrolling task history.
 */
export function TaskPicker({ tasks, selectedId, disabled, t, select, create, canCreate, assist, canAssist }: {
  tasks: TaskView[]
  selectedId: string
  disabled: boolean
  t: PropsLocale<'aicraft'>['t']
  select(id: string): void
  create(): void
  canCreate: boolean
  assist(): void
  canAssist: boolean
}): ReactNode {
  const [open, setOpen] = useState(false)
  const selected = tasks.find(task => task.id === selectedId)
  const statusIcon = (status: TaskView['status']): ReactNode => {
    const Icon = { open: IconListPenOutlineRegular, completed: IconCheckCircleOutlineRegular, cancelled: IconStopFillRegular }[status]
    return <Tooltip label={t(status === 'open' ? 'openTask' : status)} portal>
      <span role="img" aria-label={t(status === 'open' ? 'openTask' : status)} data-task-status={status}
        className="aicraft-ui-task-status" style={{ opacity: status === 'cancelled' ? 0.65 : 0.85, color: { open: 'var(--dsw-alias-link, #3b82f6)', completed: 'var(--aicraft-success, #22a06b)', cancelled: 'inherit' }[status] }}>
        <Icon size={16} />
      </span>
    </Tooltip>
  }
  return <div className="aicraft-ui-picker aicraft-ui-picker-grid aicraft-ui-task-grid">
    <Menu open={open && !disabled} listClassName="aicraft-task-menu aicraft-text-surface" portal autoFocus selection="fill" selectedId={selectedId} onClose={() => setOpen(false)}
      anchor={<button type="button" disabled={disabled} aria-label={t('taskPicker')} aria-haspopup="menu" aria-expanded={open && !disabled}
        onClick={() => setOpen(value => !value)} className="aicraft-ui-picker-button aicraft-ui-bordered aicraft-ui-task-button">
        <span title={selected?.title} className="aicraft-ui-choice-text aicraft-ui-ellipsis aicraft-ui-single-line">{selected?.title ?? t('chooseTask')}</span>
        {selected && statusIcon(selected.status)}
        <IconChevronDownOutlineRegular size={16} />
      </button>}>
      <div className="aicraft-task-entry">
        <button type="button" role="menuitem" className="aicraft-ui-bordered" disabled={!canCreate}
          onClick={() => { setOpen(false); create() }}>{t('create')}</button>
        <Tooltip label={t('assistantHint')} portal>
          <button type="button" role="menuitem" className="aicraft-ui-bordered" aria-label={t('assistant')} disabled={!canAssist}
            onClick={() => { setOpen(false); assist() }}>
            <AicraftIcon size={18} />
          </button>
        </Tooltip>
      </div>
      {tasks.length > 0 && <div className="aicraft-task-list">
        <div role="separator" className="aicraft-ui-selection-divider"/>
        {tasks.map(task => <MenuItemButton key={task.id} current={task.id === selectedId}
          icon={task.id === selectedId ? <IconCheckOutlineRegular size={14} /> : <span />}
          onSelect={() => { select(task.id); setOpen(false) }}>
          <span className="aicraft-ui-choice aicraft-ui-task-choice">
            <span className="aicraft-ui-choice-text">
              <span title={task.title} className="aicraft-ui-task-title aicraft-ui-ellipsis aicraft-ui-single-line">{task.title}</span>
              {task.updatedAt && <span className="aicraft-ui-task-date">{new Date(task.updatedAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</span>}
            </span>
            {statusIcon(task.status)}
          </span>
        </MenuItemButton>)}
      </div>}
    </Menu>
  </div>
}
/**
 * Render the AICraft sidebar icon.
 * @param props - Icon size supplied by the sidebar.
 * @returns A forged crafting hammer with three magic sparks.
 */
export function AicraftIcon({ size }: { size: number }): ReactNode {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" opacity="0.65" aria-hidden="true">
    <g transform="translate(24 0) scale(-1 1) rotate(-35 12 12)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M10.7 10.5h2.6V20h-2.6z" fill="currentColor" />
      <path d="M10 19h4v2h-4z" fill="currentColor" />
      <path d="M7 4h10l1 1v5l-1 1H7l-1-1V5z" fill="currentColor" fillOpacity="0.18" />
      <path d="M9 4v7m6-7v7" />
    </g>
    <path d="M4 1 4.9 3.1 7 4 4.9 4.9 4 7 3.1 4.9 1 4 3.1 3.1Z" fill="currentColor" />
    <path d="M20.5 14.8 21.4 16.9 23.5 17.8 21.4 18.7 20.5 20.8 19.6 18.7 17.5 17.8 19.6 16.9Z" fill="currentColor" />
    <path d="M3 10.1 3.8 11.7 5.4 12.5 3.8 13.3 3 14.9 2.2 13.3 .6 12.5 2.2 11.7Z" fill="currentColor" />
  </svg>
}
