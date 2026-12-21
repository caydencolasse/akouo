// Starts a Stripe Checkout for Pro or Ultra, with an optional akouo code (SILENT, FRIEND, AUDIOMERSE).
const { SITE, PLANS, PROMOS, priceKey, json, body, userFrom, stripe, getCatalog, findCustomer, handle } = require('../_lib')

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' })
  const email = userFrom(req)
  if (!email) return json(res, 401, { error: 'Please sign in again.' })
  const b = body(req)
  const plan = String(b.plan)
  const interval = String(b.interval)
  if (!PLANS[plan] || !['month', 'year'].includes(interval)) return json(res, 400, { error: 'Pick Pro or Ultra, monthly or yearly.' })
  const code = String(b.code || '').trim().toUpperCase()
  const promo = code ? PROMOS[code] : null
  if (code && !promo) return json(res, 400, { error: 'That code isn’t valid.' })
  if (promo && !promo.plans.includes(plan)) return json(res, 400, { error: `${code} works with ${promo.plans.map((p) => PLANS[p].name.replace('akouo ', '')).join(' or ')}.` })
  if (promo && !promo.intervals.includes(interval)) return json(res, 400, { error: `${code} works with monthly billing.` })

  const { prices, promos } = await getCatalog()
  let customer = await findCustomer(email)
  if (!customer) customer = await stripe('POST', '/customers', { email, metadata: { app: 'akouo' } })

  // One akouo subscription per person: change plans from the billing page instead.
  const subs = await stripe('GET', '/subscriptions', { customer: customer.id, status: 'all', limit: 20 })
  const current = subs.data.find((s) => ['active', 'trialing', 'past_due'].includes(s.status) && String(s.items.data[0]?.price?.lookup_key || '').startsWith('akouo_'))
  if (current) return json(res, 409, { error: 'You already have a plan. Use “Manage billing” to change it.' })
  if (promo && subs.data.some((s) => String(s.items.data[0]?.price?.lookup_key || '').startsWith('akouo_'))) {
    return json(res, 400, { error: `${code} is for people starting their first akouo plan.` })
  }

  const params = {
    mode: 'subscription',
    customer: customer.id,
    line_items: [{ price: prices[priceKey(plan, interval)], quantity: 1 }],
    success_url: `${SITE}/billing/done`,
    cancel_url: `${SITE}/billing/cancelled`,
    automatic_tax: { enabled: false },
    subscription_data: { metadata: { app: 'akouo', plan, code } },
    metadata: { app: 'akouo', plan, code }
  }
  if (promo) {
    params.discounts = [{ promotion_code: promos[code] }]
    if (promo.trialDays) params.subscription_data.trial_period_days = promo.trialDays
    // FRIEND is free for a year: no card needed up front.
    if (promo.percent === 100) params.payment_method_collection = 'if_required'
  } else {
    params.allow_promotion_codes = false
  }
  const session = await stripe('POST', '/checkout/sessions', params)
  json(res, 200, { url: session.url })
})
