import { BrowserWindow, Menu, Tray, app, clipboard, dialog, globalShortcut, ipcMain, nativeImage, screen, session, shell, systemPreferences } from 'electron'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { HistoryEntry, KeyName, PracticeResult, Settings, StatusEvent } from '@shared/types'
import { practicePool, wordsWrong } from '@shared/practice'
import { lipRead } from './lipread'
import { cleanup } from './cleanup'
import { explainHttpError, joinUrl, testProvider } from './ai'
import { appleStatus, stopApple } from './apple'
import { sttProvider, type AiProviderId } from '@shared/providers'
import { Dictation } from './dictation'
import { startLog } from './log'
import { exportSummary, makeSummary, summaryState } from './summary'
import { dropQueue, shareInfo, startSharing } from './share'
import { learnFromEdit, openSamples, practiceStats, sampleStats, savePractice } from './learn'
import type { ExportFormat } from '@shared/summary'
import { applyHotkeys, silentShortcutOk, startCapture, stopCapture, type CaptureKind, hotkeyStatus, onHotkeyStatus, pushToTalkAvailable, shutdownHotkeys } from './hotkeys'
import { cancelDownload, deleteModel, downloadModel, listModels, migrateModelFiles } from './models'
import {
  dataDir,
  deleteHistory,
  getHistory,
  getSecret,
  getSettings,
  getStats,
  setSecret,
  updateHistory,
  updateSettings
} from './store'
import { modelPath, engineBinary } from './transcribe'
import { engineVersion } from './transcribe/engine'
import { OFFICIAL, accountState, canSilent, checkout, onAccountChange, openPortal, recordUsage, refreshPlan, signInStart, signInVerify, signOut, startPlanChecks } from './billing'
import { mcpStatus, resetMcpToken, restartMcp, startMcp, stopMcp } from './mcp'

// Lets the floating pill find your face, so silent dictation records a close-up of your mouth.
app.commandLine.appendSwitch('enable-experimental-web-platform-features')

let mainWindow: BrowserWindow | null = null
let overlay: BrowserWindow | null = null
let tray: Tray | null = null
let hideTimer: NodeJS.Timeout | null = null
let quitting = false

const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL
const preload = join(__dirname, '../preload/index.js')

function loadPage(win: BrowserWindow, page: 'index' | 'overlay') {
  if (isDev) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}.html`)
  else win.loadFile(join(__dirname, `../renderer/${page}.html`))
}

function broadcast(channel: string, payload: unknown) {
  for (const w of [mainWindow, overlay]) if (w && !w.isDestroyed()) w.webContents.send(channel, payload)
}

// ---------- Windows ----------
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 640,
    minHeight: 520,
    show: false,
    title: 'akouo',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#f9f9f9',
    icon: join(__dirname, '../../resources/icon.png'),
    webPreferences: { preload, sandbox: false, contextIsolation: true }
  })
  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('close', (e) => {
    // Closing the window keeps akouo running in the tray so the hotkey keeps working.
    if (!quitting) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  loadPage(mainWindow, 'index')
}

function createOverlay() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  const w = 240
  const h = 64
  overlay = new BrowserWindow({
    width: w,
    height: h,
    x: Math.round(width / 2 - w / 2),
    y: height - h - 24,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false, // never steal focus from the app you're typing in
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    webPreferences: { preload, sandbox: false, contextIsolation: true, backgroundThrottling: false }
  })
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  overlay.setIgnoreMouseEvents(true)
  loadPage(overlay, 'overlay')
}

function showMain() {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow()
  mainWindow?.show()
  mainWindow?.focus()
}

// ---------- Dictation ----------
const dictation = new Dictation({
  broadcast: (e: StatusEvent) => {
    broadcast('status', e)
    updateTray(e.state === 'recording')
  },
  showOverlay: () => {
    if (hideTimer) clearTimeout(hideTimer)
    overlay?.showInactive()
  },
  hideOverlay: (delay) => {
    if (hideTimer) clearTimeout(hideTimer)
    hideTimer = setTimeout(() => overlay?.hide(), delay)
  },
  sendToRecorder: (channel, payload) => overlay?.webContents.send(channel, payload),
  prepareCamera,
  isAppFocused: () => !!mainWindow?.isFocused(),
  onEntry: (entry: HistoryEntry) => broadcast('history:added', entry)
})

function registerHotkeys(settings: Settings) {
  return applyHotkeys(settings, {
    onToggle: () => dictation.toggle(),
    // While silent dictation is on, pressing the hold key once stops it.
    onPushStart: () => (dictation.isSilent ? dictation.stop() : dictation.start()),
    onPushEnd: () => !dictation.isSilent && dictation.stop(),
    onPushCancel: () => !dictation.isSilent && dictation.cancel(),
    // During silent dictation, a quick tap of the hold key stops it.
    onHoldTap: () => dictation.isSilent && dictation.stop(),
    onSilent: () => dictation.toggleSilent()
  })
}

// Keeps one practice clip. With `score`, the current silent dictation model reads it first, so you
// see how many words it got right; that counts as one silent dictation.
async function practiceClip(video: Buffer, mime: string, durationMs: number, cropped: boolean, frames: string[], sentence: string, score: boolean): Promise<PracticeResult> {
  if (!sentence.trim() || durationMs < 600 || video.byteLength < 2000) return { saved: false, message: 'That was too short. Mouth the whole sentence, then press Done.' }
  const settings = getSettings()
  const id = randomUUID()
  const ext = mime.includes('mp4') ? 'mp4' : 'webm'
  const path = join(tmpdir(), `akouo-practice-${id}.${ext}`)
  writeFileSync(path, video)
  try {
    let read: string | null = null
    let message: string | undefined
    if (score) {
      const allowed = canSilent()
      if (!allowed.ok) message = allowed.message
      else {
        try {
          read = await lipRead(settings, path, mime, { cropped, frames, durationMs })
          recordUsage('silent', 1)
        } catch (e) {
          message = (e as Error).message
        }
      }
    }
    savePractice({ id, clipPath: path, ext, cropped, durationMs, sentence, language: settings.spokenLanguage, model: settings.silent.model, read })
    return { saved: true, read, message, ...(read === null ? {} : wordsWrong(sentence, read)) }
  } catch (e) {
    return { saved: false, message: `Couldn't keep the clip: ${(e as Error).message}` }
  } finally {
    rmSync(path, { force: true })
  }
}

