import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { Settings } from '@shared/types'
import { NOTHING_SAID } from '@shared/text'
import { languageName } from '@shared/languages'
import { getSecret } from './store'
import { AiError, explainHttpError } from './ai'

// Silent dictation: the camera clip goes to OpenAI's GPT-6.3 Astra, which reads the video with its
// video_read tool, and comes back as text. Uses the person's own ChatGPT (OpenAI) key.
const API = 'https://api.openai.com/v1'

export interface LipReadContext {
  cropped?: boolean // the clip is a close-up of the mouth
  recent?: string[] // things the person dictated shortly before, oldest first
}

export function lipReadPrompt(spokenLanguage: string, vocabulary: string[], ctx: LipReadContext = {}): string {
  const lang = spokenLanguage === 'auto' ? '' : ` They are speaking ${languageName(spokenLanguage)}.`
  const words = vocabulary.length ? ` Words they often use: ${vocabulary.slice(0, 60).join(', ')}.` : ''
  const view = ctx.cropped ? ' The video is a close-up of their mouth, cropped from a laptop camera.' : ''
  const recent = ctx.recent?.length
    ? `\nFor context only (do not repeat it), they recently dictated:\n${ctx.recent.map((r) => `- ${r}`).join('\n')}`
    : ''
  return `This silent video shows one person dictating to their computer by mouthing words without sound.${view}${lang}${words}${recent}
Read their lips from start to end and write exactly what they said, as finished text with normal punctuation and capitals.
Read the frames at a rate high enough to follow each mouth shape. Use the context of the whole clip, and what they dictated before, to settle words that look alike on the lips. Do not describe the video, add notes, or guess beyond what you can read.
If you cannot make out any words, reply with ${NOTHING_SAID}. Reply with the dictated text only.`
}

// Pulls the answer out of a Responses API reply.
export function responseText(data: unknown): string {
  const d = data as { output_text?: string; output?: { type: string; content?: { type: string; text?: string }[] }[] }
  if (typeof d.output_text === 'string') return d.output_text
  return (d.output ?? [])
    .filter((o) => o.type === 'message')
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === 'output_text')
    .map((c) => c.text ?? '')
    .join('')
}

const SPEED = {
  fast: { effort: 'low', tier: 'fast' },
  balanced: { effort: 'medium', tier: 'fast' },
  accurate: { effort: 'high', tier: undefined }
} as const

export async function lipRead(settings: Settings, videoPath: string, mime: string, ctx: LipReadContext = {}): Promise<string> {
  const key = getSecret('openai')
  if (!key) throw new AiError('Silent dictation uses GPT-6.3 Astra. Add your ChatGPT (OpenAI) API key in Connections first.')
  const auth = { authorization: `Bearer ${key}` }

  // 1. Upload the clip.
  const upload0 = Date.now()
  const form = new FormData()
  form.append('purpose', 'user_data')
  form.append('file', new Blob([readFileSync(videoPath)], { type: mime }), basename(videoPath))
  let res: Response
  try {
    res = await fetch(`${API}/files`, { method: 'POST', headers: auth, body: form, signal: AbortSignal.timeout(90_000) })
  } catch (e) {
    throw new AiError(`Couldn't reach OpenAI to upload the video (${(e as Error).message}). Check your internet connection.`)
  }
  if (!res.ok) throw new AiError(explainHttpError('OpenAI', res.status, await res.text()), res.status)
  const fileId = ((await res.json()) as { id: string }).id
  console.log(`[silent] uploaded ${(readFileSync(videoPath).byteLength / 1e6).toFixed(1)} MB in ${((Date.now() - upload0) / 1000).toFixed(1)}s${ctx.cropped ? ' (mouth close-up)' : ''}`)

  try {
    // 2. Ask Astra to read the lips.
    const speed = SPEED[settings.silent.speed] ?? SPEED.balanced
    const body: Record<string, unknown> = {
      model: settings.silent.model || 'gpt-6.3-astra',
      reasoning: { effort: speed.effort },
      ...(speed.tier ? { service_tier: speed.tier } : {}),
      store: false,
      tools: [{ type: 'video_read', execution: 'server' }],
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_video_reference', execution: 'server', file_id: fileId },
            { type: 'input_text', text: lipReadPrompt(settings.spokenLanguage, settings.vocabulary, ctx) }
          ]
        }
      ]
    }
    const ask = async () => {
      try {
        return await fetch(`${API}/responses`, {
          method: 'POST',
          headers: { ...auth, 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(180_000)
        })
      } catch (e) {
        throw new AiError(`GPT-6.3 Astra didn't answer in time (${(e as Error).message}). Try a shorter clip.`)
      }
    }
    const t0 = Date.now()
    res = await ask()
    if (res.status === 400 && body.service_tier) {
      // Fast mode isn't on for every OpenAI project: ask again at the standard speed.
      const err = await res.text()
      if (!/service_tier|fast/i.test(err)) throw new AiError(explainHttpError('GPT-6.3 Astra', 400, err), 400)
      delete body.service_tier
      res = await ask()
    }
    if (!res.ok) throw new AiError(explainHttpError('GPT-6.3 Astra', res.status, await res.text()), res.status)
    console.log(`[silent] Astra answered in ${((Date.now() - t0) / 1000).toFixed(1)}s (${settings.silent.speed}${body.service_tier ? ', fast mode' : ''})`)
    const text = responseText(await res.json()).trim()
    return text.includes(NOTHING_SAID) ? '' : text
  } finally {
    // 3. Don't leave the video on OpenAI's servers.
    fetch(`${API}/files/${fileId}`, { method: 'DELETE', headers: auth }).catch(() => {})
  }
}
