// Shared types used by the main process, the preload bridge and the UI.
import type { AiProviderId, SttProviderId } from './providers'
import type { Interval, PlanId } from './plans'

// API keys are stored per service; speech and AI share a key when they use the same company.
export type KeyName = AiProviderId | 'stt-custom' | 'akouo-account' | 'mcp-token'

export type TranscriptionEngine = 'local' | 'cloud' | 'silent'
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
  pushToTalkKey: string // 'fn' | 'control' | 'option' | 'cmd' | 'key:<name>' (see shared/keys.ts)
  microphoneId: string // '' = system default
  spokenLanguage: string // language code or 'auto'
  translateToEnglish: boolean // the engine's built-in translation to English
  outputLanguage: string // 'same' or a language code (uses AI cleanup to translate)
  autoPaste: boolean
  restoreClipboard: boolean
  pressEnterAfterPaste: boolean

  // Transcription
  engine: TranscriptionEngine
  engineBinaryPath: string // '' = auto-detect
  speechModel: string // model id from MODEL_CATALOG
  engineThreads: number // 0 = auto
  transcription: { provider: SttProviderId; model: string; baseUrl: string }

  // Silent dictation: reads your lips from the camera (ChatGPT's GPT-6.3 Astra or Claude; see shared/models.ts).
  silent: {
    enabled: boolean
    hotkey: string // start/stop shortcut for silent dictation
    cameraId: string // '' = default camera
    voiceCommand: boolean // saying "silent dictation" switches it on
    model: string
    speed: 'fast' | 'balanced' | 'accurate' // how hard the model thinks, and whether it uses OpenAI's Fast mode
    learn: boolean // keep clips and your corrections on this computer to improve lip reading
    share: boolean // official app: send clips to akouo to train its own lip-reading model (see /terms#training)
    shareSince: number // only clips made after this moment are shared (0 = not started yet)
  }

  // Cleanup
  cleanupMode: CleanupMode
  ai: {
    provider: AiProviderId
    models: Partial<Record<AiProviderId, string>> // chosen model per service
    baseUrls: Partial<Record<AiProviderId, string>> // server address for local and custom servers
    customPrompt: string
  }

  // Which services have a saved API key (filled in by the main process; keys themselves never reach the UI).
  savedKeys: Partial<Record<KeyName, boolean>>

  // Connections
  webhook: { enabled: boolean; url: string }
  // akouo's MCP server for AI tools, on this computer only
  mcp: { enabled: boolean; port: number }

  // Dictionary
  vocabulary: string[] // words to spell correctly
  replacements: Replacement[] // "spoken" -> "written"

  // Privacy
  keepAudio: boolean
  termsSeen: number // the terms version the user has been told about (see TERMS_VERSION)
  historyLimit: number // 0 = unlimited
  onboarded: boolean
  designVersion: number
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
  note?: string // e.g. why AI cleanup was skipped
  edited?: boolean // you corrected the text in History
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
  silent?: boolean // silent (lip-reading) dictation
  state: DictationState
  message?: string
  text?: string
}

export interface EngineStatus {
  engineBinary: string | null
  engineVersion: string | null
  modelPresent: boolean
  pushToTalkAvailable: boolean
  hotkeys: { toggleOk: boolean; pushOk: boolean; needsAccessibility: boolean }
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

export interface AppleModelStatus {
  available: boolean
  reason: string // why not, in plain words
}

export interface AccountState {
  official: boolean // limits apply (official app); false = built from source, all unlocked
  email: string | null
  plan: PlanId
  status: string | null // Stripe's: active, trialing, past_due…
  interval: Interval | null
  renewsAt: number | null // ms
  trialEndsAt: number | null
  cancelsAt: number | null
  discount: string | null // e.g. "50% off until Jul 2027"
  checkedAt: number | null
  usage: { week: string; words: number; silent: number }
  limits: { wordsPerWeek: number | null; silentPerWeek: number | null; mcp: boolean }
}

export interface McpStatus {
  enabled: boolean
  running: boolean
  allowed: boolean // the plan includes MCP
  port: number
  url: string
  token: string
  error: string
}

// What happened to one practice clip. `read`, `wrong` and `words` are set when a model scored it.
export interface PracticeResult {
  saved: boolean
  message?: string
  read?: string | null
  wrong?: number
  words?: number
}

export interface PracticeState {
  stats: { clips: number; seconds: number; done: string[]; scored: { clips: number; words: number; wrong: number } }
  pool: string[]
}