async function prepareCamera(): Promise<boolean> {
  if (process.platform !== 'darwin') return true
  if (systemPreferences.getMediaAccessStatus('camera') === 'granted') return true
  return systemPreferences.askForMediaAccess('camera').catch(() => false)
}

// ---------- Tray ----------
function trayIcon(recording: boolean) {
  const dir = join(__dirname, '../../resources')
  if (process.platform === 'darwin') {
    const file = join(dir, recording ? 'trayRecordingTemplate.png' : 'trayTemplate.png')
    const img = existsSync(file) ? nativeImage.createFromPath(file) : nativeImage.createEmpty()
    img.setTemplateImage(true)
    return img
  }
  const file = join(dir, 'icon.png')
  return existsSync(file) ? nativeImage.createFromPath(file).resize({ width: 20, height: 20 }) : nativeImage.createEmpty()
}

function updateTray(recording = false) {
  if (!tray) return
  tray.setImage(trayIcon(recording))
  tray.setToolTip(recording ? 'akouo — listening…' : 'akouo')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: recording ? 'Stop dictation' : 'Start dictation', click: () => dictation.toggle() },
      { type: 'separator' },
      { label: 'Open akouo', click: showMain },
      { label: 'Quit', click: () => app.quit() }
    ])
  )
}

// ---------- IPC ----------
function registerIpc() {
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:update', (_e, patch: Partial<Settings>) => {
    const wasSharing = getSettings().silent.share
    let next = updateSettings(patch)
    // Sharing counts only clips made from the moment it's switched on.
    if (next.silent.share && (!wasSharing || !next.silent.shareSince)) next = updateSettings({ silent: { ...next.silent, shareSince: Date.now() } })
    if (wasSharing && !next.silent.share) dropQueue()
    const hotkeys = registerHotkeys(next)
    if ('launchAtLogin' in patch) app.setLoginItemSettings({ openAtLogin: next.launchAtLogin })
    if ('mcp' in patch) {
      if (next.mcp.enabled) restartMcp()
      else stopMcp()
    }
    broadcast('settings:changed', next)
    return { settings: next, hotkeys }
  })
  ipcMain.handle('secret:set', (_e, name: KeyName, value: string) => {
    setSecret(name, value)
    return getSettings()
  })

  ipcMain.handle('history:list', () => getHistory())
  ipcMain.handle('history:delete', (_e, ids: string[] | 'all') => deleteHistory(ids))
  ipcMain.handle('history:update', (_e, id: string, patch: Partial<HistoryEntry>) => updateHistory(id, patch))
  // Editing the text teaches akouo: new names go into the Dictionary, silent clips get the corrected text.
  ipcMain.handle('history:edit', (_e, id: string, text: string) => {
    const entry = getHistory().find((h) => h.id === id)
    if (!entry || entry.text === text) return { entry, terms: [] as string[] }
    const learned = learnFromEdit(entry, text)
    const updated = updateHistory(id, { text, edited: true })
    if (learned.terms.length) broadcast('settings:changed', getSettings())
    return { entry: updated, terms: learned.terms }
  })
  ipcMain.handle('learn:stats', () => sampleStats())
  ipcMain.handle('share:info', () => shareInfo())
  ipcMain.handle('learn:open', () => openSamples())
  // Practice: sentences to mouth, and the clips kept with their known words.
  ipcMain.handle('practice:state', () => {
    const s = getSettings()
    const dictated = getHistory().filter((h) => !h.error && h.text).slice(0, 200).map((h) => h.text)
    return { stats: practiceStats(), pool: practicePool(dictated, s.spokenLanguage) }
  })
  ipcMain.handle('practice:save', (_e, video: Uint8Array, mime: string, durationMs: number, cropped: boolean, frames: string[], sentence: string, score: boolean) =>
    practiceClip(Buffer.from(video), String(mime), Number(durationMs), !!cropped, Array.isArray(frames) ? frames.filter((f) => typeof f === 'string') : [], String(sentence).slice(0, 300), !!score)
  )
  ipcMain.handle('history:recleanup', async (_e, id: string) => {
    const entry = getHistory().find((h) => h.id === id)
    if (!entry || !entry.rawText) return entry
    const { text, note } = await cleanup(getSettings(), entry.rawText, entry.language)
    return updateHistory(id, { text, note, cleanup: getSettings().cleanupMode })
  })
  ipcMain.handle('stats:get', () => getStats())
  ipcMain.handle('summary:state', (_e, day?: string) => summaryState(day))
  ipcMain.handle('summary:make', (_e, day?: string) => makeSummary(day))
  ipcMain.handle('summary:export', (_e, day: string, format: ExportFormat) => exportSummary(mainWindow, day, format))

  ipcMain.handle('models:list', () => listModels())
  ipcMain.handle('models:download', async (_e, id: string) => {
    try {
      await downloadModel(id, (mid, progress) => broadcast('models:progress', { id: mid, progress }))
      return { ok: true }
    } catch (e) {
      return { ok: false, message: (e as Error).message }
    } finally {
      broadcast('models:changed', listModels())
    }
  })
  ipcMain.handle('models:cancel', (_e, id: string) => cancelDownload(id))
  ipcMain.handle('models:delete', (_e, id: string) => {
    deleteModel(id)
    return listModels()
  })

  ipcMain.handle('engine:status', async () => {
    const s = getSettings()
    const bin = engineBinary(s)
    const mp = modelPath(s.speechModel)
    return {
      engineBinary: bin,
      engineVersion: bin ? await engineVersion(bin) : null,
      modelPresent: !!mp && existsSync(mp),
      pushToTalkAvailable: pushToTalkAvailable(),
      hotkeys: hotkeyStatus(),
      platform: process.platform
    }
  })

  ipcMain.handle('hotkeys:capture', (e, kind: CaptureKind) =>
    startCapture(kind, (ev) => {
      if (!e.sender.isDestroyed()) e.sender.send('hotkeys:captured', ev)
    })
  )
  ipcMain.handle('hotkeys:stopCapture', (_e, id: number) => stopCapture(id))
  ipcMain.handle('hotkeys:pause', (_e, paused: boolean) => {
    if (paused) globalShortcut.unregisterAll()
    else registerHotkeys(getSettings())
  })
  ipcMain.handle('dictation:toggle', () => dictation.toggle())
  ipcMain.handle('dictation:toggleSilent', () => dictation.toggleSilent())
  ipcMain.handle('recorder:video', (_e, video: Uint8Array, mime: string, durationMs: number, cropped: boolean, frames: string[] = []) =>
    dictation.handleVideo(Buffer.from(video), mime, durationMs, cropped, Array.isArray(frames) ? frames.filter((f) => typeof f === 'string') : [])
  )
  ipcMain.handle('app:silentShortcutOk', () => silentShortcutOk())
  ipcMain.handle('app:buildInfo', () => ({ version: app.getVersion(), official: OFFICIAL }))
  // Account and plan
  ipcMain.handle('account:state', () => accountState())
  ipcMain.handle('account:signInStart', (_e, email: string) => signInStart(String(email)))
  ipcMain.handle('account:signInVerify', (_e, code: string) => signInVerify(String(code)))
  ipcMain.handle('account:signOut', () => signOut())
  ipcMain.handle('account:refresh', () => refreshPlan())
  ipcMain.handle('account:checkout', (_e, plan: 'pro' | 'ultra', interval: 'month' | 'year', code: string) => checkout(plan, interval, String(code ?? '')))
  ipcMain.handle('account:portal', () => openPortal())
  // MCP
  ipcMain.handle('mcp:status', () => mcpStatus())
  ipcMain.handle('mcp:resetToken', () => {
    resetMcpToken()
    return mcpStatus()
  })
  ipcMain.handle('dictation:cancel', () => dictation.cancel())
  ipcMain.handle('dictation:state', () => dictation.current)

  // From the recorder (overlay) window.
  ipcMain.handle('recorder:audio', (_e, wav: Uint8Array, durationMs: number, level: number) =>
    dictation.handleAudio(new Uint8Array(wav), durationMs, level)
  )
  ipcMain.handle('recorder:error', (_e, message: string) => dictation.recorderFailed(message))

  ipcMain.handle('test:ai', (_e, provider: AiProviderId) => testProvider(getSettings(), provider))
  ipcMain.handle('test:transcription', async () => {
    const s = getSettings()
    const p = sttProvider(s.transcription.provider)
    const key = getSecret(p.id === 'custom' ? 'stt-custom' : p.id)
    if (p.needsKey && !key) return { ok: false, message: `Add your ${p.name} API key first.` }
    const url = joinUrl((p.editableUrl && s.transcription.baseUrl) || p.baseUrl, 'models')
    try {
      const res = await fetch(url, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(8000) })
      if (!res.ok) return { ok: false, message: explainHttpError(p.name, res.status, await res.text()) }
      return { ok: true, message: `Connected to ${p.name}.` }
    } catch (e) {
      return { ok: false, message: `Couldn't reach ${p.name}: ${(e as Error).message}` }
    }
  })
  ipcMain.handle('apple:status', () => appleStatus())
  ipcMain.handle('test:webhook', async () => {
    const { webhook } = getSettings()
    try {
      const res = await fetch(webhook.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ test: true, text: 'Hello from akouo', createdAt: new Date().toISOString() }),
        signal: AbortSignal.timeout(8000)
      })
      return { ok: res.ok, message: res.ok ? 'Webhook received the test message' : `Webhook answered ${res.status}` }
    } catch (e) {
      return { ok: false, message: (e as Error).message }
    }
  })
  ipcMain.handle('app:pickFile', async (_e, title: string) => {
    const r = await dialog.showOpenDialog({ title, properties: ['openFile'] })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('app:copy', (_e, text: string) => clipboard.writeText(text))
  ipcMain.handle('app:openDataFolder', () => shell.openPath(dataDir()))
  ipcMain.handle('app:openExternal', (_e, url: string) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
  })
  ipcMain.handle('app:openPrivacySettings', (_e, pane: 'microphone' | 'accessibility' | 'camera') => {
    if (process.platform === 'darwin') {
      const id = { microphone: 'Privacy_Microphone', camera: 'Privacy_Camera', accessibility: 'Privacy_Accessibility' }[pane]
      void shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${id}`)
    } else if (process.platform === 'win32' && pane === 'microphone') {
      void shell.openExternal('ms-settings:privacy-microphone')
    }
  })
  ipcMain.handle('app:permissions', () => ({
    microphone: process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('microphone') : 'granted',
    camera: process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('camera') : 'granted',
    accessibility: process.platform === 'darwin' ? systemPreferences.isTrustedAccessibilityClient(false) : true
  }))
  ipcMain.handle('app:requestAccessibility', () =>
    process.platform === 'darwin' ? systemPreferences.isTrustedAccessibilityClient(true) : true
  )
}

// ---------- Startup ----------
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()
app.on('second-instance', showMain)

app.whenReady().then(async () => {
  startLog()
  if (process.platform === 'darwin') {
    await systemPreferences.askForMediaAccess('microphone').catch(() => false)
  }
  // Allow the microphone for our own windows only.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media'))

  // Keep the native menu on macOS (Edit shortcuts); hide the File/Edit bar elsewhere.
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
  migrateModelFiles()
  registerIpc()
  createOverlay()
  createMainWindow()
  tray = new Tray(trayIcon(false))
  tray.on('click', showMain)
  updateTray(false)

  // Ask macOS for keyboard access up front; this adds akouo to the Accessibility list and
  // shows the system prompt. akouo turns hold-to-talk on as soon as it's allowed.
  if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(false)) {
    systemPreferences.isTrustedAccessibilityClient(true)
  }
  onHotkeyStatus((s) => broadcast('hotkeys:changed', s))
  const settings = getSettings()
  registerHotkeys(settings)
  onAccountChange((a) => broadcast('account:changed', a))
  if (getSettings().silent.share && !getSettings().silent.shareSince) updateSettings({ silent: { ...getSettings().silent, shareSince: Date.now() } })
  startSharing()
  startPlanChecks()
  startMcp()
})

app.on('activate', showMain)
app.on('before-quit', () => {
  quitting = true
})
app.on('will-quit', () => {
  shutdownHotkeys()
  stopMcp()
  stopApple()
})
app.on('window-all-closed', () => {
  /* stay in the tray */
})
