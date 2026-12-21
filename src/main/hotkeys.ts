import { globalShortcut, systemPreferences } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings } from '@shared/types'
import { MODIFIER_KEYS, isModifierChoice } from '@shared/keys'
import { uiohook } from './native'
import { resourcesBin } from './paths'
import { binDir } from './store'

export interface HotkeyHandlers {
  onToggle: () => void
  onPushStart: () => void
  onPushEnd: () => void
  onPushCancel: () => void // the hold key turned out to be part of a shortcut
  onSilent: () => void
}

let hookStarted = false
let pushCodes = new Set<number>()
let pushIsModifier = false
let pushDown = false
let pushStarted = false
let pushTimer: NodeJS.Timeout | null = null
let registeredSilent: string | null = null
let fnHelper: ChildProcess | null = null
let usingFn = false
let lastPushStart = 0

// A modifier is also used for shortcuts (⌘C, ⌥←…), so dictation starts only once it has been
// held alone for a moment, and pressing another key while it is held cancels instead.
const MODIFIER_DELAY_MS = 180

function holdDown() {
  if (pushDown) return
  pushDown = true
  pushStarted = false
  const begin = () => {
    pushTimer = null
    pushStarted = true
    lastPushStart = Date.now()
    console.log('[hotkeys] hold key down')
    handlers?.onPushStart()
  }
  if (pushIsModifier) pushTimer = setTimeout(begin, MODIFIER_DELAY_MS)
  else begin()
}

function holdUp() {
  if (!pushDown) return
  pushDown = false
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  }
  if (pushStarted) handlers?.onPushEnd()
  pushStarted = false
}

function otherKey() {
  if (!pushDown || !pushIsModifier) return
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  } else if (pushStarted && Date.now() - lastPushStart < 1500) {
    // A shortcut pressed right after the modifier: don't keep a half-second of recording.
    handlers?.onPushCancel()
  }
  pushStarted = false
}

// fn (🌐) on a Mac comes from a small helper, since the keyboard hook can't see it.
function startFn(): boolean {
  if (process.platform !== 'darwin') return false
  if (fnHelper) return true
  const bin = [join(resourcesBin(), 'akouo-keys'), join(binDir(), 'akouo-keys')].find((p) => existsSync(p))
  if (!bin) {
    console.warn('[hotkeys] fn helper (akouo-keys) not found; run npm run app:mac')
    return false
  }
  const child = spawn(bin, [], { stdio: ['pipe', 'pipe', 'ignore'] })
  fnHelper = child
  let buf = ''
  child.stdout?.on('data', (d: Buffer) => {
    buf += d.toString()
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const word = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (!usingFn) continue
      if (word === 'down') holdDown()
      else if (word === 'up') holdUp()
      else if (word === 'other') otherKey()
    }
  })
  child.on('exit', () => {
    if (fnHelper === child) fnHelper = null
  })
  return true
}

function stopFn() {
  usingFn = false
  fnHelper?.kill()
  fnHelper = null
}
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

let silentOk = true
export const silentShortcutOk = () => silentOk

export function onHotkeyStatus(cb: (s: HotkeyStatus) => void): void {
  onStatusChange = cb
}

// On a Mac, watching the keyboard needs Accessibility permission. Starting the hook without it
// silently hears nothing, so akouo waits for the permission and starts the hook once it is given.
function keyboardAllowed(): boolean {
  if (process.platform !== 'darwin') return true
  return systemPreferences.isTrustedAccessibilityClient(false)
}

function registerSilent(settings: Settings): boolean {
  if (registeredSilent) globalShortcut.unregister(registeredSilent)
  registeredSilent = null
  if (!settings.silent.enabled || !settings.silent.hotkey || settings.silent.hotkey === settings.toggleHotkey) return true
  try {
    const ok = globalShortcut.register(settings.silent.hotkey, () => {
      console.log('[hotkeys] silent shortcut pressed')
      handlers?.onSilent()
    })
    if (ok) registeredSilent = settings.silent.hotkey
    else console.warn('[hotkeys] could not register silent shortcut', settings.silent.hotkey)
    return ok
  } catch {
    return false
  }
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
  holdUp()
  const key = settings.pushToTalkKey
  pushIsModifier = isModifierChoice(key)
  if (settings.recordingMode === 'toggle') {
    pushCodes = new Set()
    stopFn()
    return false
  }
  if (!keyboardAllowed()) return false

  if (key === 'fn') {
    pushCodes = new Set()
    usingFn = true
    const ok = startFn()
    // The keyboard hook still runs so other keys pressed with fn are noticed for shortcuts.
    return ok
  }
  stopFn()
  const hook = uiohook()
  if (!hook) return false
  const names = key in MODIFIER_KEYS ? MODIFIER_KEYS[key as keyof typeof MODIFIER_KEYS] : key.startsWith('key:') ? [key.slice(4)] : []
  const table = hook.UiohookKey as Record<string, number>
  pushCodes = new Set(names.map((n) => table[n]).filter((c): c is number => typeof c === 'number'))
  if (!pushCodes.size) {
    console.warn('[hotkeys] unknown hold key', key)
    return false
  }
  if (!hookStarted) {
    hook.uIOhook.on('keydown', (e) => {
      if (pushCodes.has(e.keycode)) holdDown()
      else otherKey()
    })
    hook.uIOhook.on('keyup', (e) => {
      if (pushCodes.has(e.keycode)) holdUp()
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
  silentOk = registerSilent(settings)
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
  stopFn()
  const hook = uiohook()
  if (hook && hookStarted) {
    try {
      hook.uIOhook.stop()
    } catch {
      /* ignore */
    }
  }
}
