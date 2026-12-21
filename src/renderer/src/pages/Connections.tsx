import { useEffect, useMemo, useState } from 'react'
import { AI_PROVIDERS, OPEN_MODELS, STT_PROVIDERS, aiProvider, sttProvider, type AiProvider, type AiProviderId } from '@shared/providers'
import type { AppleModelStatus, KeyName, TestResult } from '@shared/types'
import { DEFAULT_CLEANUP_PROMPT } from '@shared/text'
import { useT } from '../i18n'
import { useApp } from '../state'
import { Card, Notice, PageHeader, Toggle } from '../components/ui'
import { ProviderLogo } from '../components/ProviderLogo'

export function Connections() {
  const t = useT()
  return (
    <div className="page">
      <PageHeader title={t('conn.title')} subtitle={t('conn.help')} />
      <SpeechCard />
      <AiCard />
      <Card title={t('conn.webhook')} help={t('conn.webhookHelp')}>
        <WebhookForm />
      </Card>
    </div>
  )
}

// ---------- Speech-to-text ----------
function SpeechCard() {
  const t = useT()
  const { settings, update } = useApp()
  const tr = settings.transcription
  const p = sttProvider(tr.provider)
  const [model, setModel] = useState(tr.model || p.defaultModel)
  const [url, setUrl] = useState(tr.baseUrl || p.baseUrl)
  const [result, setResult] = useState<TestResult | null>(null)

  useEffect(() => {
    setModel(tr.model || p.defaultModel)
    setUrl(tr.baseUrl || p.baseUrl)
    setResult(null)
  }, [tr.provider])

  const save = () => update({ transcription: { ...tr, model: model.trim(), baseUrl: p.editableUrl ? url.trim() : '' } })

  return (
    <Card title={t('conn.transcription')}>
      <div className="choice-list">
        <label className={`choice ${settings.engine === 'local' ? 'selected' : ''}`}>
          <input type="radio" checked={settings.engine === 'local'} onChange={() => update({ engine: 'local' })} />
          <div>
            <div>{t('conn.local')}</div>
            <div className="muted small">{t('conn.localHelp')}</div>
          </div>
        </label>
        <label className={`choice ${settings.engine === 'cloud' ? 'selected' : ''}`}>
          <input type="radio" checked={settings.engine === 'cloud'} onChange={() => update({ engine: 'cloud' })} />
          <div>
            <div>{t('conn.server')}</div>
            <div className="muted small">{t('conn.serverHelp')}</div>
          </div>
        </label>
      </div>

      {settings.engine === 'cloud' && (
        <div className="server-form">
          <div className="segmented" role="radiogroup" aria-label={t('conn.transcription')}>
            {STT_PROVIDERS.map((s) => (
              <button
                key={s.id}
                role="radio"
                aria-checked={tr.provider === s.id}
                className={tr.provider === s.id ? 'on' : ''}
                onClick={() => update({ transcription: { provider: s.id, model: s.defaultModel, baseUrl: '' } })}
              >
                {s.name}
              </button>
            ))}
          </div>
          {p.editableUrl && (
            <label className="field">
              <span>{t('conn.baseUrl')}</span>
              <input value={url} onChange={(e) => setUrl(e.target.value)} onBlur={save} spellCheck={false} />
            </label>
          )}
          <label className="field">
            <span>{t('conn.model')}</span>
            <input value={model} onChange={(e) => setModel(e.target.value)} onBlur={save} spellCheck={false} />
          </label>
          <KeyField keyName={p.id === 'custom' ? 'stt-custom' : p.id} service={p.name} needed={p.needsKey} keyUrl={p.keyUrl} />
          <div className="button-row">
            <button
              className="btn ghost"
              onClick={async () => {
                await save()
                setResult(await window.akouo.test.transcription())
              }}
            >
              {t('conn.test')}
            </button>
          </div>
          {result && <Notice kind={result.ok ? 'ok' : 'error'}>{result.message}</Notice>}
        </div>
      )}
    </Card>
  )
}

