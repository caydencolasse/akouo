import { afterEach, describe, expect, it, vi } from 'vitest'

const keys: Record<string, string> = {}
vi.mock('../src/main/store', () => ({ getSecret: (n: string) => keys[n] ?? '' }))
vi.mock('../src/main/apple', () => ({
  appleRespond: async () => 'from apple',
  appleStatus: async () => ({ available: false, reason: 'Apple Intelligence is turned off.' })
}))

import { chat, explainHttpError, rejectedParam, testProvider } from '../src/main/ai'
import { withDefaults } from '../src/shared/defaults'

const settings = withDefaults({})
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

afterEach(() => {
  vi.unstubAllGlobals()
  for (const k of Object.keys(keys)) delete keys[k]
})

describe('AI services', () => {
  it('sends Claude requests in the Anthropic format', async () => {
    keys.anthropic = 'sk-ant'
    const fetchMock = vi.fn(async () => ok({ content: [{ type: 'text', text: 'Hello.' }] }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await chat(settings, 'anthropic', 'edit', 'hello')).toBe('Hello.')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-ant')
    expect(JSON.parse(init.body as string)).toMatchObject({ model: 'claude-haiku-5-5', system: 'edit' })
  })

  it('sends ChatGPT, Gemini and Grok requests in the OpenAI chat format', async () => {
    const fetchMock = vi.fn(async () => ok({ choices: [{ message: { content: 'Done.' } }] }))
    vi.stubGlobal('fetch', fetchMock)
    for (const [id, url] of [
      ['openai', 'https://api.openai.com/v1/chat/completions'],
      ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'],
      ['xai', 'https://api.grok.com/v1/chat/completions']
    ] as const) {
      keys[id] = 'key-' + id
      expect(await chat(settings, id, 'edit', 'hi')).toBe('Done.')
      expect((fetchMock.mock.calls.at(-1) as unknown as [string])[0]).toBe(url)
    }
  })

  it('uses the local server address and chosen model for open-source models', async () => {
    const fetchMock = vi.fn(async () => ok({ choices: [{ message: { content: 'ok' } }] }))
    vi.stubGlobal('fetch', fetchMock)
    const s = withDefaults({ ai: { provider: 'local', models: { local: 'llama3.2' }, baseUrls: { local: 'http://localhost:1234/v1' }, customPrompt: '' } })
    await chat(s, 'local', 'edit', 'hi')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://localhost:1234/v1/chat/completions')
    expect(JSON.parse(init.body as string).model).toBe('llama3.2')
  })

  it('routes Apple Intelligence to the on-device helper', async () => {
    expect(await chat(settings, 'apple', 'edit', 'hi')).toBe('from apple')
  })

  it('asks for a key before calling a cloud service', async () => {
    await expect(chat(settings, 'openai', 'edit', 'hi')).rejects.toThrow('Add your ChatGPT API key')
  })

  it('explains errors in plain words', () => {
    expect(explainHttpError('Groq', 401, '{}')).toBe('Groq rejected the API key. Check the key in Connections.')
    expect(explainHttpError('Claude', 429, '')).toContain('limit')
  })

  it('reports why Apple Intelligence is unavailable', async () => {
    expect(await testProvider(settings, 'apple')).toMatchObject({ ok: false, message: 'Apple Intelligence is turned off.' })
  })
})

describe('model settings the newest models refuse', () => {
  it('never sends temperature to Claude or ChatGPT', async () => {
    keys.anthropic = 'a'
    keys.openai = 'o'
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('anthropic') ? ok({ content: [{ type: 'text', text: 'Hi.' }] }) : ok({ choices: [{ message: { content: 'Hi.' } }] })
    )
    vi.stubGlobal('fetch', fetchMock)
    await chat(settings, 'anthropic', 's', 'u')
    await chat(settings, 'openai', 's', 'u')
    for (const call of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      expect(JSON.parse(call[1].body as string)).not.toHaveProperty('temperature')
    }
  })

  it('leaves temperature out and asks again when another service refuses it', async () => {
    keys.gemini = 'g'
    const bodies: Record<string, unknown>[] = []
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(init.body as string)
      bodies.push(b)
      return 'temperature' in b
        ? new Response(JSON.stringify({ error: { message: "Unsupported value: 'temperature' does not support 0.1 with this model." } }), { status: 400 })
        : ok({ choices: [{ message: { content: 'Fixed.' } }] })
    }))
    expect(await chat(settings, 'gemini', 's', 'u')).toBe('Fixed.')
    expect(bodies).toHaveLength(2)
    expect(await chat(settings, 'gemini', 's', 'u')).toBe('Fixed.')
    expect(bodies).toHaveLength(3) // remembered: no second refusal
  })

  it('recognises the refusals Claude and ChatGPT send', () => {
    expect(rejectedParam('`temperature` is deprecated for this model.')).toBe('temperature')
    expect(rejectedParam("Unsupported value: 'temperature' does not support 0.1 with this model. Only the default (1) value is supported.")).toBe('temperature')
    expect(rejectedParam('invalid x-api-key')).toBeNull()
  })
})

describe('settings from the first version', () => {
  it('moves the old single AI server into "open-source models"', () => {
    const s = withDefaults({ ai: { baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' } } as never)
    expect(s.ai.provider).toBe('local')
    expect(s.ai.models.local).toBe('llama3.2')
    expect(s.ai.baseUrls.local).toBe('http://localhost:11434/v1')
  })
  it('keeps a Groq speech-to-text setup', () => {
    const s = withDefaults({ engine: 'cloud', openaiTranscription: { baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo' } } as never)
    expect(s.transcription.provider).toBe('groq')
    expect(s.engine).toBe('cloud')
  })
})
