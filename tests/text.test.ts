import { describe, expect, it } from 'vitest'
import {
  applyReplacements,
  basicCleanup,
  buildCleanupPrompt,
  countWords,
  removeFillers,
  sanitizeModelOutput,
  stripNoise
} from '../src/shared/text'

describe('basic cleanup', () => {
  it('removes English fillers and fixes capitals', () => {
    expect(basicCleanup("um so i think, uh, we should ship it. i'm sure. thanks", 'en')).toBe("So I think, we should ship it. I'm sure. Thanks")
  })
  it('keeps meaningful words like "like"', () => {
    expect(removeFillers('I like this', 'en')).toBe('I like this')
  })
  it('removes Spanish, French and German fillers', () => {
    expect(removeFillers('eh, vamos a la playa', 'es')).toBe('Vamos a la playa')
    expect(removeFillers('euh je pense que oui', 'fr')).toBe('Je pense que oui')
    expect(removeFillers('ähm ich komme morgen', 'de')).toBe('Ich komme morgen')
  })
  it('removes Japanese and Chinese fillers', () => {
    expect(removeFillers('えーと、明日行きます', 'ja')).toBe('明日行きます')
    expect(removeFillers('嗯，我们明天见', 'zh')).toBe('我们明天见')
  })
  it('strips whisper noise markers', () => {
    expect(stripNoise('[BLANK_AUDIO] hello (music)')).toBe('hello')
  })
  it('turns "new line" and "new paragraph" into breaks', () => {
    expect(basicCleanup('first point new line second point new paragraph done')).toBe('First point\nsecond point\n\ndone')
  })
  it('applies dictionary replacements on whole words only', () => {
    const r = [{ from: 'my email', to: 'cayden@example.com' }, { from: 'cat', to: 'dog' }]
    expect(applyReplacements('send it to my email please, concatenate the cat', r)).toBe(
      'send it to cayden@example.com please, concatenate the dog'
    )
  })
})

describe('word counting', () => {
  it('counts spaced and CJK text', () => {
    expect(countWords('hello there world')).toBe(3)
    expect(countWords('明日行きます')).toBe(6)
    expect(countWords('')).toBe(0)
  })
})

describe('AI prompt', () => {
  it('asks to keep the language by default and lists vocabulary', () => {
    const p = buildCleanupPrompt({ vocabulary: ['akouo', 'aTitan'], outputLanguage: 'same' })
    expect(p).toContain('never translate')
    expect(p).toContain('akouo, aTitan')
  })
  it('asks to translate when an output language is chosen', () => {
    expect(buildCleanupPrompt({ vocabulary: [], outputLanguage: 'ja' })).toContain('Japanese')
  })
  it('strips prefaces, quotes, tags and the nothing-said marker', () => {
    expect(sanitizeModelOutput('Here is the cleaned text: "Hello."')).toBe('Hello.')
    expect(sanitizeModelOutput('<think>hmm</think>\nHi')).toBe('Hi')
    expect(sanitizeModelOutput('<nothing/>')).toBe('')
    expect(sanitizeModelOutput('<dictation>Hi there.</dictation>')).toBe('Hi there.')
  })
})