// ---------- AI cleanup ----------
function AiCard() {
  const t = useT()
  const { settings, update } = useApp()
  const isMac = window.akouo.app.platform === 'darwin'
  const [selected, setSelected] = useState<AiProviderId>(settings.ai.provider)
  const aiOn = settings.cleanupMode === 'ai'

  const onDevice = AI_PROVIDERS.filter((p) => p.onDevice && (p.id !== 'apple' || isMac))
  const cloud = AI_PROVIDERS.filter((p) => !p.onDevice)

  return (
    <Card title={t('conn.ai')} help={t('conn.aiHelp')}>
      <div className="row">
        <div className="row-label">{t('conn.aiUse')}</div>
        <Toggle checked={aiOn} onChange={(on) => update({ cleanupMode: on ? 'ai' : 'basic' })} />
      </div>

      <div className="provider-group-title">{t('conn.groupPrivate')}</div>
      <div className="provider-grid">
        {onDevice.map((p) => (
          <ProviderTile key={p.id} p={p} selected={selected === p.id} active={settings.ai.provider === p.id} onClick={() => setSelected(p.id)} />
        ))}
      </div>
      <div className="provider-group-title">{t('conn.groupCloud')}</div>
      <div className="provider-grid">
        {cloud.map((p) => (
          <ProviderTile key={p.id} p={p} selected={selected === p.id} active={settings.ai.provider === p.id} onClick={() => setSelected(p.id)} />
        ))}
      </div>

      <ProviderPanel key={selected} p={aiProvider(selected)} />
      <PromptEditor />
    </Card>
  )
}

function ProviderTile({ p, selected, active, onClick }: { p: AiProvider; selected: boolean; active: boolean; onClick: () => void }) {
  const t = useT()
  const { settings } = useApp()
  const hasKey = !p.needsKey || !!settings.savedKeys[p.id]
  return (
    <button className={`provider ${selected ? 'selected' : ''}`} onClick={onClick} aria-pressed={selected}>
      <ProviderLogo id={p.id} name={p.name} />
      <span className="provider-name">{p.name}</span>
      <span className="muted small">{p.maker}</span>
      <span className="provider-tags">
        {active && <span className="chip accent">{t('models.active')}</span>}
        {p.needsKey && !hasKey && <span className="chip">{t('conn.needsKey')}</span>}
      </span>
    </button>
  )
}

