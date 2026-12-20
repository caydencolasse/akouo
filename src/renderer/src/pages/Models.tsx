import { useEffect, useState } from 'react'
import type { EngineStatus, ModelState } from '@shared/types'
import { useT } from '../i18n'
import { useApp } from '../state'
import { Card, Meter, Notice, PageHeader } from '../components/ui'
import { Icon } from '../components/Icon'

const RELEASES = 'https://github.com/ggml-org/whisper.cpp/releases'

export function Models() {
  const t = useT()
  const { settings, update } = useApp()
  const [models, setModels] = useState<ModelState[]>([])
  const [engine, setEngine] = useState<EngineStatus | null>(null)
  const [error, setError] = useState('')
  const platform = window.akouo.app.platform

  const refresh = () => {
    window.akouo.models.list().then(setModels)
    window.akouo.engine.status().then(setEngine)
  }

  useEffect(() => {
    refresh()
    const offs = [
      window.akouo.models.onProgress(({ id, progress }) =>
        setModels((prev) => prev.map((m) => (m.id === id ? { ...m, downloading: progress < 1, progress } : m)))
      ),
      window.akouo.models.onChange((m) => {
        setModels(m)
        window.akouo.engine.status().then(setEngine)
      })
    ]
    return () => offs.forEach((o) => o())
  }, [settings.whisperBinaryPath, settings.whisperModel])

  const download = async (id: string) => {
    setError('')
    setModels((prev) => prev.map((m) => (m.id === id ? { ...m, downloading: true, progress: 0 } : m)))
    const res = await window.akouo.models.download(id)
    if (!res.ok && res.message && !/abort/i.test(res.message)) setError(res.message)
    // Pick the first model you download automatically.
    if (res.ok && !models.some((m) => m.downloaded)) await update({ whisperModel: id })
  }

  const pickBinary = async () => {
    const path = await window.akouo.app.pickFile('Choose whisper-cli')
    if (path) await update({ whisperBinaryPath: path })
  }

  const how = platform === 'darwin' ? t('models.engineHowMac') : platform === 'win32' ? t('models.engineHowWin') : t('models.engineHowLinux')

  return (
    <div className="page">
      <PageHeader title={t('models.title')} subtitle={t('models.help')} />

      {settings.engine === 'whispercpp' && (
        <Card title={t('models.engine')}>
          {engine?.whisperBinary ? (
            <Notice kind="ok">
              {t('models.engineFound', { path: engine.whisperBinary })}
              {engine.whisperVersion && engine.whisperVersion !== 'unknown' ? ` (v${engine.whisperVersion})` : ''}
            </Notice>
          ) : (
            <>
              <Notice kind="warn">{t('models.engineMissing')}</Notice>
              <p className="muted">{how}</p>
            </>
          )}
          <div className="button-row">
            <button className="btn ghost" onClick={pickBinary}>
              whisper-cli…
            </button>
            <button className="btn ghost" onClick={() => window.akouo.app.openExternal(RELEASES)}>
              {t('models.openReleases')}
            </button>
            <button className="btn ghost" onClick={refresh}>
              <Icon name="refresh" size={14} /> {t('models.recheck')}
            </button>
          </div>
        </Card>
      )}

      {error && <Notice kind="error">{error}</Notice>}

      <div className="model-grid">
        {models.map((m) => {
          const active = settings.whisperModel === m.id
          return (
            <div key={m.id} className={`model card ${active ? 'active' : ''}`}>
              <div className="model-head">
                <h3>{m.name}</h3>
                {m.recommended && <span className="chip accent">{t('models.recommended')}</span>}
              </div>
              <div className="muted small">
                {m.sizeMB >= 1000 ? `${(m.sizeMB / 1024).toFixed(1)} GB` : `${m.sizeMB} MB`} ·{' '}
                {m.multilingual ? (
                  <>
                    <Icon name="globe" size={12} /> {t('models.multilingual')}
                  </>
                ) : (
                  t('models.englishOnly')
                )}
              </div>
              <div className="model-meters small">
                <span>{t('models.speed')}</span> <Meter value={m.speed} />
                <span>{t('models.accuracy')}</span> <Meter value={m.accuracy} />
              </div>
              {m.downloading ? (
                <div className="progress-row">
                  <div className="progress">
                    <div style={{ width: `${Math.round(m.progress * 100)}%` }} />
                  </div>
                  <span className="small">{Math.round(m.progress * 100)}%</span>
                  <button className="btn ghost small" onClick={() => window.akouo.models.cancel(m.id)}>
                    {t('models.cancel')}
                  </button>
                </div>
              ) : m.downloaded ? (
                <div className="button-row">
                  {active ? (
                    <span className="chip ok">
                      <Icon name="check" size={12} /> {t('models.active')}
                    </span>
                  ) : (
                    <button className="btn small" onClick={() => update({ whisperModel: m.id })}>
                      {t('models.use')}
                    </button>
                  )}
                  <button className="btn ghost small danger" onClick={() => window.akouo.models.remove(m.id).then(setModels)}>
                    {t('models.delete')}
                  </button>
                </div>
              ) : (
                <button className="btn small" onClick={() => download(m.id)}>
                  <Icon name="download" size={14} /> {t('models.download')}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
