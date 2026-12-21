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

export function lipReadPrompt(spokenLanguage: string, vocabulary: string[]): string {
  const lang = spokenLanguage === 'auto' ? '' : ` They are speaking ${languageName(spokenLanguage)}.`
  const words = vocabulary.length ? ` Words they often use: ${vocabulary.slice(0, 60).join(', ')}.` : ''
  return `This silent video shows one person dictating to their computer by mouthing words without sound.${lang}${words}
Read their lips from start to end and write exactly what they said, as finished text with normal punctuation and capitals.
Use the context of the whole clip to settle words that look alike on the lips. Do not describe the video, add notes, or guess beyond what you can read.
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

export async function lipRead(settings: Settings, videoPath: string, mime: string): Promise<string> {
  const key = getSecret('openai')
  if (!key) throw new AiError('Silent dictation uses GPT-6.3 Astra. Add your ChatGPT (OpenAI) API key in Connections first.')
  const auth = { authorization: `Bearer ${key}` }

  // 1. Upload the clip.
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

  try {
    // 2. Ask Astra to read the lips.
    const body = {
      model: settings.silent.model || 'gpt-6.3-astra',
      reasoning: { effort: 'medium' },
      store: false,
      tools: [{ type: 'video_read', execution: 'server' }],
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_video_reference', execution: 'server', file_id: fileId },
            { type: 'input_text', text: lipReadPrompt(settings.spokenLanguage, settings.vocabulary) }
          ]
        }
      ]
    }
    try {
      res = await fetch(`${API}/responses`, {
        method: 'POST',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180_000)
      })
    } catch (e) {
      throw new AiError(`GPT-6.3 Astra didn't answer in time (${(e as Error).message}). Try a shorter clip.`)
    }
    if (!res.ok) throw new AiError(explainHttpError('GPT-6.3 Astra', res.status, await res.text()), res.status)
    const text = responseText(await res.json()).trim()
    return text.includes(NOTHING_SAID) ? '' : text
  } finally {
    // 3. Don't leave the video on OpenAI's servers.
    fetch(`${API}/files/${fileId}`, { method: 'DELETE', headers: auth }).catch(() => {})
  }
}
