// Shared types used by the main process, the preload bridge and the UI.

export type TranscriptionEngine = 'whispercpp' | 'openai-compatible'
export type CleanupMode = 'off' | 'basic' | 'ai'
export type RecordingMode = 'push-to-talk' | 'toggle' | 'both'

export interface Settings {
  // General
  uiLanguage: string // e.g. "en", "es"
  launchAtLogin: boolean
  showOverlay: boolean
  playSounds: boolean
  theme: 'system' | 'light' | 'dark'

  // Dictation
  recordingMode: RecordingMode
  toggleHotkey: string // Electron accelerator, e.g. "CommandOrControl+Shift+Space"
  pushToTalkKey: string // key name from PUSH_TO_TALK_KEYS
  microphoneId: string // '' = system default
  spokenLanguage: string // whisper language code or 'auto'
  translateToEnglish: boolean // whisper's built-in translate
  outputLanguage: string // 'same' or a language code (uses AI cleanup to translate)
  autoPaste: boolean
  restoreClipboard: boolean
  pressEnterAfterPaste: boolean

  // Transcription
  engine: TranscriptionEngine
  whisperBinaryPath: string // '' = auto-detect
  whisperModel: string // model id from MODEL_CATALOG
  whisperThreads: number // 0 = auto
  openaiTranscription: { baseUrl: string; model: string; hasKey: boolean }

  // Cleanup
  cleanupMode: CleanupMode
  ai: { baseUrl: string; model: string; hasKey: boolean; customPrompt: string }

  // Connections
  webhook: { enabled: boolean; url: string }

  // Dictionary
  vocabulary: string[] // words to spell correctly
  replacements: Replacement[] // "spoken" -> "written"

  // Privacy
  keepAudio: boolean
  historyLimit: number // 0 = unlimited
  onboarded: boolean
}

export interface Replacement {
  from: string
  to: string
}

export interface HistoryEntry {
  id: string
  createdAt: number
  rawText: string
  text: string
  language: string
  durationMs: number
  processingMs: number
  engine: TranscriptionEngine
  model: string
  cleanup: CleanupMode
  pasted: boolean
  audioPath?: string
  error?: string
}

export interface ModelInfo {
  id: string
  name: string
  file: string
  sizeMB: number
  multilingual: boolean
  speed: 1 | 2 | 3 | 4 | 5 // 5 = fastest
  accuracy: 1 | 2 | 3 | 4 | 5 // 5 = best
  recommended?: boolean
}

export interface ModelState extends ModelInfo {
  downloaded: boolean
  downloading: boolean
  progress: number // 0..1
}

export type DictationState = 'idle' | 'recording' | 'transcribing' | 'cleaning' | 'done' | 'error'

export interface StatusEvent {
  state: DictationState
  message?: string
  text?: string
}

export interface EngineStatus {
  whisperBinary: string | null
  whisperVersion: string | null
  modelPresent: boolean
  pushToTalkAvailable: boolean
  platform: string
}

export interface Stats {
  totalWords: number
  totalEntries: number
  wordsToday: number
  minutesSpoken: number
  avgWpm: number
  minutesSaved: number
}

export interface TestResult {
  ok: boolean
  message: string
  models?: string[]
}

// Keys you can hold for push-to-talk (names map to uiohook key codes in the main process).
export const PUSH_TO_TALK_KEYS = [
  'RightAlt',
  'RightCtrl',
  'RightShift',
  'RightMeta',
  'LeftAlt',
  'CapsLock',
  'F13',
  'F14',
  'F15',
  'F16',
  'F17',
  'F18',
  'F19',
  'F8',
  'F9',
  'F10'
] as const
