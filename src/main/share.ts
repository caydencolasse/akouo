// "Help train akouo's lip reading": in the official app, silent dictation clips are sent to akouo's
// server to train its own lip-reading model. On by default, explained in the terms
// (https://www.akouo.ai/terms#training) and switched off in Settings → Data and Privacy.
// Copies built from the source never share.
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { OFFICIAL } from './billing'
import { samplesDir } from './learn'
import { dataDir, getSettings } from './store'
import type { Settings } from '@shared/types'

const API = (import.meta.env.MAIN_VITE_AKOUO_API as string | undefined) || 'https://akouo-ai.vercel.app'
const WAIT = 3600_000 // an hour to correct the text in History first
const MAX_CLIP = 3 * 1024 * 1024

export const shareActive = (s: Settings = getSettings()) => OFFICIAL && s.silent.share

interface Install {
  installId: string
  token: string
}
const installFile = () => join(dataDir(), 'training.json')
function savedInstall(): Install | null {
  try {
    return existsSync(installFile()) ? JSON.parse(readFileSync(installFile(), 'utf8')) : null
  } catch {
    return null
  }
}
async function install(): Promise<Install> {
  const saved = savedInstall()
  if (saved?.token) return saved
  const res = await fetch(`${API}/api/training/register`, { method: 'POST', signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`register answered ${res.status}`)
  const got = (await res.json()) as Install
  writeFileSync(installFile(), JSON.stringify(got, null, 2))
  return got
}

interface Sample {
  id: string
  createdAt: string
  language: string
  model: string
  read: string
  text: string
  corrected: string | null
  cropped: boolean
  durationMs: number
  practice?: boolean
  shared?: boolean
  skipped?: boolean
}

function pending(): { dir: string; file: string; sample: Sample; clip: string }[] {
  const root = samplesDir()
  if (!existsSync(root)) return []
  const out = []
  for (const id of readdirSync(root)) {
    const dir = join(root, id)
    const file = join(dir, 'sample.json')
    if (!existsSync(file)) continue
    try {
      const sample = JSON.parse(readFileSync(file, 'utf8')) as Sample
      if (sample.shared || sample.skipped) continue
      const clip = readdirSync(dir).find((f) => f.startsWith('clip.'))
      if (clip) out.push({ dir, file, sample, clip: join(dir, clip) })
    } catch {
      /* skip */
    }
  }
  return out
}

let running = false
/** Sends clips that are over an hour old and were made while sharing was on. */
export async function shareNow(): Promise<number> {
  const s = getSettings()
  if (!shareActive(s) || running || !s.silent.shareSince) return 0
  running = true
  let sent = 0
  try {
    for (const p of pending()) {
      const made = Date.parse(p.sample.createdAt)
      if (!(made >= s.silent.shareSince) || Date.now() - made < WAIT) continue
      const ext = p.clip.split('.').pop() || 'webm'
      const data = readFileSync(p.clip)
      // Practice clips stay: they're your practice record.
      const keepLocal = getSettings().silent.learn || !!p.sample.practice
      if (data.byteLength > MAX_CLIP) {
        writeFileSync(p.file, JSON.stringify({ ...p.sample, skipped: true }, null, 2))
        continue
      }
      const { token } = await install()
      const res = await fetch(`${API}/api/training/upload`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ext,
          clip: data.toString('base64'),
          appVersion: app.getVersion(),
          sample: { practice: !!p.sample.practice, id: p.sample.id, createdAt: p.sample.createdAt, language: p.sample.language, model: p.sample.model, read: p.sample.read, corrected: p.sample.corrected, cropped: p.sample.cropped, durationMs: p.sample.durationMs }
        }),
        signal: AbortSignal.timeout(60_000)
      })
      if (!res.ok) throw new Error(`upload answered ${res.status}`)
      sent++
      // Kept only for sharing? Then it's done here.
      if (keepLocal) writeFileSync(p.file, JSON.stringify({ ...p.sample, shared: true }, null, 2))
      else rmSync(p.dir, { recursive: true, force: true })
    }
  } catch (e) {
    console.warn('[share] will try again later:', (e as Error).message)
  } finally {
    running = false
  }
  if (sent) console.log(`[share] sent ${sent} silent dictation clip(s) for training`)
  return sent
}

/** Turning sharing off empties the queue of clips that were kept only to be shared. */
export function dropQueue(): void {
  if (getSettings().silent.learn) return
  for (const p of pending()) if (!p.sample.practice) rmSync(p.dir, { recursive: true, force: true })
}

export function shareInfo(): { official: boolean; installId: string | null } {
  return { official: OFFICIAL, installId: savedInstall()?.installId ?? null }
}

export function startSharing(): void {
  setTimeout(() => void shareNow(), 60_000)
  setInterval(() => void shareNow(), 15 * 60_000)
}
