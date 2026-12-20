import { useState } from 'react'
import type { TestResult } from '@shared/types'
import { DEFAULT_CLEANUP_PROMPT } from '@shared/text'
import { useT } from '../i18n'
import { useApp } from '../state'
import { Card, Notice, PageHeader, Toggle } from '../components/ui'

const STT_PRESETS = [
  { name: 'Speaches (local)', baseUrl: 'http://localhost:8000/v1', model: 'Systran/faster-whisper-large-v3' },
  { name: 'whisper.cpp server (local)', baseUrl: 'http://localhost:8080/v1', model: 'whisper-1' },
  { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini-transcribe' }
]

const AI_PRESETS = [
  { name: 'Ollama (local)', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' },
  { name: 'LM Studio (local)', baseUrl: 'http://localhost:1234/v1', model: 'local-model' },
  { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct' }
]

export function Connections() {
  const t = useT()
  const { settings, update } = useApp()

  return (
    <div className="page">
      <PageHeader title={t('conn.title')} subtitle={t('conn.help')} />

      <Card title={t('conn.transcription')}>
        <div className="choice-list">
          <label className={`choice ${settings.engine === 'whispercpp' ? 'selected' : ''}`}>
            <input type="radio" checked={settings.engine === 'whispercpp'} onChange={() => update({ engine: 'whispercpp' })} />
            <div>
              <div>{t('conn.local')}</div>
              <div className="muted small">{t('conn.localHelp')}</div>
            </div>
          </label>
          <label className={`choice ${settings.engine === 'openai-compatible' ? 'selected' : ''}`}>
            <input
              type="radio"
              checked={settings.engine === 'openai-compatible'}
              onChange={() => update({ engine: 'openai-compatible' })}
            />
            <div>
              <div>{t('conn.server')}</div>
              <div className="muted small">{t('conn.serverHelp')}</div>
            </div>
          </label>
        </div>
        {settings.engine === 'openai-compatible' && (
          <ServerForm
            kind="transcription"
            presets={STT_PRESETS}
            baseUrl={settings.openaiTranscription.baseUrl}
            model={settings.openaiTranscription.model}
            hasKey={settings.openaiTranscription.hasKey}
            onSave={(baseUrl, model) => update({ openaiTranscription: { ...settings.openaiTranscription, baseUrl, model } })}
            onTest={() => window.akuou.test.transcription()}
          />
        )}
      </Card>

      <Card title={t('conn.ai')} help={t('conn.aiHelp')}>
        <ServerForm
          kind="ai"
          presets={AI_PRESETS}
          baseUrl={settings.ai.baseUrl}
          model={settings.ai.model}
          hasKey={settings.ai.hasKey}
          onSave={(baseUrl, model) => update({ ai: { ...settings.ai, baseUrl, model }, cleanupMode: 'ai' })}
          onTest={() => window.akuou.test.ai()}
        />
        <PromptEditor />
      </Card>

      <Card title={t('conn.webhook')} help={t('conn.webhookHelp')}>
        <WebhookForm />
      </Card>
    </div>
  )
}

function ServerForm(props: {
  kind: 'ai' | 'transcription'
  presets: { name: string; baseUrl: string; model: string }[]
  baseUrl: string
  model: string
  hasKey: boolean
  onSave: (baseUrl: string, model: string) => Promise<unknown>
  onTest: () => Promise<TestResult>
}) {
  const t = useT()
  const [baseUrl, setBaseUrl] = useState(props.baseUrl)
  const [model, setModel] = useState(props.model)
  const [key, setKey] = useState('')
  const [result, setResult] = useState<TestResult | null>(null)
  const [saved, setSaved] = useState(false)

  const save = async () => {
    await props.onSave(baseUrl.trim(), model.trim())
    if (key) {
      await window.akuou.settings.setSecret(props.kind === 'ai' ? 'aiKey' : 'transcriptionKey', key.trim())
      setKey('')
    }
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }
  const test = async () => {
    await save()
    setResult(await props.onTest())
  }

  return (
    <div className="server-form">
      <div className="presets">
        <span className="muted small">{t('conn.presets')}:</span>
        {props.presets.map((p) => (
          <button
            key={p.name}
            className="btn ghost small"
            onClick={() => {
              setBaseUrl(p.baseUrl)
              setModel(p.model)
            }}
          >
            {p.name}
          </button>
        ))}
      </div>
      <label className="field">
        <span>{t('conn.baseUrl')}</span>
        <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} spellCheck={false} />
      </label>
      <label className="field">
        <span>{t('conn.model')}</span>
        <input value={model} onChange={(e) => setModel(e.target.value)} spellCheck={false} list={`${props.kind}-models`} />
        <datalist id={`${props.kind}-models`}>
          {result?.models?.map((m) => <option key={m} value={m} />)}
        </datalist>
      </label>
      <label className="field">
        <span>{t('conn.apiKey')}</span>
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={props.hasKey ? t('conn.apiKeySaved') : t('conn.apiKeyNone')}
        />
      </label>
      <div className="button-row">
        <button className="btn" onClick={save}>
          {saved ? t('set.saved') : t('conn.save')}
        </button>
        <button className="btn ghost" onClick={test}>
          {t('conn.test')}
        </button>
        {props.hasKey && (
          <button
            className="btn ghost small danger"
            onClick={() => window.akuou.settings.setSecret(props.kind === 'ai' ? 'aiKey' : 'transcriptionKey', '').then(() => props.onSave(baseUrl, model))}
          >
            Remove key
          </button>
        )}
      </div>
      {result && <Notice kind={result.ok ? 'ok' : 'error'}>{result.message}</Notice>}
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
      <Toggle
        checked={settings.webhook.enabled}
        onChange={(enabled) => update({ webhook: { ...settings.webhook, enabled } })}
        label={t('conn.enabled')}
      />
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
            setResult(await window.akuou.test.webhook())
          }}
        >
          {t('conn.test')}
        </button>
      </div>
      {result && <Notice kind={result.ok ? 'ok' : 'error'}>{result.message}</Notice>}
    </div>
  )
}
