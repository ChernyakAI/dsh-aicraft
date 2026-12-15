/**
 * FILE: plugin/src/themes/controller.ts
 * DESCRIPTION: Coordinate confirmed profile choices and the lifetime of client themes
 */
import type { AppearanceSnapshot } from '../dsh-integration/profile-snapshot.ts'
import { oneCDark } from './onec-dark.ts'
import { oneCControlStyles } from './control-theme.ts'
import { oneCSelectStyles } from './select-theme.ts'

const styles = { select: oneCSelectStyles, controls: oneCControlStyles }
type Release = () => void

/** Describe one registration without running any platform actions.*/
export interface Palette {
  id: string
  colorScheme: 'dark' | 'light'
  tokens: Record<string, string>
  styles: readonly (keyof typeof styles)[]
}

interface Profile {
  getSnapshot(): AppearanceSnapshot
  subscribe(listener: () => void): Release
  setOneCDark(value: boolean): Promise<boolean>
}

/** Expose only accepted facts, row availability and explicit changes to both views.*/
export interface ThemeView extends Profile {
  getSnapshot(): AppearanceSnapshot & { bridgeAvailable: boolean }
}

/** Client effects owned by one binding to the native service.*/
export interface ThemeHost {
  register(palette: Palette): Release
  active(): string
  apply(id: string): void
  observe(listener: () => void): Release
  style(css: string, picker: boolean): void
  bridge(available: (value: boolean) => void, choose: (action: () => void) => void): Release
}

/** Keep the current target across unrelated profile changes and service replacements.
 */
export function createThemes(profile: Profile) {
  let accepted = profile.getSnapshot()
  let snapshot: ReturnType<ThemeView['getSnapshot']> = Object.freeze({ ...accepted, bridgeAvailable: false })
  let target: Palette | undefined
  let release: Release | undefined
  let reconcile: Release | undefined
  let disposed = false
  const listeners = new Set<() => void>()
  const publish = (bridgeAvailable: boolean) => {
    snapshot = Object.freeze({ ...accepted, bridgeAvailable })
    for (const listener of listeners) listener()
  }
  const view: ThemeView = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setOneCDark: value => disposed ? Promise.resolve(false) : profile.setOneCDark(value),
  }

  /** Select a concrete palette only for a confirmed enabled profile.*/
  function select(palette: Palette) {
    if (disposed || !accepted.oneCDark || accepted.status !== 'ready') return
    target = palette
    reconcile?.()
  }
  /** An unavailable read retains both the last palette and its native return mode.*/
  function update() {
    const next = profile.getSnapshot()
    if (next === accepted) return
    accepted = next
    if (accepted.status === 'ready') {
      if (!accepted.oneCDark) target = undefined
      else if (!target) select(oneCDark)
    }
    publish(snapshot.bridgeAvailable)
    reconcile?.()
  }
  const unsubscribe = profile.subscribe(update)
  if (accepted.oneCDark) select(oneCDark)

  /** Bind registrations, native choice and styles only while the host is available.
   */
  function attach(host: ThemeHost): Release {
    if (disposed || release) throw new Error('Invalid theme binding lifetime')
    let alive = true, queued = false
    const registrations = new Map<string, Release>()
    const register = (palette: Palette) => {
      if (!registrations.has(palette.id)) registrations.set(palette.id, host.register(palette))
    }
    register(oneCDark)
    /** Recheck the latest target after synchronous native events, before painting.*/
    const schedule = () => {
      if (!alive || queued) return
      queued = true
      queueMicrotask(() => {
        if (!alive) return
        const native = accepted.nativePreference
        if (native && target) {
          register(target)
          if (host.active() !== target.id) host.apply(target.id)
        } else if (native && registrations.has(host.active())) host.apply(native)
        const active = target && host.active() === target.id ? target : undefined
        host.style(active ? active.styles.map(key => styles[key]).join('') : '', !!active?.styles.includes('select'))
        queued = false
      })
    }
    reconcile = schedule
    const off = host.observe(schedule)
    const unbind = host.bridge((value) => {
      if (alive && value !== snapshot.bridgeAvailable) publish(value)
    }, (action) => {
      if (!alive || accepted.status !== 'ready' || accepted.writeOutcome === 'pending'
        || accepted.writeOutcome === 'unknown' && !accepted.reconciled) return
      if (!accepted.oneCDark) return action()
      const generation = accepted.generation
      void view.setOneCDark(false).then((confirmed) => {
        if (alive && confirmed && accepted.generation === generation && accepted.status === 'ready'
          && accepted.oneCDark === false) action()
      })
    })
    schedule()
    /** Stop queued work and restore only a theme owned by this binding.*/
    release = () => {
      if (!alive) return
      alive = false
      reconcile = release = undefined
      off()
      host.style('', false)
      if (accepted.nativePreference && registrations.has(host.active())) host.apply(accepted.nativePreference)
      for (const unregister of registrations.values()) unregister()
      unbind()
      if (snapshot.bridgeAvailable) publish(false)
    }
    return release
  }
  /** End observation independently of service disposal order.*/
  function dispose() {
    disposed = true
    unsubscribe()
    release?.()
    listeners.clear()
  }
  return { view, attach, select, dispose }
}
