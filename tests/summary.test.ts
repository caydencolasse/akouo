import { describe, expect, it } from 'vitest'
import {
  basicSummary,
  chunkLines,
  dayKey,
  entriesForDay,
  exportMarkdown,
  markdownToHtml,
  markdownToText,
  type DailySummary
} from '../src/shared/summary'
import type { HistoryEntry } from '../src/shared/types'

const at = (h: number, m = 0) => new Date(2026, 11, 20, h, m).getTime()
const entry = (id: string, time: number, text: string, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id, createdAt: time, rawText: text, text, language: 'en', durationMs: 1000, processingMs: 100,
  engine: 'local', model: 'base', cleanup: 'basic', pasted: true, ...extra
})

describe('daily summary', () => {
  const history = [
    entry('c', at(15), 'Remember to send the deck to Priya by Friday.'),
    entry('a', at(9, 5), 'Draft the investor update for the seed round.'),
    entry('x', at(10), '', { error: 'Microphone was busy' }),
    entry('y', new Date(2026, 11, 19, 23).getTime(), 'Yesterday note.')
  ]

  it('keeps only that day’s successful dictations, oldest first', () => {
    const day = entriesForDay(history, dayKey(at(12)))
    expect(day.map((e) => e.id)).toEqual(['a', 'c'])
  })

  it('splits long days without cutting a line', () => {
    const chunks = chunkLines(['aaaa', 'bbbb', 'cccc'], 9)
    expect(chunks).toEqual(['aaaa\nbbbb', 'cccc'])
  })

  it('writes a plain digest with to-dos when no AI is available', () => {
    const md = basicSummary(entriesForDay(history, dayKey(at(12))))
    expect(md).toContain('## Overview')
    expect(md).toContain('2 times today')
    expect(md).toMatch(/## To do\n- Remember to send the deck to Priya by Friday\./)
  })

  it('exports Markdown, text and HTML', () => {
    const entries = entriesForDay(history, dayKey(at(12)))
    const s: DailySummary = { day: '2026-12-20', createdAt: at(16), entryCount: 2, wordCount: 18, markdown: '## Overview\nYou worked on **the raise**.\n\n## To do\n- Send <deck>', source: 'ai', provider: 'Claude' }
    const md = exportMarkdown(s, entries)
    expect(md.startsWith('# Your day — ')).toBe(true)
    expect(md).toContain('## Everything you said')
    const txt = markdownToText(md)
    expect(txt).not.toContain('**')
    expect(txt).toContain('• Send <deck>')
    const html = markdownToHtml(s.markdown)
    expect(html).toContain('<strong>the raise</strong>')
    expect(html).toContain('<li>Send &lt;deck&gt;</li>')
    expect(html).not.toContain('<deck>')
  })
})
