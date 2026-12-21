import { globalShortcut, systemPreferences } from 'electron'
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

export interface HotkeyStatus {
  toggleOk: boolean // the start/stop shortcut is registered
  pushOk: boolean // the hold-to-talk key is being listened to
  needsAccessibility: boolean // macOS hasn't allowed akouo to watch the keyboard yet
}

let status: HotkeyStatus = { toggleOk: false, pushOk: false, needsAccessibility: false }
let lastSettings: Settings | null = null
let retryTimer: NodeJS.Timeout | null = null
let onStatusChange: ((s: HotkeyStatus) => void) | null = null

export function hotkeyStatus(): HotkeyStatus {
  return status
}

export function onHotkeyStatus(cb: (s: HotkeyStatus) => void): void {
  onStatusChange = cb
}

// On a Mac, watching the keyboard needs Accessibility permission. Starting the hook without it
// silently hears nothing, so akouo waits for the permission and starts the hook once it is given.
function keyboardAllowed(): boolean {
  if (process.platform !== 'darwin') return true
  return systemPreferences.isTrustedAccessibilityClient(false)
}

function registerToggle(settings: Settings): boolean {
  if (registeredToggle) globalShortcut.unregister(registeredToggle)
  registeredToggle = null
  if (settings.recordingMode === 'push-to-talk' || !settings.toggleHotkey) return true
  try {
    const ok = globalShortcut.register(settings.toggleHotkey, () => {
      console.log('[hotkeys] shortcut pressed')
      handlers?.onToggle()
    })
    if (!ok) console.warn('[hotkeys] could not register', settings.toggleHotkey, '(another app may be using it)')
    if (ok) registeredToggle = settings.toggleHotkey
    return ok
  } catch {
    return false
  }
}

function startPushToTalk(settings: Settings): boolean {
  const hook = uiohook()
  if (!hook || settings.recordingMode === 'toggle') {
    pushKeyCode = null
    return false
  }
  const name = KEY_MAP[settings.pushToTalkKey]
  const code = name ? (hook.UiohookKey as Record<string, number>)[name] : undefined
  pushKeyCode = code ?? null
  if (pushKeyCode === null || !keyboardAllowed()) return false
  if (!hookStarted) {
    hook.uIOhook.on('keydown', (e) => {
      if (e.keycode === pushKeyCode && !pushDown) {
        pushDown = true
        console.log('[hotkeys] hold key down')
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
  return hookStarted
}

function setStatus(next: HotkeyStatus) {
  const changed = JSON.stringify(next) !== JSON.stringify(status)
  if (changed) console.log('[hotkeys]', JSON.stringify(next), 'shortcut:', lastSettings?.toggleHotkey, 'hold key:', lastSettings?.pushToTalkKey)
  status = next
  if (changed) onStatusChange?.(status)
}

// Keeps trying in the background: a shortcut held by another app is taken over once that app
// lets go, and hold-to-talk switches on as soon as Accessibility is allowed.
function scheduleRetry() {
  if (retryTimer) return
  retryTimer = setInterval(() => {
    if (!lastSettings) return
    const wantToggle = lastSettings.recordingMode !== 'push-to-talk'
    const wantPush = lastSettings.recordingMode !== 'toggle' && !!uiohook()
    const toggleOk = status.toggleOk || !wantToggle ? status.toggleOk : registerToggle(lastSettings)
    const pushOk = status.pushOk || !wantPush ? status.pushOk : startPushToTalk(lastSettings)
    setStatus({ toggleOk, pushOk, needsAccessibility: wantPush && !keyboardAllowed() })
    if ((toggleOk || !wantToggle) && (pushOk || !wantPush)) {
      clearInterval(retryTimer!)
      retryTimer = null
    }
  }, 3000)
}

export function applyHotkeys(settings: Settings, h: HotkeyHandlers): HotkeyStatus {
  handlers = h
  lastSettings = settings
  const toggleOk = registerToggle(settings)
  const pushOk = startPushToTalk(settings)
  const wantPush = settings.recordingMode !== 'toggle' && !!uiohook()
  setStatus({ toggleOk, pushOk, needsAccessibility: wantPush && !keyboardAllowed() })
  if (!toggleOk || (wantPush && !pushOk)) scheduleRetry()
  return status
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
