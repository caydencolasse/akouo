// Opens Stripe's billing page, where people change plan or card, see invoices, or cancel.
const { SITE, json, userFrom, stripe, findCustomer, handle } = require('../_lib')

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' })
  const email = userFrom(req)
  if (!email) return json(res, 401, { error: 'Please sign in again.' })
  const customer = await findCustomer(email)
  if (!customer) return json(res, 400, { error: 'You don’t have a plan yet.' })
  const session = await stripe('POST', '/billing_portal/sessions', { customer: customer.id, return_url: `${SITE}/billing/done` })
  json(res, 200, { url: session.url })
})
