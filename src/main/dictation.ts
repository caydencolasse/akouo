import { randomUUID } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DictationState, HistoryEntry, StatusEvent } from '@shared/types'
import { cleanup, cleanupPrompt } from './cleanup'
import { setCancelKey } from './hotkeys'
import { pasteText } from './paste'
import { addHistory, audioDir, getHistory, getSettings } from './store'
import { transcribe } from './transcribe'
import { lipRead } from './lipread'
import { saveSample } from './learn'
import { basicCleanup } from '@shared/text'
import { isSilentCommand } from '@shared/keys'
import { canDictate, canSilent, recordUsage } from './billing'
import { countWords } from '@shared/plans'
import { appleWarm } from './apple'

export interface DictationHooks {
  broadcast: (event: StatusEvent) => void
  showOverlay: () => void
  hideOverlay: (delayMs: number) => void
  sendToRecorder: (
    channel: 'recorder:start' | 'recorder:stop' | 'recorder:cancel' | 'recorder:startVideo' | 'recorder:stopVideo',
    payload?: unknown
  ) => void
  prepareCamera: () => Promise<boolean> // asks for camera permission; false if refused
  isAppFocused: () => boolean
  onEntry: (entry: HistoryEntry) => void
}

const MIN_DURATION_MS = 350
const MIN_LEVEL = 0.003 // below this the recording is silence

const FRIENDLY_ERRORS: Record<string, string> = {
  ENGINE_MISSING: 'The akouo speech engine isn’t set up yet. Open akouo → Models to set it up.',
  MODEL_MISSING: 'The selected speech model is not downloaded. Open akouo → Models to download it.'
}

export class Dictation {
  private state: DictationState = 'idle'
  private startedAt = 0
  private safetyTimer: NodeJS.Timeout | null = null
  private silent = false // the current recording is a silent (camera) one

  constructor(private hooks: DictationHooks) {}

  get current(): DictationState {
    return this.state
  }

  private set(state: DictationState, extra: Omit<StatusEvent, 'state'> = {}) {
    console.log('[dictation]', state, this.silent ? '(silent)' : '', extra.message ?? '')
    this.state = state
    this.hooks.broadcast({ state, silent: this.silent, ...extra })
  }

  get isSilent(): boolean {
    return this.silent && this.state === 'recording'
  }

  toggle(): void {
    if (this.state === 'recording') this.stop()
    else if (this.state === 'idle' || this.state === 'done' || this.state === 'error') this.start()
  }

  // Silent dictation: the camera watches your lips instead of the microphone listening.
  toggleSilent(): void {
    if (this.state === 'recording') this.stop()
    else if (this.state === 'idle' || this.state === 'done' || this.state === 'error') void this.startSilent()
  }

  async startSilent(): Promise<void> {
    if (this.state === 'recording' || this.state === 'transcribing' || this.state === 'cleaning') return
    const s = getSettings()
    if (!s.silent.enabled) return
    const allowed = canSilent()
    if (!allowed.ok) return this.refuse(allowed.message)
    this.silent = true
    this.hooks.showOverlay()
    if (!(await this.hooks.prepareCamera())) {
      this.set('error', { message: 'akouo needs camera access for silent dictation. Allow it in System Settings → Privacy & Security → Camera.' })
      this.silent = false
      this.hooks.hideOverlay(4000)
      return
    }
    this.startedAt = Date.now()
    this.hooks.sendToRecorder('recorder:startVideo', { cameraId: s.silent.cameraId, playSounds: s.playSounds })
    setCancelKey(true, () => this.cancel())
    this.set('recording')
    // Astra reads short clips best, and long ones cost more: stop after two minutes.
    this.safetyTimer = setTimeout(() => this.state === 'recording' && this.stop(), 2 * 60_000)
  }

