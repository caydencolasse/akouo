import type { AiProviderId } from '@shared/providers'
import anthropic from '../assets/logos/anthropic.png'
import apple from '../assets/logos/apple.png'
import deepseek from '../assets/logos/deepseek.png'
import gemini from '../assets/logos/gemini.png'
import groq from '../assets/logos/groq.png'
import mistral from '../assets/logos/mistral.png'
import ollama from '../assets/logos/ollama.png'
import openai from '../assets/logos/openai.png'
import openrouter from '../assets/logos/openrouter.png'
import perplexity from '../assets/logos/perplexity.png'
import qwen from '../assets/logos/qwen.png'
import xai from '../assets/logos/xai.png'

// Logos for each AI service. Their trademarks belong to their owners and only identify the service.
const LOGOS: Record<string, string> = {
  anthropic, apple, deepseek, gemini, groq, mistral, openai, openrouter, perplexity, qwen, xai,
  local: ollama
}
// Logos that are already a filled tile (shown edge to edge instead of on a white badge).
const FULL_BLEED = new Set(['apple'])

export function ProviderLogo({ id, name, size }: { id: AiProviderId | string; name: string; size?: 'sm' }) {
  const src = LOGOS[id]
  const cls = `provider-logo${size === 'sm' ? ' sm' : ''}${FULL_BLEED.has(id) ? ' full' : ''}`
  if (src) {
    return (
      <span className={cls}>
        <img src={src} alt={`${name} logo`} />
      </span>
    )
  }
  return (
    <span className={`${cls} glyph`} aria-hidden>
      {id === 'custom' ? '⋯' : name[0]}
    </span>
  )
}
