// The signed-in person's akouo plan, read from Stripe.
const { json, userFrom, stripe, findCustomer, handle } = require('../_lib')

const RANK = { free: 0, pro: 1, ultra: 2 }
const LIVE = ['active', 'trialing', 'past_due']

module.exports = handle(async (req, res) => {
  const email = userFrom(req)
  if (!email) return json(res, 401, { error: 'Please sign in again.' })
  const free = { plan: 'free', status: null, interval: null, renewsAt: null, trialEndsAt: null, cancelsAt: null, discount: null }
  const customer = await findCustomer(email)
  if (!customer) return json(res, 200, free)
  const subs = await stripe('GET', '/subscriptions', { customer: customer.id, status: 'all', limit: 20, expand: ['data.discount.coupon'] })
  let best = null
  for (const s of subs.data) {
    if (!LIVE.includes(s.status)) continue
    const item = s.items.data[0]
    const plan = item?.price?.metadata?.plan || String(item?.price?.lookup_key || '').split('_')[1]
    if (!RANK[plan]) continue
    if (!best || RANK[plan] > RANK[best.plan]) best = { s, plan, item }
  }
  if (!best) return json(res, 200, free)
  const { s, plan, item } = best
  const ms = (t) => (t ? t * 1000 : null)
  const coupon = s.discount?.coupon
  const discount = coupon ? `${coupon.percent_off}% off${s.discount.end ? ` until ${new Date(s.discount.end * 1000).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}` : ''}` : null
  json(res, 200, {
    plan,
    status: s.status,
    interval: item.price.recurring?.interval || null,
    renewsAt: ms(s.current_period_end),
    trialEndsAt: s.status === 'trialing' ? ms(s.trial_end) : null,
    cancelsAt: s.cancel_at_period_end ? ms(s.current_period_end) : ms(s.cancel_at),
    discount
  })
})
