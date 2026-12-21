import { holdKeyLabel } from '@shared/keys'
import { createContext, useContext } from 'react'
import type { Settings } from '@shared/types'

export interface AppCtx {
  settings: Settings
  update: (patch: Partial<Settings>) => Promise<{ toggleOk: boolean; pushOk: boolean } | void>
  go: (page: Page) => void
}

export type Page = 'home' | 'history' | 'dictionary' | 'models' | 'connections' | 'settings'

export const AppContext = createContext<AppCtx>(null as never)
export const useApp = () => useContext(AppContext)

export function shortcutLabel(accel: string, platform: string): string {
  const mac = platform === 'darwin'
  const names: Record<string, string> = mac
    ? { CommandOrControl: '⌘', CmdOrCtrl: '⌘', Command: '⌘', Cmd: '⌘', Control: '⌃', Ctrl: '⌃', Alt: '⌥', Option: '⌥', Shift: '⇧', Space: 'Space' }
    : { CommandOrControl: 'Ctrl', CmdOrCtrl: 'Ctrl', Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Super: 'Win' }
  const parts = accel.split('+').filter(Boolean).map((p) => names[p] ?? p)
  return parts.join(mac ? '' : '+')
}

export function keyLabel(key: string, platform: string): string {
  return holdKeyLabel(key, platform === 'darwin')
}

export function timeAgo(ts: number, locale: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const s = Math.round((ts - Date.now()) / 1000)
  const abs = Math.abs(s)
  if (abs < 60) return rtf.format(s, 'second')
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  if (abs < 86400 * 7) return rtf.format(Math.round(s / 86400), 'day')
  return new Date(ts).toLocaleDateString(locale)
}
