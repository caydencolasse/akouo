import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { shell } from 'electron'
import type { HistoryEntry } from '@shared/types'
import { learnedTerms } from '@shared/learn'
import { wordsWrong } from '@shared/practice'
import { dataDir, getSettings, updateSettings } from './store'
import { OFFICIAL } from './billing'

// Lip-reading training data, kept only on this computer and only when "learn from my corrections"
// is on: one folder per silent dictation with the clip, what akouo read, and your corrected text.
// This is what the open-source lip-reading models can be fine-tuned on later.
export const samplesDir = () => join(dataDir(), 'lipreading')

export function saveSample(entry: HistoryEntry, clipPath: string, ext: string, cropped: boolean): void {
  const s = getSettings()
  // Kept when you learn from corrections, or (official app) while it waits to be shared.
  if (!s.silent.learn && !(OFFICIAL && s.silent.share)) return
  const dir = join(samplesDir(), entry.id)
  mkdirSync(dir, { recursive: true })
  copyFileSync(clipPath, join(dir, `clip.${ext}`))
  writeFileSync(
    join(dir, 'sample.json'),
    JSON.stringify(
      { id: entry.id, createdAt: new Date(entry.createdAt).toISOString(), language: entry.language, model: entry.model, read: entry.rawText, text: entry.text, corrected: null, cropped, durationMs: Math.round(entry.durationMs) },
      null,
      2
    )
  )
}

// A practice clip: you mouthed a sentence akouo showed you, so its words are known for certain.
// Kept whenever you practise, whether or not "learn from my corrections" is on. `read` is what the
// current model made of it, when you asked for a score.
export function savePractice(o: { id: string; clipPath: string; ext: string; cropped: boolean; durationMs: number; sentence: string; language: string; model: string; read: string | null }): void {
  const dir = join(samplesDir(), `practice-${o.id}`)
  mkdirSync(dir, { recursive: true })
  copyFileSync(o.clipPath, join(dir, `clip.${o.ext}`))
  writeFileSync(
    join(dir, 'sample.json'),
    JSON.stringify(
      { id: `practice-${o.id}`, createdAt: new Date().toISOString(), language: o.language, model: o.read === null ? 'practice' : o.model, practice: true, read: o.read, text: o.sentence, corrected: o.sentence, cropped: o.cropped, durationMs: Math.round(o.durationMs) },
      null,
      2
    )
  )
}

export interface PracticeStats {
  clips: number
  seconds: number
  done: string[] // sentences practised, oldest first
  scored: { clips: number; words: number; wrong: number } // the clips a model has read
}

export function practiceStats(): PracticeStats {
  const out: PracticeStats = { clips: 0, seconds: 0, done: [], scored: { clips: 0, words: 0, wrong: 0 } }
  const dir = samplesDir()
  if (!existsSync(dir)) return out
  const found: { at: string; text: string }[] = []
  for (const id of readdirSync(dir)) {
    const f = join(dir, id, 'sample.json')
    if (!id.startsWith('practice-') || !existsSync(f)) continue
    try {
      const s = JSON.parse(readFileSync(f, 'utf8'))
      out.clips++
      out.seconds += (s.durationMs ?? 0) / 1000
      found.push({ at: s.createdAt ?? '', text: s.corrected })
      if (typeof s.read === 'string') {
        const w = wordsWrong(s.corrected, s.read)
        out.scored.clips++
        out.scored.words += w.words
        out.scored.wrong += Math.min(w.wrong, w.words)
      }
    } catch {
      /* skip */
    }
  }
  out.done = found.sort((a, b) => a.at.localeCompare(b.at)).map((f) => f.text)
  return out
}

export interface LearnResult {
  terms: string[] // new dictionary words
  sample: boolean // a training sample was updated
}

// Called when you edit an entry's text in History.
export function learnFromEdit(entry: HistoryEntry, newText: string): LearnResult {
  const settings = getSettings()
  const terms = learnedTerms(entry.text, newText).filter((w) => !settings.vocabulary.some((v) => v.toLowerCase() === w.toLowerCase()))
  if (terms.length) updateSettings({ vocabulary: [...settings.vocabulary, ...terms].slice(-500) })
  let sample = false
  const file = join(samplesDir(), entry.id, 'sample.json')
  if (existsSync(file)) {
    const s = JSON.parse(readFileSync(file, 'utf8'))
    s.corrected = newText
    s.correctedAt = new Date().toISOString()
    writeFileSync(file, JSON.stringify(s, null, 2))
    sample = true
  }
  if (terms.length || sample) console.log(`[learn] ${terms.length} new dictionary term(s)${sample ? ', training sample corrected' : ''}`)
  return { terms, sample }
}

export function sampleStats(): { clips: number; corrected: number } {
  const dir = samplesDir()
  if (!existsSync(dir)) return { clips: 0, corrected: 0 }
  let clips = 0
  let corrected = 0
  for (const id of readdirSync(dir)) {
    const f = join(dir, id, 'sample.json')
    if (!existsSync(f)) continue
    clips++
    try {
      if (JSON.parse(readFileSync(f, 'utf8')).corrected) corrected++
    } catch {
      /* skip */
    }
  }
  return { clips, corrected }
}

export function openSamples(): void {
  mkdirSync(samplesDir(), { recursive: true })
  void shell.openPath(samplesDir())
}
