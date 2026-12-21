// The hold-to-talk key. Four ready choices plus any single key you press ("key:<name>").
// Names after "key:" are the keyboard hook's key names (uiohook), e.g. key:F13, key:ShiftRight.

export const HOLD_KEY_CHOICES = ['fn', 'control', 'option', 'cmd'] as const
export type HoldKeyChoice = (typeof HOLD_KEY_CHOICES)[number]

// Either side of a modifier counts.
export const MODIFIER_KEYS: Record<Exclude<HoldKeyChoice, 'fn'>, string[]> = {
  control: ['Ctrl', 'CtrlRight'],
  option: ['Alt', 'AltRight'],
  cmd: ['Meta', 'MetaRight']
}

// Settings saved before these choices existed.
export function migratePushKey(old: string): string {
  const map: Record<string, string> = {
    RightAlt: 'option',
    LeftAlt: 'option',
    RightCtrl: 'control',
    RightMeta: 'cmd',
    RightShift: 'key:ShiftRight',
    CapsLock: 'key:CapsLock'
  }
  if (map[old]) return map[old]
  if (/^F\d{1,2}$/.test(old)) return `key:${old}`
  return old
}

// Browser key codes (KeyboardEvent.code) -> keyboard hook names, for "Click key to select".
export function hookKeyName(code: string): string | null {
  const map: Record<string, string> = {
    AltLeft: 'Alt', AltRight: 'AltRight', ControlLeft: 'Ctrl', ControlRight: 'CtrlRight',
    MetaLeft: 'Meta', MetaRight: 'MetaRight', ShiftLeft: 'Shift', ShiftRight: 'ShiftRight',
    CapsLock: 'CapsLock', Space: 'Space', Tab: 'Tab', Backquote: 'Backquote', Backslash: 'Backslash',
    Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
    ContextMenu: 'ContextMenu', ScrollLock: 'ScrollLock', Pause: 'Pause', NumLock: 'NumLock'
  }
  if (map[code]) return map[code]
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  return null
}

export function holdKeyLabel(key: string, mac: boolean): string {
  const fixed: Record<string, string> = {
    fn: mac ? 'fn 🌐' : 'Fn',
    control: mac ? '⌃ control' : 'Ctrl',
    option: mac ? '⌥ option' : 'Alt',
    cmd: mac ? '⌘ cmd' : 'Windows key'
  }
  if (fixed[key]) return fixed[key]
  const name = key.startsWith('key:') ? key.slice(4) : key
  const names: Record<string, string> = {
    Alt: mac ? 'Left ⌥ Option' : 'Left Alt', AltRight: mac ? 'Right ⌥ Option' : 'Right Alt',
    Ctrl: mac ? 'Left ⌃ Control' : 'Left Ctrl', CtrlRight: mac ? 'Right ⌃ Control' : 'Right Ctrl',
    Meta: mac ? 'Left ⌘ Command' : 'Left Windows key', MetaRight: mac ? 'Right ⌘ Command' : 'Right Windows key',
    Shift: 'Left Shift', ShiftRight: 'Right Shift', CapsLock: 'Caps Lock', Space: 'Space', Backquote: '`'
  }
  return names[name] ?? name
}

// A modifier you also use for shortcuts: pressing another key while holding it means a shortcut, not dictation.
export const isModifierChoice = (key: string) => key === 'fn' || key in MODIFIER_KEYS || /^key:(Alt|AltRight|Ctrl|CtrlRight|Meta|MetaRight|Shift|ShiftRight)$/.test(key)

// The voice command that switches to silent dictation.
export function isSilentCommand(text: string): boolean {
  const t = text.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
  return /^(?:(?:hey |ok |okay )?akouo )?(?:please )?(?:(?:turn on|switch to|start|begin|enable|use) )?(?:the )?silent (?:dictation|mode|dictation mode)(?: on)?(?: please)?$/.test(t)
}
