import { describe, expect, it, vi } from 'vitest'
vi.mock('../src/main/store', () => ({ getSecret: () => '' }))
vi.mock('../src/main/apple', () => ({ appleRespond: async () => '', appleStatus: async () => ({ available: false, reason: '' }) }))
import { holdKeyLabel, hookKeyName, isModifierChoice, isSilentCommand, migratePushKey } from '../src/shared/keys'
import { withDefaults } from '../src/shared/defaults'
import { lipReadPrompt, responseText } from '../src/main/lipread'

describe('hold-to-talk keys', () => {
  it('moves old settings to the new choices', () => {
    expect(migratePushKey('RightAlt')).toBe('option')
    expect(migratePushKey('RightMeta')).toBe('cmd')
    expect(migratePushKey('RightCtrl')).toBe('control')
    expect(migratePushKey('F13')).toBe('key:F13')
    expect(withDefaults({ pushToTalkKey: 'RightAlt' } as never).pushToTalkKey).toBe('option')
    expect(withDefaults({}).pushToTalkKey).toBe('option')
  })
  it('turns a pressed key into a hook key name', () => {
    expect(hookKeyName('AltRight')).toBe('AltRight')
    expect(hookKeyName('F13')).toBe('F13')
    expect(hookKeyName('KeyG')).toBe('G')
    expect(hookKeyName('Fn')).toBeNull()
  })
  it('treats modifiers as possible shortcuts', () => {
    for (const k of ['fn', 'control', 'option', 'cmd', 'key:ShiftRight']) expect(isModifierChoice(k)).toBe(true)
    expect(isModifierChoice('key:F13')).toBe(false)
  })
  it('labels keys for the Mac', () => {
    expect(holdKeyLabel('cmd', true)).toBe('⌘ cmd')
    expect(holdKeyLabel('key:MetaRight', true)).toBe('Right ⌘ Command')
  })
})

describe('silent dictation', () => {
  it('recognises the voice command, and only the command', () => {
    for (const t of ['Silent dictation.', 'Turn on silent dictation', 'akouo, silent mode', 'Start silent dictation mode please'])
      expect(isSilentCommand(t)).toBe(true)
    for (const t of ['The silent dictation feature is great', 'Tell Priya about silent dictation']) expect(isSilentCommand(t)).toBe(false)
  })
  it('reads the answer out of a Responses API reply', () => {
    const reply = { output: [{ type: 'video_read_call' }, { type: 'message', content: [{ type: 'output_text', text: 'See you at noon.' }] }] }
    expect(responseText(reply)).toBe('See you at noon.')
    expect(responseText({ output_text: 'Hi.' })).toBe('Hi.')
  })
  it('asks for the spoken language and the person’s words', () => {
    const p = lipReadPrompt('fr', ['akouo', 'splitR'])
    expect(p).toContain('French')
    expect(p).toContain('splitR')
  })
  it('is on by default with its own shortcut', () => {
    const s = withDefaults({})
    expect(s.silent.enabled).toBe(true)
    expect(s.silent.hotkey).not.toBe(s.toggleHotkey)
    expect(s.silent.model).toBe('gpt-6.3-astra')
  })
})

import { learnedTerms } from '../src/shared/learn'
describe('learning from corrections', () => {
  it('picks up names and terms you typed, not ordinary words', () => {
    expect(learnedTerms('send the split are photos to tie tan', 'Send the splitR photos to aTitan.')).toEqual(['splitR', 'aTitan'])
    expect(learnedTerms('call priya at noon', 'Call Priya at noon.')).toEqual(['Priya'])
    expect(learnedTerms('there going home', 'They’re going home.')).toEqual([])
    expect(learnedTerms('book the ces booth', 'Book the CES booth.')).toEqual(['CES'])
  })
})
