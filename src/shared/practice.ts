// Practice for silent dictation: you mouth a sentence shown on screen, so akouo keeps a clip whose
// words are known for certain. Those clips measure how well a model reads your lips and are the
// best material for teaching one to read them.

// Everyday dictation, chosen so that between them they use every English mouth shape many times.
export const PRACTICE_SENTENCES = [
  'Please send the report before noon tomorrow.',
  'Thanks for getting back to me so quickly.',
  'Can we move the meeting to Thursday afternoon?',
  'I will be about five minutes late.',
  'Let me know if that works for you.',
  'The quick brown fox jumps over the lazy dog.',
  'Could you share the file with the whole team?',
  'I think we should wait until next week.',
  'Have a look and tell me what you think.',
  'We need to fix this before the launch.',
  'Sorry, I missed your call this morning.',
  'Add milk, eggs and bread to the shopping list.',
  'Remind me to call the bank at three.',
  'That sounds good, see you there.',
  'What time does the flight leave on Friday?',
  'I already paid the invoice yesterday.',
  'Please review the changes when you have a moment.',
  'The weather should be much better by the weekend.',
  'Open a new document and start with a short summary.',
  'She sells sea shells by the sea shore.',
  'Maybe we could try a different approach.',
  'I have attached the photos from the visit.',
  'Book a table for four at seven thirty.',
  'This is very good work, well done everyone.',
  'Which version do you want me to use?',
  'Give me a few more days to think about it.',
  'We both thought the first option was cheaper.',
  'Their office is just above the coffee shop.',
  'Write a quick note to say thank you.',
  'Zoe measured the usual amount of orange juice.'
]

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? []

/**
 * Sentences to practise with: things you dictated yourself (your words, in your language), then
 * the built-in English ones when you speak English. Sentences of 3 to 16 words, each once.
 */
export function practicePool(dictated: string[], language: string): string[] {
  const own = dictated
    .flatMap((text) => text.split(/(?<=[.!?。！？])\s+|\n+/))
    .map((s) => s.trim())
    .filter((s) => {
      const n = wordsOf(s).length
      return n >= 3 && n <= 16 && s.length <= 140
    })
  const english = language === 'auto' || language.startsWith('en')
  const seen = new Set<string>()
  return [...own.slice(0, 40), ...(english ? PRACTICE_SENTENCES : [])].filter((s) => {
    const key = wordsOf(s).join(' ')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** The next sentence: the first one not practised yet, or the one practised least. */
export function nextSentence(pool: string[], done: string[], skip: string[] = []): string | null {
  const counts = new Map<string, number>()
  for (const d of done) counts.set(d, (counts.get(d) ?? 0) + 1)
  const open = pool.filter((s) => !skip.includes(s))
  const list = open.length ? open : pool
  if (!list.length) return null
  return list.reduce((best, s) => ((counts.get(s) ?? 0) < (counts.get(best) ?? 0) ? s : best), list[0])
}

/** How many words of `said` were read wrong (missing, extra or different), ignoring capitals and punctuation. */
export function wordsWrong(said: string, read: string): { wrong: number; words: number } {
  const a = wordsOf(said)
  const b = wordsOf(read)
  let prev = b.map((_, j) => j)
  prev.push(b.length)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    prev = cur
  }
  return { wrong: prev[b.length], words: a.length }
}
