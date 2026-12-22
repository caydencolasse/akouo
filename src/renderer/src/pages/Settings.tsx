import { useEffect, useState } from 'react'
import type { CleanupMode, RecordingMode } from '@shared/types'
import { SPOKEN_LANGUAGES, UI_LANGUAGES } from '@shared/languages'
import { AI_PROVIDERS, aiProvider } from '@shared/providers'
import { SILENT_MODELS, silentModel } from '@shared/silentModels'
import { useT } from '../i18n'
import { useApp } from '../state'
import { HoldKeyPicker, ShortcutInput } from '../components/KeyInputs'
import { Icon } from '../components/Icon'
import { Notice, Row, Select, Toggle } from '../components/ui'
import { AccountSection, BillingSection } from '../components/Billing'
import { McpSection } from '../components/McpPanel'
import { PRIVACY_URL, TERMS_URL, TRAINING_URL } from '@shared/terms'
import { Practice } from '../components/Practice'

export type SettingsSection = 'general' | 'system' | 'dictation' | 'silent' | 'mcp' | 'account' | 'billing' | 'privacy'

const GROUPS: { title: string; items: { id: SettingsSection; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] }[] = [
  {
    title: 'Settings',
    items: [
      { id: 'general', label: 'General', icon: 'sliders' },
      { id: 'system', label: 'System', icon: 'laptop' },
      { id: 'dictation', label: 'Dictation', icon: 'mic' },
      { id: 'silent', label: 'Silent dictation', icon: 'eye' },
      { id: 'mcp', label: 'MCP', icon: 'link' }
    ]
  },
  {
    title: 'Account',
    items: [
      { id: 'account', label: 'Account', icon: 'user' },
      { id: 'billing', label: 'Plans and Billing', icon: 'card' },
      { id: 'privacy', label: 'Data and Privacy', icon: 'shield' }
    ]
  }
]

// Remembers the last section between visits.
let lastSection: SettingsSection = 'general'
export function openSettingsAt(section: SettingsSection) {
  lastSection = section
}

export function SettingsPage() {
  const [section, setSectionRaw] = useState<SettingsSection>(lastSection)
  const [version, setVersion] = useState('')
  const setSection = (s: SettingsSection) => {
    lastSection = s
    setSectionRaw(s)
  }
  useEffect(() => {
    window.akouo.app.buildInfo().then((b) => setVersion(b.version))
  }, [])

  return (
    <div className="settings-layout">
      <nav className="settings-nav" aria-label="Settings sections">
        {GROUPS.map((g) => (
          <div key={g.title} className="settings-nav-group">
            <div className="settings-nav-title">{g.title}</div>
            {g.items.map((it) => (
              <button key={it.id} className={`settings-nav-item ${section === it.id ? 'active' : ''}`} onClick={() => setSection(it.id)} aria-current={section === it.id ? 'page' : undefined}>
                <Icon name={it.icon} size={17} />
                <span>{it.label}</span>
              </button>
            ))}
          </div>
        ))}
        <div className="settings-version">akouo {version && `v${version}`}</div>
      </nav>
      <div className="settings-body">
        {section === 'general' && <GeneralSection />}
        {section === 'system' && <SystemSection />}
        {section === 'dictation' && <DictationSection />}
        {section === 'silent' && <SilentSection go={setSection} />}
        {section === 'mcp' && <McpSection go={setSection} />}
        {section === 'account' && <AccountSection go={setSection} />}
        {section === 'billing' && <BillingSection go={setSection} />}
        {section === 'privacy' && <PrivacySection />}
      </div>
    </div>
  )
}

export function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="settings-section">
      <h1 className="settings-title">{title}</h1>
      {subtitle && <p className="settings-subtitle">{subtitle}</p>}
      {children}
    </section>
  )
}

export function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="settings-group">
      {title && <h2 className="settings-group-title">{title}</h2>}
      <div className="settings-card">{children}</div>
    </div>
  )
}

