// Shared helpers for akouo's server: signed tokens, Stripe and Brevo.
// Environment variables (set in Vercel):
//   AKOUO_AUTH_SECRET  signs sign-in codes and app tokens
//   STRIPE_SECRET_KEY  Stripe secret or restricted key (products, prices, coupons, promotion codes,
//                      customers, checkout sessions, subscriptions, billing portal: write)
//   BREVO_API_KEY      sends the sign-in code email
const crypto = require('crypto')

const SITE = 'https://akouo-ai.vercel.app'
const STRIPE_VERSION = '2024-06-20'

// ---------- Plans (keep in step with src/shared/plans.ts) ----------
const PLANS = {
  pro: { name: 'akouo Pro', description: 'Unlimited voice dictation, 50 silent dictations a week, and the akouo MCP connection for your AI tools.', month: 749, year: 5988 },
  ultra: { name: 'akouo Ultra', description: 'Everything in Pro, plus unlimited silent dictation and early access to new features.', month: 1249, year: 11988 }
}
// trialDays is added at checkout; the coupon gives the discount.
// Discount months count from the start of the trial, so they include the free months.
const PROMOS = {
  SILENT: { coupon: 'akouo_silent', plans: ['pro', 'ultra'], intervals: ['month'], trialDays: 30, percent: 50, months: 7, name: 'SILENT: 1 month free, then 50% off for 6 months' },
  FRIEND: { coupon: 'akouo_friend', plans: ['pro', 'ultra'], intervals: ['month', 'year'], trialDays: 0, percent: 100, months: 12, name: 'FRIEND: 1 year free' },
  AUDIOMERSE: { coupon: 'akouo_audiomerse', plans: ['ultra'], intervals: ['month'], trialDays: 90, percent: 25, months: 12, name: 'AUDIOMERSE: 3 months free, then 25% off for 9 months' }
}
const priceKey = (plan, interval) => `akouo_${plan}_${interval}`

// ---------- Requests ----------
function json(res, status, body) {
  res.setHeader('cache-control', 'no-store')
  res.status(status).json(body)
}
function body(req) {
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body)
    } catch {
      return {}
    }
  }
  return req.body || {}
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const cleanEmail = (e) => String(e || '').trim().toLowerCase()

// ---------- Signed values ----------
function secret() {
  const s = process.env.AKOUO_AUTH_SECRET
  if (!s) throw Object.assign(new Error('Sign-in isn’t set up yet.'), { status: 500 })
  return s
}
const b64 = (s) => Buffer.from(s).toString('base64url')
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8')
const mac = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url')
function same(a, b) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}
/** A value nobody can change without the secret. */
function sign(obj) {
  const payload = b64(JSON.stringify(obj))
  return `${payload}.${mac(payload)}`
}
function unsign(token) {
  const [payload, sig] = String(token || '').split('.')
  if (!payload || !sig || !same(sig, mac(payload))) return null
  try {
    return JSON.parse(unb64(payload))
  } catch {
    return null
  }
}
/** The signed-in email from the app's "Authorization: Bearer" token, or null. */
function userFrom(req) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const t = unsign(token)
  if (!t || t.kind !== 'app' || !t.email || Date.now() > t.exp) return null
  return t.email
}

