/**
 * FILE: plugin/src/client/materials-browser.tsx
 * DESCRIPTION: Browse material groups without loading document bodies
 */
import { dialogActionsClass, messageClass } from './shared-styles.ts'
import { confirmationClass } from './action-styles.ts'
import { noticeText, messageText } from './messages.ts'
import { MaterialsModel, materialActions, type MaterialGroupIntent } from './logic/materials-model.ts'
import type { PanelFace } from './panel-ports.ts'
import { Button,classifyFileType,FileTypeIcon,Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TaskView } from 'dsh-aicraft/types'
import { useEffect,useState,useSyncExternalStore,type ReactNode } from 'react'

/**
 * Material catalog stays visible while documents open in independent floating panels.
 */
export function MaterialsBrowser({ visible, materialsOpen, workspaceId, workspaceTitle, task, canDelete, busy, deleteArtifacts, intent,
  refresh, resetScroll, t, loadMaterials, openMaterial }: {
  visible: boolean
  materialsOpen: boolean
  workspaceId: string
  workspaceTitle: string
  task: TaskView | null
  canDelete(stepId: string): boolean
  busy: boolean
  deleteArtifacts(workspaceId: string, taskId: string, stepId: string): Promise<void>
  intent: MaterialGroupIntent | null
  refresh: number
  resetScroll(): void
  t: PropsLocale<'aicraft'>['t']
  loadMaterials: PanelFace['loadMaterials']
  openMaterial: PanelFace['openMaterial']
}): ReactNode {
  const [model] = useState(() => new MaterialsModel(workspaceId, task?.id ?? null, { loadMaterials, deleteArtifacts }, intent))
  const { visibleGroups, groupId, error, deleteTarget } = useSyncExternalStore(model.subscribe, model.getSnapshot)
  const deletingStep = task?.steps.find(step => step.id === deleteTarget)
  const confirmation = materialActions(deletingStep !== undefined && canDelete(deletingStep.id), busy)
  useEffect(resetScroll, [groupId, resetScroll])
  useEffect(() => {
    model.update({ visible, materialsOpen, busy, refresh }, intent)
  }, [model, visible, materialsOpen, busy, refresh, intent])
  useEffect(() => () => model.dispose(), [model])
  return <section aria-label={t('materials')} className="aicraft-ui-materials">
    {groupId !== null && <Button variant="ghost" onClick={() => model.showAll()}>← {t('allMaterials')}</Button>}
    {error && <div role="alert"><p className={messageClass}>{noticeText(t, error)}</p><Button variant="outline" onClick={() => model.retry()}>{t('retry')}</Button></div>}
    {!error && (visibleGroups === null ? <p role="status">{t('loadingMaterials')}</p>
      : visibleGroups.map((group) => {
        const step = task?.steps.find(item => group.id === `step:${item.id}`)
        return <details key={group.id} open={groupId !== null || group.id === 'request'} className="aicraft-ui-materials-group">
          <summary className="aicraft-ui-materials-title">{group.titleMessage ? messageText(t, group.titleMessage, group.title) : group.title}{' '}
            <span className="aicraft-ui-materials-count">({group.issue ? '?' : group.files.length})</span></summary>
          {step && <div className="aicraft-ui-materials-actions">
            <Button type="button" variant="outline" disabled={!materialActions(canDelete(step.id), busy, group).request} onClick={() => model.requestDeletion(step.id)}>{t('deleteStepMaterials')}</Button>
          </div>}
          {group.issue ? <p role="alert" className={messageClass}>{messageText(t, group.issueMessage, group.issue)}</p>
            : group.files.length === 0 ? <p className="aicraft-ui-materials-empty">{t('noMaterials')}</p>
              : <ul className="aicraft-ui-materials-list">{group.files.map(file => <li key={file.path}>
                <Button variant="ghost" title={file.path} onClick={() => openMaterial(workspaceId, workspaceTitle, file.path)}
                  className="aicraft-ui-materials-file">
                  <FileTypeIcon kind={classifyFileType(file.name)} size={16} />
                  <span className="aicraft-ui-materials-name">{file.name}</span>
                </Button>
              </li>)}</ul>}
        </details>}))}
    {deletingStep && <Modal className="aicraft-text-surface" open title={t('deleteStepMaterials')} description={deletingStep.title} closeLabel={t('close')}
      onClose={() => { if (confirmation.cancel) model.cancelDeletion() }}>
      <p>
        {t('deleteMaterialsPrompt')}
      </p>
      <div className={dialogActionsClass}>
        <Button type="button" variant="outline" disabled={!confirmation.cancel} onClick={() => model.cancelDeletion()}>{t('cancel')}</Button>
        <Button type="button" variant="outline" className={confirmationClass} disabled={!confirmation.confirm} onClick={() => {
          void model.confirmDeletion()
        }}>{confirmation.deleting ? t('deleting') : t('deleteStepMaterials')}</Button>
      </div>
    </Modal>}
  </section>
}