// ---------- General ----------
function GeneralSection() {
  const t = useT()
  const { settings: s, update } = useApp()
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const [pushAvailable, setPushAvailable] = useState(true)
  const [shortcutError, setShortcutError] = useState(false)
  const platform = window.akouo.app.platform

  useEffect(() => {
    window.akouo.engine.status().then((e) => setPushAvailable(e.pushToTalkAvailable))
    navigator.mediaDevices
      .enumerateDevices()
      .then((d) => setMics(d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'default')))
      .catch(() => {})
  }, [])

  const setShortcut = async (accel: string) => {
    const res = await update({ toggleHotkey: accel })
    const ok = !!res && res.toggleOk
    setShortcutError(!ok)
    return ok
  }
  const outputOptions = [
    { value: 'same', label: t('set.outputSame') },
    ...SPOKEN_LANGUAGES.filter((l) => l.code !== 'auto').map((l) => ({ value: l.code, label: l.name }))
  ]

  return (
    <Section title="General">
      <Group title="Shortcuts">
        <Row label={t('set.mode')} hint="Hold a key while you speak, press a shortcut to start and stop, or both.">
          <Select<RecordingMode>
            value={s.recordingMode}
            options={[
              { value: 'both', label: t('set.mode.both') },
              { value: 'push-to-talk', label: t('set.mode.push') },
              { value: 'toggle', label: t('set.mode.toggle') }
            ]}
            onChange={(recordingMode) => update({ recordingMode })}
          />
        </Row>
        {s.recordingMode !== 'toggle' && (
          <div className="row row-stack">
            <div className="row-label">
              <div>{t('set.pushKey')}</div>
              <div className="muted small">{pushAvailable ? 'Hold it and speak. Pick one, or click the last button and press any key.' : t('set.pushUnavailable')}</div>
            </div>
            <HoldKeyPicker value={s.pushToTalkKey} onChange={(pushToTalkKey) => update({ pushToTalkKey })} />
          </div>
        )}
        {s.recordingMode !== 'toggle' && s.pushToTalkKey === 'fn' && platform === 'darwin' && <Notice kind="info">{t('set.fnHint')}</Notice>}
        {s.recordingMode !== 'push-to-talk' && (
          <Row label={t('set.toggleKey')} hint="Press once to start dictating and again to stop.">
            <ShortcutInput value={s.toggleHotkey} onChange={setShortcut} />
          </Row>
        )}
        {shortcutError && <Notice kind="warn">{t('set.shortcutFailed')}</Notice>}
      </Group>

      <Group title="Microphone">
        <Row label={t('set.mic')} hint="Built-in microphones work well. Headsets help in noisy places.">
          <Select
            value={s.microphoneId}
            options={[{ value: '', label: t('set.micDefault') }, ...mics.map((m, i) => ({ value: m.deviceId, label: m.label || `Microphone ${i + 1}` }))]}
            onChange={(microphoneId) => update({ microphoneId })}
          />
        </Row>
      </Group>

      <Group title="Languages">
        <Row label={t('set.language')} hint="Pick yours for the best accuracy, or let akouo detect it.">
          <Select value={s.spokenLanguage} options={SPOKEN_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))} onChange={(spokenLanguage) => update({ spokenLanguage })} />
        </Row>
        <Row label={t('set.outputLanguage')} hint={t('set.outputHelp')}>
          <Select value={s.outputLanguage} options={outputOptions} onChange={(outputLanguage) => update({ outputLanguage })} />
        </Row>
        <Row label={t('set.translate')}>
          <Toggle checked={s.translateToEnglish} onChange={(translateToEnglish) => update({ translateToEnglish })} />
        </Row>
        <Row label={t('set.uiLanguage')} hint="The language of akouo's own windows.">
          <Select value={s.uiLanguage} options={UI_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))} onChange={(uiLanguage) => update({ uiLanguage })} />
        </Row>
      </Group>

      <Group title="Appearance">
        <Row label={t('set.theme')}>
          <Select
            value={s.theme}
            options={[
              { value: 'system', label: t('set.theme.system') },
              { value: 'light', label: t('set.theme.light') },
              { value: 'dark', label: t('set.theme.dark') }
            ]}
            onChange={(theme) => update({ theme })}
          />
        </Row>
      </Group>
    </Section>
  )
}

