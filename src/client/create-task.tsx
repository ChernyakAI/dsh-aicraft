/**
 * FILE: plugin/src/client/create-task.tsx
 * DESCRIPTION: Edit task requirements before creation
 */
import { taskActionClass } from './action-styles.ts'
import { additionalMessage } from './messages.ts'
import { ownMessage, type UiMessage } from '../ui-message.ts'
import { taskIdPattern, taskIdHtmlPattern } from '../task-management/identifier.ts'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { CreateTaskRequest,ProjectView } from 'dsh-aicraft/types'
import { useState,type ReactNode } from 'react'

/**
 * Collect requirements and a process before creating a task.
 * @param props - Project templates, translations and creation operation.
 * @returns The task creation form.
 */
export function CreateTaskForm({ project, busy, t, submit, initial, allowed, editing, refusal, hidden }: {
  refusal?: UiMessage
  hidden?: boolean
  initial?: CreateTaskRequest
  project: ProjectView
  busy: boolean
  allowed: boolean
  editing(request: CreateTaskRequest): void
  t: PropsLocale<'aicraft'>['t']
  submit(request: CreateTaskRequest): Promise<void>
}): ReactNode {
  const [defaults] = useState(() => ({ taskIdentifier: '', title: '', processId: project.processes[0]?.id ?? '',
    requestText: project.requestTemplate }))
  const draft = initial ?? defaults
  const { taskIdentifier, title, processId, requestText } = draft
  if (hidden) return null
  const duplicate = project.task.allTasks.some(task => task.id === taskIdentifier)
  const conflict = duplicate && additionalMessage(t, refusal, ownMessage({
    key: 'reasonTaskDirectoryValue0AlreadyExistsChooseAnotherTaskID', params: { value0: taskIdentifier },
  }))
  const showConflict = Boolean(conflict)
  const validId = taskIdPattern.test(taskIdentifier)
  const enabled = allowed && !busy && validId && !duplicate && title.trim() && requestText.trim() && processId
  return <form onSubmit={(event) => { event.preventDefault(); if (enabled) void submit({ taskIdentifier, title,
    processId, requestText }) }} className="aicraft-ui-create">
    <h2 className="aicraft-ui-create-heading">{t('create')}</h2>
    <label htmlFor="aicraft-task-id">{t('taskId')}</label>
    <input id="aicraft-task-id" required disabled={busy} maxLength={128} pattern={taskIdHtmlPattern} placeholder="task_name" value={taskIdentifier} onChange={event => editing({ ...draft, taskIdentifier: event.target.value })} aria-describedby="aicraft-task-id-hint" aria-invalid={duplicate || (Boolean(taskIdentifier) && !validId)} className="aicraft-ui-create-field aicraft-ui-task-id" />
    <p id="aicraft-task-id-hint" role={showConflict ? 'alert' : undefined} className="aicraft-ui-task-hint" style={{ color: showConflict ? 'var(--aicraft-error, #dc4545)' : 'inherit', opacity: showConflict ? 1 : 0.65 }}>{showConflict ? conflict : t('taskIdHint')}</p>
    <label htmlFor="aicraft-title">{t('title')}</label>
    <input id="aicraft-title" required disabled={busy} value={title} onChange={event => editing({ ...draft, title: event.target.value })} className="aicraft-ui-create-field" />
    <label htmlFor="aicraft-process">{t('process')}</label>
    <select id="aicraft-process" required disabled={busy} value={processId} onChange={event => editing({ ...draft, processId: event.target.value })} className="aicraft-ui-create-field">
      {processId && !project.processes.some(process => process.id === processId) && <option value={processId}>{processId}</option>}
      {project.processes.map(process => <option key={process.id} value={process.id}>{process.name}</option>)}
    </select>
    <label htmlFor="aicraft-request">{t('requirements')}</label>
    <textarea id="aicraft-request" required disabled={busy} rows={7} value={requestText} onChange={event => editing({ ...draft, requestText: event.target.value })} className="aicraft-ui-create-field aicraft-ui-request" />
    <Button type="submit" variant="outline" className={taskActionClass} data-aicraft-minimum-control="" disabled={!enabled}>{t(busy ? 'creating' : 'create')}</Button>
  </form>
}
