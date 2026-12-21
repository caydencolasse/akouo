import { execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { cpus } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import type { TranscribeOptions, TranscribeResult } from './index'

const EXE = process.platform === 'win32' ? '.exe' : ''
// akouo's own copy of the engine, built by `npm run setup:engine` and bundled inside the app.
const BUNDLED = 'akouo-engine'
// A system-wide install of the same open-source engine also works, as a fallback.
const SYSTEM_NAMES = ['whisper-cli', 'whisper-cpp']

// Where to look for the speech engine program, in order.
export function engineCandidates(extraDirs: string[]): string[] {
  const out = extraDirs.map((d) => join(d, BUNDLED + EXE))
  const dirs = [...(process.env.PATH ?? '').split(delimiter), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'].filter(Boolean)
  for (const d of dirs) for (const n of SYSTEM_NAMES) out.push(join(d, n + EXE))
  return out
}

export function findEngineBinary(configured: string, extraDirs: string[]): string | null {
  if (configured && existsSync(configured)) return configured
  return engineCandidates(extraDirs).find((p) => existsSync(p)) ?? null
}

export function engineVersion(bin: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(bin, ['--version'], { timeout: 5000 }, (err, stdout, stderr) => {
      const text = `${stdout}${stderr}`
      const m = text.match(/version[:\s]+v?([\d.]+)/i)
      resolve(m ? m[1] : err ? null : 'unknown')
    })
  })
}

interface EngineJson {
  result?: { language?: string }
  transcription?: { text: string }[]
}

export async function transcribeLocal(
  bin: string,
  modelPath: string,
  wavPath: string,
  opts: TranscribeOptions
): Promise<TranscribeResult> {
  const outBase = wavPath.replace(/\.wav$/, '')
  const threads = opts.threads > 0 ? opts.threads : Math.max(1, Math.min(8, cpus().length - 1))
  const args = [
    '-m', modelPath,
    '-f', wavPath,
    '-l', opts.language || 'auto',
    '-t', String(threads),
    '-oj', '-of', outBase,
    '-np', '-nt',
    // Keep the engine from inventing words during silence.
    '-sns'
  ]
  if (opts.translate) args.push('-tr')
  if (opts.prompt) args.push('--prompt', opts.prompt)

  await new Promise<void>((resolve, reject) => {
    // The engine's CPU parts sit next to it; Linux needs to be told where to find them.
    const env = process.platform === 'linux' ? { ...process.env, LD_LIBRARY_PATH: [dirname(bin), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') } : process.env
    const child = spawn(bin, args, { windowsHide: true, cwd: dirname(bin), env })
    let stderr = ''
    child.stderr.on('data', (d) => (stderr += d.toString()))
    const timer = setTimeout(() => child.kill(), opts.timeoutMs ?? 5 * 60_000)
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(new Error(engineFailure(code, stderr)))
    })
  })

  const jsonPath = outBase + '.json'
  const data = JSON.parse(readFileSync(jsonPath, 'utf8')) as EngineJson
  rmSync(jsonPath, { force: true })
  const text = (data.transcription ?? []).map((s) => s.text).join('').trim()
  return { text, language: data.result?.language ?? opts.language }
}

/** Plain-language message for an engine that stopped with an error. */
export function engineFailure(code: number | null, stderr: string): string {
  const tail = stderr.split('\n').filter(Boolean).slice(-3).join(' ').trim()
  // Windows "illegal instruction" (0xC000001D) or Unix SIGILL: this computer's processor lacks an instruction the engine used.
  if (code === 3221225501 || code === -1073741795 || code === 132) {
    return 'The speech engine doesn’t support this computer’s processor. Update akouo to the latest version.'
  }
  // Windows "DLL not found" (0xC0000135).
  if (code === 3221225781 || code === -1073741515) return 'Part of the speech engine is missing. Reinstall akouo.'
  return `The speech engine stopped (code ${code})${tail ? `: ${tail}` : '.'}`
}
