import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: 'en',
  launchAtLogin: false,
  showOverlay: true,
  playSounds: true,
  theme: 'system',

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
  openaiTranscription: { baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo', hasKey: false },

  cleanupMode: 'basic',
  ai: { baseUrl: 'http://localhost:11434/v1', model: 'llama3.2', hasKey: false, customPrompt: '' },

  webhook: { enabled: false, url: '' },

  vocabulary: [],
  replacements: [],

  keepAudio: false,
  historyLimit: 0,
  onboarded: false
}

// Merge stored settings over defaults so new fields get sensible values after an upgrade.
export function withDefaults(stored: Partial<Settings> | undefined): Settings {
  const s = stored ?? {}
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    openaiTranscription: { ...DEFAULT_SETTINGS.openaiTranscription, ...(s.openaiTranscription ?? {}) },
    ai: { ...DEFAULT_SETTINGS.ai, ...(s.ai ?? {}) },
    webhook: { ...DEFAULT_SETTINGS.webhook, ...(s.webhook ?? {}) },
    vocabulary: s.vocabulary ?? [],
    replacements: s.replacements ?? []
  }
}
