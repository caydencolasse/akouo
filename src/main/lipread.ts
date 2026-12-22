import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { Settings } from '@shared/types'
import { NOTHING_SAID } from '@shared/text'
import { languageName } from '@shared/languages'
import { getSecret } from './store'
import { AiError, explainHttpError } from './ai'
import { sampleEvenly, silentModel } from '@shared/silentModels'

// Silent dictation: the camera clip goes either to OpenAI's GPT-6.3 Astra, which reads the video with
// its video_read tool, or to Claude, which reads still frames of the mouth. Uses the person's own key.
const API = 'https://api.openai.com/v1'

export interface LipReadContext {
  cropped?: boolean // the clip is a close-up of the mouth
  recent?: string[] // things the person dictated shortly before, oldest first
  frames?: string[] // JPEG stills (base64), 5 per second, for models that read frames
  durationMs?: number
  onSlow?: (message: string) => void // told when akouo switches to a faster reading
}

// "Most accurate" lets Astra think as long as it likes. Past this, akouo asks again in Fast mode.
export const ACCURATE_PATIENCE_MS = 30_000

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
  const model = silentModel(settings.silent.model)
  if (model.provider === 'anthropic') return lipReadClaude(settings, model.id, ctx)
  return lipReadAstra(settings, videoPath, mime, ctx)
}

// Claude reads still frames: up to 60, spread evenly over the clip.
const CLAUDE_FRAMES = 60
async function lipReadClaude(settings: Settings, model: string, ctx: LipReadContext): Promise<string> {
  const key = getSecret('anthropic')
  if (!key) throw new AiError('Silent dictation with Claude needs your Claude (Anthropic) API key. Add it in Connections first.')
  const all = ctx.frames ?? []
  if (all.length < 3) throw new AiError('The camera didn’t record enough pictures to read. Try again a little longer.')
  const frames = sampleEvenly(all, CLAUDE_FRAMES)
  const seconds = (ctx.durationMs ?? all.length * 200) / 1000
  const rate = (frames.length / Math.max(seconds, 0.1)).toFixed(1)
  const intro = `These ${frames.length} pictures are frames from that silent video, in order, about ${rate} per second over ${seconds.toFixed(1)} seconds.`
  const body = {
    model,
    max_tokens: 1024,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: intro },
          ...frames.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
          { type: 'text', text: lipReadPrompt(settings.spokenLanguage, settings.vocabulary, ctx).replace('Read the frames at a rate high enough to follow each mouth shape. ', 'Follow the mouth shape from frame to frame. ') }
        ]
      }
    ]
  }
  const t0 = Date.now()
  let res: Response
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180_000)
    })
  } catch (e) {
    throw new AiError(`Claude didn't answer in time (${(e as Error).message}). Try a shorter clip.`)
  }
  if (!res.ok) throw new AiError(explainHttpError('Claude', res.status, await res.text()), res.status)
  const data = (await res.json()) as { content?: { type: string; text?: string }[] }
  console.log(`[silent] Claude (${model}) read ${frames.length} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  const text = (data.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim()
  return text.includes(NOTHING_SAID) ? '' : text
}

async function lipReadAstra(settings: Settings, videoPath: string, mime: string, ctx: LipReadContext): Promise<string> {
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
      model: 'gpt-6.3-astra',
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
    const ask = async (timeoutMs = 180_000): Promise<Response | null> => {
      try {
        return await fetch(`${API}/responses`, {
          method: 'POST',
          headers: { ...auth, 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs)
        })
      } catch (e) {
        if (timeoutMs < 180_000 && (e as Error).name === 'TimeoutError') return null
        throw new AiError(`GPT-6.3 Astra didn't answer in time (${(e as Error).message}). Try a shorter clip.`)
      }
    }
    const t0 = Date.now()
    const patient = !speed.tier
    let answer = await ask(patient ? ACCURATE_PATIENCE_MS : undefined)
    if (!answer) {
      // Taking too long: ask again the fast way.
      console.log(`[silent] still reading after ${ACCURATE_PATIENCE_MS / 1000}s, asking again in Fast mode`)
      ctx.onSlow?.('Taking a while… trying the faster reading')
      body.reasoning = { effort: SPEED.balanced.effort }
      body.service_tier = SPEED.balanced.tier
      answer = await ask()
    }
    res = answer!
    if (res.status === 400 && body.service_tier) {
      // Fast mode isn't on for every OpenAI project: ask again at the standard speed.
      const err = await res.text()
      if (!/service_tier|fast/i.test(err)) throw new AiError(explainHttpError('GPT-6.3 Astra', 400, err), 400)
      delete body.service_tier
      res = (await ask())!
    }
    if (!res.ok) throw new AiError(explainHttpError('GPT-6.3 Astra', res.status, await res.text()), res.status)
    console.log(`[silent] Astra answered in ${((Date.now() - t0) / 1000).toFixed(1)}s (${settings.silent.speed}${body.service_tier ? ', fast mode' : ''}${patient && body.service_tier ? ', after switching' : ''})`)
    const text = responseText(await res.json()).trim()
    return text.includes(NOTHING_SAID) ? '' : text
  } finally {
    // 3. Don't leave the video on OpenAI's servers.
    fetch(`${API}/files/${fileId}`, { method: 'DELETE', headers: auth }).catch(() => {})
  }
}
