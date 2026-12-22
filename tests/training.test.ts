import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)

process.env.AKOUO_AUTH_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'https://db.example'
process.env.SUPABASE_PUBLISHABLE_KEY = 'pub'
const register = require('../site/api/training/register.js')
const upload = require('../site/api/training/upload.js')
const { sign } = require('../site/api/_lib.js')

function call(fn: (req: unknown, res: unknown) => Promise<void>, req: Record<string, unknown>) {
  return new Promise<{ status: number; body: any }>((resolve) => {
    const res = { setHeader() {}, status: (status: number) => ({ json: (body: unknown) => resolve({ status, body }) }) }
    void fn({ method: 'POST', headers: {}, ...req }, res)
  })
}
const clip = Buffer.from('fake video').toString('base64')
const sample = { id: 'abc123', createdAt: '2026-12-22T10:00:00Z', language: 'en', model: 'gpt-6.3-astra', read: 'hello', corrected: 'hello there', cropped: true, durationMs: 2100, email: 'leak@example.com' }

afterEach(() => vi.unstubAllGlobals())

describe('sharing clips for training', () => {
  it('stores a clip and only the listed fields', async () => {
    const { body: reg } = await call(register, {})
    const puts: { url: string; body: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: { body: unknown }) => (puts.push({ url, body: init.body }), new Response('{}', { status: 200 }))))
    const r = await call(upload, { headers: { authorization: `Bearer ${reg.token}` }, body: { ext: 'webm', clip, sample, appVersion: '0.2.3' } })
    expect(r.status).toBe(200)
    expect(puts.map((p) => p.url)).toEqual([
      `https://db.example/storage/v1/object/training/${reg.installId}/abc123/clip.webm`,
      `https://db.example/storage/v1/object/training/${reg.installId}/abc123/sample.json`
    ])
    const record = JSON.parse(String(puts[1].body))
    expect(record.corrected).toBe('hello there')
    expect(record).not.toHaveProperty('email')
  })
  it('refuses a sign-in token, a missing token and odd ids', async () => {
    vi.stubGlobal('fetch', vi.fn())
    const app = sign({ kind: 'app', email: 'a@b.co', exp: Date.now() + 1e6 })
    expect((await call(upload, { headers: { authorization: `Bearer ${app}` }, body: { ext: 'webm', clip, sample } })).status).toBe(401)
    expect((await call(upload, { body: { ext: 'webm', clip, sample } })).status).toBe(401)
    const { body: reg } = await call(register, {})
    const bad = await call(upload, { headers: { authorization: `Bearer ${reg.token}` }, body: { ext: 'webm', clip, sample: { ...sample, id: '../x' } } })
    expect(bad.status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })
})
