import { execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { cpus } from 'node:os'
import { delimiter, join } from 'node:path'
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
    const child = spawn(bin, args, { windowsHide: true })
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
      else reject(new Error(`The speech engine stopped with code ${code}: ${stderr.split('\n').slice(-5).join(' ').trim()}`))
    })
  })

  const jsonPath = outBase + '.json'
  const data = JSON.parse(readFileSync(jsonPath, 'utf8')) as EngineJson
  rmSync(jsonPath, { force: true })
  const text = (data.transcription ?? []).map((s) => s.text).join('').trim()
  return { text, language: data.result?.language ?? opts.language }
}
