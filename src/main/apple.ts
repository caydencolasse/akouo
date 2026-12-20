import { execFile, spawn } from 'node:child_process'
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

export function appleRespond(instructions: string, prompt: string): Promise<string> {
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