// ---------- System ----------
function SystemSection() {
  const t = useT()
  const { settings: s, update } = useApp()
  return (
    <Section title="System">
      <Group title="App settings">
        <Row label={t('set.launch')}>
          <Toggle checked={s.launchAtLogin} onChange={(launchAtLogin) => update({ launchAtLogin })} />
        </Row>
        <Row label={t('set.overlay')} hint="The small pill that shows while you dictate.">
          <Toggle checked={s.showOverlay} onChange={(showOverlay) => update({ showOverlay })} />
        </Row>
      </Group>
      <Group title="Sound">
        <Row label={t('set.sounds')}>
          <Toggle checked={s.playSounds} onChange={(playSounds) => update({ playSounds })} />
        </Row>
      </Group>
      <Group title="Pasting">
        <Row label={t('set.autoPaste')} hint="Types your words into the app you were using.">
          <Toggle checked={s.autoPaste} onChange={(autoPaste) => update({ autoPaste })} />
        </Row>
        <Row label={t('set.restoreClipboard')}>
          <Toggle checked={s.restoreClipboard} onChange={(restoreClipboard) => update({ restoreClipboard })} />
        </Row>
        <Row label={t('set.pressEnter')} hint="Handy for chat apps.">
          <Toggle checked={s.pressEnterAfterPaste} onChange={(pressEnterAfterPaste) => update({ pressEnterAfterPaste })} />
        </Row>
      </Group>
    </Section>
  )
}

// ---------- Dictation ----------
function DictationSection() {
  const t = useT()
  const { settings: s, update, go } = useApp()
  // "basic" or the AI service that tidies up your words.
  const cleanupValue = s.cleanupMode === 'ai' ? `ai:${s.ai.provider}` : s.cleanupMode
  const options = [
    { value: 'off', label: 'Off: exactly what you said' },
    { value: 'basic', label: 'Basic: punctuation and fillers, on this computer' },
    ...AI_PROVIDERS.map((p) => {
      const model = s.ai.models[p.id] || p.defaultModel
      const ready = !p.needsKey || s.savedKeys[p.id]
      return { value: `ai:${p.id}`, label: `${p.name}${model && p.id !== 'apple' ? ` · ${model}` : ''}${ready ? '' : ' (add a key)'}` }
    })
  ]
  const choose = (v: string) => {
    if (v === 'off' || v === 'basic') return update({ cleanupMode: v as CleanupMode })
    update({ cleanupMode: 'ai', ai: { ...s.ai, provider: v.slice(3) as typeof s.ai.provider } })
  }
  const p = aiProvider(s.ai.provider)
  const needsKey = s.cleanupMode === 'ai' && p.needsKey && !s.savedKeys[p.id]

  return (
    <Section title="Dictation">
      <Group title="Speech recognition">
        <Row label="Speech engine" hint={s.engine === 'local' ? `On this computer, with the ${s.speechModel} model.` : 'A cloud service turns your speech into text.'}>
          <button className="btn ghost small" onClick={() => go('models')}>
            Change model
          </button>
        </Row>
      </Group>
      <Group title="Text cleanup model">
        <Row label="Model" hint="Tidies up what you said: punctuation, filler words, lists. Apple Foundation Models and local models stay on your computer.">
          <Select value={cleanupValue} options={options} onChange={choose} />
        </Row>
        {needsKey && (
          <Notice kind="warn">
            {p.name} needs an API key.{' '}
            <button className="link" onClick={() => go('connections')}>
              Add it in Connections
            </button>
          </Notice>
        )}
        {s.cleanupMode === 'ai' && (
          <Row label="Model details" hint="Change the exact model or server, and test it.">
            <button className="btn ghost small" onClick={() => go('connections')}>
              Open Connections
            </button>
          </Row>
        )}
      </Group>
    </Section>
  )
}

