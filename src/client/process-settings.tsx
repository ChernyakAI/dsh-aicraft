/**
 * FILE: plugin/src/client/process-settings.tsx
 * DESCRIPTION: Edit project processes and role references
 */
import { compactClass, dialogActionsClass, invalidFieldClass, messageClass, settingsFieldClass } from './shared-styles.ts'
import { settingsIdHtmlPattern } from '../project-settings/identifier.ts'
import { noticeText } from './messages.ts'
import { ProcessSettingsModel, processActions, type ProcessInputs } from './logic/process-settings-model.ts'
import type { RoleSettingsPorts } from './logic/role-settings-model.ts'
import type { Translator } from './messages.ts'
import type { ModelCatalogPorts } from './logic/model-catalog.ts'
import { useModelCatalog } from './use-model-catalog.ts'
import { Button,IconEditOutlineRegular,IconTrashOutlineRegular,Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useId, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { defaultStepModel } from '../project-settings/templates.ts'
import type { ProcessTemplateLanguage } from '../types.ts'
import { RolesSettings } from './roles-settings.tsx'

interface Props extends ProcessInputs {
  t: Translator
  editors: Map<string, ProcessSettingsModel>
  externalRevision: number
  workspaceId: string
  back: ReactNode
  saveRole: RoleSettingsPorts['saveRole']
  deleteRole: RoleSettingsPorts['deleteRole']
  modelCatalog: ModelCatalogPorts['modelCatalog']
}

/**
 * Form editor for project templates; existing task processes are left intact.
 */
export function ProcessSettings({ t, editors, externalRevision, workspaceId, back, saveRole, deleteRole, modelCatalog, ...inputs }: Props) {
  const [model] = useState(() => editors.get(workspaceId) ?? new ProcessSettingsModel(workspaceId, inputs))
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot)
  const { settings, document, draft, id, creating, choosingTemplate, templateLanguage, busy, error, editing } = snapshot
  const actions = processActions(snapshot)
  const { dirty, invalidId } = actions
  const { catalog, error: modelError } = useModelCatalog(modelCatalog)
  const idHint = useId()
  const processFormId = useId()
  useLayoutEffect(() => model.update(inputs, externalRevision))
  useLayoutEffect(() => {
    editors.set(workspaceId, model)
    return () => {
      if (processActions(model.getSnapshot()).unsaved) model.detach()
      else {
        editors.delete(workspaceId)
        model.dispose()
      }
    }
  }, [editors, workspaceId, model])
  const routes = catalog?.groups.flatMap(group => group.models.map(model => ({ provider: group.id, model, key: JSON.stringify([group.id, model.id]), label: `${group.name} / ${model.name}` }))) ?? []
  const route = editing?.step.model ? JSON.stringify([editing.step.model.provider, editing.step.model.model]) : ''
  const selected = routes.find(item => item.key === route)
  const rulesDisabled = !actions.rules
  return <section aria-label={t('uiProjectConfiguration')} className="aicraft-ui-settings-root">
    <div className="aicraft-ui-settings-back">
      {back}
    </div>
    <section aria-label={t('uiProjectWideSettings')} className="aicraft-ui-settings-general">
      <h3 className="aicraft-ui-settings-general-title">{t('settings')}</h3>
      <button type="button" disabled={rulesDisabled} onClick={() => model.openRules()} className="aicraft-ui-settings-rules"
        style={{ opacity: rulesDisabled ? 0.5 : 1, cursor: rulesDisabled ? 'default' : 'pointer' }}>{t('uiProjectRules')}</button>
    </section>
    <div className="aicraft-ui-settings-bar">
      <h3 className="aicraft-ui-settings-title">{t('uiProcessSettings')}</h3>
      <Button type="button" variant="outline" disabled={!actions.create} onClick={() => model.chooseTemplate(true)}>{t('uiNewProcess')}</Button>
    </div>
    <p className="aicraft-ui-settings-muted">{t('processScopeHint')}</p>
    {choosingTemplate && <Modal className="aicraft-text-surface" open title={t('uiNewProcess')} closeLabel={t('close')} onClose={() => model.chooseTemplate(false)}>
      <p className="aicraft-ui-settings-muted">{t('newProcessHint')}</p>
      <label className="aicraft-ui-settings-template">{t('uiTemplate')}<select aria-label={t('uiTemplate')} value={templateLanguage} onChange={event => model.setTemplate(event.target.value as ProcessTemplateLanguage | 'manual')} className={settingsFieldClass}>
        <option value="manual">{t('uiCreateANewProcessManually')}</option>
        <option value="ru">{t('uiNewFeatureRuDemo')}</option>
        <option value="en">{t('uiNewFeatureEnDemo')}</option>
      </select></label>
      <div className={dialogActionsClass}>
        <Button type="button" variant="ghost" onClick={() => model.chooseTemplate(false)}>{t('cancel')}</Button>
        <Button type="button" variant="outline" onClick={() => model.create()}>{templateLanguage === 'manual' ? t('createProcess') : t('useTemplate')}</Button>
      </div>
    </Modal>}
    {editing && settings && <Modal className="aicraft-text-surface" open title={editing.index === null ? t('addStep') : t('editStep')} closeLabel={t('close')} onClose={() => model.cancelStep()}>
      <form onSubmit={(event) => { event.preventDefault(); model.applyStep() }}>
        <label className="aicraft-ui-settings-label">{t('uiStepName')}<input data-modal-autofocus aria-label={t('uiStepName')} required value={editing.step.title} onChange={event => model.changeStep({ title: event.target.value })} className={settingsFieldClass} /></label>
        <label className="aicraft-ui-settings-label">{t('role')}<select aria-label={t('role')} required value={editing.step.role} onChange={event => model.changeStep({ role: event.target.value })} className={settingsFieldClass}>
          <option value="">{t('uiSelectARole')}</option>
          {!settings.roles.includes(editing.step.role) && editing.step.role && <option value={editing.step.role}>{
            editing.step.role}</option>}
          {settings.roles.map(role => <option key={role} value={role}>{role}</option>)}
        </select></label>
        <label className="aicraft-ui-settings-label">{t('model')}<select aria-label={t('model')} value={route} onChange={(event) => { const value = routes.find(item => item.key === event.target.value); if (value) model.selectModel(value.provider, value.model.id) }} className={settingsFieldClass}>
          <option value="" disabled>{t('chooseModel')}</option>
          {route && !selected && <option value={route}>{editing.step.model!.provider} / {editing.step.model!.model} {t('uiUnavailable')}</option>}
          {routes.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select></label>
        {(selected?.model.reasoning || editing.step.model?.reasoningEffort) && <label className="aicraft-ui-settings-label">{t('uiReasoningEffort')}<select aria-label={t('uiReasoningEffort')} value={editing.step.model?.reasoningEffort ?? ''} className={settingsFieldClass} onChange={event => model.setEffort(event.target.value)}>
          <option value="">{t('uiModelDefault')}</option>
          {editing.step.model?.reasoningEffort && !selected?.model.reasoning?.efforts.some(effort =>
            effort.id === editing.step.model?.reasoningEffort) && <option value={editing.step.model.reasoningEffort}>{
            editing.step.model.reasoningEffort}</option>}
          {selected?.model.reasoning?.efforts.map(effort => <option key={effort.id} value={effort.id}>{effort.name}</option>)}
        </select></label>}
        <div className={`${dialogActionsClass} aicraft-ui-settings-actions`}>
          <Button type="button" variant="ghost" onClick={() => model.cancelStep()}>{t('cancel')}</Button>
          <Button type="submit" variant="outline" disabled={!actions.apply}>{t('uiApplyStep')}</Button>
        </div>
      </form>
    </Modal>}
    {error && <p role="alert" className={`${messageClass} aicraft-ui-settings-error`}>{noticeText(t, error)}</p>}
    {!settings ? <><p role="status">{error ? t('settingsLoadFailed') : t('loadingSettings')}</p>{error && <Button type="button" variant="ghost" onClick={() => model.reload()}>{t('uiReloadSettings')}</Button>}</>
      : <>
        <form id={processFormId} onSubmit={(event) => { event.preventDefault(); void model.save() }}>
          <fieldset disabled={busy} className="aicraft-ui-settings-fields">
            <div className="aicraft-ui-settings-pair">
              <label className="aicraft-ui-settings-choice">{t('process')}
                <select aria-label={t('process')} value={creating ? '' : document?.id ?? ''} disabled={!actions.choose} className={settingsFieldClass} onChange={event => model.choose(event.target.value)}>
                  <option value="">{creating ? t('uiNewProcess') : t('selectProcess')}</option>
                  {settings.processes.map(item => <option key={item.id} value={item.id}>{item.definition.name}</option>)}
                </select>
              </label>
              {draft && <label className="aicraft-ui-settings-choice">{t('uiProcessName')}<input aria-label={t('uiProcessName')} required value={draft.name} onChange={event => model.rename(event.target.value)} className={settingsFieldClass} /></label>}
            </div>
            {draft && <>
              {creating && <div className="aicraft-ui-process-id">
                <label className="aicraft-ui-id-label">{t('uiProcessID')}<input aria-label={t('uiProcessID')} aria-describedby={idHint} aria-invalid={invalidId} required pattern={settingsIdHtmlPattern} value={id} onChange={event => model.changeId(event.target.value)}
                  className={invalidId ? `${settingsFieldClass} ${invalidFieldClass}` : settingsFieldClass} placeholder="new-process" /></label>
                <p id={idHint} role={invalidId ? 'alert' : undefined} className="aicraft-ui-process-hint"
                  style={{ color: invalidId ? 'var(--aicraft-error, #dc4545)' : undefined, opacity: invalidId ? 1 : 0.65 }}>{invalidId ? t('invalidProcessId') : ''}{t('processIdHint')}</p>
              </div>}
            </>}
          </fieldset>
        </form>
        <RolesSettings t={t} process={model} roles={settings.roleDocuments}
          save={saveRole} remove={deleteRole} reload={model.reloadRoles} updated={model.rolesUpdated} />
        {draft && <fieldset disabled={busy} className="aicraft-ui-settings-steps">
          <div className="aicraft-ui-settings-heading">
            <h3 className="aicraft-ui-settings-title">{t('stages')}</h3>
            <Button type="button" variant="ghost" disabled={!actions.reloadSteps} onClick={() => void model.reloadSteps()}>{t('uiReloadSteps')}</Button>
            <Button type="button" variant="outline" onClick={() => model.newStep()}>{t('uiNewStep')}</Button>
          </div>
          <div className="aicraft-ui-settings-scroll">
            <table aria-label={t('uiProcessSteps')} className="aicraft-ui-settings-step-table">
              <thead className="aicraft-ui-settings-head"><tr>
                <th className="aicraft-ui-settings-index">#</th>
                <th className="aicraft-ui-settings-step-heading">{t('returnTarget')}</th>
                <th className="aicraft-ui-settings-step-heading aicraft-ui-settings-assignee">{t('role')}</th>
                <th className="aicraft-ui-settings-step-heading aicraft-ui-settings-model">{t('modelColumn')}</th>
                <th className="aicraft-ui-settings-step-heading aicraft-ui-settings-commands">{t('actions')}</th>
              </tr></thead>
              <tbody>{draft.steps.map((step, index) => {
                const assignment = step.model ? `${step.model.provider} / ${step.model.model}${step.model.reasoningEffort ? ` / ${step.model.reasoningEffort}` : ''}` : `${defaultStepModel().provider} / ${defaultStepModel().model}`
                return <tr key={step.id} className="aicraft-ui-settings-row">
                  <td className="aicraft-ui-settings-cell aicraft-ui-settings-muted">{index + 1}</td>
                  <td className="aicraft-ui-settings-cell aicraft-ui-settings-name" title={step.title}>{step.title}</td>
                  <td className="aicraft-ui-settings-cell" title={step.role}>{step.role}</td>
                  <td className="aicraft-ui-settings-cell aicraft-ui-settings-assignment" title={assignment}>{assignment}</td>
                  <td className="aicraft-ui-settings-action-cell"><div className="aicraft-ui-settings-buttons">
                    <Button type="button" variant="ghost" size="sm" disabled={!actions.move(index, -1)} onClick={() => model.move(index, -1)} aria-label={t('moveStepUp', { number: index + 1 })} title={t('uiMoveUp')} className={compactClass}>↑</Button>
                    <Button type="button" variant="ghost" size="sm" disabled={!actions.move(index, 1)} onClick={() => model.move(index, 1)} aria-label={t('moveStepDown', { number: index + 1 })} title={t('uiMoveDown')} className={compactClass}>↓</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => model.editStep(index)} aria-label={t('editStepNumber', { number: index + 1 })} title={t('uiEditStep')} className={compactClass}><IconEditOutlineRegular size={16} /></Button>
                    <Button type="button" variant="ghost" size="sm" disabled={!actions.remove} onClick={() => model.remove(index)} aria-label={t('removeStepNumber', { number: index + 1 })} title={t('uiRemoveStep')} className={compactClass}><IconTrashOutlineRegular size={16} /></Button>
                  </div></td>
                </tr>
              })}</tbody>
            </table>
          </div>
        </fieldset>}
        {dirty && <p role="status" className="aicraft-ui-settings-muted">{t('unsavedNavigationHint')}</p>}
        {modelError && <p role="alert" className={messageClass}>{noticeText(t, modelError)}</p>}
        {draft && <div className="aicraft-ui-settings-save">
          <Button type="submit" form={processFormId} variant="outline" disabled={!actions.save}>{busy ? t('saving') : t('saveProcess')}</Button>
          <Button type="button" variant="outline" disabled={!actions.cancel} onClick={() => model.cancel()}>{t('uiCancelChanges')}</Button>
          <Button type="button" variant="outline" disabled={!actions.reload} onClick={() => model.reload()}>{t('uiReloadSettings')}</Button>
        </div>}
      </>}
  </section>
}