  start(): void {
    if (this.state === 'recording' || this.state === 'transcribing' || this.state === 'cleaning') return
    const allowed = canDictate()
    if (!allowed.ok) return this.refuse(allowed.message)
    this.silent = false
    const s = getSettings()
    this.startedAt = Date.now()
    if (s.showOverlay) this.hooks.showOverlay()
    this.hooks.sendToRecorder('recorder:start', { microphoneId: s.microphoneId, playSounds: s.playSounds })
    setCancelKey(true, () => this.cancel())
    this.set('recording')
    // While you talk, load Apple's model so the cleanup is ready the moment you stop.
    if (s.cleanupMode === 'ai' && s.ai.provider === 'apple') appleWarm(cleanupPrompt(s))
    // Never record forever if a key-up is missed.
    this.safetyTimer = setTimeout(() => this.state === 'recording' && this.stop(), 10 * 60_000)
  }

  // A plan limit was reached: say so on the overlay instead of recording.
  private refuse(message: string): void {
    this.silent = false
    this.hooks.showOverlay()
    this.set('error', { message })
    this.hooks.hideOverlay(5000)
  }

  stop(): void {
    if (this.state !== 'recording') return
    this.clearTimers()
    setCancelKey(false, () => {})
    this.set('transcribing')
    this.hooks.sendToRecorder(this.silent ? 'recorder:stopVideo' : 'recorder:stop')
  }

  cancel(): void {
    if (this.state !== 'recording') return
    this.clearTimers()
    setCancelKey(false, () => {})
    this.hooks.sendToRecorder('recorder:cancel')
    this.set('idle', { message: 'Cancelled' })
    this.silent = false
    this.hooks.hideOverlay(300)
  }

  private clearTimers() {
    if (this.safetyTimer) clearTimeout(this.safetyTimer)
    this.safetyTimer = null
  }

  // The recorder window sends the finished WAV here.
  async handleAudio(wav: Uint8Array, durationMs: number, level: number): Promise<HistoryEntry | null> {
    const settings = getSettings()
    if (durationMs < MIN_DURATION_MS || level < MIN_LEVEL) {
      this.set('idle', { message: 'No speech detected' })
      this.hooks.hideOverlay(800)
      return null
    }

    const id = randomUUID()
    const wavPath = settings.keepAudio ? join(audioDir(), `${id}.wav`) : join(tmpdir(), `akouo-${id}.wav`)
    writeFileSync(wavPath, wav)
    const t0 = Date.now()
    const base: HistoryEntry = {
      id,
      createdAt: this.startedAt || Date.now(),
      rawText: '',
      text: '',
      language: settings.spokenLanguage,
      durationMs,
      processingMs: 0,
      engine: settings.engine,
      model: settings.engine === 'local' ? settings.speechModel : settings.transcription.model,
      cleanup: settings.cleanupMode,
      pasted: false,
      audioPath: settings.keepAudio ? wavPath : undefined
    }

    try {
      this.set('transcribing')
      const result = await transcribe(settings, wavPath)
      if (!result.text.trim()) {
        this.set('idle', { message: 'No speech detected' })
        this.hooks.hideOverlay(800)
        return null
      }
      if (settings.silent.enabled && settings.silent.voiceCommand && isSilentCommand(result.text)) {
        // "Silent dictation": switch to the camera instead of pasting the words.
        this.state = 'idle'
        void this.startSilent()
        return null
      }
      this.set('cleaning')
      const { text, note } = await cleanup(settings, result.text, result.language)
      const entry: HistoryEntry = { ...base, rawText: result.text, text, note, language: result.language, processingMs: Date.now() - t0 }

      // Paste into whatever app you were using (not into akouo's own window).
      if (settings.autoPaste && text && !this.hooks.isAppFocused()) {
        entry.pasted = await pasteText(text, {
          restoreClipboard: settings.restoreClipboard,
          pressEnter: settings.pressEnterAfterPaste
        })
      }
      addHistory(entry)
      recordUsage('words', countWords(text))
      this.hooks.onEntry(entry)
      this.set('done', { text })
      this.hooks.hideOverlay(1200)
      void this.sendWebhook(entry)
      return entry
    } catch (e) {
      const msg = (e as Error).message
      const entry: HistoryEntry = { ...base, error: FRIENDLY_ERRORS[msg] ?? msg, processingMs: Date.now() - t0 }
      addHistory(entry)
      this.hooks.onEntry(entry)
      this.set('error', { message: entry.error })
      this.hooks.hideOverlay(3500)
      return entry
    } finally {
      if (!settings.keepAudio) rmSync(wavPath, { force: true })
      setTimeout(() => this.state === 'done' && this.set('idle'), 1500)
    }
  }

