import { globalShortcut } from 'electron'
import type { Settings } from '@shared/types'
import { uiohook } from './native'

export interface HotkeyHandlers {
  onToggle: () => void
  onPushStart: () => void
  onPushEnd: () => void
}

// Key names shown in Settings -> uiohook key code names.
const KEY_MAP: Record<string, string> = {
  RightAlt: 'AltRight',
  RightCtrl: 'CtrlRight',
  RightShift: 'ShiftRight',
  RightMeta: 'MetaRight',
  LeftAlt: 'Alt',
  CapsLock: 'CapsLock',
  F8: 'F8', F9: 'F9', F10: 'F10',
  F13: 'F13', F14: 'F14', F15: 'F15', F16: 'F16', F17: 'F17', F18: 'F18', F19: 'F19'
}

let hookStarted = false
let pushKeyCode: number | null = null
let pushDown = false
let handlers: HotkeyHandlers | null = null
let registeredToggle: string | null = null

export function pushToTalkAvailable(): boolean {
  return !!uiohook()
}

export function applyHotkeys(settings: Settings, h: HotkeyHandlers): { toggleOk: boolean; pushOk: boolean } {
  handlers = h

  // Toggle hotkey (press once to start, again to stop).
  if (registeredToggle) globalShortcut.unregister(registeredToggle)
  registeredToggle = null
  let toggleOk = true
  if (settings.recordingMode !== 'push-to-talk' && settings.toggleHotkey) {
    try {
      toggleOk = globalShortcut.register(settings.toggleHotkey, () => handlers?.onToggle())
      if (toggleOk) registeredToggle = settings.toggleHotkey
    } catch {
      toggleOk = false
    }
  }

  // Hold-to-talk key (hold to record, release to transcribe).
  let pushOk = false
  const hook = uiohook()
  if (hook && settings.recordingMode !== 'toggle') {
    const name = KEY_MAP[settings.pushToTalkKey]
    const code = name ? (hook.UiohookKey as Record<string, number>)[name] : undefined
    pushKeyCode = code ?? null
    if (pushKeyCode !== null) {
      if (!hookStarted) {
        hook.uIOhook.on('keydown', (e) => {
          if (e.keycode === pushKeyCode && !pushDown) {
            pushDown = true
            handlers?.onPushStart()
          }
        })
        hook.uIOhook.on('keyup', (e) => {
          if (e.keycode === pushKeyCode && pushDown) {
            pushDown = false
            handlers?.onPushEnd()
          }
        })
        try {
          hook.uIOhook.start()
          hookStarted = true
        } catch (e) {
          console.warn('[hotkeys] could not start keyboard hook:', e)
        }
      }
      pushOk = hookStarted
    }
  } else {
    pushKeyCode = null
  }
  return { toggleOk, pushOk }
}

// Escape cancels a recording; registered only while recording so it never blocks Escape elsewhere.
export function setCancelKey(active: boolean, onCancel: () => void): void {
  if (active) {
    if (!globalShortcut.isRegistered('Escape')) globalShortcut.register('Escape', onCancel)
  } else if (globalShortcut.isRegistered('Escape')) {
    globalShortcut.unregister('Escape')
  }
}

export function shutdownHotkeys(): void {
  globalShortcut.unregisterAll()
  const hook = uiohook()
  if (hook && hookStarted) {
    try {
      hook.uIOhook.stop()
    } catch {
      /* ignore */
    }
  }
}
