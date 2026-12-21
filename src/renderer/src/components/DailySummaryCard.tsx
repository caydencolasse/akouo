import { useEffect, useMemo, useState } from 'react'
import { markdownToHtml, type DailySummary, type ExportFormat } from '@shared/summary'
import { aiProvider } from '@shared/providers'
import { useT } from '../i18n'
import { timeAgo, useApp } from '../state'
import { Card, Notice } from './ui'
import { Icon } from './Icon'

type State = Awaited<ReturnType<typeof window.akouo.summary.state>>

// Today's summary on Home: what you said today, written by the AI you picked, with exports.
export function DailySummaryCard({ refreshKey }: { refreshKey: number }) {
  const t = useT()
  const { settings } = useApp()
  const [state, setState] = useState<State | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const provider = aiProvider(settings.ai.provider)

  const load = () => window.akouo.summary.state().then(setState)
  useEffect(() => {
    load()
  }, [refreshKey])

  const make = async () => {
    setBusy(true)
    setError('')
    try {
      const summary: DailySummary = await window.akouo.summary.make()
      setState((s) => (s ? { ...s, summary, stale: false, entryCount: summary.entryCount } : s))
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setBusy(false)
    }
  }

  // On-device AI costs nothing, so a first summary is written by itself once there is something to summarise.
  useEffect(() => {
    if (state && state.entryCount > 0 && !state.summary && provider.onDevice && !busy) make()
  }, [state?.day, state?.entryCount, !!state?.summary])

  const exportAs = async (f: ExportFormat) => {
    if (!state) return
    setError('')
    try {
      const path = await window.akouo.summary.export(state.day, f)
      if (path) {
        setSaved(t('summary.saved', { file: path.split(/[\\/]/).pop() ?? path }))
        setTimeout(() => setSaved(''), 4000)
        load()
      }
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }

  const html = useMemo(() => (state?.summary ? markdownToHtml(state.summary.markdown) : ''), [state?.summary?.markdown])
  if (!state) return null
  const s = state.summary

  return (
    <Card className="daily-summary">
      <div className="card-head">
        <h2>{t('summary.title')}</h2>
        {state.entryCount > 0 && (
          <button className="btn ghost small" onClick={make} disabled={busy}>
            <Icon name="refresh" size={14} />
            {busy ? t('summary.writing') : s ? t('summary.update') : t('summary.make')}
          </button>
        )}
      </div>

      {state.entryCount === 0 ? (
        <p className="muted">{t('summary.empty')}</p>
      ) : !s ? (
        <p className="muted">{busy ? t('summary.writingWith', { name: provider.name }) : t('summary.ready', { n: state.entryCount })}</p>
      ) : (
        <>
          <p className="muted small summary-meta">
            {s.source === 'ai' ? t('summary.by', { name: s.provider ?? provider.name }) : t('summary.basic')} ·{' '}
            {t('summary.covers', { n: s.entryCount, words: s.wordCount.toLocaleString() })} · {timeAgo(s.createdAt, settings.uiLanguage)}
          </p>
          {state.stale && <Notice kind="info">{t('summary.stale', { n: state.entryCount - s.entryCount })}</Notice>}
          {s.note && <Notice kind="warn">{s.note}</Notice>}
          <div className="summary-body" dangerouslySetInnerHTML={{ __html: html }} />
        </>
      )}

      {error && <Notice kind="error">{error}</Notice>}

      {state.entryCount > 0 && (
        <div className="button-row export-row">
          <span className="muted small">{t('summary.export')}</span>
          {(['md', 'txt', 'pdf'] as ExportFormat[]).map((f) => (
            <button key={f} className="btn ghost small" onClick={() => exportAs(f)} disabled={busy}>
              <Icon name="download" size={14} />.{f}
            </button>
          ))}
          {saved && <span className="muted small">{saved}</span>}
        </div>
      )}
    </Card>
  )
}
