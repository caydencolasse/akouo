// Saves a request for access to the akouo GitHub repo in Supabase (table public.access_requests).
// The website's key can only add rows: it can't read, change or delete the list.
// Environment variables (set in Vercel): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST')
    return res.status(405).json({ error: 'Use POST.' })
  }
  const body = typeof req.body === 'string' ? safeJson(req.body) : req.body || {}
  // Bots fill in the hidden "company" field; pretend it worked and save nothing.
  if (body.company) return res.status(200).json({ ok: true })
  const email = String(body.email || '').trim()
  if (email.length > 254 || !EMAIL.test(email)) return res.status(400).json({ error: 'Enter a full email address.' })

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return res.status(500).json({ error: 'The sign-up list isn’t set up yet.' })

  const r = await fetch(`${url}/rest/v1/access_requests`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify({ email, source: 'landing-page' })
  })
  // 409: already on the list, which is fine.
  if (r.ok || r.status === 409) return res.status(200).json({ ok: true })
  console.error('supabase insert failed', r.status, await r.text())
  return res.status(502).json({ error: 'Couldn’t save your email.' })
}

function safeJson(s) {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}
