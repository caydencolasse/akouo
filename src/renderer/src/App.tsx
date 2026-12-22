import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Settings, StatusEvent } from '@shared/types'
import { I18n, makeT, useT } from './i18n'
import { AppContext, useApp, type Page } from './state'
import { Home } from './pages/Home'
import { History } from './pages/History'
import { Dictionary } from './pages/Dictionary'
import { Models } from './pages/Models'
import { Connections } from './pages/Connections'
import { SettingsPage, openSettingsAt } from './pages/Settings'
import { TERMS_VERSION, TRAINING_URL } from '@shared/terms'
import { Icon } from './components/Icon'
import { AkouoMark } from './components/AkouoMark'

const NAV: { id: Page; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'home', icon: 'home' },
  { id: 'history', icon: 'history' },
  { id: 'dictionary', icon: 'book' },
  { id: 'models', icon: 'cpu' },
  { id: 'connections', icon: 'plug' },
  { id: 'settings', icon: 'gear' }
]

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [page, setPage] = useState<Page>('home')

  useEffect(() => {
    document.documentElement.classList.add(`platform-${window.akouo.app.platform}`)
    window.akouo.settings.get().then(setSettings)
    return window.akouo.settings.onChange(setSettings)
  }, [])

  // Apply light / dark theme.
  useEffect(() => {
    if (!settings) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () =>
      (document.documentElement.dataset.theme =
        settings.theme === 'system' ? (mq.matches ? 'dark' : 'light') : settings.theme)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [settings?.theme])

  const update = useCallback(async (patch: Partial<Settings>) => {
    const res = await window.akouo.settings.update(patch)
    setSettings(res.settings)
    return res.hotkeys
  }, [])

  const t = useMemo(() => makeT(settings?.uiLanguage ?? 'en'), [settings?.uiLanguage])
  if (!settings) return null

  return (
    <I18n.Provider value={t}>
      <AppContext.Provider value={{ settings, update, go: setPage }}>
        <div className="shell">
          <aside className="sidebar">
            <div className="brand">
              <AkouoMark height={20} />
              <div className="brand-name">akouo</div>
            </div>
            <nav>
              {NAV.map((n) => (
                <button key={n.id} className={`nav-item ${page === n.id ? 'active' : ''}`} onClick={() => setPage(n.id)}>
                  <Icon name={n.icon} />
                  <span>{t(`nav.${n.id}` as never)}</span>
                </button>
              ))}
            </nav>
            <StatusBadge />
          </aside>
          <main className="content">
            <TermsNotice onSettings={() => { openSettingsAt('privacy'); setPage('settings') }} />
            {page === 'home' && <Home />}
            {page === 'history' && <History />}
            {page === 'dictionary' && <Dictionary />}
            {page === 'models' && <Models />}
            {page === 'connections' && <Connections />}
            {page === 'settings' && <SettingsPage />}
          </main>
        </div>
      </AppContext.Provider>
    </I18n.Provider>
  )
}

function StatusBadge() {
  const t = useT()
  const [status, setStatus] = useState<StatusEvent>({ state: 'idle' })
  useEffect(() => {
    window.akouo.dictation.state().then((state) => setStatus({ state }))
    return window.akouo.dictation.onStatus(setStatus)
  }, [])
  return (
    <div className={`status status-${status.state}`} title={status.message ?? t(`state.${status.state}` as never)}>
      <span className="status-dot" />
      <span className="status-label">{t(`state.${status.state}` as never)}</span>
    </div>
  )
}

// Shown once in the official app: silent dictation clips help train akouo, and where to turn it off.
function TermsNotice({ onSettings }: { onSettings: () => void }) {
  const { settings, update } = useApp()
  const [official, setOfficial] = useState(false)
  useEffect(() => {
    window.akouo.app.buildInfo().then((b) => setOfficial(b.official))
  }, [])
  if (!official || settings.termsSeen >= TERMS_VERSION) return null
  const seen = () => update({ termsSeen: TERMS_VERSION })
  return (
    <div className="terms-notice" role="status">
      <p>
        <strong>Silent dictation helps train akouo.</strong> Under our Terms, clips you make with silent dictation are shared to train akouo’s own
        lip-reading model. Your voice dictations, audio and history stay on this computer. You can turn sharing off anytime.
      </p>
      <div className="terms-notice-actions">
        <button className="btn ghost small" onClick={() => window.akouo.app.openExternal(TRAINING_URL)}>
          Read the terms
        </button>
        <button
          className="btn ghost small"
          onClick={() => {
            seen()
            onSettings()
          }}
        >
          Turn off in Settings
        </button>
        <button className="btn small" onClick={seen}>
          OK
        </button>
      </div>
    </div>
  )
}
