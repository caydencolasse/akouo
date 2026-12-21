import { randomUUID } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DictationState, HistoryEntry, StatusEvent } from '@shared/types'
import { cleanup } from './cleanup'
import { setCancelKey } from './hotkeys'
import { pasteText } from './paste'
import { addHistory, audioDir, getSettings } from './store'
import { transcribe } from './transcribe'

export interface DictationHooks {
  broadcast: (event: StatusEvent) => void
  showOverlay: () => void
  hideOverlay: (delayMs: number) => void
  sendToRecorder: (channel: 'recorder:start' | 'recorder:stop' | 'recorder:cancel', payload?: unknown) => void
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

  constructor(private hooks: DictationHooks) {}

  get current(): DictationState {
    return this.state
  }

  private set(state: DictationState, extra: Omit<StatusEvent, 'state'> = {}) {
    console.log('[dictation]', state, extra.message ?? '')
    this.state = state
    this.hooks.broadcast({ state, ...extra })
  }

  toggle(): void {
    if (this.state === 'recording') this.stop()
    else if (this.state === 'idle' || this.state === 'done' || this.state === 'error') this.start()
  }

  start(): void {
    if (this.state === 'recording' || this.state === 'transcribing' || this.state === 'cleaning') return
    const s = getSettings()
    this.startedAt = Date.now()
    if (s.showOverlay) this.hooks.showOverlay()
    this.hooks.sendToRecorder('recorder:start', { microphoneId: s.microphoneId, playSounds: s.playSounds })
    setCancelKey(true, () => this.cancel())
    this.set('recording')
    // Never record forever if a key-up is missed.
    this.safetyTimer = setTimeout(() => this.state === 'recording' && this.stop(), 10 * 60_000)
  }

  stop(): void {
    if (this.state !== 'recording') return
    this.clearTimers()
    setCancelKey(false, () => {})
    this.set('transcribing')
    this.hooks.sendToRecorder('recorder:stop')
  }

  cancel(): void {
    if (this.state !== 'recording') return
    this.clearTimers()
    setCancelKey(false, () => {})
    this.hooks.sendToRecorder('recorder:cancel')
    this.set('idle', { message: 'Cancelled' })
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

  recorderFailed(message: string): void {
    this.clearTimers()
    setCancelKey(false, () => {})
    this.set('error', { message: `Microphone error: ${message}` })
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
