/**
 * FILE: plugin/src/client/initialize-project.tsx
 * DESCRIPTION: Choose the initial project process
 */
import { invalidFieldClass, settingsFieldClass } from './shared-styles.ts'
import { settingsIdPattern, settingsIdHtmlPattern } from '../project-settings/identifier.ts'
import type { Translator } from './messages.ts'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useId,useLayoutEffect } from 'react'
import type { InitializeProjectRequest } from '../types.ts'

export interface InitializationDraft {
  template: InitializeProjectRequest['template']
  id: string
  name: string
}

/**
 * Choose a demo process or create an empty process for project settings.
 */
export function InitializeProject({ t, busy, submit, cancel, dirtyChanged, draft, change }: {
  draft: InitializationDraft
  change(draft: InitializationDraft): void
  t: Translator
  busy: boolean
  submit(request: InitializeProjectRequest): Promise<void>
  cancel(): void
  dirtyChanged(dirty: boolean): void
}) {
  const { template, id, name } = draft
  const idHint = useId()
  const validId = settingsIdPattern.test(id)
  const invalidId = id.length > 0 && !validId
  useLayoutEffect(() => { dirtyChanged(true); return () => dirtyChanged(false) }, [dirtyChanged])
  const valid = template !== 'manual' || (validId && name.trim())
  return <section aria-label={t('uiInitializeAICraftProject')} className="aicraft-ui-initialize">
    <h3>{t('uiInitializeAICraftProject')}</h3>
    <p className="aicraft-ui-init-hint">
      {t('initializeHint')}
    </p>
    <form onSubmit={(event) => { event.preventDefault(); if (!valid || busy) return; void submit({ template, processId: template === 'manual' ? id : 'feature', definition: template === 'manual' ? { name, steps: [] } : null }) }}>
      <fieldset disabled={busy} className="aicraft-ui-init-fields">
        <label className="aicraft-ui-init-label">{t('uiProcessTemplate')}
          <select aria-label={t('uiProcessTemplate')} value={template} onChange={event => change({ ...draft, template: event.target.value as InitializeProjectRequest['template'] })} className={settingsFieldClass}>
            <option value="manual">{t('uiCreateANewProcessManually')}</option>
            <option value="ru">{t('uiNewFeatureRuDemo')}</option>
            <option value="en">{t('uiNewFeatureEnDemo')}</option>
          </select>
        </label>
        {template === 'manual' && <>
          <div className="aicraft-ui-process-id">
            <label className="aicraft-ui-id-label">{t('uiProcessID')}<input aria-label={t('uiProcessID')} aria-describedby={idHint} aria-invalid={invalidId} required pattern={settingsIdHtmlPattern} value={id} onChange={event => change({ ...draft, id: event.target.value })}
              className={invalidId ? `${settingsFieldClass} ${invalidFieldClass}` : settingsFieldClass} /></label>
            <p id={idHint} role={invalidId ? 'alert' : undefined} className="aicraft-ui-process-hint" style={{ color: invalidId ? 'var(--aicraft-error, #dc4545)' : undefined, opacity: invalidId ? 1 : 0.65 }}>{invalidId ? t('invalidProcessId') : ''}{t('processIdHint')}</p>
          </div>
          <label className="aicraft-ui-init-label">{t('uiProcessName')}<input aria-label={t('uiProcessName')} required value={name} onChange={event => change({ ...draft, name: event.target.value })} className={settingsFieldClass} /></label>
        </>}
        <div className="aicraft-ui-init-actions">
          <Button type="submit" variant="outline" disabled={!valid}>{busy ? t('initializing') : t('initializeProject')}</Button>
          <Button type="button" variant="outline" onClick={cancel}>{t('cancel')}</Button>
        </div>
      </fieldset>
    </form>
  </section>
}
