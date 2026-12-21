import { useEffect, useState } from 'react'
import type { EngineStatus, HistoryEntry, Stats, StatusEvent } from '@shared/types'
import { countWords } from '@shared/text'
import { useT } from '../i18n'
import { keyLabel, shortcutLabel, timeAgo, useApp } from '../state'
import { Card, Notice, PageHeader } from '../components/ui'
import { Icon } from '../components/Icon'
import { DailySummaryCard } from '../components/DailySummaryCard'

export function Home() {
  const t = useT()
  const { settings, go } = useApp()
  const [stats, setStats] = useState<Stats | null>(null)
  const [recent, setRecent] = useState<HistoryEntry[]>([])
  const [engine, setEngine] = useState<EngineStatus | null>(null)
  const [perms, setPerms] = useState<{ microphone: string; accessibility: boolean } | null>(null)
  const [status, setStatus] = useState<StatusEvent>({ state: 'idle' })
  const [last, setLast] = useState<HistoryEntry | null>(null)
  const [added, setAdded] = useState(0)
  const platform = window.akouo.app.platform

  const refresh = () => {
    window.akouo.history.stats().then(setStats)
    window.akouo.history.list().then((h) => {
      setRecent(h.slice(0, 5))
      setLast((prev) => prev ?? h[0] ?? null)
    })
    window.akouo.engine.status().then(setEngine)
    window.akouo.app.permissions().then(setPerms)
  }

  useEffect(() => {
    refresh()
    const offs = [
      window.akouo.engine.onHotkeys((hotkeys) => setEngine((e) => (e ? { ...e, hotkeys } : e))),
      window.akouo.dictation.onStatus(setStatus),
      window.akouo.history.onAdded((e) => {
        setLast(e)
        setAdded((n) => n + 1)
        refresh()
      })
    ]
    return () => offs.forEach((o) => o())
  }, [settings.speechModel, settings.engine])

  const usingLocal = settings.engine === 'local'
  const steps = [
    usingLocal && { done: !!engine?.engineBinary, label: t('home.setup.engine'), fix: () => go('models') },
    usingLocal && { done: !!engine?.modelPresent, label: t('home.setup.model'), fix: () => go('models') },
    { done: perms?.microphone === 'granted', label: t('home.setup.mic'), fix: () => window.akouo.app.openPrivacySettings('microphone') },
    platform === 'darwin' && {
      done: !!perms?.accessibility,
      label: t('home.setup.access'),
      fix: () => window.akouo.app.requestAccessibility().then(refresh)
    }
  ].filter(Boolean) as { done: boolean; label: string; fix: () => void }[]
  const pending = steps.filter((s) => !s.done)

  const recording = status.state === 'recording'
  const busy = status.state === 'transcribing' || status.state === 'cleaning'
  const howto = t('home.howto', {
    key: settings.recordingMode === 'toggle' ? '—' : keyLabel(settings.pushToTalkKey, platform),
    hotkey: settings.recordingMode === 'push-to-talk' ? '—' : shortcutLabel(settings.toggleHotkey, platform)
  })

  return (
    <div className="page">
      <PageHeader title={t('home.title')} subtitle={howto} />

      {engine && perms && pending.length > 0 && (
        <Card title={t('home.setup')} className="setup">
          <ul className="checklist">
            {steps.map((s) => (
              <li key={s.label} className={s.done ? 'done' : ''}>
                <span className="check">{s.done ? <Icon name="check" size={14} /> : null}</span>
                <span className="grow">{s.label}</span>
                {!s.done && (
                  <button className="btn small" onClick={s.fix}>
                    {t('home.setup.fix')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {engine && <ShortcutWarning engine={engine} />}

      <div className="hero card">
        <button
          className={`mic-button ${recording ? 'recording' : ''} ${busy ? 'busy' : ''}`}
          onClick={() => window.akouo.dictation.toggle()}
          disabled={busy}
          aria-label={recording ? t('home.stop') : t('home.try')}
        >
          <Icon name="mic" size={30} />
        </button>
        <div className="grow">
          <div className="hero-state">{recording ? t('home.stop') : busy ? t(`state.${status.state}` as never) : t('home.try')}</div>
          <div className="muted small">{t('home.lastResult')}</div>
          <div className="last-result">
            {status.state === 'error' ? (
              <Notice kind="error">{status.message}</Notice>
            ) : last?.error ? (
              <Notice kind="error">{last.error}</Notice>
            ) : (
              last?.text || <span className="muted">—</span>
            )}
          </div>
        </div>
      </div>

      {stats && (
        <div className="stats">
          <Stat label={t('home.stats.today')} value={stats.wordsToday.toLocaleString()} />
          <Stat label={t('home.stats.total')} value={stats.totalWords.toLocaleString()} />
          <Stat label={t('home.stats.wpm')} value={String(stats.avgWpm || '—')} />
          <Stat label={t('home.stats.saved')} value={stats.minutesSaved.toLocaleString()} />
        </div>
      )}

      <DailySummaryCard refreshKey={added} />

      <Card>
        <div className="card-head">
          <h2>{t('home.recent')}</h2>
          <button className="btn ghost small" onClick={() => go('history')}>
            {t('home.seeAll')}
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="muted">{t('history.empty')}</p>
        ) : (
          <ul className="recent">
            {recent.map((e) => (
              <li key={e.id}>
                <span className={`grow ${e.error ? 'error-text' : ''}`}>{e.error ?? e.text}</span>
                <span className="muted small nowrap">
                  {t('history.words', { n: countWords(e.text) })} · {timeAgo(e.createdAt, settings.uiLanguage)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat card">
      <div className="stat-value">{value}</div>
      <div className="muted small">{label}</div>
    </div>
  )
}

function ShortcutWarning({ engine }: { engine: EngineStatus }) {
  const t = useT()
  const { settings, go } = useApp()
  const platform = window.akouo.app.platform
  const k = engine.hotkeys
  const wantPush = settings.recordingMode !== 'toggle' && engine.pushToTalkAvailable
  const wantToggle = settings.recordingMode !== 'push-to-talk'
  const needsAccess = wantPush && k.needsAccessibility
  const taken = wantToggle && !k.toggleOk
  if (!needsAccess && !taken) return null
  return (
    <Card title={t('home.keys.title')}>
      {needsAccess && (
        <>
          <Notice kind="warn">{t('home.keys.access', { key: keyLabel(settings.pushToTalkKey, platform) })}</Notice>
          <div className="button-row">
            <button className="btn" onClick={() => window.akouo.app.requestAccessibility()}>
              {t('home.keys.openAccess')}
            </button>
          </div>
        </>
      )}
      {taken && (
        <>
          <Notice kind="warn">{t('home.keys.taken', { hotkey: shortcutLabel(settings.toggleHotkey, platform) })}</Notice>
          <div className="button-row">
            <button className="btn ghost" onClick={() => go('settings')}>
              {t('home.keys.change')}
            </button>
          </div>
        </>
      )}
    </Card>
  )
}
