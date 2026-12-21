// Checks a sign-in code and returns the app's token (valid 180 days).
const crypto = require('crypto')
const { json, body, unsign, same, sign, handle } = require('../_lib')

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' })
  const b = body(req)
  const c = unsign(b.challenge)
  const code = String(b.code || '').replace(/\D/g, '')
  if (!c || c.kind !== 'code') return json(res, 400, { error: 'Ask for a new code.' })
  if (Date.now() > c.exp) return json(res, 400, { error: 'That code has expired. Ask for a new one.' })
  const hash = crypto.createHash('sha256').update(`${c.nonce}:${code}`).digest('base64url')
  if (code.length !== 6 || !same(hash, c.codeHash)) return json(res, 400, { error: 'That code isn’t right. Check the email and try again.' })
  const token = sign({ kind: 'app', email: c.email, exp: Date.now() + 180 * 24 * 3600_000 })
  json(res, 200, { token, email: c.email })
})
