import type { AiProviderId } from '@shared/providers'
import anthropic from '../assets/logos/anthropic.png'
import openai from '../assets/logos/openai.png'
import xai from '../assets/logos/xai.png'
import perplexity from '../assets/logos/perplexity.png'

// Brand marks for the closed-model services. Others get a simple glyph.
const LOGOS: Partial<Record<AiProviderId, string>> = { anthropic, openai, xai, perplexity }
const GLYPHS: Partial<Record<AiProviderId, string>> = { apple: '', local: '⌂', gemini: 'G', groq: 'q', openrouter: '↯', custom: '⋯' }

export function ProviderLogo({ id, name }: { id: AiProviderId; name: string }) {
  const src = LOGOS[id]
  if (src) {
    return (
      <span className="provider-logo">
        <img src={src} alt={`${name} logo`} />
      </span>
    )
  }
  return (
    <span className={`provider-logo glyph glyph-${id}`} aria-hidden>
      {GLYPHS[id] || name[0]}
    </span>
  )
}
