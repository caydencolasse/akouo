import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: 'en',
  launchAtLogin: false,
  showOverlay: true,
  playSounds: true,
  theme: 'dark',

  recordingMode: 'both',
  toggleHotkey: 'CommandOrControl+Shift+Space',
  pushToTalkKey: 'RightAlt',
  microphoneId: '',
  spokenLanguage: 'auto',
  translateToEnglish: false,
  outputLanguage: 'same',
  autoPaste: true,
  restoreClipboard: true,
  pressEnterAfterPaste: false,

  engine: 'whispercpp',
  whisperBinaryPath: '',
  whisperModel: 'base',
  whisperThreads: 0,
  transcription: { provider: 'openai', model: 'gpt-transcribe', baseUrl: '' },

  cleanupMode: 'basic',
  ai: { provider: typeof process !== 'undefined' && process.platform === 'darwin' ? 'apple' : 'local', models: {}, baseUrls: {}, customPrompt: '' },
  savedKeys: {},

  webhook: { enabled: false, url: '' },

  vocabulary: [],
  replacements: [],

  keepAudio: false,
  historyLimit: 0,
  onboarded: false
}

// Merge stored settings over defaults so new fields get sensible values after an upgrade.
export function withDefaults(stored: Partial<Settings> | undefined): Settings {
  const s = (stored ?? {}) as Partial<Settings> & Record<string, unknown>
  const ai = { ...DEFAULT_SETTINGS.ai, ...(s.ai ?? {}) }
  // Settings saved by the first version had a single AI server address and model.
  const old = s.ai as unknown as { baseUrl?: string; model?: string } | undefined
  if (old && typeof old.baseUrl === 'string' && !s.ai?.provider) {
    ai.provider = 'local'
    ai.baseUrls = { local: old.baseUrl }
    if (old.model) ai.models = { local: old.model }
  }
  // The first version kept cloud speech-to-text as a bare server address.
  const transcription = { ...DEFAULT_SETTINGS.transcription, ...(s.transcription ?? {}) }
  const oldStt = (s as { openaiTranscription?: { baseUrl?: string; model?: string } }).openaiTranscription
  if (oldStt?.baseUrl && !s.transcription) {
    if (oldStt.baseUrl.includes('groq.com')) Object.assign(transcription, { provider: 'groq', model: oldStt.model || 'whisper-large-v3-turbo' })
    else if (!oldStt.baseUrl.includes('openai.com')) Object.assign(transcription, { provider: 'custom', baseUrl: oldStt.baseUrl, model: oldStt.model || 'whisper-1' })
  }
  const { openaiTranscription: _old, ...rest } = s as Record<string, unknown>
  return {
    ...DEFAULT_SETTINGS,
    ...(rest as Partial<Settings>),
    transcription,
    ai: { ...ai, models: { ...ai.models }, baseUrls: { ...ai.baseUrls } },
    savedKeys: {},
    webhook: { ...DEFAULT_SETTINGS.webhook, ...(s.webhook ?? {}) },
    vocabulary: s.vocabulary ?? [],
    replacements: s.replacements ?? []
  }
}