// ---------- Silent dictation ----------
function SilentSection({ go }: { go: (s: SettingsSection) => void }) {
  const t = useT()
  const { settings: s, update, go: goPage } = useApp()
  const [cams, setCams] = useState<MediaDeviceInfo[]>([])
  const [silentOk, setSilentOk] = useState(true)
  useEffect(() => {
    navigator.mediaDevices
      .enumerateDevices()
      .then((d) => setCams(d.filter((x) => x.kind === 'videoinput')))
      .catch(() => {})
  }, [])
  const setSilent = (patch: Partial<typeof s.silent>) => update({ silent: { ...s.silent, ...patch } })
  const setSilentShortcut = async (hotkey: string) => {
    if (hotkey === s.toggleHotkey) return false
    await setSilent({ hotkey })
    const ok = await window.akouo.app.silentShortcutOk()
    setSilentOk(ok)
    return ok
  }
  const model = silentModel(s.silent.model)
  const [practising, setPractising] = useState(false)
  const keyName = model.provider === 'openai' ? 'ChatGPT (OpenAI)' : 'Claude (Anthropic)'

  return (
    <Section title="Silent dictation" subtitle="Mouth words without sound and akouo reads your lips with the camera. The clip goes to the model you pick below, with your own key, and is deleted after it is read.">
      <Group>
        <Row label={t('silent.enable')}>
          <Toggle checked={s.silent.enabled} onChange={(enabled) => setSilent({ enabled })} />
        </Row>
      </Group>
      {s.silent.enabled && (
        <>
          <Group title="Lip-reading model">
            <Row label="Model" hint={model.input === 'video' ? 'Watches the video of your mouth. The most accurate.' : 'Reads still pictures of your mouth, five a second.'}>
              <Select value={model.id} options={SILENT_MODELS.map((m) => ({ value: m.id, label: m.name }))} onChange={(id) => setSilent({ model: id })} />
            </Row>
            {model.input === 'video' && (
              <Row label={t('silent.speed')} hint={t(`silent.speed.${s.silent.speed}.hint` as never)}>
                <Select
                  value={s.silent.speed}
                  options={[
                    { value: 'fast', label: t('silent.speed.fast') },
                    { value: 'balanced', label: t('silent.speed.balanced') },
                    { value: 'accurate', label: t('silent.speed.accurate') }
                  ]}
                  onChange={(speed) => setSilent({ speed: speed as typeof s.silent.speed })}
                />
              </Row>
            )}
            {!s.savedKeys[model.provider] && (
              <Notice kind="warn">
                {model.name} needs your {keyName} API key.{' '}
                <button className="link" onClick={() => goPage('connections')}>
                  {t('silent.openConnections')}
                </button>
              </Notice>
            )}
          </Group>
          <Group title="Starting it">
            <Row label={t('silent.shortcut')}>
              <ShortcutInput value={s.silent.hotkey} onChange={setSilentShortcut} />
            </Row>
            {!silentOk && <Notice kind="warn">{t('set.shortcutFailed')}</Notice>}
            <Row label={t('silent.voice')} hint={t('silent.voiceHint')}>
              <Toggle checked={s.silent.voiceCommand} onChange={(voiceCommand) => setSilent({ voiceCommand })} />
            </Row>
          </Group>
          <Group title="Camera">
            <Row label={t('silent.camera')}>
              <Select
                value={s.silent.cameraId}
                options={[{ value: '', label: t('silent.cameraDefault') }, ...cams.map((c, i) => ({ value: c.deviceId, label: c.label || `Camera ${i + 1}` }))]}
                onChange={(cameraId) => setSilent({ cameraId })}
              />
            </Row>
            <Row label="Try it" hint="Mouth a sentence without sound, then press the shortcut again.">
              <button className="btn ghost small" onClick={() => window.akouo.dictation.toggleSilent()}>
                {t('silent.try')}
              </button>
            </Row>
          </Group>
          <Group title="Learning">
            <Row label={t('practice.title')} hint={t('practice.hint')}>
              <button className="btn ghost small" onClick={() => setPractising(!practising)}>
                {t(practising ? 'practice.close' : 'practice.open')}
              </button>
            </Row>
            {practising && <Practice />}
            <Row label={t('silent.learn')} hint={t('silent.learnHint')}>
              <Toggle checked={s.silent.learn} onChange={(learn) => setSilent({ learn })} />
            </Row>
            <Row label="Where it's kept" hint="See Data and Privacy for the folder.">
              <button className="btn ghost small" onClick={() => go('privacy')}>
                Data and Privacy
              </button>
            </Row>
          </Group>
        </>
      )}
    </Section>
  )
}

