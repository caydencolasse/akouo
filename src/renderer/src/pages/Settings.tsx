import { useEffect, useState, type KeyboardEvent } from 'react'
import { PUSH_TO_TALK_KEYS, type CleanupMode, type RecordingMode } from '@shared/types'
import { SPOKEN_LANGUAGES, UI_LANGUAGES } from '@shared/languages'
import { useT } from '../i18n'
import { keyLabel, shortcutLabel, useApp } from '../state'
import { Card, Notice, PageHeader, Row, Select, Toggle } from '../components/ui'

export function SettingsPage() {
  const t = useT()
  const { settings: s, update } = useApp()
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const [pushAvailable, setPushAvailable] = useState(true)
  const [shortcutError, setShortcutError] = useState(false)
  const platform = window.akouo.app.platform

  useEffect(() => {
    window.akouo.engine.status().then((e) => setPushAvailable(e.pushToTalkAvailable))
    // Labels are only available after microphone permission was granted once.
    navigator.mediaDevices
      .enumerateDevices()
      .then((d) => setMics(d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'default')))
      .catch(() => {})
  }, [])

  const setShortcut = async (accel: string) => {
    const res = await update({ toggleHotkey: accel })
    setShortcutError(!!res && !res.toggleOk)
  }

  const outputOptions = [
    { value: 'same', label: t('set.outputSame') },
    ...SPOKEN_LANGUAGES.filter((l) => l.code !== 'auto').map((l) => ({ value: l.code, label: l.name }))
  ]

  return (
    <div className="page">
      <PageHeader title={t('set.title')} />

      <Card title={t('set.general')}>
        <Row label={t('set.uiLanguage')}>
          <Select value={s.uiLanguage} options={UI_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))} onChange={(uiLanguage) => update({ uiLanguage })} />
        </Row>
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
        <Row label={t('set.launch')}>
          <Toggle checked={s.launchAtLogin} onChange={(launchAtLogin) => update({ launchAtLogin })} />
        </Row>
        <Row label={t('set.overlay')}>
          <Toggle checked={s.showOverlay} onChange={(showOverlay) => update({ showOverlay })} />
        </Row>
        <Row label={t('set.sounds')}>
          <Toggle checked={s.playSounds} onChange={(playSounds) => update({ playSounds })} />
        </Row>
      </Card>

      <Card title={t('set.dictation')}>
        <Row label={t('set.mode')}>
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
          <Row label={t('set.pushKey')} hint={pushAvailable ? undefined : t('set.pushUnavailable')}>
            <Select
              value={s.pushToTalkKey}
              options={PUSH_TO_TALK_KEYS.map((k) => ({ value: k, label: keyLabel(k, platform) }))}
              onChange={(pushToTalkKey) => update({ pushToTalkKey })}
            />
          </Row>
        )}
        {s.recordingMode !== 'push-to-talk' && (
          <Row label={t('set.toggleKey')}>
            <ShortcutInput value={s.toggleHotkey} onChange={setShortcut} />
          </Row>
        )}
        {shortcutError && <Notice kind="warn">{t('set.shortcutFailed')}</Notice>}
        <Row label={t('set.mic')}>
          <Select
            value={s.microphoneId}
            options={[{ value: '', label: t('set.micDefault') }, ...mics.map((m, i) => ({ value: m.deviceId, label: m.label || `Microphone ${i + 1}` }))]}
            onChange={(microphoneId) => update({ microphoneId })}
          />
        </Row>
        <Row label={t('set.language')}>
          <Select value={s.spokenLanguage} options={SPOKEN_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))} onChange={(spokenLanguage) => update({ spokenLanguage })} />
        </Row>
        <Row label={t('set.outputLanguage')} hint={t('set.outputHelp')}>
          <Select value={s.outputLanguage} options={outputOptions} onChange={(outputLanguage) => update({ outputLanguage })} />
        </Row>
        <Row label={t('set.translate')}>
          <Toggle checked={s.translateToEnglish} onChange={(translateToEnglish) => update({ translateToEnglish })} />
        </Row>
      </Card>

      <Card title={t('set.cleanup')}>
        <div className="choice-list">
          {(['off', 'basic', 'ai'] as CleanupMode[]).map((mode) => (
            <label key={mode} className={`choice ${s.cleanupMode === mode ? 'selected' : ''}`}>
              <input type="radio" checked={s.cleanupMode === mode} onChange={() => update({ cleanupMode: mode })} />
              <div>{t(`set.cleanup.${mode}` as never)}</div>
            </label>
          ))}
        </div>
      </Card>

      <Card title={t('set.output')}>
        <Row label={t('set.autoPaste')}>
          <Toggle checked={s.autoPaste} onChange={(autoPaste) => update({ autoPaste })} />
        </Row>
        <Row label={t('set.restoreClipboard')}>
          <Toggle checked={s.restoreClipboard} onChange={(restoreClipboard) => update({ restoreClipboard })} />
        </Row>
        <Row label={t('set.pressEnter')}>
          <Toggle checked={s.pressEnterAfterPaste} onChange={(pressEnterAfterPaste) => update({ pressEnterAfterPaste })} />
        </Row>
      </Card>

      <Card title={t('set.privacy')}>
        <Row label={t('set.keepAudio')}>
          <Toggle checked={s.keepAudio} onChange={(keepAudio) => update({ keepAudio })} />
        </Row>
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
        <div className="button-row">
          <button className="btn ghost" onClick={() => window.akouo.app.openDataFolder()}>
            {t('set.openData')}
          </button>
        </div>
      </Card>
    </div>
  )
}

// Click, then press the key combination you want.
function ShortcutInput({ value, onChange }: { value: string; onChange: (accel: string) => void }) {
  const t = useT()
  const [listening, setListeningState] = useState(false)
  const platform = window.akouo.app.platform
  // While choosing a new shortcut, the current one is switched off so it can't swallow the keys.
  const setListening = (on: boolean) => {
    setListeningState(on)
    void window.akouo.dictation.pauseHotkeys(on)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    e.preventDefault()
    if (e.key === 'Escape') return setListening(false)
    const mods: string[] = []
    if (e.metaKey || e.ctrlKey) mods.push('CommandOrControl')
    if (e.altKey) mods.push('Alt')
    if (e.shiftKey) mods.push('Shift')
    const key = normalizeKey(e.code, e.key)
    if (!key) return // only modifiers so far
    if (!mods.length && !/^F\d+$/.test(key)) return // require a modifier unless it's a function key
    setListening(false)
    onChange([...mods, key].join('+'))
  }

  return (
    <button className={`shortcut ${listening ? 'listening' : ''}`} onClick={() => setListening(true)} onKeyDown={listening ? onKeyDown : undefined} onBlur={() => setListening(false)}>
      {listening ? t('set.recordShortcut') : shortcutLabel(value, platform)}
    </button>
  )
}

function normalizeKey(code: string, key: string): string | null {
  if (/^(Meta|Control|Alt|Shift)/.test(code)) return null
  if (code === 'Space') return 'Space'
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (/^F\d+$/.test(code)) return code
  const map: Record<string, string> = { Period: '.', Comma: ',', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`', Minus: '-', Equal: '=' }
  return map[code] ?? (key.length === 1 ? key.toUpperCase() : null)
}
