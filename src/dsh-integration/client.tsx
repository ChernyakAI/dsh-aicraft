/**
 * FILE: plugin/src/dsh-integration/client.tsx
 * DESCRIPTION: Bind the persistent AICraft panel to native DSH services
 */
import type { Context } from '@deepseek-ai/cordis'
import { projectAddress, projectKey } from '../client/logic/project-key.ts'
import { deadline, deliverPrompt, deliveryProblem, invalidAssistantRequest, verifyConversation, waitForDsh, type ConversationSource } from './assistant-delivery.ts'
import type { SessionFace, ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConnectionHandle } from '@deepseek-ai/dsh-api-remotes/client'
import type { } from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId,PanelInfo } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { } from '@deepseek-ai/dsh-client-ui-session/client'
import type { } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { InjectFace,PropsLocale,PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { } from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { withUiMessage } from '../ui-message.ts'
import { notice } from '../client/notice.ts'
import { aicraftStyles } from '../client/styles.ts'
import { assistantInstruction } from '../client/task-assistant-instructions.ts'
import { mcpReasons } from '../client/mcp-settings.tsx'
import { SettingsPage } from '../client/settings-page.tsx'
import type { McpProfileAction } from '../mcp-access/mcp-profile-data.ts'
import { ProfileSettings } from './appearance-settings.tsx'
import { createThemes } from '../themes/controller.ts'
import { themeHost } from './appearance-controller.tsx'
import { mcpPanelObserver } from './mcp-panel-observer.ts'
import { mountPanelNavigation } from './panel-navigation.ts'
import { editorLocale } from './client-locale.tsx'
import { requireConfirmation } from '../client/operation-result.ts'
import type { OperationResult } from '../step-execution/types.ts'
import type { AssistantChange, ProjectChange } from 'dsh-aicraft/types'
import { useEffect,useLayoutEffect,useRef,useSyncExternalStore,type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import remote from '../../lib/typert.remote-client.js'
import { en,zh,ru,ja,es,fr,de,pt } from '../client/locale.ts'
import { mountMaterialEditors } from '../client/material-editor.tsx'
import type { PanelFace } from '../client/panel-ports.ts'
import { AicraftPanel,type PanelProps } from '../client/panel.tsx'
import { AicraftIcon } from '../client/pickers.tsx'
declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap { aicraftNavigation: unknown }
}

/** Services required to mount the Remote API and register the panel. */
export const inject = ['slots', 'locale', 'layout', 'remote']

/**
 * START_METHOD_apply
 * Mount AICraft Remote methods and add the sidebar entry and main panel.
 * @param ctx - Browser Cordis plugin context.
 */
export async function apply(ctx: Context): Promise<void> {
  const disposeRemote = await ctx.remote.$mount(remote)
  ctx.effect(() => disposeRemote, 'aicraft: remote')
  ctx.effect(() => ctx.locale.register('aicraft', { en, zh, ru, ja, es, fr, de, pt }), 'aicraft: translations')
  /** Share the native profile observer between settings and the panel, independently of theme ownership.
   */
  ctx.inject(['configForms', 'remote.settings', 'remote.aicraft'], profileCtx => mountProfile(profileCtx))
}
// END_METHOD_apply

/** Mount the shared settings page and panel bindings for the current DSH profile.
 */
function mountProfile(ctx: Context): void {
  const settings = new ProfileSettings(ctx)
  const themes = createThemes({
    subscribe: settings.subscribe, getSnapshot: settings.getSnapshot,
    setOneCDark: value => settings.setOneCDark(value),
  })
  const cost = {
    subscribe: settings.subscribe, getCostSnapshot: settings.getCostSnapshot,
    setCalculateCost: (value: boolean) => settings.setCalculateCost(value),
  }
  const locale = editorLocale(ctx.locale)
  /** The profile and the task form use the same project-independent catalog.
   */
  const modelCatalog = async () => {
    const models = ctx.get('remote.models') as typeof ctx.remote.models | undefined
    if (!models) throw withUiMessage(new Error('DSH model service is unavailable'), { key: 'unavailable', details: ['remote.models'] })
    const result = await models.catalog()
    if (!result.ok) throw result.error
    return result.value
  }
  ctx.effect(() => () => { themes.dispose(); settings.dispose() }, 'aicraft: profile settings observation')
  ctx.effect(() => {
    const style = document.createElement('style')
    style.textContent = aicraftStyles
    document.head.appendChild(style)
    return () => style.remove()
  }, 'aicraft: presentation styles')
  ctx.inject(['theme'], (owner) => {
    owner.effect(() => themes.attach(themeHost(owner, themes.view)), 'aicraft: profile appearance')
  })
  const mcp = {
    /** Read the saved connections and the optional action outcome.*/
    async read(actionId?: string) {
      const result = await ctx.remote.aicraft.readMcpProfile(actionId)
      if (!result.ok) throw result.error
      return result.value
    },
    /** Submit the selected MCP action once.*/
    async change(action: McpProfileAction) {
      const result = await ctx.remote.aicraft.changeMcpProfile(action)
      if (!result.ok) throw new Error('MCP profile change was not confirmed')
      return result.value
    },
    /** Read metadata for the preset's bundled skills.*/
    async skills() {
      const result = await ctx.remote.aicraft.readEdtMcpSkills()
      if (!result.ok) throw result.error
      return result.value
    },
  }
  const assistantSettings = { profile: settings, modelCatalog, defaults: () => assistantInstruction(locale.getSnapshot().active) }
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section',
    id: 'aicraft', order: 65, label: 'AICraft' }, () => <SettingsPage
    settings={themes.view} cost={cost} locale={locale} mcp={mcp} assistant={assistantSettings} />))
  const t = ctx.locale.bind('aicraft')
  const panelId = 'aicraft' as MainPanelId
  ctx.inject(['remote', 'remote.aicraft', 'remote.session', 'sessions', 'connection', 'workspaces', 'sidebarRight', 'sidebarRightTabs', 'uiSession', 'uiWorkspace'], (panelCtx) => {
    const connection = panelCtx.get('connection') as ConnectionHandle
    const tabId = 'dsh-aicraft'
    panelCtx.effect(() => panelCtx.sidebarRightTabs.register({
      id: tabId, kind: 'aicraft', title: () => t('panel'), keepMounted: true,
      guide: [{ id: 'aicraft', order: 10, title: () => t('panel'), description: () => t('subtitle') }],
    }), 'aicraft: sidebar tab')
    const navigation = mountPanelNavigation(panelCtx.sidebarRight)
    // Compare native tab actions separately from visibility caused by selecting a session.
    const tabPresentations = new WeakMap<AbortSignal, {
      revision: number
      expanded: boolean
      focused: boolean
      current: SessionId | undefined
    }>()
    panelCtx.effect(() => () => navigation.dispose(), 'aicraft: main conversation navigation')
    panelCtx.effect(() => panelCtx.sidebarRight.registerCloseHandler('aicraft', (sessionId) => {
      navigation.close(sessionId)
    }), 'aicraft: explicit tab close')
    /** Explicitly reveal AICraft after leaving its launcher.*/
    const openSidebar = (): void => {
      if (panelCtx.uiSession.adapter.current.getSnapshot().key === undefined) return
      panelCtx.layout.selectPanel(null)
      navigation.open()
    }
    // Keep panel state independent of DSH's per-session sidebar occurrences.
    const panelElement = document.createElement('div')
    Object.assign(panelElement.style, { display: 'flex', flexDirection: 'column', flex: '1 1 0', height: '100%', minHeight: '0' })
    const panelRoot = createRoot(panelElement)
    type ScrollPosition = Map<string, number>
    let executorScroll: ScrollPosition | undefined
    const retainedScroll: ScrollPosition = new Map()
    let scrollContext: string | undefined
    let panelVisible = false
    /** Discover the scrollports declared by the current panel layout.
     */
    const scrollports = () => Array.from(panelElement.querySelectorAll<HTMLElement>('[data-aicraft-scrollport]'))
    /** Reset retained positions when the selected workspace/task owner changes.
     */
    const synchronizeScrollContext = () => {
      const context = panelElement.querySelector<HTMLElement>('[data-aicraft-owner]')?.dataset.aicraftOwner
      if (context === scrollContext) return
      scrollContext = context
      retainedScroll.clear()
      executorScroll = undefined
    }
    /** Retain visible scroll positions before DSH can detach or resize the native container.
     */
    const rememberScroll = () => {
      if (!panelVisible || executorScroll !== undefined || !panelElement.isConnected) return
      synchronizeScrollContext()
      for (const node of scrollports()) {
        if (node.getBoundingClientRect().height > 0) retainedScroll.set(node.dataset.aicraftScrollport!, node.scrollTop)
      }
    }
    panelElement.addEventListener('scroll', rememberScroll, true)
    panelCtx.effect(() => () => panelElement.removeEventListener('scroll', rememberScroll, true))
    /** Freeze the retained task context for navigation, including temporarily detached containers.
     */
    const captureScroll = () => {
      synchronizeScrollContext()
      executorScroll ??= new Map(retainedScroll)
    }
    panelCtx.effect(() => () => { panelRoot.unmount(); panelElement.remove() }, 'aicraft: persistent panel')
    /** Restore all scrollports after the visible panel and its inner layout have committed.
     */
    const PersistentPanel = (props: PanelProps): ReactNode => {
      useLayoutEffect(() => {
        synchronizeScrollContext()
        panelVisible = props.visible
        if (!props.visible || executorScroll === undefined) return
        const saved = executorScroll
        // Restore inner scrollports before their containing scrollports.
        const nodes = scrollports().reverse()
        // Footer observations, including the tariff, can arrive after the visible commit.
        // Restore against each resulting viewport size until the user's next interaction.
        const restore = () => {
          for (const node of nodes) node.scrollTo({ top: saved.get(node.dataset.aicraftScrollport!) ?? 0 })
        }
        const observer = new ResizeObserver(restore)
        const events = ['pointerdown', 'wheel', 'keydown'] as const
        const stop = () => {
          observer.disconnect()
          for (const event of events) panelElement.removeEventListener(event, resume, true)
        }
        const resume = () => { executorScroll = undefined; stop(); rememberScroll() }
        for (const event of events) panelElement.addEventListener(event, resume, { capture: true, passive: true })
        for (const node of nodes) observer.observe(node)
        panelElement.querySelectorAll('[data-aicraft-scroll-content]').forEach(content => observer.observe(content))
        restore()
        return stop
      })
      return <AicraftPanel {...props} />
    }
    /**
     * Move the persistent panel between DSH containers without replacing its local state.
     */
    const PanelHost = ({ active, ...props }: Omit<PanelProps, 'visible'> & { active: boolean }): ReactNode => {
      const target = useRef<HTMLDivElement>(null)
      const latest = useRef(props)
      latest.current = props
      useLayoutEffect(() => {
        const host = target.current
        return () => {
          if (panelElement.parentElement === host) {
            captureScroll()
            panelRoot.render(<PersistentPanel {...latest.current} visible={false} />)
          }
        }
      }, [])
      useLayoutEffect(() => {
        if (!active || !target.current) {
          if (panelElement.parentElement === target.current) {
            captureScroll()
            panelRoot.render(<PersistentPanel {...props} visible={false} />)
          }
          return
        }
        if (panelElement.parentElement !== target.current) {
          captureScroll()
          target.current.appendChild(panelElement)
        }
        panelRoot.render(<PersistentPanel {...props} visible={true} />)
      })
      return <div ref={target} style={{ display: 'flex', flexDirection: 'column', flex: '1 1 0', height: '100%', minHeight: 0 }} />
    }
    /** Only the current main conversation may host and report the persistent view.
     */
    const SidebarHost = (props: PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<'aicraft'> & InjectFace<PanelFace>): ReactNode => {
      const { tab, sidebar } = props.useTabInfo()
      const mounted = panelCtx.sidebarRight.mounted
      const current = useSyncExternalStore(listener => mounted.subscribe(listener), () => mounted.getSnapshot())
      const active = tab.visible && props.sessionId === current
      const focused = panelCtx.sidebarRight.active()?.id === tab.id
      useLayoutEffect(() => {
        const previous = tabPresentations.get(tab.signal)
        const revision = tab.navigation.revision
        // openTab advances revision; expansion and tab selection change local presentation.
        // Returning to a retained session establishes a baseline, never an opening intent.
        const opened = revision > (previous?.revision ?? 0)
          || previous !== undefined && previous.current === current && props.sessionId === current
          && (sidebar.expanded && !previous.expanded || focused && !previous.focused)
        tabPresentations.set(tab.signal, { revision, expanded: sidebar.expanded, focused, current })
        navigation.visibility(props.sessionId, active, opened)
      }, [props.sessionId, active, tab.signal, tab.navigation.revision, sidebar.expanded, focused, current])
      return <PanelHost {...props} active={active} />
    }
    /** Follow the selected native conversation and attach the retained panel to the main container. */
    const Launcher = (props: PropsRuntime<'main'> & PropsLocale<'aicraft'> & InjectFace<PanelFace>): ReactNode => {
      const current = panelCtx.uiSession.adapter.current
      const sessionId = useSyncExternalStore(
        listener => current.subscribe(listener),
        () => current.getSnapshot().key as SessionId | undefined,
      )
      useEffect(() => { if (sessionId !== undefined) openSidebar() }, [sessionId])
      const active = props.usePanelInfo((info: PanelInfo) => info.activePanelId === panelId)
      return <PanelHost {...props} sessionId={sessionId} active={active} />
    }
    let closingProject = Promise.resolve()
    /** Bind the MCP observation to this native connection, independently of project refreshes.*/
    const followMcpPanel = mcpPanelObserver(connection, panelCtx.remote,
      generation => panelCtx.remote.aicraft.mcpPanelChanges(generation))
    let editors: ReturnType<typeof mountMaterialEditors>
    /**
     * Require task-change confirmation before independently reading the refreshed project.
     */
    const refreshTask = async (workspaceId: string, result: OperationResult<unknown>) => {
      requireConfirmation(result)
      const project = await panelCtx.remote.aicraft.project(...projectAddress(workspaceId))
      if (!project.ok) throw notice(project.error, { key: 'taskChangeConfirmed' })
      return project.value
    }
    // Both host and client augment Cordis with 'sessions'. This connection owns the client contract.
    const sessions = panelCtx.get('sessions') as unknown as ISessions
    const lifetime = new AbortController()
    panelCtx.effect(() => () => lifetime.abort(), 'aicraft: session navigation')
    /** Keep one verified session while handing it from the first prompt to the main view.
     */
    const withConversation = async <T,>(id: string, signal: AbortSignal,
      source: ConversationSource | undefined,
      use: (session: SessionFace, owner: AbortSignal, show: () => Promise<void>) => Promise<T>) => {
      const current = panelCtx.uiSession.adapter.current
      const generation = connection.generation.getSnapshot()?.id
      const disconnected = new AbortController()
      const off = connection.generation.subscribe(() => {
        if (connection.generation.getSnapshot()?.id !== generation) {
          disconnected.abort(withUiMessage(new Error('Connection changed'), { key: 'assistantDisconnected' }))
        }
      })
      const owner = AbortSignal.any([signal, lifetime.signal, disconnected.signal])
      const limit = deadline(owner)
      const target = id as SessionId
      const known = () => {
        const row = sessions.list.getSnapshot().byId[target]
        return row?.id === target && (source?.kind !== 'delivery' || row.title === source.title)
      }
      try {
        limit.signal.throwIfAborted()
        // The first pull can join a list request started before the host published the title.
        if (!known()) {
          await waitForDsh(sessions.refresh(), limit.signal)
          if (!known()) await waitForDsh(sessions.refresh(), limit.signal)
        }
        if (!known()) throw withUiMessage(new Error('Missing DSH session or title'), { key: 'sessionCatalogUnconfirmed' })
        return await sessions.using(target, { source: 'aicraftNavigation', signal: limit.signal }, async (reference) => {
          const binding = await waitForDsh(reference.ready, limit.signal)
          limit.signal.throwIfAborted()
          verifyConversation(target, binding, known(), source, panelCtx.workspaces.list.getSnapshot().items)
          limit.stop()
          return use(binding.session, owner, async () => {
            const display = deadline(owner)
            try {
              if (current.getSnapshot().key !== target) captureScroll()
              await navigation.select(target, display.signal, () => {
                panelCtx.uiWorkspace.openSession(target)
                if (current.getSnapshot().key !== target) {
                  throw withUiMessage(new Error('Main conversation did not change'), { key: 'chatSelectionUnknown' })
                }
              })
              if (current.getSnapshot().key !== target || binding.session.getSnapshot().openState !== 'open') {
                throw withUiMessage(new Error('DSH did not confirm the requested chat'), { key: 'chatSelectionUnknown' })
              }
            } finally { display.stop() }
          })
        })
      } finally { limit.stop(); off() }
    }
    /** A manual switch during preparation revokes automatic launch navigation.
     */
    const show = async (id: string, signal: AbortSignal, from?: string, workspaceId?: string) => {
      const current = panelCtx.uiSession.adapter.current
      const changed = () => from !== undefined && current.getSnapshot().key !== from
      if (changed()) return
      const cancelled = new AbortController()
      const off = current.subscribe(() => { if (changed()) cancelled.abort() })
      try {
        await withConversation(id, AbortSignal.any([signal, cancelled.signal]),
          workspaceId === undefined ? undefined : { kind: 'journal', address: projectAddress(workspaceId) }, async (_, owner, open) => {
            if (changed() || owner.aborted) return
            off()
            await open()
          })
      } catch (error) { if (!cancelled.signal.aborted) throw error }
      finally { off() }
    }
    const face: PanelFace = {
      openPreparation: (id, workspaceId) => show(id, lifetime.signal, undefined, workspaceId),
      assistant: {
        ...assistantSettings, show, title: () => locale.getSnapshot().t('taskPreparation'),
        /** Retain the preset refusal for translation at display time.*/
        async preset() {
          const profile = await mcp.read()
          if (profile.edtPresetAllowed == null) throw { key: 'edtPresetPermissionUnavailable',
            related: profile.reason ? [{ key: mcpReasons[profile.reason] }] : [] }
        },
        /** Bind the receipt to the exact new chat before opening it.*/
        async deliver(workspaceId, id, title, text, generation, signal, accepted) {
          if (generation === undefined || generation !== connection.generation.getSnapshot()?.id) {
            return deliveryProblem(id, { uiMessage: { key: 'assistantDisconnected' } }, 'preparation', id)
          }
          try {
            return await withConversation(id, signal, { kind: 'delivery', address: projectAddress(workspaceId), title },
              (session, owner, open) => deliverPrompt(session, text, owner, accepted, open))
          } catch (error) { return deliveryProblem(id, error, 'preparation', id) }
        },
        /** Send one creation request, preserving transport uncertainty.
         */
        async create(workspaceId, clientId, title, signal) {
          const generation = connection.generation.getSnapshot()?.id
          const result = await panelCtx.remote.aicraft.openTaskAssistant(...projectAddress(workspaceId), clientId, title, signal)
          if (!result.ok) {
            if (invalidAssistantRequest(result.error.code)) return { operationStatus: 'rejected',
              problem: { code: 'invalid-input', message: result.error.message, correlationId: clientId } }
            throw result.error
          }
          const receipt = result.value
          if (receipt.operationStatus !== 'confirmed') return receipt
          return { ...receipt, generation }
        },
        /** Accept every generation's initial snapshot and cancel only this observer on teardown.
         */
        async *follow(clientId, signal) {
          const stream = panelCtx.remote.$stream<AssistantChange>({
            name: 'AICraft task assistant',
            open: generation => panelCtx.remote.aicraft.taskAssistantChanges(clientId, generation),
            ended: () => new Error('taskAssistantChanges'),
          })
          const cancel = () => { void stream.dispose() }
          signal.addEventListener('abort', cancel, { once: true })
          try {
            for await (const item of stream) {
              if (signal.aborted) return
              if (item.value.kind === 'ready') item.accept()
              yield item.value
            }
          } finally { signal.removeEventListener('abort', cancel); await stream.dispose() }
        },
      },
      /**
       * Observe connection generations so the panel can reconcile after reconnection.
       */
      useConnectionGeneration: () => useSyncExternalStore(
        connection.generation.subscribe,
        () => connection.generation.getSnapshot()?.id ?? null,
      ),
      /**
       * Own the project's change stream and release it on cancellation or replacement.
       */
      followProject: async function* (workspaceId, taskId, signal) {
        await closingProject
        if (signal.aborted) return
        const stream = panelCtx.remote.$stream<ProjectChange>({
          name: 'AICraft project changes',
          open: generation => panelCtx.remote.aicraft.changes(...projectAddress(workspaceId), taskId, generation),
          ended: () => withUiMessage(new Error('Automatic project updates ended; use Refresh task'), { key: 'automaticUpdatesEnded' }),
        })
        const close = () => { closingProject = stream.dispose(); return closingProject }
        const cancel = () => { void close().catch(() => {}) }
        signal.addEventListener('abort', cancel, { once: true })
        try {
          for await (const item of stream) {
            if (signal.aborted) return
            if (item.value.kind === 'ready') item.accept()
            yield item.value
          }
        } finally { signal.removeEventListener('abort', cancel); await close() }
      },
      /** Observe the profile through sequential native stream openings.*/
      followMcpPanel,
      /**
       * Read service connectivity and preserve the native failure reason.
       */
      checkConnection: async () => {
        const result = await panelCtx.remote.aicraft.status()
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Read registered projects and their AICraft presence without hiding transport errors.
       */
      loadProjects: async (signal) => {
        const result = await panelCtx.remote.aicraft.projects(signal)
        if (!result.ok) throw result.error
        return result.value.map(item => ({ ...item, workspaceId: projectKey(item.workspaceId, item.mainDirectory) }))
      },
      /**
       * Read the selected original project and preserve its read failure.
       */
      loadProject: async (workspaceId, signal) => {
        const result = await panelCtx.remote.aicraft.project(...projectAddress(workspaceId), signal)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Prepare the selected project through the shared Remote operation.
       */
      prepareProject: async (workspaceId, request) => {
        const result = await panelCtx.remote.aicraft.prepare(...projectAddress(workspaceId), request)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Return creation confirmation independently of any later project read.
       */
      createTask: async (workspaceId, request) => {
        const result = await panelCtx.remote.aicraft.createTask(...projectAddress(workspaceId), request)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Select a stage and refresh only after receiving the task-change confirmation.
       */
      goToStep: async (workspaceId, taskId, stepId) => {
        const result = await panelCtx.remote.aicraft.goToStep(...projectAddress(workspaceId), taskId, stepId)
        if (!result.ok) throw result.error
        return refreshTask(workspaceId, result.value)
      },
      /**
       * Return from the specified current stage and separately refresh the confirmed change.
       */
      returnStep: async (workspaceId, taskId, fromStepId, stepId) => {
        const result = await panelCtx.remote.aicraft.returnStep(...projectAddress(workspaceId), taskId, fromStepId, stepId)
        if (!result.ok) throw result.error
        return refreshTask(workspaceId, result.value)
      },
      /**
       * Skip the current stage and separately refresh the confirmed change.
       */
      skipStep: async (workspaceId, taskId, stepId) => {
        const result = await panelCtx.remote.aicraft.skipStep(...projectAddress(workspaceId), taskId, stepId)
        if (!result.ok) throw result.error
        return refreshTask(workspaceId, result.value)
      },
      /**
       * Save the explicit stage model through the shared Remote operation.
       */
      setStepModel: async (workspaceId, taskId, stepId, model) => {
        const result = await panelCtx.remote.aicraft.setStepModel(...projectAddress(workspaceId), taskId, stepId, model)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Delete the selected stage's outputs after the panel's confirmation.
       */
      deleteStepMaterials: async (workspaceId, taskId, stepId) => {
        const result = await panelCtx.remote.aicraft.deleteStepMaterials(...projectAddress(workspaceId), taskId, stepId)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Complete the current stage and separately refresh the confirmed change.
       */
      completeStep: async (workspaceId, taskId, stepId) => {
        const result = await panelCtx.remote.aicraft.completeStep(...projectAddress(workspaceId), taskId, stepId)
        if (!result.ok) throw result.error
        return refreshTask(workspaceId, result.value)
      },
      /**
       * Pass the panel's original attempt ID and return the confirmed executor link.
       */
      startStep: async (workspaceId, taskId, stepId, model, attemptId) => {
        const result = await panelCtx.remote.aicraft.startStep(...projectAddress(workspaceId), taskId, stepId, model, attemptId)
        if (!result.ok) throw result.error
        const outcome = result.value
        if (outcome.operationStatus === 'unknown' && outcome.verification.workspaceId === projectAddress(workspaceId)[0]) {
          outcome.verification = { ...outcome.verification, workspaceId }
        }
        return requireConfirmation(outcome).link
      },
      /** Read linked conversation availability through the shared Remote run operation.
       */
      observeRun: async (workspaceId, taskId, runId, attemptId, signal) => {
        const result = await panelCtx.remote.aicraft.run(...projectAddress(workspaceId), taskId, runId, attemptId,
          projectAddress(workspaceId)[0], null, signal)
        if (!result.ok) throw result.error
        return requireConfirmation(result.value)
      },
      /**
       * Read task or session statistics independently of the project snapshot.
       */
      statistics: async (workspaceId, taskId, sessionId, signal, includeCost) => {
        const result = await panelCtx.remote.aicraft.statistics(...projectAddress(workspaceId), taskId, sessionId, includeCost, signal)
        if (!result.ok) throw result.error
        return result.value
      },
      /** Share the existing profile observer with panel selection.*/
      useProjectSelection: () => useSyncExternalStore(settings.subscribe, settings.getProjectSelectionSnapshot),
      /** Persist a single explicit action through native settings.*/
      saveProjectSelection: value => settings.setProjectSelection(value),
      /** Read selection facts independently of the selected project.*/
      refreshProjectSelection: settings.refresh,
      /** Observe the accepted cost preference without coupling to the settings page.*/
      useCostPreference: () => useSyncExternalStore(settings.subscribe, settings.getCostSnapshot),
      /** Read the active tariff for this profile.*/
      readCostStatus: async (signal) => {
        const result = await panelCtx.remote.aicraft.costStatus(signal)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Read the selected project's material catalog through Remote.
       */
      loadMaterials: async (workspaceId, taskId, signal) => {
        const result = await panelCtx.remote.aicraft.materials(...projectAddress(workspaceId), taskId, signal)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Read an original project document and its version through Remote.
       */
      loadMaterial: async (workspaceId, path, signal) => {
        const result = await panelCtx.remote.aicraft.material(...projectAddress(workspaceId), path, signal)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Adapt the generated Remote saveMaterial result for document editors.
       */
      saveMaterial: async (workspaceId, path, text, version, signal) => {
        const result = await panelCtx.remote.aicraft.saveMaterial(...projectAddress(workspaceId), path, text, version, signal)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Obtain the saved assignment before opening its original project editor.
       */
      showStepPrompt: async (workspaceId, workspaceTitle, taskId, stepId) => {
        const result = await panelCtx.remote.aicraft.stepPrompt(...projectAddress(workspaceId), taskId, stepId)
        if (!result.ok) throw result.error
        editors.open(workspaceId, workspaceTitle, `.aicraft/tasks/${taskId}/${stepId}/input-prompt.md`)
      },
      /**
       * Obtain the project's rules path before opening its editor.
       */
      openProjectRules: async (workspaceId, workspaceTitle) => {
        const result = await panelCtx.remote.aicraft.projectRules(...projectAddress(workspaceId))
        if (!result.ok) throw result.error
        editors.open(workspaceId, workspaceTitle, result.value.path)
      },
      /**
       * Open the selected document in an editor bound to its original project.
       */
      openMaterial: (workspaceId, workspaceTitle, path, preview) => editors.open(workspaceId, workspaceTitle, path, preview),
      /**
       * Read the project's editable process and role settings.
       */
      loadSettings: async (workspaceId, signal) => {
        const result = await panelCtx.remote.aicraft.settings(...projectAddress(workspaceId), signal)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Save a process template with the supplied original version.
       */
      saveProcess: async (workspaceId, id, definition, version, templateLanguage) => {
        const result = await panelCtx.remote.aicraft.saveProcess(...projectAddress(workspaceId), id, definition, version, templateLanguage)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Save role instructions with the supplied original version.
       */
      saveRole: async (workspaceId, id, text, version) => {
        const result = await panelCtx.remote.aicraft.saveRole(...projectAddress(workspaceId), id, text, version)
        if (!result.ok) throw result.error
        return result.value
      },
      /**
       * Request removal of the selected role at its loaded version.
       */
      deleteRole: async (workspaceId, id, version) => {
        const result = await panelCtx.remote.aicraft.deleteRole(...projectAddress(workspaceId), id, version)
        if (!result.ok) throw result.error
      },
      modelCatalog,

      /**
       * START_METHOD_stopGenerating
       * Cancel generation through the native DSH session service.
       */

      stopGenerating: async (sessionId) => {
        const result = await panelCtx.remote.session.cancel({ sessionId: sessionId as SessionId })
        if (!result.ok) throw result.error
      },
      // END_METHOD_stopGenerating

      /**
       * START_METHOD_archiveChat
       * Archive the native chat and restore the AICraft panel when required.
       */

      archiveChat: async (sessionId) => {
        const wasCurrent = panelCtx.uiSession.adapter.current.getSnapshot().key === sessionId
        await panelCtx.uiWorkspace.archiveSession(sessionId as SessionId, { stopActivity: true })
        if (wasCurrent || panelCtx.uiSession.adapter.current.getSnapshot().key === undefined) panelCtx.layout.selectPanel(panelId)
      },
      // END_METHOD_archiveChat

      /**
       * START_METHOD_openExecutor
       * Open the linked executor chat while preserving the marked panel scroll positions.
       */

      openExecutor: sessionId => show(sessionId, lifetime.signal),
      // END_METHOD_openExecutor

      /**
       * Reopen the selected task and separately refresh the confirmed change.
       */
      reopenTask: async (workspaceId, taskId) => {
        const result = await panelCtx.remote.aicraft.reopenTask(...projectAddress(workspaceId), taskId)
        if (!result.ok) throw result.error
        return refreshTask(workspaceId, result.value)
      },
      /**
       * Close the selected task and separately refresh the confirmed change.
       */
      closeTask: async (workspaceId, taskId) => {
        const result = await panelCtx.remote.aicraft.closeTask(...projectAddress(workspaceId), taskId)
        if (!result.ok) throw result.error
        return refreshTask(workspaceId, result.value)
      },
    }
    /**
     * Bind MaterialEditorApi.save to the panel's face.saveMaterial port.
     */
    editors = mountMaterialEditors({ t, locale: editorLocale(ctx.locale), load: face.loadMaterial, save: face.saveMaterial,
      /**
       * Request a default prompt draft while preserving the editor's original version.
       */
      resetPrompt: async (workspaceId, taskId, stepId, version, signal) => {
        const result = await panelCtx.remote.aicraft.defaultStepPrompt(...projectAddress(workspaceId), taskId, stepId, version, signal)
        if (!result.ok) throw result.error
        return result.value
      },
      saved: (workspaceId, path) => window.dispatchEvent(new CustomEvent('aicraft:material-saved', { detail: { workspaceId, path } })),
    })
    panelCtx.effect(() => () => editors.dispose(), 'aicraft: floating material editors')
    panelCtx.slots.inject('sidebar.right.pane.tab', () => panelCtx.slots.register({
      name: 'sidebar.right.pane.tab', key: tabId, locale: 'aicraft', inject: () => face,
    }, SidebarHost))
    panelCtx.slots.inject('main', () => panelCtx.slots.register({
      name: 'main', key: panelId, locale: 'aicraft', inject: () => face,
    }, Launcher))
    panelCtx.slots.inject('sidebar.panellist', () => panelCtx.slots.register({
      name: 'sidebar.panellist', id: panelId, order: 10, label: () => t('panel'), locale: 'aicraft',
    }, AicraftIcon))
  })
}
