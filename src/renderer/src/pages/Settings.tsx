import { useEffect, useState } from 'react'
import type { CleanupMode, RecordingMode } from '@shared/types'
import { SPOKEN_LANGUAGES, UI_LANGUAGES } from '@shared/languages'
import { useT } from '../i18n'
import { useApp } from '../state'
import { HoldKeyPicker, ShortcutInput } from '../components/KeyInputs'
import { Card, Notice, PageHeader, Row, Select, Toggle } from '../components/ui'

export function SettingsPage() {
  const t = useT()
  const { settings: s, update, go } = useApp()
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const [cams, setCams] = useState<MediaDeviceInfo[]>([])
  const [silentOk, setSilentOk] = useState(true)
  const [learnStats, setLearnStats] = useState<{ clips: number; corrected: number } | null>(null)
  const [pushAvailable, setPushAvailable] = useState(true)
  const [shortcutError, setShortcutError] = useState(false)
  const platform = window.akouo.app.platform

  useEffect(() => {
    window.akouo.engine.status().then((e) => setPushAvailable(e.pushToTalkAvailable))
    window.akouo.app.learnStats().then(setLearnStats)
    // Labels are only available after microphone permission was granted once.
    navigator.mediaDevices
      .enumerateDevices()
      .then((d) => {
        setMics(d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'default'))
        setCams(d.filter((x) => x.kind === 'videoinput'))
      })
      .catch(() => {})
  }, [])

  const setShortcut = async (accel: string) => {
    const res = await update({ toggleHotkey: accel })
    const ok = !!res && res.toggleOk
    setShortcutError(!ok)
    return ok
  }
  const setSilent = (patch: Partial<typeof s.silent>) => update({ silent: { ...s.silent, ...patch } })
  const setSilentShortcut = async (hotkey: string) => {
    if (hotkey === s.toggleHotkey) return false
    await setSilent({ hotkey })
    const ok = await window.akouo.app.silentShortcutOk()
    setSilentOk(ok)
    return ok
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
            <HoldKeyPicker value={s.pushToTalkKey} onChange={(pushToTalkKey) => update({ pushToTalkKey })} />
          </Row>
        )}
        {s.recordingMode !== 'toggle' && s.pushToTalkKey === 'fn' && platform === 'darwin' && (
          <Notice kind="info">{t('set.fnHint')}</Notice>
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

      <Card title={t('silent.title')} help={t('silent.help')}>
        <Row label={t('silent.enable')}>
          <Toggle checked={s.silent.enabled} onChange={(enabled) => setSilent({ enabled })} />
        </Row>
        {s.silent.enabled && (
          <>
            <Row label={t('silent.shortcut')}>
              <ShortcutInput value={s.silent.hotkey} onChange={setSilentShortcut} />
            </Row>
            {!silentOk && <Notice kind="warn">{t('set.shortcutFailed')}</Notice>}
            <Row label={t('silent.voice')} hint={t('silent.voiceHint')}>
              <Toggle checked={s.silent.voiceCommand} onChange={(voiceCommand) => setSilent({ voiceCommand })} />
            </Row>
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
            <Row label={t('silent.learn')} hint={t('silent.learnHint')}>
              <Toggle checked={s.silent.learn} onChange={(learn) => setSilent({ learn })} />
            </Row>
            {learnStats && (s.silent.learn || learnStats.clips > 0) && (
              <div className="button-row">
                <span className="muted small">{t('silent.learnStats', { clips: learnStats.clips, corrected: learnStats.corrected })}</span>
                <button className="btn ghost small" onClick={() => window.akouo.app.openLearnFolder()}>
                  {t('silent.openLearn')}
                </button>
              </div>
            )}
            <Row label={t('silent.camera')}>
              <Select
                value={s.silent.cameraId}
                options={[{ value: '', label: t('silent.cameraDefault') }, ...cams.map((c, i) => ({ value: c.deviceId, label: c.label || `Camera ${i + 1}` }))]}
                onChange={(cameraId) => setSilent({ cameraId })}
              />
            </Row>
            {!s.savedKeys.openai && (
              <Notice kind="warn">
                {t('silent.needsKey')}{' '}
                <button className="link" onClick={() => go('connections')}>
                  {t('silent.openConnections')}
                </button>
              </Notice>
            )}
            <div className="button-row">
              <button className="btn ghost" onClick={() => window.akouo.dictation.toggleSilent()}>
                {t('silent.try')}
              </button>
            </div>
          </>
        )}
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
