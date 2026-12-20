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
  return accel
    .replace('CommandOrControl', platform === 'darwin' ? '⌘' : 'Ctrl')
    .replace('Command', '⌘')
    .replace('Control', 'Ctrl')
    .replace('Option', '⌥')
    .replace('Alt', platform === 'darwin' ? '⌥' : 'Alt')
    .replace('Shift', platform === 'darwin' ? '⇧' : 'Shift')
    .split('+')
    .join(platform === 'darwin' ? '' : '+')
}

export function keyLabel(key: string, platform: string): string {
  const mac = platform === 'darwin'
  const map: Record<string, string> = {
    RightAlt: mac ? 'Right ⌥ Option' : 'Right Alt',
    LeftAlt: mac ? 'Left ⌥ Option' : 'Left Alt',
    RightCtrl: 'Right Ctrl',
    RightShift: 'Right Shift',
    RightMeta: mac ? 'Right ⌘ Command' : 'Right Windows key',
    CapsLock: 'Caps Lock'
  }
  return map[key] ?? key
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
