import { describe, expect, it } from 'vitest'
import { PRACTICE_SENTENCES, nextSentence, practicePool, wordsWrong } from '@shared/practice'

describe('practice sentences', () => {
  it('uses your own dictations first, then the built-in ones for English', () => {
    const pool = practicePool(['Call Priya about the Lisbon trip. Ok.', 'Thanks for getting back to me so quickly!'], 'en')
    expect(pool[0]).toBe('Call Priya about the Lisbon trip.')
    expect(pool).not.toContain('Ok.') // too short to practise
    expect(pool.filter((s) => s.toLowerCase().startsWith('thanks for getting back')).length).toBe(1) // not twice
    expect(pool.length).toBe(1 + PRACTICE_SENTENCES.length)
  })

  it('uses only your own sentences in other languages', () => {
    expect(practicePool(['Je serai en retard de cinq minutes.'], 'fr')).toEqual(['Je serai en retard de cinq minutes.'])
    expect(practicePool([], 'fr')).toEqual([])
    expect(practicePool([], 'auto').length).toBe(PRACTICE_SENTENCES.length)
  })

  it('picks a sentence you have not practised, then the one practised least', () => {
    const pool = ['one two three', 'four five six', 'seven eight nine']
    expect(nextSentence(pool, [])).toBe('one two three')
    expect(nextSentence(pool, ['one two three'])).toBe('four five six')
    expect(nextSentence(pool, ['one two three'], ['four five six'])).toBe('seven eight nine')
    expect(nextSentence(pool, ['one two three', 'four five six', 'seven eight nine', 'one two three'])).toBe('four five six')
    expect(nextSentence(pool, [], pool)).toBe('one two three') // skipped everything: start again
    expect(nextSentence([], [])).toBeNull()
  })
})

describe('wordsWrong', () => {
  it('ignores capitals and punctuation', () => {
    expect(wordsWrong('Please send the report, before noon.', 'please send the report before noon')).toEqual({ wrong: 0, words: 6 })
    expect(wordsWrong("Don’t stop.", "don't stop")).toEqual({ wrong: 0, words: 2 })
  })
  it('counts different, missing and extra words', () => {
    expect(wordsWrong('send the report before noon', 'send a report before')).toEqual({ wrong: 2, words: 5 })
    expect(wordsWrong('hello there', '')).toEqual({ wrong: 2, words: 2 })
    expect(wordsWrong('hello', 'hello there my friend')).toEqual({ wrong: 3, words: 1 })
  })
})
