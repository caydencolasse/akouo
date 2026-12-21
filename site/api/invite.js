// Called by Supabase when a row in public.access_requests is marked invited.
// Adds that email to the Brevo list "akouo repo access"; a Brevo automation on that list
// sends the GitHub repo email.
// Environment variables (set in Vercel): INVITE_WEBHOOK_SECRET, BREVO_API_KEY, BREVO_LIST_ID.
const crypto = require('crypto')

module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST')
    return res.status(405).json({ error: 'Use POST.' })
  }
  const secret = process.env.INVITE_WEBHOOK_SECRET
  if (!secret || !sameText(String(req.headers['x-akouo-secret'] || ''), secret)) {
    return res.status(401).json({ error: 'Not allowed.' })
  }
  const key = process.env.BREVO_API_KEY
  const listId = Number(process.env.BREVO_LIST_ID)
  if (!key || !listId) return res.status(500).json({ error: 'Brevo isn’t set up yet.' })

  const body = typeof req.body === 'string' ? safeJson(req.body) : req.body || {}
  const email = String(body.email || '').trim()
  if (!email) return res.status(400).json({ error: 'No email.' })

  const r = await fetch('https://api.brevo.com/v3/contacts', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ email, listIds: [listId], updateEnabled: true, attributes: { SIGNUP_SOURCE: 'akouo landing page' } })
  })
  if (r.ok) return res.status(200).json({ ok: true })
  const text = await r.text()
  console.error('brevo contact failed', r.status, text)
  return res.status(502).json({ error: 'Brevo refused the contact.', status: r.status })
}

function sameText(a, b) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

function safeJson(s) {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}
