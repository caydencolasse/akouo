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
  onHoldTap: () => void // the hold key was pressed and let go on its own, with no other key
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
const MODIFIER_DELAY_MS = 300

let otherDuringHold = false

function holdDown() {
  if (pushDown) return
  pushDown = true
  pushStarted = false
  otherDuringHold = false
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
  if (!otherDuringHold) handlers?.onHoldTap()
  pushStarted = false
}

function otherKey() {
  if (!pushDown) return
  otherDuringHold = true
  if (!pushIsModifier) return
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
      if (capture) {
        if (word === 'down' && capture.kind === 'holdKey') finishCapture({ key: 'fn' })
        continue
      }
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
  if (!keyboardAllowed()) return false
  ensureHook() // also used to record new shortcuts and to notice other keys
  if (settings.recordingMode === 'toggle') {
    pushCodes = new Set()
    stopFn()
    return false
  }
  if (key === 'fn') {
    pushCodes = new Set()
    usingFn = true
    // macOS also needs the fn helper for the hold-to-talk fn key.
    // (Other keys pressed while fn is held come from the helper too.)
    return startFn()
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
  return hookStarted
}

function ensureHook(): boolean {
  const hook = uiohook()
  if (!hook || hookStarted || !keyboardAllowed()) return hookStarted
  const names = new Map<number, string>()
  for (const [name, code] of Object.entries(hook.UiohookKey as Record<string, number>)) if (!names.has(code)) names.set(code, name)
  keyName = (code) => names.get(code) ?? null
  hook.uIOhook.on('keydown', (e) => {
    if (capture) return onCaptureKey(e)
    if (pushCodes.has(e.keycode)) holdDown()
    else otherKey()
  })
  hook.uIOhook.on('keyup', (e) => {
    if (capture) return onCaptureKeyUp(e)
    if (pushCodes.has(e.keycode)) holdUp()
  })
  try {
    hook.uIOhook.start()
    hookStarted = true
  } catch (e) {
    console.warn('[hotkeys] could not start keyboard hook:', e)
  }
  return hookStarted
}

// ---------- Recording a new shortcut or hold key ----------
// Done with the keyboard hook rather than the window, so it sees exactly the keys pressed, whatever
// has focus and whatever the system menus do with them. Only one recording runs at a time.
export type CaptureKind = 'shortcut' | 'holdKey'
export type CaptureEvent =
  | { id: number; held: string[] } // modifiers held so far
  | { id: number; done: string } // the finished shortcut or hold key
  | { id: number; refused: 'needModifier' }
  | { id: number; cancelled: true }

let keyName: (code: number) => string | null = () => null
let capture: { id: number; kind: CaptureKind; send: (e: CaptureEvent) => void; mods: Set<string> } | null = null
let captureSeq = 0

const MOD_NAMES: Record<string, string> = {
  Meta: 'Command', MetaRight: 'Command', Ctrl: 'Control', CtrlRight: 'Control',
  Alt: 'Alt', AltRight: 'Alt', Shift: 'Shift', ShiftRight: 'Shift'
}
const MOD_ORDER = ['Command', 'Control', 'Alt', 'Shift']

// Keyboard hook names -> Electron accelerator key names.
export function acceleratorKey(name: string): string | null {
  if (/^[A-Z0-9]$/.test(name) || /^F([1-9]|1\d|2[0-4])$/.test(name)) return name
  const map: Record<string, string> = {
    Space: 'Space', Tab: 'Tab', Enter: 'Return', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
    Semicolon: ';', Equal: '=', Comma: ',', Minus: '-', Period: '.', Slash: '/', Backquote: '`',
    BracketLeft: '[', Backslash: '\\', BracketRight: ']', Quote: "'",
    NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec'
  }
  if (map[name]) return map[name]
  const num = name.match(/^Numpad(\d)$/)
  return num ? `num${num[1]}` : null
}

export function buildAccelerator(mods: Iterable<string>, key: string, mac = process.platform === 'darwin'): string {
  const set = new Set(mods)
  const ordered = MOD_ORDER.filter((m) => set.has(m)).map((m) => (!mac && m === 'Command' ? 'Super' : m))
  return [...ordered, key].join('+')
}

function heldMods(): string[] {
  return MOD_ORDER.filter((m) => capture?.mods.has(m))
}

function onCaptureKey(e: { keycode: number }) {
  if (!capture) return
  const name = keyName(e.keycode)
  if (!name) return
  if (capture.kind === 'holdKey') {
    if (name === 'Escape') return finishCapture({ cancelled: true })
    return finishCapture({ done: `key:${name}` })
  }
  const mod = MOD_NAMES[name]
  if (mod) {
    capture.mods.add(mod)
    capture.send({ id: capture.id, held: heldMods() })
    return
  }
  const mods = heldMods()
  if (name === 'Escape' && !mods.length) return finishCapture({ cancelled: true })
  const key = acceleratorKey(name)
  if (!key) return
  const fKey = /^F\d+$/.test(key)
  if (!fKey && (!mods.length || (mods.length === 1 && mods[0] === 'Shift'))) {
    capture.send({ id: capture.id, refused: 'needModifier' })
    return
  }
  finishCapture({ done: buildAccelerator(mods, key) })
}

function onCaptureKeyUp(e: { keycode: number }) {
  if (!capture || capture.kind !== 'shortcut') return
  const mod = MOD_NAMES[keyName(e.keycode) ?? '']
  if (mod) {
    // Left and right count as one, so only drop it if neither side is still down: simplest is to drop it.
    capture.mods.delete(mod)
    capture.send({ id: capture.id, held: heldMods() })
  }
}

function finishCapture(result: { done: string } | { cancelled: true } | { key: string }) {
  if (!capture) return
  const c = capture
  capture = null
  if ('key' in result) c.send({ id: c.id, done: result.key })
  else c.send({ id: c.id, ...result } as CaptureEvent)
  // Put the shortcuts back.
  if (lastSettings && handlers) applyHotkeys(lastSettings, handlers)
}

// Returns the recording's id, or null when the keyboard hook isn't available (the window records instead).
export function startCapture(kind: CaptureKind, send: (e: CaptureEvent) => void): number | null {
  if (!ensureHook()) return null
  if (capture) finishCapture({ cancelled: true })
  holdUp()
  globalShortcut.unregisterAll() // so the current shortcuts can be pressed and recorded
  registeredToggle = null
  registeredSilent = null
  capture = { id: ++captureSeq, kind, send, mods: new Set() }
  if (kind === 'holdKey' && process.platform === 'darwin') startFn() // so fn can be picked
  return capture.id
}

export function stopCapture(id: number): void {
  if (capture?.id === id) finishCapture({ cancelled: true })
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
