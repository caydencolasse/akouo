import { readFileSync } from 'node:fs'
import type { TranscribeOptions, TranscribeResult } from './index'

// Works with any OpenAI-compatible speech-to-text server: a local one (Speaches, faster-whisper-server,
// LocalAI, whisper.cpp's own server) or a cloud provider with your own key (Groq, OpenAI).
export async function transcribeOpenAICompatible(
  baseUrl: string,
  model: string,
  apiKey: string,
  wavPath: string,
  opts: TranscribeOptions
): Promise<TranscribeResult> {
  const form = new FormData()
  form.append('file', new Blob([readFileSync(wavPath)], { type: 'audio/wav' }), 'audio.wav')
  form.append('model', model)
  form.append('response_format', 'verbose_json')
  if (!opts.translate && opts.language && opts.language !== 'auto') form.append('language', opts.language)
  if (opts.prompt) form.append('prompt', opts.prompt)

  const endpoint = opts.translate ? 'audio/translations' : 'audio/transcriptions'
  const res = await fetch(joinUrl(baseUrl, endpoint), {
    method: 'POST',
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    body: form,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000)
  })
  if (!res.ok) throw new Error(`Transcription server answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = (await res.json()) as { text?: string; language?: string }
  return { text: (data.text ?? '').trim(), language: normalizeLanguage(data.language) ?? opts.language }
}

export function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '')
}

// Some servers return "english" instead of "en".
const NAMES: Record<string, string> = {
  english: 'en', spanish: 'es', french: 'fr', german: 'de', portuguese: 'pt', italian: 'it', japanese: 'ja',
  chinese: 'zh', korean: 'ko', russian: 'ru', arabic: 'ar', hindi: 'hi', dutch: 'nl', turkish: 'tr', polish: 'pl'
}
function normalizeLanguage(l?: string): string | undefined {
  if (!l) return undefined
  const k = l.toLowerCase()
  return NAMES[k] ?? (k.length <= 3 ? k : undefined)
}
