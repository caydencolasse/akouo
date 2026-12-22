import type { Settings } from './types'
import { migratePushKey } from './keys'

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: 'en',
  launchAtLogin: false,
  showOverlay: true,
  playSounds: true,
  theme: 'light',

  recordingMode: 'both',
  toggleHotkey: 'CommandOrControl+Shift+Space',
  pushToTalkKey: 'option',
  microphoneId: '',
  spokenLanguage: 'auto',
  translateToEnglish: false,
  outputLanguage: 'same',
  autoPaste: true,
  restoreClipboard: true,
  pressEnterAfterPaste: false,

  engine: 'local',
  engineBinaryPath: '',
  speechModel: 'base',
  engineThreads: 0,
  transcription: { provider: 'openai', model: 'gpt-transcribe', baseUrl: '' },

  silent: { enabled: true, hotkey: 'Control+Shift+Space', cameraId: '', voiceCommand: true, model: 'gpt-6.3-astra', speed: 'balanced', learn: false, share: true, shareSince: 0 },

  cleanupMode: 'basic',
  ai: { provider: typeof process !== 'undefined' && process.platform === 'darwin' ? 'apple' : 'local', models: {}, baseUrls: {}, customPrompt: '' },
  savedKeys: {},

  webhook: { enabled: false, url: '' },

  mcp: { enabled: false, port: 47821 },

  vocabulary: [],
  replacements: [],

  keepAudio: false,
  termsSeen: 0,
  historyLimit: 0,
  onboarded: false,
  designVersion: 2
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
  // Earlier versions used different names for the speech engine settings.
  const legacy = s as Record<string, unknown>
  if (legacy.engine === 'whispercpp') legacy.engine = 'local'
  if (legacy.engine === 'openai-compatible') legacy.engine = 'cloud'
  for (const [from, to] of [['whisperModel', 'speechModel'], ['whisperBinaryPath', 'engineBinaryPath'], ['whisperThreads', 'engineThreads']]) {
    if (legacy[from] !== undefined && legacy[to] === undefined) legacy[to] = legacy[from]
    delete legacy[from]
  }
  // The simplified light design (version 2) starts everyone on the light theme once.
  if (legacy.designVersion !== 2) {
    legacy.theme = 'light'
    legacy.designVersion = 2
  }
  if (typeof legacy.pushToTalkKey === 'string') legacy.pushToTalkKey = migratePushKey(legacy.pushToTalkKey)
  const { openaiTranscription: _old, ...rest } = legacy
  return {
    ...DEFAULT_SETTINGS,
    ...(rest as Partial<Settings>),
    transcription,
    ai: { ...ai, models: { ...ai.models }, baseUrls: { ...ai.baseUrls } },
    savedKeys: {},
    webhook: { ...DEFAULT_SETTINGS.webhook, ...(s.webhook ?? {}) },
    mcp: { ...DEFAULT_SETTINGS.mcp, ...(s.mcp ?? {}) },
    silent: {
      ...DEFAULT_SETTINGS.silent,
      ...(s.silent ?? {}),
      // The first default (⌥⇧Space) clashed with the ⌥ hold-to-talk key.
      ...(s.silent?.hotkey === 'Alt+Shift+Space' ? { hotkey: DEFAULT_SETTINGS.silent.hotkey } : {})
    },
    vocabulary: s.vocabulary ?? [],
    replacements: s.replacements ?? []
  }
}
