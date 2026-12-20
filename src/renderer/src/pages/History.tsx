import { useEffect, useMemo, useState } from 'react'
import type { HistoryEntry } from '@shared/types'
import { languageName } from '@shared/languages'
import { countWords } from '@shared/text'
import { useT } from '../i18n'
import { useApp } from '../state'
import { PageHeader, Select } from '../components/ui'
import { Icon } from '../components/Icon'

export function History() {
  const t = useT()
  const { settings } = useApp()
  const [items, setItems] = useState<HistoryEntry[]>([])
  const [query, setQuery] = useState('')
  const [lang, setLang] = useState('all')

  useEffect(() => {
    window.akouo.history.list().then(setItems)
    return window.akouo.history.onAdded((e) => setItems((prev) => [e, ...prev]))
  }, [])

  const languages = useMemo(() => Array.from(new Set(items.map((i) => i.language).filter(Boolean))), [items])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(
      (i) =>
        (lang === 'all' || i.language === lang) &&
        (!q || i.text.toLowerCase().includes(q) || i.rawText.toLowerCase().includes(q))
    )
  }, [items, query, lang])

  // Group by calendar day.
  const groups = useMemo(() => {
    const map = new Map<string, HistoryEntry[]>()
    for (const i of filtered) {
      const day = new Date(i.createdAt).toLocaleDateString(settings.uiLanguage, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
      map.set(day, [...(map.get(day) ?? []), i])
    }
    return [...map.entries()]
  }, [filtered, settings.uiLanguage])

  const remove = async (id: string) => {
    await window.akouo.history.remove([id])
    setItems((prev) => prev.filter((p) => p.id !== id))
  }
  const recleanup = async (id: string) => {
    const updated = await window.akouo.history.recleanup(id)
    if (updated) setItems((prev) => prev.map((p) => (p.id === id ? updated : p)))
  }
  const clearAll = async () => {
    if (!confirm(t('history.clearConfirm'))) return
    await window.akouo.history.remove('all')
    setItems([])
  }

  const exportAs = (format: 'md' | 'csv' | 'json') => {
    const rows = filtered.filter((i) => !i.error)
    let body = ''
    if (format === 'json') body = JSON.stringify(rows, null, 2)
    else if (format === 'csv') {
      const esc = (s: string) => `"${s.replace(/"/g, '""')}"`
      body = ['date,language,words,text', ...rows.map((r) => [new Date(r.createdAt).toISOString(), r.language, countWords(r.text), esc(r.text)].join(','))].join('\n')
    } else body = rows.map((r) => `## ${new Date(r.createdAt).toLocaleString()}\n\n${r.text}\n`).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/plain' }))
    a.download = `akouo-history.${format}`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="page">
      <PageHeader
        title={t('history.title')}
        actions={
          <>
            <Select
              value={'' as string}
              options={[
                { value: '', label: t('history.export') },
                { value: 'md', label: 'Markdown (.md)' },
                { value: 'csv', label: 'Spreadsheet (.csv)' },
                { value: 'json', label: 'JSON' }
              ]}
              onChange={(v) => v && exportAs(v as 'md' | 'csv' | 'json')}
            />
            <button className="btn danger ghost" onClick={clearAll} disabled={!items.length}>
              {t('history.clear')}
            </button>
          </>
        }
      />
      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={16} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('history.search')} />
        </div>
        <Select
          value={lang}
          options={[{ value: 'all', label: t('history.filterAll') }, ...languages.map((l) => ({ value: l, label: languageName(l) }))]}
          onChange={setLang}
        />
      </div>

      {groups.length === 0 && <p className="muted empty">{t('history.empty')}</p>}
      {groups.map(([day, list]) => (
        <section key={day} className="day">
          <h3 className="day-title">{day}</h3>
          {list.map((e) => (
            <HistoryItem key={e.id} entry={e} onDelete={() => remove(e.id)} onRecleanup={() => recleanup(e.id)} />
          ))}
        </section>
      ))}
    </div>
  )
}

function HistoryItem({ entry, onDelete, onRecleanup }: { entry: HistoryEntry; onDelete: () => void; onRecleanup: () => void }) {
  const t = useT()
  const { settings } = useApp()
  const [showRaw, setShowRaw] = useState(false)
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await window.akouo.app.copy(entry.text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }
  const time = new Date(entry.createdAt).toLocaleTimeString(settings.uiLanguage, { hour: 'numeric', minute: '2-digit' })

  return (
    <article className={`entry card ${entry.error ? 'entry-error' : ''}`}>
      <div className="entry-meta muted small">
        <span>{time}</span>
        {entry.language && entry.language !== 'auto' && <span className="chip">{languageName(entry.language)}</span>}
        {!entry.error && <span>{t('history.words', { n: countWords(entry.text) })}</span>}
        <span>{(entry.durationMs / 1000).toFixed(1)}s</span>
        {entry.pasted && <span className="chip ok">{t('history.pasted')}</span>}
      </div>
      <p className="entry-text">{entry.error ?? entry.text}</p>
      {entry.note && <p className="entry-note small">{entry.note}</p>}
      {showRaw && entry.rawText && <p className="entry-raw muted">{entry.rawText}</p>}
      {!entry.error && (
        <div className="entry-actions">
          <button className="btn ghost small" onClick={copy}>
            <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? t('history.copied') : t('history.copy')}
          </button>
          {entry.rawText && entry.rawText !== entry.text && (
            <button className="btn ghost small" onClick={() => setShowRaw(!showRaw)}>
              {showRaw ? t('history.hideRaw') : t('history.showRaw')}
            </button>
          )}
          <button className="btn ghost small" onClick={onRecleanup}>
            <Icon name="refresh" size={14} /> {t('history.recleanup')}
          </button>
          <span className="grow" />
          <button className="btn ghost small danger" onClick={onDelete}>
            <Icon name="trash" size={14} /> {t('history.delete')}
          </button>
        </div>
      )}
      {entry.error && (
        <div className="entry-actions">
          <span className="grow" />
          <button className="btn ghost small danger" onClick={onDelete}>
            <Icon name="trash" size={14} /> {t('history.delete')}
          </button>
        </div>
      )}
    </article>
  )
}