  // The overlay sends the finished camera clip here.
  async handleVideo(video: Uint8Array, mime: string, durationMs: number, cropped = false, frames: string[] = []): Promise<HistoryEntry | null> {
    const settings = getSettings()
    if (durationMs < 600 || video.byteLength < 2000) {
      this.silent = false
      this.set('idle', { message: 'Too short to read' })
      this.hooks.hideOverlay(800)
      return null
    }
    const id = randomUUID()
    const ext = mime.includes('mp4') ? 'mp4' : 'webm'
    const path = join(tmpdir(), `akouo-silent-${id}.${ext}`)
    writeFileSync(path, video)
    const t0 = Date.now()
    const base: HistoryEntry = {
      id,
      createdAt: this.startedAt || Date.now(),
      rawText: '',
      text: '',
      language: settings.spokenLanguage,
      durationMs,
      processingMs: 0,
      engine: 'silent',
      model: settings.silent.model,
      cleanup: 'basic',
      pasted: false
    }
    try {
      this.set('transcribing')
      // A few things said earlier today help tell apart words that look the same on the lips.
      const today = new Date().toDateString()
      const recent = getHistory()
        .filter((e) => !e.error && e.text && new Date(e.createdAt).toDateString() === today)
        .slice(0, 4)
        .reverse()
        .map((e) => e.text.slice(0, 300))
      const raw = await lipRead(settings, path, mime, { cropped, recent, frames, durationMs, onSlow: (message) => this.set('transcribing', { message }) })
      if (!raw) {
        this.silent = false
        this.set('idle', { message: 'Couldn’t read any words' })
        this.hooks.hideOverlay(1500)
        return null
      }
      // The model already writes finished text; only your dictionary replacements are applied.
      const text = basicCleanup(raw, settings.spokenLanguage, settings.replacements)
      const entry: HistoryEntry = { ...base, rawText: raw, text, processingMs: Date.now() - t0 }
      if (settings.autoPaste && text && !this.hooks.isAppFocused()) {
        entry.pasted = await pasteText(text, { restoreClipboard: settings.restoreClipboard, pressEnter: settings.pressEnterAfterPaste })
      }
      addHistory(entry)
      recordUsage('silent', 1)
      try {
        saveSample(entry, path, ext, cropped)
      } catch (e) {
        console.warn('[learn] could not keep the clip:', e)
      }
      this.hooks.onEntry(entry)
      this.set('done', { text })
      this.hooks.hideOverlay(1200)
      void this.sendWebhook(entry)
      return entry
    } catch (e) {
      const entry: HistoryEntry = { ...base, error: (e as Error).message, processingMs: Date.now() - t0 }
      addHistory(entry)
      this.hooks.onEntry(entry)
      this.set('error', { message: entry.error })
      this.hooks.hideOverlay(4000)
      return entry
    } finally {
      rmSync(path, { force: true })
      this.silent = false
      setTimeout(() => this.state === 'done' && this.set('idle'), 1500)
    }
  }

  recorderFailed(message: string): void {
    this.clearTimers()
    setCancelKey(false, () => {})
    this.set('error', { message: `${this.silent ? 'Camera' : 'Microphone'} error: ${message}` })
    this.silent = false
    this.hooks.hideOverlay(3000)
  }

  private async sendWebhook(entry: HistoryEntry) {
    const { webhook } = getSettings()
    if (!webhook.enabled || !webhook.url) return
    try {
      await fetch(webhook.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: entry.id,
          text: entry.text,
          rawText: entry.rawText,
          language: entry.language,
          createdAt: new Date(entry.createdAt).toISOString(),
          durationMs: entry.durationMs
        }),
        signal: AbortSignal.timeout(10_000)
      })
    } catch (e) {
      console.warn('[webhook] failed:', e)
    }
  }
}
