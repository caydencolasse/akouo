import { describe, expect, it, vi } from 'vitest'
vi.mock('../src/main/ai', () => ({ chat: vi.fn() }))
import { needsAi } from '../src/main/cleanup'

const s = (patch: Record<string, unknown> = {}) => ({ cleanupMode: 'ai', outputLanguage: 'same', ...patch }) as any

describe('when AI cleanup runs', () => {
  it('skips it for a few words', () => {
    expect(needsAi(s(), 'Sounds good.')).toBe(false)
    expect(needsAi(s(), 'Thanks so much!')).toBe(false)
    expect(needsAi(s(), 'Let’s move the meeting to Thursday.')).toBe(true)
  })
  it('still translates short phrases and respects other modes', () => {
    expect(needsAi(s({ outputLanguage: 'fr' }), 'Thanks!')).toBe(true)
    expect(needsAi(s({ cleanupMode: 'basic' }), 'A much longer sentence than three words')).toBe(false)
    expect(needsAi(s(), '')).toBe(false)
  })
})
