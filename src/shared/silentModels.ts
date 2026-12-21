// Which AI models can do which job. Silent dictation needs a model that can read lips from the camera:
// ChatGPT's GPT-6.3 Astra watches the video itself; Claude reads still frames taken from it.
import type { AiProviderId } from './providers'

export interface SilentModel {
  id: string
  provider: Extract<AiProviderId, 'openai' | 'anthropic'>
  name: string
  input: 'video' | 'frames'
}

export const SILENT_MODELS: SilentModel[] = [
  { id: 'gpt-6.3-astra', provider: 'openai', name: 'ChatGPT · GPT-6.3 Astra', input: 'video' },
  { id: 'claude-opus-5-5', provider: 'anthropic', name: 'Claude Opus 5.5', input: 'frames' },
  { id: 'claude-sonnet-5-5', provider: 'anthropic', name: 'Claude Sonnet 5.5', input: 'frames' }
]

export function silentModel(id: string): SilentModel {
  return SILENT_MODELS.find((m) => m.id === id) ?? SILENT_MODELS[0]
}

/** Picks frames spread evenly over the clip, at most `max` of them. */
export function sampleEvenly<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items
  const out: T[] = []
  for (let i = 0; i < max; i++) out.push(items[Math.round((i * (items.length - 1)) / (max - 1))])
  return out
}
