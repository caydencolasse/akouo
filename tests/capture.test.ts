import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ globalShortcut: {}, systemPreferences: {} }))
vi.mock('../src/main/native', () => ({ uiohook: () => null }))
vi.mock('../src/main/store', () => ({ binDir: () => '/tmp' }))
vi.mock('../src/main/paths', () => ({ resourcesBin: () => '/tmp' }))
import { acceleratorKey, buildAccelerator } from '../src/main/hotkeys'

describe('recording shortcuts from the keyboard watcher', () => {
  it('turns pressed keys into shortcuts the system understands', () => {
    expect(buildAccelerator(['Shift', 'Command'], 'Space', true)).toBe('Command+Shift+Space')
    expect(buildAccelerator(['Alt', 'Control'], 'L', true)).toBe('Control+Alt+L')
    expect(buildAccelerator(['Command'], 'K', false)).toBe('Super+K')
    expect(acceleratorKey('Enter')).toBe('Return')
    expect(acceleratorKey('ArrowLeft')).toBe('Left')
    expect(acceleratorKey('F5')).toBe('F5')
    expect(acceleratorKey('Numpad3')).toBe('num3')
    expect(acceleratorKey('Backslash')).toBe('\\')
  })
})
