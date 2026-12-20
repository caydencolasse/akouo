// Optional native keyboard hook (uiohook-napi). It gives us hold-to-talk (key down / key up)
// and fast, cross-platform paste. If it fails to load, the app falls back to a toggle hotkey
// and OS paste commands.
type Uiohook = typeof import('uiohook-napi')

let mod: Uiohook | null | undefined

export function uiohook(): Uiohook | null {
  if (mod !== undefined) return mod
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('uiohook-napi') as Uiohook
  } catch (e) {
    console.warn('[native] uiohook-napi unavailable, hold-to-talk disabled:', (e as Error).message)
    mod = null
  }
  return mod
}
