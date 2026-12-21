import { useEffect, useState } from 'react'
import type { AccountState } from '@shared/types'
import { PLANS, PLAN_ORDER, findPromo, promoProblem, type Interval, type PlanId } from '@shared/plans'
import { Group, Section, type SettingsSection } from '../pages/Settings'
import { Notice, Row } from './ui'

export function useAccount(): [AccountState | null, (a: AccountState) => void] {
  const [a, setA] = useState<AccountState | null>(null)
  useEffect(() => {
    window.akouo.account.state().then(setA)
    return window.akouo.account.onChange(setA)
  }, [])
  return [a, setA]
}

const date = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '')
const money = (n: number) => `$${n.toFixed(2)}`
const errorText = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

// ---------- Account ----------
export function AccountSection({ go }: { go: (s: SettingsSection) => void }) {
  const [a, setA] = useAccount()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!a) return null

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Account" subtitle="Sign in to use a Pro or Ultra plan on this computer. Signing in only needs your email.">
      {a.email ? (
        <Group>
          <Row label="Email">
            <span className="muted">{a.email}</span>
          </Row>
          <Row label="Plan" hint={a.status === 'trialing' && a.trialEndsAt ? `Free trial until ${date(a.trialEndsAt)}` : undefined}>
            <button className="btn ghost small" onClick={() => go('billing')}>
              {PLANS[a.plan].name}
            </button>
          </Row>
          <div className="button-row">
            <button className="btn ghost" onClick={() => window.akouo.account.signOut().then(setA)}>
              Sign out
            </button>
          </div>
        </Group>
      ) : (
        <Group>
          {step === 'email' ? (
            <form
              className="signin"
              onSubmit={(e) => {
                e.preventDefault()
                void run(async () => {
                  await window.akouo.account.signInStart(email)
                  setStep('code')
                })
              }}
            >
              <label className="field">
                <span>Email</span>
                <input type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <button className="btn" disabled={busy || !email.includes('@')}>
                {busy ? 'Sending…' : 'Email me a code'}
              </button>
            </form>
          ) : (
            <form
              className="signin"
              onSubmit={(e) => {
                e.preventDefault()
                void run(async () => setA(await window.akouo.account.signInVerify(code)))
              }}
            >
              <label className="field">
                <span>Code sent to {email}</span>
                <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
              </label>
              <button className="btn" disabled={busy || code.length !== 6}>
                {busy ? 'Checking…' : 'Sign in'}
              </button>
              <button type="button" className="link" onClick={() => setStep('email')}>
                Use another email
              </button>
            </form>
          )}
          {error && <Notice kind="error">{error}</Notice>}
        </Group>
      )}
      {!a.official && <Notice kind="info">You built akouo yourself from the source code, so everything is unlocked for free. Plans apply only to the downloadable app.</Notice>}
    </Section>
  )
}

