/**
 * FILE: plugin/src/dsh-integration/appearance-controller.tsx
 * DESCRIPTION: Bind theme operations, document styles and the original appearance row to DSH
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type { StoredEntry } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ComponentType } from 'react'
import { AppearanceStatus } from '../client/appearance-settings.tsx'
import { editorLocale } from './client-locale.tsx'
import type { ThemeHost, ThemeView } from '../themes/controller.ts'

/** Connect the client theme operations to the host and document.*/
export function themeHost(ctx: Context, settings: ThemeView): ThemeHost {
  const pickerStyle = document.createElement('style')
  pickerStyle.dataset.aicraftSelectTheme = 'true'
  /** Let the native picker consume Escape before the surrounding DSH modal sees it.*/
  const preservePickerEscape = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.key !== 'Escape'
      || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
      || !CSS.supports('appearance', 'base-select') || !CSS.supports('selector(select:open)')) return
    if (document.querySelector('select:open')) event.stopPropagation()
  }
  return {
    active: () => ctx.theme.getTheme().active.id,
    register: ({ id, colorScheme, tokens }) => ctx.theme.register({ id, colorScheme, tokens }),
    apply: id => ctx.theme.setTheme(id),
    observe(listener) {
      document.head.appendChild(pickerStyle)
      const off = ctx.on('theme/change', listener)
      return () => { off(); pickerStyle.remove() }
    },
    style(css, picker) {
      if (pickerStyle.textContent !== css) pickerStyle.textContent = css
      if (picker) document.addEventListener('keydown', preservePickerEscape, true)
      else document.removeEventListener('keydown', preservePickerEscape, true)
    },
    bridge: (available, choose) => bindRow(ctx, settings, available, choose),
  }
}

/** Shadow the native row while keeping its original component, store and action.*/
function bindRow(ctx: Context, settings: ThemeView, available: (value: boolean) => void,
  choose: (action: () => void) => void): () => void {
  const locale = editorLocale(ctx.locale)
  let alive = true
  let shadow: (() => void) | undefined, original: StoredEntry | undefined
  let installing = false
  /** Track the native appearance row, replace or release its shadow, and report availability.
   */
  const syncBridge = () => {
    if (!alive || installing) return
    const native = ctx.slots.entries('settings.general.item').find(entry => entry.options.id === 'appearance'
      && entry.registrant !== 'aicraft-onec-bridge')
    if (native === original) return
    installing = true
    try {
      shadow?.(); shadow = undefined; original = native
      available(false)
      if (!native || typeof native.component !== 'function' || typeof native.inject !== 'function' || !native.store || !native.locale) return
      const Native = native.component as ComponentType<Record<string, unknown>>
      const inject = native.inject
      // SlotCore erases a stored entry's proved store/owner types; reuse that exact registration at this boundary.
      const register = ctx.slots.register.bind(ctx.slots) as unknown as (options: Record<string, unknown>,
        component: ComponentType<Record<string, unknown>>) => () => void
      shadow = register({ name: 'settings.general.item', ...native.options, priority: (native.options.priority ?? 0) - 1,
        store: native.store, locale: native.locale, registrant: 'aicraft-onec-bridge',
        inject: (...args: never[]) => {
          const face = inject(...args)
          if (typeof face.setTheme !== 'function') {
            available(false)
            return { ...face, setTheme: () => {} }
          }
          available(true)
          const action = face.setTheme as (id: string) => void
          return { ...face, setTheme: (id: string) => choose(() => {
            if (alive && original === native) action(id)
          }) }
        },
      }, props => <><Native {...props} /><AppearanceStatus settings={settings} locale={locale} showPending={true} /></>)
      available(true)
    } finally { installing = false }
  }
  const offSlots = ctx.slots.subscribe('settings.general.item', syncBridge)
  syncBridge()
  return () => { alive = false; offSlots(); shadow?.() }
}