function ProviderPanel({ p }: { p: AiProvider }) {
  const t = useT()
  const { settings, update } = useApp()
  const [model, setModel] = useState(settings.ai.models[p.id] || p.defaultModel)
  const [url, setUrl] = useState(settings.ai.baseUrls[p.id] || p.baseUrl)
  const [result, setResult] = useState<TestResult | null>(null)
  const [apple, setApple] = useState<AppleModelStatus | null>(null)
  const active = settings.ai.provider === p.id

  useEffect(() => {
    if (p.id === 'apple') window.akouo.test.appleStatus().then(setApple)
  }, [p.id])

  const models = useMemo(() => Array.from(new Set([...p.suggestedModels, ...(result?.models ?? [])])), [p, result])

  const save = (extra: Partial<typeof settings.ai> = {}) =>
    update({
      ai: {
        ...settings.ai,
        models: { ...settings.ai.models, [p.id]: model.trim() },
        baseUrls: p.editableUrl ? { ...settings.ai.baseUrls, [p.id]: url.trim() } : settings.ai.baseUrls,
        ...extra
      }
    })

  const use = async () => {
    await save({ provider: p.id })
    if (settings.cleanupMode !== 'ai') await update({ cleanupMode: 'ai' })
    setResult(await window.akouo.test.ai(p.id))
  }
  const test = async () => {
    await save()
    setResult(await window.akouo.test.ai(p.id))
  }

  return (
    <div className="provider-panel">
      <div className="card-head">
        <h3 className="panel-title">
          <ProviderLogo id={p.id} name={p.name} />
          {p.name} <span className="muted small">· {p.maker}</span>
        </h3>
        {p.onDevice && <span className="chip ok">{t('conn.private')}</span>}
      </div>
      <p className="muted small">{p.blurb}</p>

      {p.id === 'apple' && apple && <Notice kind={apple.available ? 'ok' : 'warn'}>{apple.available ? t('conn.appleReady') : apple.reason}</Notice>}

      {p.id === 'local' && (
        <>
          <div className="presets">
            <span className="muted small">{t('conn.presets')}:</span>
            <button className="btn ghost small" onClick={() => setUrl('http://localhost:11434/v1')}>
              Ollama
            </button>
            <button className="btn ghost small" onClick={() => setUrl('http://localhost:1234/v1')}>
              LM Studio
            </button>
          </div>
          <div className="model-picks" role="group" aria-label={t('conn.popularModels')}>
            {OPEN_MODELS.map((m) => (
              <button key={m.id} className={`model-pick ${model === m.id ? 'on' : ''}`} onClick={() => setModel(m.id)} aria-pressed={model === m.id}>
                <ProviderLogo id={m.logo ?? m.id} name={m.name} size="sm" />
                <span>
                  <span className="model-pick-name">{m.name}</span>
                  <span className="muted small">{m.maker}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="muted small">{t('conn.localModelsHelp')}</p>
        </>
      )}

      <div className="server-form">
        {p.editableUrl && (
          <label className="field">
            <span>{t('conn.baseUrl')}</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} spellCheck={false} />
          </label>
        )}
        {p.id !== 'apple' && (
          <label className="field">
            <span>{t('conn.model')}</span>
            <input value={model} onChange={(e) => setModel(e.target.value)} list={`models-${p.id}`} spellCheck={false} placeholder={p.defaultModel} />
            <datalist id={`models-${p.id}`}>
              {models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>
        )}
        {(p.needsKey || p.id === 'custom') && <KeyField keyName={p.id} service={p.name} needed={p.needsKey} keyUrl={p.keyUrl} />}

        <div className="button-row">
          {active ? (
            <span className="chip ok">✓ {t('conn.inUse')}</span>
          ) : (
            <button className="btn" onClick={use} disabled={p.id === 'apple' && !!apple && !apple.available}>
              {t('conn.useThis')}
            </button>
          )}
          <button className="btn ghost" onClick={test}>
            {t('conn.test')}
          </button>
          {active && model !== (settings.ai.models[p.id] || p.defaultModel) && (
            <button className="btn ghost" onClick={() => save()}>
              {t('conn.save')}
            </button>
          )}
        </div>
        {result && <Notice kind={result.ok ? 'ok' : 'error'}>{result.message}</Notice>}
      </div>
    </div>
  )
}

// One API key per service. The key goes straight to the system keychain and is never shown again.
function KeyField({ keyName, service, needed, keyUrl }: { keyName: KeyName; service: string; needed: boolean; keyUrl?: string }) {
  const t = useT()
  const { settings, update } = useApp()
  const [value, setValue] = useState('')
  const saved = !!settings.savedKeys[keyName]
  const store = async (v: string) => {
    await window.akouo.settings.setSecret(keyName, v)
    setValue('')
    await update({}) // refresh which keys are saved
  }
  return (
    <div className="field">
      <span>{t('conn.apiKey')}</span>
      <div className="key-row">
        <input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && value && store(value.trim())}
          placeholder={saved ? t('conn.apiKeySaved') : needed ? t('conn.apiKeyPaste', { service }) : t('conn.apiKeyNone')}
          aria-label={`${service} ${t('conn.apiKey')}`}
        />
        {value ? (
          <button className="btn small" onClick={() => store(value.trim())}>
            {t('conn.save')}
          </button>
        ) : saved ? (
          <button className="btn ghost small danger" onClick={() => store('')}>
            {t('conn.removeKey')}
          </button>
        ) : (
          keyUrl && (
            <button className="btn ghost small" onClick={() => window.akouo.app.openExternal(keyUrl)}>
              {t('conn.getKey')}
            </button>
          )
        )}
      </div>
    </div>
  )
}

function PromptEditor() {
  const t = useT()
  const { settings, update } = useApp()
  const [prompt, setPrompt] = useState(settings.ai.customPrompt)
  return (
    <details className="prompt-editor">
      <summary>{t('conn.prompt')}</summary>
      <p className="muted small">{t('conn.promptHelp')}</p>
      <textarea rows={8} value={prompt} placeholder={DEFAULT_CLEANUP_PROMPT} onChange={(e) => setPrompt(e.target.value)} />
      <button className="btn small" onClick={() => update({ ai: { ...settings.ai, customPrompt: prompt } })}>
        {t('conn.save')}
      </button>
    </details>
  )
}

function WebhookForm() {
  const t = useT()
  const { settings, update } = useApp()
  const [url, setUrl] = useState(settings.webhook.url)
  const [result, setResult] = useState<TestResult | null>(null)
  return (
    <div className="server-form">
      <Toggle checked={settings.webhook.enabled} onChange={(enabled) => update({ webhook: { ...settings.webhook, enabled } })} label={t('conn.enabled')} />
      <label className="field">
        <span>URL</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.zapier.com/…" spellCheck={false} />
      </label>
      <div className="button-row">
        <button className="btn" onClick={() => update({ webhook: { ...settings.webhook, url: url.trim() } })}>
          {t('conn.save')}
        </button>
        <button
          className="btn ghost"
          disabled={!url}
          onClick={async () => {
            await update({ webhook: { ...settings.webhook, url: url.trim() } })
            setResult(await window.akouo.test.webhook())
          }}
        >
          {t('conn.test')}
        </button>
      </div>
      {result && <Notice kind={result.ok ? 'ok' : 'error'}>{result.message}</Notice>}
    </div>
  )
}
