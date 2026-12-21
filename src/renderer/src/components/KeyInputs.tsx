import { useEffect, useRef, useState } from 'react'
import { HOLD_KEY_CHOICES, holdKeyLabel, hookKeyName } from '@shared/keys'
import { useT } from '../i18n'
import { shortcutLabel } from '../state'

const mac = () => window.akouo.app.platform === 'darwin'

// While choosing keys, akouo's own shortcuts are switched off so they can't swallow the keypress.
function useListening(): [boolean, (on: boolean) => void] {
  const [listening, setListening] = useState(false)
  const set = (on: boolean) => {
    setListening(on)
    void window.akouo.dictation.pauseHotkeys(on)
  }
  useEffect(() => () => void window.akouo.dictation.pauseHotkeys(false), [])
  return [listening, set]
}

// ---------- Hold-to-talk key: fn, control, option, cmd, or a key you press ----------
export function HoldKeyPicker({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const t = useT()
  const [listening, setListening] = useListening()
  const custom = value.startsWith('key:')
  const isMac = mac()
  const choices = HOLD_KEY_CHOICES.filter((k) => isMac || k !== 'fn')

  useEffect(() => {
    if (!listening) return
    const down = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return setListening(false)
      const name = hookKeyName(e.code)
      if (!name) return
      setListening(false)
      onChange(`key:${name}`)
    }
    window.addEventListener('keydown', down, true)
    return () => window.removeEventListener('keydown', down, true)
  }, [listening])

  return (
    <div className="key-picker" role="radiogroup" aria-label={t('set.pushKey')}>
      {choices.map((k) => (
        <button key={k} role="radio" aria-checked={value === k} className={`key-choice ${value === k ? 'on' : ''}`} onClick={() => onChange(k)}>
          {holdKeyLabel(k, isMac)}
        </button>
      ))}
      <button
        role="radio"
        aria-checked={custom}
        className={`key-choice ${custom || listening ? 'on' : ''} ${listening ? 'listening' : ''}`}
        onClick={() => setListening(!listening)}
        onBlur={() => listening && setListening(false)}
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
  const [listening, setListening] = useListening()
  const [held, setHeld] = useState('')
  const [hint, setHint] = useState('')
  const isMac = mac()
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!listening) return
    setHeld('')
    setHint('')
    const down = async (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        setHint('')
        return setListening(false)
      }
      const { accel, mods } = accelFrom(e, isMac)
      if (!accel) {
        // Only modifiers so far: show them while they are held.
        setHeld(shortcutLabel(mods.join('+'), window.akouo.app.platform))
        return
      }
      const key = accel.split('+').pop()!
      if (!mods.length && !/^F\d+$/.test(key)) {
        setHint(t(isMac ? 'set.needModifier' : 'set.needModifierPc'))
        return
      }
      if (mods.length === 1 && mods[0] === 'Shift' && !/^F\d+$/.test(key)) {
        setHint(t(isMac ? 'set.needModifier' : 'set.needModifierPc'))
        return
      }
      setListening(false)
      const ok = await onChange(accel)
      setHint(ok ? '' : t('set.shortcutFailed'))
    }
    const up = (e: KeyboardEvent) => setHeld(shortcutLabel(accelFrom(e, isMac).mods.join('+'), window.akouo.app.platform))
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
    }
  }, [listening])

  return (
    <div className="shortcut-field">
      <button
        ref={btn}
        className={`shortcut ${listening ? 'listening' : ''}`}
        onClick={() => setListening(!listening)}
        onBlur={() => {
          if (listening) {
            setListening(false)
            setHint('')
          }
        }}
        aria-label={t('set.changeShortcut')}
      >
        {listening ? held || t('set.recordShortcut') : shortcutLabel(value, window.akouo.app.platform)}
      </button>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}