// ---------- Stripe ----------
function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue
    const key = prefix ? `${prefix}[${k}]` : k
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === 'object' ? form(item, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item))))
    else if (typeof v === 'object') form(v, key, out)
    else out.append(key, String(v))
  }
  return out
}
async function stripe(method, path, params) {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw Object.assign(new Error('Billing isn’t set up yet.'), { status: 500 })
  const qs = method === 'GET' && params ? `?${form(params)}` : ''
  const r = await fetch(`https://api.stripe.com/v1${path}${qs}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'stripe-version': STRIPE_VERSION, ...(method !== 'GET' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
    body: method !== 'GET' && params ? form(params).toString() : undefined
  })
  const data = await r.json()
  if (!r.ok) throw Object.assign(new Error(data.error?.message || `Stripe answered ${r.status}`), { status: r.status, stripe: data.error })
  return data
}
async function getOrNull(path) {
  try {
    return await stripe('GET', path)
  } catch (e) {
    if (e.status === 404) return null
    throw e
  }
}

/** Makes sure the akouo products, prices, coupons and promotion codes exist (safe to run again). */
async function ensureCatalog() {
  const prices = {}
  for (const [plan, p] of Object.entries(PLANS)) {
    const id = `akouo_${plan}`
    let product = await getOrNull(`/products/${id}`)
    if (!product) product = await stripe('POST', '/products', { id, name: p.name, description: p.description, tax_code: 'txcd_10103000', metadata: { app: 'akouo', plan } })
    else if (!product.active) await stripe('POST', `/products/${id}`, { active: true })
    for (const interval of ['month', 'year']) {
      const lookup = priceKey(plan, interval)
      const found = await stripe('GET', '/prices', { lookup_keys: [lookup], active: true, limit: 1 })
      let price = found.data[0]
      if (!price || price.unit_amount !== p[interval]) {
        price = await stripe('POST', '/prices', {
          product: id,
          currency: 'usd',
          unit_amount: p[interval],
          recurring: { interval },
          lookup_key: lookup,
          transfer_lookup_key: true,
          tax_behavior: 'exclusive',
          nickname: `${p.name} (${interval === 'month' ? 'monthly' : 'yearly'})`,
          metadata: { app: 'akouo', plan, interval }
        })
      }
      prices[lookup] = price.id
    }
  }
  const promos = {}
  for (const [code, p] of Object.entries(PROMOS)) {
    let coupon = await getOrNull(`/coupons/${p.coupon}`)
    if (!coupon) {
      coupon = await stripe('POST', '/coupons', {
        id: p.coupon,
        name: p.name.slice(0, 40),
        percent_off: p.percent,
        duration: 'repeating',
        duration_in_months: p.months,
        applies_to: { products: p.plans.map((pl) => `akouo_${pl}`) },
        metadata: { app: 'akouo', code }
      })
    }
    const list = await stripe('GET', '/promotion_codes', { code, limit: 1 })
    let promo = list.data[0]
    if (!promo) {
      promo = await stripe('POST', '/promotion_codes', { coupon: p.coupon, code, restrictions: { first_time_transaction: true }, metadata: { app: 'akouo', trial_days: p.trialDays } })
    } else if (!promo.active) {
      promo = await stripe('POST', `/promotion_codes/${promo.id}`, { active: true })
    }
    promos[code] = promo.id
  }
  return { prices, promos }
}

let catalog = null
async function getCatalog() {
  if (!catalog) catalog = await ensureCatalog()
  return catalog
}

async function findCustomer(email) {
  const list = await stripe('GET', '/customers', { email, limit: 1 })
  return list.data[0] || null
}

// ---------- Brevo ----------
async function sendEmail({ to, subject, html, text }) {
  const key = process.env.BREVO_API_KEY
  if (!key) throw Object.assign(new Error('Email isn’t set up yet.'), { status: 500 })
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'akouo', email: 'no-reply@atitan.tech' }, to: [{ email: to }], subject, htmlContent: html, textContent: text })
  })
  if (!r.ok) {
    console.error('brevo send failed', r.status, await r.text())
    throw Object.assign(new Error('Couldn’t send the email. Try again in a minute.'), { status: 502 })
  }
}

function handle(fn) {
  return async (req, res) => {
    try {
      await fn(req, res)
    } catch (e) {
      console.error(e)
      json(res, e.status && e.status < 500 ? 400 : 500, { error: e.message || 'Something went wrong.' })
    }
  }
}

module.exports = { SITE, PLANS, PROMOS, priceKey, json, body, EMAIL, cleanEmail, sign, unsign, same, userFrom, stripe, getCatalog, ensureCatalog, findCustomer, sendEmail, handle }
