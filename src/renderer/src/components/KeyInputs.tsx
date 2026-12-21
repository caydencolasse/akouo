import { useEffect, useRef, useState } from 'react'
import { HOLD_KEY_CHOICES, holdKeyLabel, hookKeyName } from '@shared/keys'
import { useT } from '../i18n'
import { shortcutLabel } from '../state'

const mac = () => window.akouo.app.platform === 'darwin'

// Records keys from two places at once and keeps whichever reports first:
// - akouo's keyboard watcher (sees every key, fn included, whatever has focus), and
// - this window (works even when the system hasn't let the watcher see keys yet).
// Only one box records at a time: starting another one stops this one.
type CaptureEv = { id: number; held?: string[]; done?: string; refused?: 'needModifier'; cancelled?: true }
function useSystemCapture(kind: 'shortcut' | 'holdKey', handlers: { onHeld?: (m: string[]) => void; onDone: (v: string) => void; onRefused?: () => void; onEnd: () => void }) {
  const id = useRef<number | null>(null)
  const h = useRef(handlers)
  h.current = handlers
  useEffect(() => {
    const off = window.akouo.dictation.onCaptured((e: CaptureEv) => {
      if (e.id !== id.current) return
      if (e.held) h.current.onHeld?.(e.held)
      else if (e.refused) h.current.onRefused?.()
      else {
        id.current = null
        if (e.done) h.current.onDone(e.done)
        h.current.onEnd()
      }
    })
    return () => {
      off()
      if (id.current !== null) void window.akouo.dictation.stopCapture(id.current)
    }
  }, [])
  return {
    // true when the keyboard watcher is recording too
    start: async () => {
      id.current = await window.akouo.dictation.captureKeys(kind)
      return id.current !== null
    },
    // stop the watcher's recording quietly (the window got the key first)
    stop: () => {
      const was = id.current
      id.current = null
      if (was !== null) void window.akouo.dictation.stopCapture(was)
    }
  }
}

// Clicking anywhere else stops recording.
function useClickAway(active: boolean, ref: React.RefObject<HTMLElement | null>, stop: () => void) {
  useEffect(() => {
    if (!active) return
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) stop()
    }
    window.addEventListener('mousedown', down, true)
    return () => window.removeEventListener('mousedown', down, true)
  }, [active])
}

// ---------- Hold-to-talk key: fn, control, option, cmd, or a key you press ----------
export function HoldKeyPicker({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const t = useT()
  const [listening, setListeningRaw] = useState(false)
  const [viaWindow, setViaWindow] = useState(false)
  const custom = value.startsWith('key:')
  const isMac = mac()
  const choices = HOLD_KEY_CHOICES.filter((k) => isMac || k !== 'fn')
  const sys = useSystemCapture('holdKey', {
    onDone: (k) => onChange(k),
    onEnd: () => setListeningRaw(false)
  })
  const setListening = async (on: boolean) => {
    if (!on) {
      sys.stop()
      if (viaWindow) void window.akouo.dictation.pauseHotkeys(false)
      setViaWindow(false)
      return setListeningRaw(false)
    }
    setListeningRaw(true)
    if (!(await sys.start())) {
      setViaWindow(true)
      void window.akouo.dictation.pauseHotkeys(true)
    }
  }

  const box = useRef<HTMLDivElement>(null)
  useClickAway(listening, box, () => void setListening(false))

  useEffect(() => {
    if (!listening) return
    const down = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return void setListening(false)
      const name = hookKeyName(e.code)
      if (!name) return
      void setListening(false)
      onChange(`key:${name}`)
    }
    window.addEventListener('keydown', down, true)
    return () => window.removeEventListener('keydown', down, true)
  }, [listening, viaWindow])

  return (
    <div className="key-picker" role="radiogroup" aria-label={t('set.pushKey')} ref={box}>
      {choices.map((k) => (
        <button
          key={k}
          role="radio"
          aria-checked={value === k}
          className={`key-choice ${value === k ? 'on' : ''}`}
          onClick={() => {
            if (listening) void setListening(false)
            onChange(k)
          }}
        >
          {holdKeyLabel(k, isMac)}
        </button>
      ))}
      <button
        role="radio"
        aria-checked={custom}
        className={`key-choice ${custom && !listening ? 'on' : ''} ${listening ? 'listening' : ''}`}
        onClick={() => setListening(!listening)}
      >
        {listening ? t('set.pressAnyKey') : custom ? holdKeyLabel(value, isMac) : t('set.clickKey')}
      </button>
    </div>
  )
}

