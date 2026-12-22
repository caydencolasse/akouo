import { contextBridge, ipcRenderer } from 'electron'
import type { AiProviderId } from '@shared/providers'
import type { DailySummary, ExportFormat } from '@shared/summary'
import type {
  AppleModelStatus,
  DictationState,
  KeyName,
  EngineStatus,
  HistoryEntry,
  ModelState,
  Settings,
  Stats,
  StatusEvent,
  TestResult,
  AccountState,
  McpStatus,
  PracticeResult,
  PracticeState
} from '@shared/types'

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

// The only bridge between the UI and the rest of the app.
const api = {
  account: {
    state: (): Promise<AccountState> => ipcRenderer.invoke('account:state'),
    signInStart: (email: string): Promise<void> => ipcRenderer.invoke('account:signInStart', email),
    signInVerify: (code: string): Promise<AccountState> => ipcRenderer.invoke('account:signInVerify', code),
    signOut: (): Promise<AccountState> => ipcRenderer.invoke('account:signOut'),
    refresh: (): Promise<AccountState> => ipcRenderer.invoke('account:refresh'),
    checkout: (plan: 'pro' | 'ultra', interval: 'month' | 'year', code: string): Promise<void> => ipcRenderer.invoke('account:checkout', plan, interval, code),
    portal: (): Promise<void> => ipcRenderer.invoke('account:portal'),
    onChange: (cb: (a: AccountState) => void) => on('account:changed', cb)
  },
  mcp: {
    status: (): Promise<McpStatus> => ipcRenderer.invoke('mcp:status'),
    resetToken: (): Promise<McpStatus> => ipcRenderer.invoke('mcp:resetToken')
  },
  settings: {
    get: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
    update: (patch: Partial<Settings>): Promise<{ settings: Settings; hotkeys: { toggleOk: boolean; pushOk: boolean } }> =>
      ipcRenderer.invoke('settings:update', patch),
    setSecret: (name: KeyName, value: string): Promise<Settings> =>
      ipcRenderer.invoke('secret:set', name, value),
    onChange: (cb: (s: Settings) => void) => on('settings:changed', cb)
  },
  history: {
    list: (): Promise<HistoryEntry[]> => ipcRenderer.invoke('history:list'),
    remove: (ids: string[] | 'all'): Promise<void> => ipcRenderer.invoke('history:delete', ids),
    update: (id: string, patch: Partial<HistoryEntry>): Promise<HistoryEntry> => ipcRenderer.invoke('history:update', id, patch),
    recleanup: (id: string): Promise<HistoryEntry> => ipcRenderer.invoke('history:recleanup', id),
    edit: (id: string, text: string): Promise<{ entry?: HistoryEntry; terms: string[] }> => ipcRenderer.invoke('history:edit', id, text),
    stats: (): Promise<Stats> => ipcRenderer.invoke('stats:get'),
    onAdded: (cb: (e: HistoryEntry) => void) => on('history:added', cb)
  },
  summary: {
    state: (day?: string): Promise<{ day: string; entryCount: number; summary: DailySummary | null; stale: boolean }> =>
      ipcRenderer.invoke('summary:state', day),
    make: (day?: string): Promise<DailySummary> => ipcRenderer.invoke('summary:make', day),
    export: (day: string, format: ExportFormat): Promise<string | null> => ipcRenderer.invoke('summary:export', day, format)
  },
  models: {
    list: (): Promise<ModelState[]> => ipcRenderer.invoke('models:list'),
    download: (id: string): Promise<{ ok: boolean; message?: string }> => ipcRenderer.invoke('models:download', id),
    cancel: (id: string): Promise<void> => ipcRenderer.invoke('models:cancel', id),
    remove: (id: string): Promise<ModelState[]> => ipcRenderer.invoke('models:delete', id),
    onProgress: (cb: (p: { id: string; progress: number }) => void) => on('models:progress', cb),
    onChange: (cb: (m: ModelState[]) => void) => on('models:changed', cb)
  },
  engine: {
    status: (): Promise<EngineStatus> => ipcRenderer.invoke('engine:status'),
    onHotkeys: (cb: (s: EngineStatus['hotkeys']) => void) => on('hotkeys:changed', cb)
  },
  dictation: {
    toggle: (): Promise<void> => ipcRenderer.invoke('dictation:toggle'),
    pauseHotkeys: (paused: boolean): Promise<void> => ipcRenderer.invoke('hotkeys:pause', paused),
    toggleSilent: (): Promise<void> => ipcRenderer.invoke('dictation:toggleSilent'),
    // Records the next keys pressed, anywhere: returns an id, or null when only the window can record.
    captureKeys: (kind: 'shortcut' | 'holdKey'): Promise<number | null> => ipcRenderer.invoke('hotkeys:capture', kind),
    stopCapture: (id: number): Promise<void> => ipcRenderer.invoke('hotkeys:stopCapture', id),
    onCaptured: (
      cb: (e: { id: number; held?: string[]; done?: string; refused?: 'needModifier'; cancelled?: true }) => void
    ) => on('hotkeys:captured', cb),
    cancel: (): Promise<void> => ipcRenderer.invoke('dictation:cancel'),
    state: (): Promise<DictationState> => ipcRenderer.invoke('dictation:state'),
    onStatus: (cb: (e: StatusEvent) => void) => on('status', cb)
  },
  recorder: {
    onStart: (cb: (o: { microphoneId: string; playSounds: boolean }) => void) => on('recorder:start', cb),
    onStop: (cb: () => void) => on('recorder:stop', cb),
    onCancel: (cb: () => void) => on('recorder:cancel', cb),
    onStartVideo: (cb: (o: { cameraId: string; playSounds: boolean }) => void) => on('recorder:startVideo', cb),
    onStopVideo: (cb: () => void) => on('recorder:stopVideo', cb),
    submitVideo: (video: Uint8Array, mime: string, durationMs: number, cropped: boolean, frames: string[] = []): Promise<HistoryEntry | null> =>
      ipcRenderer.invoke('recorder:video', video, mime, durationMs, cropped, frames),
    submit: (wav: Uint8Array, durationMs: number, level: number): Promise<HistoryEntry | null> =>
      ipcRenderer.invoke('recorder:audio', wav, durationMs, level),
    fail: (message: string): Promise<void> => ipcRenderer.invoke('recorder:error', message)
  },
  practice: {
    state: (): Promise<PracticeState> => ipcRenderer.invoke('practice:state'),
    save: (video: Uint8Array, mime: string, durationMs: number, cropped: boolean, frames: string[], sentence: string, score: boolean): Promise<PracticeResult> =>
      ipcRenderer.invoke('practice:save', video, mime, durationMs, cropped, frames, sentence, score)
  },
  test: {
    ai: (provider: AiProviderId): Promise<TestResult> => ipcRenderer.invoke('test:ai', provider),
    appleStatus: (): Promise<AppleModelStatus> => ipcRenderer.invoke('apple:status'),
    transcription: (): Promise<TestResult> => ipcRenderer.invoke('test:transcription'),
    webhook: (): Promise<TestResult> => ipcRenderer.invoke('test:webhook')
  },
  app: {
    copy: (text: string): Promise<void> => ipcRenderer.invoke('app:copy', text),
    pickFile: (title: string): Promise<string | null> => ipcRenderer.invoke('app:pickFile', title),
    openDataFolder: (): Promise<string> => ipcRenderer.invoke('app:openDataFolder'),
    openExternal: (url: string): Promise<void> => ipcRenderer.invoke('app:openExternal', url),
    openPrivacySettings: (pane: 'microphone' | 'accessibility' | 'camera'): Promise<void> =>
      ipcRenderer.invoke('app:openPrivacySettings', pane),
    permissions: (): Promise<{ microphone: string; camera: string; accessibility: boolean }> => ipcRenderer.invoke('app:permissions'),
    requestAccessibility: (): Promise<boolean> => ipcRenderer.invoke('app:requestAccessibility'),
    silentShortcutOk: (): Promise<boolean> => ipcRenderer.invoke('app:silentShortcutOk'),
    buildInfo: (): Promise<{ version: string; official: boolean }> => ipcRenderer.invoke('app:buildInfo'),
    shareInfo: (): Promise<{ official: boolean; installId: string | null }> => ipcRenderer.invoke('share:info'),
    learnStats: (): Promise<{ clips: number; corrected: number }> => ipcRenderer.invoke('learn:stats'),
    openLearnFolder: (): Promise<void> => ipcRenderer.invoke('learn:open'),
    platform: process.platform
  }
}

export type AkouoApi = typeof api

contextBridge.exposeInMainWorld('akouo', api)
