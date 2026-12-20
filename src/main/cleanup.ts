import { basicCleanup, buildCleanupPrompt, sanitizeModelOutput } from '@shared/text'
import type { Settings, TestResult } from '@shared/types'
import { getSecret } from './store'
import { joinUrl } from './transcribe/openai'

// Turns raw speech-to-text into finished text.
// basic = offline rules (fillers, spacing, capitals, dictionary)
// ai    = basic rules, then a language model of your choice (local Ollama / LM Studio by default)
export async function cleanup(settings: Settings, raw: string, language: string): Promise<string> {
  const basic = basicCleanup(raw, language, settings.replacements)
  if (settings.cleanupMode !== 'ai' || !basic) return settings.cleanupMode === 'off' ? raw.trim() : basic
  try {
    const out = await chat(settings, buildCleanupPrompt({
      customPrompt: settings.ai.customPrompt,
      vocabulary: settings.vocabulary,
      outputLanguage: settings.outputLanguage
    }), `<dictation>\n${basic}\n</dictation>`)
    const clean = sanitizeModelOutput(out)
    // Guard against a model that rambles instead of cleaning.
    if (!clean || clean.length > basic.length * 3 + 200) return basic
    return clean
  } catch (e) {
    console.warn('[cleanup] AI cleanup failed, using basic cleanup:', e)
    return basic
  }
}

async function chat(settings: Settings, system: string, user: string): Promise<string> {
  const key = getSecret('aiKey')
  const res = await fetch(joinUrl(settings.ai.baseUrl, 'chat/completions'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model: settings.ai.model,
      temperature: 0.1,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ]
    }),
    signal: AbortSignal.timeout(30_000)
  })
  if (!res.ok) throw new Error(`AI server answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return data.choices?.[0]?.message?.content ?? ''
}

// Checks that an OpenAI-compatible server is reachable and lists its models.
export async function testServer(baseUrl: string, apiKey: string): Promise<TestResult> {
  try {
    const res = await fetch(joinUrl(baseUrl, 'models'), {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(5000)
    })
    if (!res.ok) return { ok: false, message: `Server answered ${res.status}` }
    const data = (await res.json()) as { data?: { id: string }[] }
    const models = (data.data ?? []).map((m) => m.id)
    return { ok: true, message: `Connected — ${models.length} model(s) available`, models }
  } catch (e) {
    return { ok: false, message: `Could not reach ${baseUrl}: ${(e as Error).message}` }
  }
}