// ---------- A shortcut such as ⌘⇧Space ----------
function accelFrom(e: KeyboardEvent, isMac: boolean): { accel: string | null; mods: string[] } {
  const mods: string[] = []
  if (isMac) {
    if (e.metaKey) mods.push('Command')
    if (e.ctrlKey) mods.push('Control')
  } else if (e.ctrlKey || e.metaKey) mods.push('Control')
  if (e.altKey) mods.push('Alt')
  if (e.shiftKey) mods.push('Shift')
  const key = normalizeKey(e.code, e.key)
  return { accel: key ? [...mods, key].join('+') : null, mods }
}

function normalizeKey(code: string, key: string): string | null {
  if (/^(Meta|Control|Alt|Shift|OS|Fn)/.test(code) || key === 'Dead') return null
  if (code === 'Space') return 'Space'
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (/^F\d+$/.test(code)) return code
  const map: Record<string, string> = {
    Period: '.', Comma: ',', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`',
    Minus: '-', Equal: '=', Backslash: '\\', Enter: 'Return', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown'
  }
  return map[code] ?? (key.length === 1 ? key.toUpperCase() : null)
}

export function ShortcutInput({ value, onChange }: { value: string; onChange: (accel: string) => Promise<boolean> }) {
  const t = useT()
  const [listening, setListeningRaw] = useState(false)
  const [viaWindow, setViaWindow] = useState(false)
  const [held, setHeld] = useState('')
  const [hint, setHint] = useState('')
  const isMac = mac()
  const platform = window.akouo.app.platform
  const refusedHint = () => setHint(t(isMac ? 'set.needModifier' : 'set.needModifierPc'))

  const save = async (accel: string) => {
    const ok = await onChange(accel)
    setHint(ok ? '' : t('set.shortcutFailed'))
  }
  const sys = useSystemCapture('shortcut', {
    onHeld: (mods) => setHeld(shortcutLabel(mods.join('+'), platform)),
    onRefused: refusedHint,
    onDone: (accel) => void save(accel),
    onEnd: () => {
      setListeningRaw(false)
      setHeld('')
    }
  })
  const setListening = async (on: boolean) => {
    setHeld('')
    if (!on) {
      sys.stop()
      if (viaWindow) void window.akouo.dictation.pauseHotkeys(false)
      setViaWindow(false)
      return setListeningRaw(false)
    }
    setHint('')
    setListeningRaw(true)
    if (!(await sys.start())) {
      setViaWindow(true)
      void window.akouo.dictation.pauseHotkeys(true)
    }
  }

  const box = useRef<HTMLDivElement>(null)
  useClickAway(listening, box, () => void setListening(false))

  // The window records too (see useSystemCapture).
  useEffect(() => {
    if (!listening) return
    const down = async (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) return void setListening(false)
      const { accel, mods } = accelFrom(e, isMac)
      if (!accel) return setHeld(shortcutLabel(mods.join('+'), platform))
      const key = accel.split('+').pop()!
      if (!/^F\d+$/.test(key) && (!mods.length || (mods.length === 1 && mods[0] === 'Shift'))) return refusedHint()
      await setListening(false)
      await save(accel)
    }
    window.addEventListener('keydown', down, true)
    return () => window.removeEventListener('keydown', down, true)
  }, [listening, viaWindow])

  return (
    <div className="shortcut-field" ref={box}>
      <button className={`shortcut ${listening ? 'listening' : ''}`} onClick={() => setListening(!listening)} aria-label={t('set.changeShortcut')}>
        {listening ? held || t('set.recordShortcut') : shortcutLabel(value, platform)}
      </button>
      {listening ? <span className="field-hint">{hint || t('set.escToCancel')}</span> : hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}