// ---------- Plans and Billing ----------
export function BillingSection({ go }: { go: (s: SettingsSection) => void }) {
  const [a, setA] = useAccount()
  const [interval, setInterval] = useState<Interval>('year')
  const [code, setCode] = useState('')
  const [codeOpen, setCodeOpen] = useState(false)
  const [busy, setBusy] = useState<string>('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  if (!a) return null

  const promo = code.trim() ? findPromo(code) : null
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    setError('')
    setInfo('')
    try {
      await fn()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }
  const subscribe = (plan: Exclude<PlanId, 'free'>) =>
    run(plan, async () => {
      if (!a.email) {
        go('account')
        return
      }
      await window.akouo.account.checkout(plan, interval, promo ? promo.code : '')
      setInfo('Checkout opened in your browser. When you’re done, come back here: your plan updates on its own, or click Refresh.')
    })
  const hasPlan = a.plan !== 'free' && a.official
  const usage = a.usage

  return (
    <Section title="Plans and Billing">
      {!a.official && (
        <Notice kind="ok">You built akouo from the source code, so every feature is unlocked, free. These plans apply to the downloadable app.</Notice>
      )}

      <div className="billing-head">
        <div className="segmented" role="tablist" aria-label="Billing period">
          <button role="tab" aria-selected={interval === 'month'} className={interval === 'month' ? 'on' : ''} onClick={() => setInterval('month')}>
            Monthly
          </button>
          <button role="tab" aria-selected={interval === 'year'} className={interval === 'year' ? 'on' : ''} onClick={() => setInterval('year')}>
            Annual
          </button>
        </div>
        {a.email && a.official && (
          <button className="btn ghost small" disabled={!!busy} onClick={() => run('refresh', async () => setA(await window.akouo.account.refresh()))}>
            {busy === 'refresh' ? 'Checking…' : 'Refresh'}
          </button>
        )}
      </div>

      <div className="plan-grid">
        {PLAN_ORDER.map((id) => {
          const p = PLANS[id]
          const price = interval === 'year' ? p.annualPerMonth : p.monthly
          const saving = id !== 'free' ? Math.round((1 - p.annualPerMonth / p.monthly) * 100) : 0
          const current = a.official && a.plan === id
          const codeFits = promo && id !== 'free' && !promoProblem(promo, id, interval)
          return (
            <div key={id} className={`plan ${id === 'pro' ? 'featured' : ''} ${current ? 'current' : ''}`}>
              <div className="plan-top">
                <span className="muted small">{p.tagline}</span>
                {id === 'pro' && <span className="chip">Popular</span>}
              </div>
              <div className="plan-name">{p.name}</div>
              <div className="plan-price">
                {price ? (
                  <>
                    {money(price)} <span className="muted small">/ month</span>
                    {interval === 'year' && saving > 0 && <span className="chip ok">−{saving}%</span>}
                  </>
                ) : (
                  <>$0 <span className="muted small">/ month</span></>
                )}
              </div>
              {id !== 'free' && <div className="muted small plan-bill">{interval === 'year' ? `${money(price * 12)} billed yearly` : 'Billed monthly'}</div>}
              {current ? (
                <button className="btn ghost plan-btn" disabled>
                  Current plan
                </button>
              ) : id === 'free' ? (
                <button className="btn ghost plan-btn" disabled>
                  {hasPlan ? 'Included' : 'Current plan'}
                </button>
              ) : hasPlan ? (
                <button className="btn plan-btn" disabled={!!busy} onClick={() => run('portal', () => window.akouo.account.portal())}>
                  Switch plan
                </button>
              ) : (
                <button className={`btn plan-btn ${id === 'pro' ? '' : 'ghost'}`} disabled={!!busy || !a.official} onClick={() => subscribe(id)}>
                  {busy === id ? 'Opening…' : codeFits ? `Upgrade with ${promo!.code}` : 'Upgrade'}
                </button>
              )}
              {codeFits && <div className="ok small">{promo!.summary}</div>}
              <ul className="plan-features">
                {p.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {info && <Notice kind="info">{info}</Notice>}

      {a.official && (
        <Group title="Promo code">
          {codeOpen || code ? (
            <div className="promo-row">
              <input className="promo-input" placeholder="Enter a code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Promo code" />
              <span className={`small ${promo ? 'ok' : 'muted'}`}>
                {!code ? 'Codes are applied when you pick a plan above.' : promo ? `${promo.code}: ${promo.summary} · ${promo.plans.map((p) => PLANS[p].name).join(' or ')}${promo.intervals.length === 1 ? ', monthly' : ''}` : 'That code isn’t valid.'}
              </span>
            </div>
          ) : (
            <Row label="Have a code?" hint="Codes give free time or a discount on Pro or Ultra.">
              <button className="btn ghost small" onClick={() => setCodeOpen(true)}>
                Enter code
              </button>
            </Row>
          )}
          {promo && hasPlan && <Notice kind="info">Codes are for starting a first plan. You already have one.</Notice>}
          {promo && !a.email && <Notice kind="info">Sign in first, then pick a plan to use your code.</Notice>}
        </Group>
      )}

      {a.official && (
        <Group title="This week">
          <Row label="Words dictated" hint={a.limits.wordsPerWeek ? `Free plan: ${a.limits.wordsPerWeek.toLocaleString()} a week, resets Monday` : 'Unlimited'}>
            <Usage used={usage.words} max={a.limits.wordsPerWeek} />
          </Row>
          <Row label="Silent dictations" hint={a.limits.silentPerWeek ? `${a.limits.silentPerWeek} a week, resets Monday` : 'Unlimited'}>
            <Usage used={usage.silent} max={a.limits.silentPerWeek} />
          </Row>
        </Group>
      )}

      {hasPlan && (
        <Group title="Your plan">
          <Row
            label={`${PLANS[a.plan].name}${a.interval ? `, billed ${a.interval === 'year' ? 'yearly' : 'monthly'}` : ''}`}
            hint={[
              a.status === 'trialing' && a.trialEndsAt ? `Free until ${date(a.trialEndsAt)}` : '',
              a.discount ?? '',
              a.cancelsAt ? `Ends ${date(a.cancelsAt)}` : a.renewsAt ? `Renews ${date(a.renewsAt)}` : '',
              a.status === 'past_due' ? 'Payment failed: update your card' : ''
            ]
              .filter(Boolean)
              .join(' · ')}
          >
            <button className="btn ghost small" disabled={!!busy} onClick={() => run('portal', () => window.akouo.account.portal())}>
              {busy === 'portal' ? 'Opening…' : 'Manage billing'}
            </button>
          </Row>
        </Group>
      )}
      {a.official && !a.email && (
        <Notice kind="info">
          <button className="link" onClick={() => go('account')}>
            Sign in
          </button>{' '}
          to upgrade or use a code.
        </Notice>
      )}
    </Section>
  )
}

function Usage({ used, max }: { used: number; max: number | null }) {
  if (max === null) return <span className="muted small">{used.toLocaleString()} this week</span>
  const pct = Math.min(100, Math.round((used / max) * 100))
  return (
    <div className="usage">
      <div className="usage-bar">
        <span style={{ width: `${pct}%` }} className={pct >= 100 ? 'full' : ''} />
      </div>
      <span className="small muted">
        {used.toLocaleString()} / {max.toLocaleString()}
      </span>
    </div>
  )
}
