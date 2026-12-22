import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { AppleModelStatus } from '@shared/types'
import { resourcesBin } from './paths'
import { binDir } from './store'

// Apple's on-device model is only reachable from Swift, so akouo ships a tiny helper program
// (native/apple-ai) and talks to it over standard input and output.
const HELPER = 'akouo-apple-ai'

export function appleHelper(): string | null {
  if (process.platform !== 'darwin') return null
  return [join(resourcesBin(), HELPER), join(binDir(), HELPER)].find((p) => existsSync(p)) ?? null
}

export function appleStatus(): Promise<AppleModelStatus> {
  if (process.platform !== 'darwin') return Promise.resolve({ available: false, reason: 'Apple Intelligence is only available on a Mac.' })
  const bin = appleHelper()
  if (!bin)
    return Promise.resolve({
      available: false,
      reason: 'The Apple Intelligence helper isn’t built yet. In the akouo folder run: npm run setup:apple'
    })
  return new Promise((resolve) => {
    execFile(bin, ['--status'], { timeout: 8000 }, (err, stdout, stderr) => {
      try {
        resolve(JSON.parse(stdout) as AppleModelStatus)
      } catch {
        resolve({ available: false, reason: stderr.trim() || (err?.message ?? 'Apple Intelligence check failed.') })
      }
    })
  })
}

// ---------- The helper kept running (fast) ----------
// Starting the helper and loading Apple's model takes about a second, so akouo keeps one copy
// running and warms the model up when you start talking. If that copy can't start (an older
// helper without --serve), each request starts its own copy as before.
type Pending = { resolve: (v: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
let served: { child: ChildProcessWithoutNullStreams; ready: Promise<boolean>; pending: Map<number, Pending> } | null = null
let serveBroken = false
let nextId = 1

function server() {
  if (served || serveBroken) return served
  const bin = appleHelper()
  if (!bin) return null
  const child = spawn(bin, ['--serve'])
  const pending = new Map<number, Pending>()
  let buf = ''
  let markReady: (ok: boolean) => void = () => {}
  const ready = new Promise<boolean>((r) => (markReady = r))
  const readyTimer = setTimeout(() => {
    // An older helper waits for the end of its input instead of answering line by line.
    serveBroken = true
    markReady(false)
    child.kill()
  }, 4000)
  child.stdout.on('data', (d) => {
    buf += d.toString()
    let i: number
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (!line) continue
      let msg: { ready?: boolean; id?: number; text?: string; ok?: boolean; error?: string }
      try {
        msg = JSON.parse(line)
      } catch {
        continue
      }
      if (msg.ready) {
        clearTimeout(readyTimer)
        markReady(true)
        continue
      }
      const p = msg.id !== undefined ? pending.get(msg.id) : undefined
      if (!p) continue
      pending.delete(msg.id!)
      clearTimeout(p.timer)
      if (msg.error) p.reject(new Error(msg.error))
      else p.resolve(msg.text ?? '')
    }
  })
  const end = () => {
    clearTimeout(readyTimer)
    markReady(false)
    for (const p of pending.values()) {
      clearTimeout(p.timer)
      p.reject(new Error('Apple Intelligence stopped.'))
    }
    pending.clear()
    if (served?.child === child) served = null
  }
  child.on('exit', end)
  child.on('error', end)
  child.stdin.on('error', () => {})
  served = { child, ready, pending }
  return served
}

function ask(req: Record<string, unknown>, timeoutMs: number): Promise<string> | null {
  const s = server()
  if (!s) return null
  return s.ready.then((ok) => {
    if (!ok || !served) throw new Error('serve-unavailable')
    const id = nextId++
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        s.pending.delete(id)
        reject(new Error('Apple Intelligence took too long.'))
      }, timeoutMs)
      s.pending.set(id, { resolve, reject, timer })
      s.child.stdin.write(`${JSON.stringify({ id, ...req })}\n`)
    })
  })
}

/** Loads Apple's model ahead of time, e.g. when you start talking. */
export function appleWarm(instructions: string): void {
  if (process.platform !== 'darwin') return
  ask({ instructions, warm: true }, 15_000)?.catch(() => {})
}

export function stopApple(): void {
  served?.child.kill()
  served = null
}

export async function appleRespond(instructions: string, prompt: string): Promise<string> {
  const fast = ask({ instructions, prompt }, 45_000)
  if (fast) {
    try {
      return (await fast).trim()
    } catch (e) {
      if ((e as Error).message !== 'serve-unavailable') throw e
    }
  }
  return appleRespondOnce(instructions, prompt)
}

function appleRespondOnce(instructions: string, prompt: string): Promise<string> {
  const bin = appleHelper()
  if (!bin) return Promise.reject(new Error('The Apple Intelligence helper isn’t built yet. In the akouo folder run: npm run setup:apple'))
  return new Promise((resolve, reject) => {
    const child = spawn(bin, [])
    let out = ''
    let err = ''
    const timer = setTimeout(() => child.kill(), 45_000)
    child.stdout.on('data', (d) => (out += d.toString()))
    child.stderr.on('data', (d) => (err += d.toString()))
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(out.trim())
      else reject(new Error(err.trim() || `Apple Intelligence stopped (code ${code}).`))
    })
    child.stdin.end(JSON.stringify({ instructions, prompt }))
  })
}
