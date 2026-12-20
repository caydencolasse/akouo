import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { withDefaults } from '@shared/defaults'
import { countWords } from '@shared/text'
import type { HistoryEntry, KeyName, Settings, Stats } from '@shared/types'

// Everything lives in the app's own data folder on this computer. Nothing is sent anywhere.
export const dataDir = () => app.getPath('userData')
export const modelsDir = () => ensure(join(dataDir(), 'models'))
export const audioDir = () => ensure(join(dataDir(), 'audio'))
export const binDir = () => ensure(join(dataDir(), 'bin'))

function ensure(dir: string): string {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

function writeJson(file: string, value: unknown): void {
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(value, null, 2))
  renameSync(tmp, file) // atomic replace, so a crash never leaves a half-written file
}

// ---------- Settings ----------
let settingsCache: Settings | null = null
const settingsFile = () => join(dataDir(), 'settings.json')

export function getSettings(): Settings {
  if (!settingsCache) settingsCache = withDefaults(readJson<Partial<Settings>>(settingsFile(), {}))
  // Reflect whether keys are saved without ever exposing them.
  const secrets = readSecrets()
  settingsCache.savedKeys = Object.fromEntries(Object.keys(secrets).map((k) => [k, true]))
  return settingsCache
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const { savedKeys: _ignored, ...rest } = { ...getSettings(), ...patch }
  const next = withDefaults(rest)
  settingsCache = next
  writeJson(settingsFile(), next)
  return getSettings()
}

// ---------- Secrets (API keys), encrypted with the OS keychain when available ----------
type Secrets = Partial<Record<KeyName, string>>
const secretsFile = () => join(dataDir(), 'secrets.json')

function readSecrets(): Secrets {
  const raw = readJson<Record<string, string>>(secretsFile(), {})
  // Keys saved by the first version used two generic names.
  if (raw.aiKey && !raw.local) raw.local = raw.aiKey
  if (raw.transcriptionKey && !raw.groq) raw.groq = raw.transcriptionKey
  delete raw.aiKey
  delete raw.transcriptionKey
  const out: Secrets = {}
  for (const [k, v] of Object.entries(raw)) {
    try {
      out[k as keyof Secrets] = safeStorage.isEncryptionAvailable()
        ? safeStorage.decryptString(Buffer.from(v, 'base64'))
        : Buffer.from(v, 'base64').toString('utf8')
      if (!out[k as keyof Secrets]) delete out[k as keyof Secrets]
    } catch {
      /* unreadable key: treat as missing */
    }
  }
  return out
}

export function getSecret(name: KeyName): string {
  return readSecrets()[name] ?? ''
}

export function setSecret(name: KeyName, value: string): void {
  const raw = readJson<Record<string, string>>(secretsFile(), {})
  if (!value) delete raw[name]
  else
    raw[name] = safeStorage.isEncryptionAvailable()
      ? safeStorage.encryptString(value).toString('base64')
      : Buffer.from(value, 'utf8').toString('base64')
  writeJson(secretsFile(), raw)
}

// ---------- History ----------
let historyCache: HistoryEntry[] | null = null
const historyFile = () => join(dataDir(), 'history.json')

export function getHistory(): HistoryEntry[] {
  if (!historyCache) historyCache = readJson<HistoryEntry[]>(historyFile(), [])
  return historyCache
}

export function addHistory(entry: HistoryEntry): void {
  const list = [entry, ...getHistory()]
  const limit = getSettings().historyLimit
  historyCache = limit > 0 ? list.slice(0, limit) : list
  writeJson(historyFile(), historyCache)
}

export function updateHistory(id: string, patch: Partial<HistoryEntry>): HistoryEntry | undefined {
  const list = getHistory()
  const i = list.findIndex((e) => e.id === id)
  if (i < 0) return undefined
  list[i] = { ...list[i], ...patch }
  writeJson(historyFile(), list)
  return list[i]
}

export function deleteHistory(ids: string[] | 'all'): void {
  historyCache = ids === 'all' ? [] : getHistory().filter((e) => !ids.includes(e.id))
  writeJson(historyFile(), historyCache)
}

export function getStats(): Stats {
  const list = getHistory().filter((e) => !e.error)
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)
  let totalWords = 0
  let wordsToday = 0
  let ms = 0
  for (const e of list) {
    const w = countWords(e.text)
    totalWords += w
    ms += e.durationMs
    if (e.createdAt >= startOfDay.getTime()) wordsToday += w
  }
  const minutesSpoken = ms / 60000
  const avgWpm = minutesSpoken > 0 ? Math.round(totalWords / minutesSpoken) : 0
  // Typing averages about 40 words per minute; time saved is typing time minus speaking time.
  const minutesSaved = Math.max(0, totalWords / 40 - minutesSpoken)
  return {
    totalWords,
    totalEntries: list.length,
    wordsToday,
    minutesSpoken: Math.round(minutesSpoken * 10) / 10,
    avgWpm,
    minutesSaved: Math.round(minutesSaved)
  }
}
