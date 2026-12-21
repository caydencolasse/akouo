// Emails a 6-digit sign-in code for the akouo app. Nothing is stored: the code is checked against
// the signed "challenge" this returns, which only akouo's server can make.
const crypto = require('crypto')
const { json, body, EMAIL, cleanEmail, sign, sendEmail, handle } = require('../_lib')

const TEN_MINUTES = 10 * 60_000

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' })
  const email = cleanEmail(body(req).email)
  if (email.length > 254 || !EMAIL.test(email)) return json(res, 400, { error: 'Enter a full email address.' })
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  const nonce = crypto.randomBytes(12).toString('base64url')
  const exp = Date.now() + TEN_MINUTES
  const codeHash = crypto.createHash('sha256').update(`${nonce}:${code}`).digest('base64url')
  const challenge = sign({ kind: 'code', email, exp, nonce, codeHash })
  await sendEmail({
    to: email,
    subject: `Your akouo sign-in code: ${code}`,
    text: `Your akouo sign-in code is ${code}. It works for 10 minutes. If you didn't ask for it, you can ignore this email.`,
    html: `<div style="font-family:Inter,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#1b1b1b;text-align:center"><p style="margin:0 0 8px;font-size:16px">Your akouo sign-in code</p><p style="margin:0 0 16px;font-size:34px;font-weight:700;letter-spacing:6px">${code}</p><p style="margin:0;font-size:14px;color:#555555">It works for 10 minutes. If you didn't ask for it, you can ignore this email.</p></div>`
  })
  json(res, 200, { challenge })
})
