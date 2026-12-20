import { useState } from 'react'
import { useT } from '../i18n'
import { useApp } from '../state'
import { Card, PageHeader } from '../components/ui'
import { Icon } from '../components/Icon'

export function Dictionary() {
  const t = useT()
  const { settings, update } = useApp()
  const [word, setWord] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const addWord = () => {
    const words = word.split(',').map((w) => w.trim()).filter(Boolean)
    if (!words.length) return
    void update({ vocabulary: Array.from(new Set([...settings.vocabulary, ...words])) })
    setWord('')
  }
  const addReplacement = () => {
    if (!from.trim() || !to.trim()) return
    void update({ replacements: [...settings.replacements, { from: from.trim(), to: to.trim() }] })
    setFrom('')
    setTo('')
  }

  return (
    <div className="page">
      <PageHeader title={t('dict.title')} />
      <Card title={t('dict.vocab')} help={t('dict.vocabHelp')}>
        <div className="inline-form">
          <input
            value={word}
            onChange={(e) => setWord(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addWord()}
            placeholder={t('dict.vocabPlaceholder')}
          />
          <button className="btn" onClick={addWord}>
            {t('dict.add')}
          </button>
        </div>
        <div className="tags">
          {settings.vocabulary.map((w) => (
            <span key={w} className="tag">
              {w}
              <button aria-label="Remove" onClick={() => update({ vocabulary: settings.vocabulary.filter((v) => v !== w) })}>
                <Icon name="x" size={12} />
              </button>
            </span>
          ))}
        </div>
      </Card>

      <Card title={t('dict.replacements')} help={t('dict.replacementsHelp')}>
        <div className="inline-form">
          <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={t('dict.from')} />
          <span className="arrow">→</span>
          <input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addReplacement()}
            placeholder={t('dict.to')}
          />
          <button className="btn" onClick={addReplacement}>
            {t('dict.add')}
          </button>
        </div>
        <ul className="replacements">
          {settings.replacements.map((r, i) => (
            <li key={`${r.from}-${i}`}>
              <span className="from">“{r.from}”</span>
              <span className="arrow">→</span>
              <span className="to">{r.to}</span>
              <span className="grow" />
              <button
                className="btn ghost small danger"
                onClick={() => update({ replacements: settings.replacements.filter((_, j) => j !== i) })}
              >
                <Icon name="trash" size={14} />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
