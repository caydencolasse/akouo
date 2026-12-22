// Stores one shared silent-dictation clip for training akouo's lip-reading model.
// The app sends it only while "Help train akouo's lip reading" is on (see /terms#training).
// Files go to the private Supabase Storage bucket "training", which the public key can add to but
// never list or read. Environment variables (set in Vercel): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY.
const { json, body, unsign, handle } = require('../_lib')

const TYPES = { webm: 'video/webm', mp4: 'video/mp4' }
const MAX_CLIP = 3 * 1024 * 1024
const ID = /^[A-Za-z0-9_-]{6,64}$/
const clean = (v, n) => (typeof v === 'string' ? v.slice(0, n) : null)
const num = (v) => (Number.isFinite(v) ? v : null)

async function put(path, data, type) {
  const r = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/training/${path}`, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${process.env.SUPABASE_PUBLISHABLE_KEY}`, 'content-type': type, 'x-upsert': 'false' },
    body: data
  })
  // 409: already stored (the app retried after a dropped connection).
  if (!r.ok && r.status !== 409) {
    console.error('training upload failed', r.status, await r.text())
    throw Object.assign(new Error('Couldn’t store the clip.'), { status: 502 })
  }
}

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' })
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY) return json(res, 503, { error: 'Sharing isn’t set up yet.' })
  const t = unsign(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''))
  if (!t || t.kind !== 'install' || !ID.test(t.id || '')) return json(res, 401, { error: 'Not allowed.' })

  const b = body(req)
  const s = b.sample || {}
  const type = TYPES[b.ext]
  if (!ID.test(String(s.id || '')) || !type || typeof b.clip !== 'string') return json(res, 400, { error: 'Missing clip.' })
  const clip = Buffer.from(b.clip, 'base64')
  if (!clip.length || clip.length > MAX_CLIP) return json(res, 400, { error: 'Clip is empty or too large.' })

  // Only the fields the terms list are kept.
  const record = {
    id: s.id,
    installId: t.id,
    createdAt: clean(s.createdAt, 40),
    language: clean(s.language, 20),
    model: clean(s.model, 60),
    read: clean(s.read, 5000),
    corrected: clean(s.corrected, 5000),
    practice: !!s.practice,
    cropped: !!s.cropped,
    durationMs: num(s.durationMs),
    appVersion: clean(b.appVersion, 20),
    receivedAt: new Date().toISOString()
  }
  const dir = `${t.id}/${s.id}`
  await put(`${dir}/clip.${b.ext}`, clip, type)
  await put(`${dir}/sample.json`, JSON.stringify(record, null, 2), 'application/json')
  json(res, 200, { ok: true })
})
