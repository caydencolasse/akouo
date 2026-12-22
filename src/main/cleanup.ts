import { basicCleanup, buildCleanupPrompt, sanitizeModelOutput } from '@shared/text'
import { aiProvider } from '@shared/providers'
import type { Settings } from '@shared/types'
import { chat } from './ai'

export interface CleanupResult {
  text: string
  note?: string // shown to the person when AI cleanup couldn't run
}

// Turns raw speech-to-text into finished text.
// off   = exactly what was said
// basic = offline rules (fillers, spacing, capitals, dictionary, "new line")
// ai    = basic rules, then the AI service picked in Connections
export function cleanupPrompt(settings: Settings): string {
  return buildCleanupPrompt({
    customPrompt: settings.ai.customPrompt,
    vocabulary: settings.vocabulary,
    outputLanguage: settings.outputLanguage
  })
}

// A word or three ("Sounds good.", "Thanks!") needs no AI: the basic rules are instant.
// (Translating into another language still needs the AI.)
export function needsAi(settings: Settings, basic: string): boolean {
  if (settings.cleanupMode !== 'ai' || !basic) return false
  const translating = settings.outputLanguage && settings.outputLanguage !== 'same'
  return translating || basic.split(/\s+/).length > 3
}

export async function cleanup(settings: Settings, raw: string, language: string): Promise<CleanupResult> {
  if (settings.cleanupMode === 'off') return { text: raw.trim() }
  const basic = basicCleanup(raw, language, settings.replacements)
  if (!needsAi(settings, basic)) return { text: basic }
  const system = cleanupPrompt(settings)
  try {
    const clean = sanitizeModelOutput(await chat(settings, settings.ai.provider, system, `<dictation>\n${basic}\n</dictation>`))
    // A model that answers instead of editing tends to write far more than was said.
    if (!clean || clean.length > basic.length * 3 + 200) return { text: basic, note: 'The AI reply looked off, so the basic cleanup was used.' }
    return { text: clean }
  } catch (e) {
    const name = aiProvider(settings.ai.provider).name
    return { text: basic, note: `${name} cleanup didn't run: ${(e as Error).message} Basic cleanup was used instead.` }
  }
}
