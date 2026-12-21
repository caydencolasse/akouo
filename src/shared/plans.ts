// akouo's plans. Limits apply only in the official downloadable app; anyone who builds akouo
// from the GitHub source gets everything unlocked, for free.

export type PlanId = 'free' | 'pro' | 'ultra'
export type Interval = 'month' | 'year'

export interface PlanLimits {
  wordsPerWeek: number | null // null = unlimited
  silentPerWeek: number | null
  mcp: boolean // the akouo MCP connection for AI tools
}

export interface Plan {
  id: PlanId
  name: string
  tagline: string
  monthly: number // USD per month, billed monthly
  annualPerMonth: number // USD per month, billed yearly
  limits: PlanLimits
  features: string[]
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    tagline: 'For trying akouo',
    monthly: 0,
    annualPerMonth: 0,
    limits: { wordsPerWeek: 2000, silentPerWeek: 10, mcp: false },
    features: ['2,000 words of dictation a week', '10 silent dictations a week', 'Daily summary with exports', 'Dictionary and replacements', '99 languages supported']
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'For everyday dictation',
    monthly: 7.49,
    annualPerMonth: 4.99,
    limits: { wordsPerWeek: null, silentPerWeek: 50, mcp: true },
    features: ['Unlimited dictation', '50 silent dictations a week', 'MCP connection for your AI tools', 'Priority support']
  },
  ultra: {
    id: 'ultra',
    name: 'Ultra',
    tagline: 'For people who live in akouo',
    monthly: 12.49,
    annualPerMonth: 9.99,
    limits: { wordsPerWeek: null, silentPerWeek: null, mcp: true },
    features: ['Everything in Pro', 'Unlimited silent dictation', 'Early access to new features']
  }
}

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'ultra']

/** Stripe price lookup keys, e.g. akouo_pro_month. */
export function priceKey(plan: Exclude<PlanId, 'free'>, interval: Interval): string {
  return `akouo_${plan}_${interval}`
}

export interface PromoCode {
  code: string
  plans: Exclude<PlanId, 'free'>[]
  intervals: Interval[]
  trialDays: number
  summary: string
}

export const PROMO_CODES: Record<string, PromoCode> = {
  SILENT: { code: 'SILENT', plans: ['pro', 'ultra'], intervals: ['month'], trialDays: 30, summary: '1 month free, then 50% off for 6 months' },
  FRIEND: { code: 'FRIEND', plans: ['pro', 'ultra'], intervals: ['month', 'year'], trialDays: 0, summary: '1 year free' },
  AUDIOMERSE: { code: 'AUDIOMERSE', plans: ['ultra'], intervals: ['month'], trialDays: 90, summary: '3 months free, then 25% off for 9 months' }
}

export function findPromo(code: string): PromoCode | null {
  return PROMO_CODES[code.trim().toUpperCase()] ?? null
}

/** Why a code can't be used with this plan and billing, or null when it can. */
export function promoProblem(promo: PromoCode, plan: PlanId, interval: Interval): string | null {
  if (plan === 'free' || !promo.plans.includes(plan)) {
    return `${promo.code} works with ${promo.plans.map((p) => PLANS[p].name).join(' or ')}.`
  }
  if (!promo.intervals.includes(interval)) return `${promo.code} works with monthly billing.`
  return null
}

/** Monday 00:00 (local time) of the week that contains `t`, as YYYY-MM-DD. */
export function weekKey(t = Date.now()): string {
  const d = new Date(t)
  const day = (d.getDay() + 6) % 7 // Monday = 0
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - day)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}
