// Your akouo account, plan and weekly usage.
// Plan limits apply only in the official downloadable app (built by akouo's release workflow with
// MAIN_VITE_AKOUO_OFFICIAL=1). A copy built from the GitHub source has everything unlocked.
import { shell } from 'electron'
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { PLANS, type Interval, type PlanId, findPromo, promoProblem, weekKey } from '@shared/plans'
import { dataDir, getSecret, setSecret } from './store'
import type { AccountState } from '@shared/types'
export type { AccountState }

export const OFFICIAL = import.meta.env.MAIN_VITE_AKOUO_OFFICIAL === '1'
const API = (import.meta.env.MAIN_VITE_AKOUO_API as string | undefined) || 'https://akouo-ai.vercel.app'

interface Saved {
  email: string | null
  plan: PlanId
  status: string | null
  interval: Interval | null
  renewsAt: number | null
  trialEndsAt: number | null
  cancelsAt: number | null
  discount: string | null
  checkedAt: number | null
  usage: { week: string; words: number; silent: number }
}

const file = () => join(dataDir(), 'account.json')
const EMPTY: Saved = { email: null, plan: 'free', status: null, interval: null, renewsAt: null, trialEndsAt: null, cancelsAt: null, discount: null, checkedAt: null, usage: { week: weekKey(), words: 0, silent: 0 } }

function load(): Saved {
  try {
    if (existsSync(file())) return { ...EMPTY, ...JSON.parse(readFileSync(file(), 'utf8')) }
  } catch {
    /* start fresh */
  }
  return { ...EMPTY }
}
function save(s: Saved) {
  writeFileSync(file(), JSON.stringify(s, null, 2))
}

let onChange: ((s: AccountState) => void) | null = null
export function onAccountChange(fn: (s: AccountState) => void) {
  onChange = fn
}
function changed(s: Saved) {
  save(s)
  onChange?.(view(s))
}

// A plan paid for keeps working offline for 10 days after the last check.
const OFFLINE_GRACE = 10 * 24 * 3600_000
function effectivePlan(s: Saved): PlanId {
  if (!OFFICIAL) return 'ultra'
  if (s.plan === 'free' || !s.checkedAt) return 'free'
  if (Date.now() - s.checkedAt > OFFLINE_GRACE) return 'free'
  return s.plan
}

function view(s: Saved): AccountState {
  const week = weekKey()
  const usage = s.usage.week === week ? s.usage : { week, words: 0, silent: 0 }
  const limits = OFFICIAL ? PLANS[effectivePlan(s)].limits : { wordsPerWeek: null, silentPerWeek: null, mcp: true }
  return { official: OFFICIAL, ...s, plan: effectivePlan(s), usage, limits }
}

export function accountState(): AccountState {
  return view(load())
}

// ---------- Limits ----------
export type LimitCheck = { ok: true } | { ok: false; message: string }

export function canDictate(): LimitCheck {
  const a = accountState()
  if (a.limits.wordsPerWeek !== null && a.usage.words >= a.limits.wordsPerWeek) {
    return { ok: false, message: `You’ve used this week’s ${a.limits.wordsPerWeek.toLocaleString()} free words. Upgrade in Settings → Plans and Billing, or enter a code.` }
  }
  return { ok: true }
}

export function canSilent(): LimitCheck {
  const a = accountState()
  if (a.limits.silentPerWeek !== null && a.usage.silent >= a.limits.silentPerWeek) {
    return { ok: false, message: `You’ve used this week’s ${a.limits.silentPerWeek} silent dictations. Upgrade in Settings → Plans and Billing for more.` }
  }
  return { ok: true }
}

export function canUseMcp(): boolean {
  return accountState().limits.mcp
}

export function recordUsage(kind: 'words' | 'silent', amount: number) {
  const s = load()
  const week = weekKey()
  if (s.usage.week !== week) s.usage = { week, words: 0, silent: 0 }
  s.usage[kind] += amount
  changed(s)
}

// ---------- Talking to akouo's server ----------
async function call<T>(path: string, body?: unknown, token?: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000)
    })
  } catch {
    throw new Error('Couldn’t reach akouo’s server. Check your internet connection.')
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error || `akouo’s server answered ${res.status}.`)
  return data
}

let pendingChallenge: { email: string; challenge: string } | null = null

/** Emails a sign-in code. */
export async function signInStart(email: string): Promise<void> {
  const r = await call<{ challenge: string }>('/api/auth/start', { email })
  pendingChallenge = { email: email.trim().toLowerCase(), challenge: r.challenge }
}

export async function signInVerify(code: string): Promise<AccountState> {
  if (!pendingChallenge) throw new Error('Ask for a new code first.')
  const r = await call<{ token: string; email: string }>('/api/auth/verify', { challenge: pendingChallenge.challenge, code })
  pendingChallenge = null
  setSecret('akouo-account', r.token)
  const s = load()
  s.email = r.email
  save(s)
  return refreshPlan()
}

export function signOut(): AccountState {
  setSecret('akouo-account', '')
  const s = load()
  changed({ ...EMPTY, usage: s.usage })
  return accountState()
}

interface StatusReply {
  plan: PlanId
  status: string | null
  interval: Interval | null
  renewsAt: number | null
  trialEndsAt: number | null
  cancelsAt: number | null
  discount: string | null
}

export async function refreshPlan(): Promise<AccountState> {
  const token = getSecret('akouo-account')
  if (!token) return accountState()
  try {
    const r = await call<StatusReply>('/api/billing/status', undefined, token)
    const s = load()
    changed({ ...s, ...r, checkedAt: Date.now() })
  } catch (e) {
    if (/sign in again/i.test((e as Error).message)) signOut()
    throw e
  }
  return accountState()
}

/** Opens Stripe Checkout in the browser. */
export async function checkout(plan: Exclude<PlanId, 'free'>, interval: Interval, code = ''): Promise<void> {
  const token = getSecret('akouo-account')
  if (!token) throw new Error('Sign in first.')
  const promo = code.trim() ? findPromo(code) : null
  if (code.trim() && !promo) throw new Error('That code isn’t valid.')
  if (promo) {
    const problem = promoProblem(promo, plan, interval)
    if (problem) throw new Error(problem)
  }
  const r = await call<{ url: string }>('/api/billing/checkout', { plan, interval, code: promo?.code ?? '' }, token)
  await shell.openExternal(r.url)
}

/** Opens Stripe's billing page (change plan, card, cancel). */
export async function openPortal(): Promise<void> {
  const token = getSecret('akouo-account')
  if (!token) throw new Error('Sign in first.')
  const r = await call<{ url: string }>('/api/billing/portal', {}, token)
  await shell.openExternal(r.url)
}

// Re-check the plan now and then, so renewals and cancellations show up.
export function startPlanChecks() {
  if (!OFFICIAL) return
  const tick = () => void refreshPlan().catch(() => {})
  setTimeout(tick, 5_000)
  setInterval(tick, 6 * 3600_000)
}
