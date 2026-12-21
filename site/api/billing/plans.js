// Makes sure the plans and codes exist in Stripe, and lists them (no personal data).
const { PLANS, PROMOS, json, getCatalog, handle } = require('../_lib')

module.exports = handle(async (_req, res) => {
  const { prices, promos } = await getCatalog()
  json(res, 200, {
    plans: Object.fromEntries(Object.entries(PLANS).map(([id, p]) => [id, { name: p.name, month: p.month / 100, year: p.year / 100 }])),
    prices,
    codes: Object.fromEntries(Object.entries(PROMOS).map(([code, p]) => [code, { name: p.name, ready: !!promos[code] }]))
  })
})
