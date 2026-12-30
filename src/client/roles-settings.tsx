/**
 * FILE: plugin/src/client/roles-settings.tsx
 * DESCRIPTION: Edit shared role instructions with version guards
 */
import { compactClass, dialogActionsClass, messageClass, settingsFieldClass } from './shared-styles.ts'
import { confirmationClass } from './action-styles.ts'
import { settingsIdHtmlPattern } from '../project-settings/identifier.ts'
import { noticeText } from './messages.ts'
import type { ProcessSettingsModel } from './logic/process-settings-model.ts'
import { roleActions, type RoleInputs } from './logic/role-settings-model.ts'
import type { Translator } from './messages.ts'
import { Button,IconEditOutlineRegular,IconTrashOutlineRegular,MarkdownText,Modal,SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useId, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import type { RoleDocument } from '../types.ts'

interface Props extends RoleInputs {
  t: Translator
  process: ProcessSettingsModel
}

/** Derive the list label from the first nonempty ATX heading outside fenced code.
 */
function roleName({ id, text }: RoleDocument): string {
  let fence: { marker: string; length: number } | undefined
  for (const line of text.split(/\r?\n/)) {
    if (fence) {
      const closing = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/)
      if (closing && closing[1][0] === fence.marker && closing[1].length >= fence.length) fence = undefined
      continue
    }
    const opening = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (opening && (opening[1][0] !== '`' || !opening[2].includes('`'))) {
      fence = { marker: opening[1][0], length: opening[1].length }
      continue
    }
    const heading = line.match(/^ {0,3}#{1,6}[ \t]+(.*)$/)
    const name = heading?.[1].replace(/(?:^|[ \t])#+[ \t]*$/, '').trim()
    if (name) return name
  }
  return id
}

/** Shared role instructions and confirmed deletion, without changing process drafts.
 */
export function RolesSettings({ t, process, ...inputs }: Props) {
  const markdownLabels = { code: { copyLabel: t('copy'), copiedLabel: t('copied') }, footnotes: t('footnotes') }
  const modeId = useId()
  const [model] = useState(() => process.roleEditor(inputs))
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot)
  const { editing, deleting, mode, busy, confirmDiscard, error } = snapshot
  const actions = roleActions(snapshot)
  useLayoutEffect(() => model.update(inputs))
  return <section aria-label={t('uiProjectRoles')} className="aicraft-ui-settings-roles">
    <div className="aicraft-ui-settings-heading">
      <h3 className="aicraft-ui-settings-title">{t('uiRoles')}</h3>
      <Button variant="ghost" disabled={!actions.reload} onClick={() => void model.reload()}>{t('uiReloadRoles')}</Button>
      <Button variant="outline" disabled={!actions.available} onClick={() => model.open()}>{t('uiNewRole')}</Button>
    </div>
    <div className="aicraft-ui-role-frame">
      <table aria-label={t('uiProjectRoles')} className="aicraft-ui-role-table">
        <thead className="aicraft-ui-settings-head"><tr><th className="aicraft-ui-role-heading aicraft-ui-role-id">{t('role')}</th><th className="aicraft-ui-role-heading">{t('uiName')}</th><th className="aicraft-ui-role-heading aicraft-ui-role-commands">{t('actions')}</th></tr></thead>
        <tbody>{inputs.roles.map((role) => {
          const name = roleName(role)
          return <tr key={role.id} className="aicraft-ui-settings-row">
            <td className="aicraft-ui-settings-cell" title={role.id}>{role.id}</td>
            <td className="aicraft-ui-settings-cell aicraft-ui-settings-name" title={name}>{name}</td>
            <td className="aicraft-ui-settings-action-cell"><div className="aicraft-ui-settings-buttons">
              <Button variant="ghost" size="sm" disabled={!actions.available} title={t('uiEditRole')} aria-label={t('editRoleId', { id: role.id })} className={compactClass} onClick={() => model.open(role)}><IconEditOutlineRegular size={16} /></Button>
              <Button variant="ghost" size="sm" disabled={!actions.available} title={t('uiDeleteRole')} aria-label={t('deleteRoleId', { id: role.id })} className={compactClass} onClick={() => model.requestDelete(role)}><IconTrashOutlineRegular size={16} /></Button>
            </div></td>
          </tr>
        })}</tbody>
      </table>
    </div>
    {error && !editing && !deleting && <p role="alert" className={`${messageClass} aicraft-ui-settings-error`}>{noticeText(t, error)}</p>}
    {editing && <Modal open className="aicraft-role-dialog aicraft-text-surface" contentClassName="aicraft-role-content"
      title={editing.version === null ? t('uiNewRole') : t('uiEditRole')} closeLabel={t('close')} onClose={() => model.requestClose()}>
      <form className="aicraft-role-form" onSubmit={(event) => { event.preventDefault(); void model.save() }}>
        <label className="aicraft-ui-settings-label">{t('uiRoleID')}<input aria-label={t('uiRoleID')} required pattern={settingsIdHtmlPattern} readOnly={editing.version !== null} disabled={!actions.available} value={editing.id} onChange={event => model.change('id', event.target.value)} placeholder="analyst" className={settingsFieldClass} /></label>
        <div className="aicraft-ui-role-mode"><SegmentedControl id={modeId} value={mode} label={t('editorMode')} disabled={!actions.available} options={[{ value: 'edit', label: t('editor') }, { value: 'preview', label: t('preview') }]} onChange={value => model.setMode(value)} /></div>
        <div id={`${modeId}-${mode}-panel`} role="tabpanel" aria-labelledby={`${modeId}-${mode}`} className="aicraft-ui-role-text">
          {mode === 'edit' ? <textarea aria-label={t('markdownSource')} disabled={!actions.available} value={editing.text} onChange={event => model.change('text', event.target.value)} spellCheck={false}
            className={`${settingsFieldClass} aicraft-ui-role-editor`} /> : <MarkdownText text={editing.text} labels={markdownLabels} />}
        </div>
        {confirmDiscard && <div role="alert" className="aicraft-ui-role-discard">
          <p>{t('uiDiscardUnsavedRoleChanges')}</p>
          <Button variant="outline" onClick={() => model.discard()}>{t('discardChanges')}</Button>
          <Button variant="ghost" onClick={() => model.keepEditing()}>{t('keepEditing')}</Button>
        </div>}
        {error && <p role="alert" className={`${messageClass} aicraft-ui-settings-error`}>{noticeText(t, error)}</p>}
        <div className={`${dialogActionsClass} aicraft-ui-settings-actions`}>
          <Button variant="ghost" disabled={!actions.available} onClick={() => model.discard()}>{t('cancel')}</Button>
          <Button type="submit" variant="outline" disabled={!actions.save}>{busy ? t('saving') : t('saveRole')}</Button>
        </div>
      </form>
    </Modal>}
    {deleting && <Modal className="aicraft-text-surface" open title={t('uiDeleteRole')} closeLabel={t('close')} onClose={() => model.discard()} description={t('deleteRolePrompt', { id: deleting.id })}
      footer={<><Button variant="ghost" disabled={!actions.available} onClick={() => model.discard()}>{t('cancel')}</Button><Button variant="outline" className={confirmationClass} disabled={!actions.available} onClick={() => void model.confirmDelete()}>{busy ? t('deleting') : t('uiDeleteRole')}</Button></>}>
      {error && <p role="alert" className={`${messageClass} aicraft-ui-settings-error`}>{noticeText(t, error)}</p>}
    </Modal>}
  </section>
}