// ---------- Data and Privacy ----------
function PrivacySection() {
  const t = useT()
  const { settings: s, update } = useApp()
  const [learnStats, setLearnStats] = useState<{ clips: number; corrected: number } | null>(null)
  const [share, setShare] = useState<{ official: boolean; installId: string | null } | null>(null)
  useEffect(() => {
    window.akouo.app.learnStats().then(setLearnStats)
    window.akouo.app.shareInfo().then(setShare)
  }, [])
  const sharing = !!share?.official && s.silent.share
  return (
    <Section
      title="Data and Privacy"
      subtitle={
        sharing
          ? 'Your dictations, audio and summaries stay on this computer. Text goes only to the AI services you pick, with your own keys. Silent dictation clips are shared to train akouo (see below).'
          : 'Your dictations, audio and summaries stay on this computer. Text is sent only to the AI services you pick, with your own keys.'
      }
    >
      <Group title="Dictation history">
        <Row label={t('set.historyLimit')}>
          <Select
            value={String(s.historyLimit)}
            options={[
              { value: '0', label: t('set.historyUnlimited') },
              { value: '100', label: '100' },
              { value: '500', label: '500' },
              { value: '2000', label: '2,000' }
            ]}
            onChange={(v) => update({ historyLimit: Number(v) })}
          />
        </Row>
        <Row label={t('set.keepAudio')} hint="Saves the recording of each dictation, so you can listen back.">
          <Toggle checked={s.keepAudio} onChange={(keepAudio) => update({ keepAudio })} />
        </Row>
        <Row label="Data folder" hint="History, summaries and settings.">
          <button className="btn ghost small" onClick={() => window.akouo.app.openDataFolder()}>
            {t('set.openData')}
          </button>
        </Row>
      </Group>
      <Group title="Silent dictation">
        <Row label={t('silent.learn')} hint={t('silent.learnHint')}>
          <Toggle checked={s.silent.learn} onChange={(learn) => update({ silent: { ...s.silent, learn } })} />
        </Row>
        {learnStats && (s.silent.learn || learnStats.clips > 0) && (
          <Row label={t('silent.learnStats', { clips: learnStats.clips, corrected: learnStats.corrected })}>
            <button className="btn ghost small" onClick={() => window.akouo.app.openLearnFolder()}>
              {t('silent.openLearn')}
            </button>
          </Row>
        )}
      </Group>
      <Group title="Help train akouo">
        {share?.official ? (
          <>
            <Row
              label="Help train akouo's lip reading"
              hint="Sends each silent dictation clip, with what akouo read and your correction, to train akouo's own lip-reading model. Clips wait an hour so you can correct them first. Never your voice dictations, audio or history. Turning it off stops sharing right away."
            >
              <Toggle checked={s.silent.share} onChange={(share) => update({ silent: { ...s.silent, share } })} />
            </Row>
            <Row label="Terms of Service" hint={share.installId ? `Your install ID: ${share.installId}. Include it if you ask us to delete clips you shared.` : 'How shared clips are used, kept and deleted.'}>
              <button className="btn ghost small" onClick={() => window.akouo.app.openExternal(TRAINING_URL)}>
                Read the terms
              </button>
            </Row>
            <Row label="Privacy Policy" hint="What akouo collects, who it's shared with, and your rights.">
              <button className="btn ghost small" onClick={() => window.akouo.app.openExternal(PRIVACY_URL)}>
                Read the policy
              </button>
            </Row>
          </>
        ) : (
          <Row label="Nothing is shared" hint="This copy of akouo was built from the source code, so it never sends clips to akouo.">
            <button className="btn ghost small" onClick={() => window.akouo.app.openExternal(TERMS_URL)}>
              Terms
            </button>
          </Row>
        )}
      </Group>
    </Section>
  )
}
