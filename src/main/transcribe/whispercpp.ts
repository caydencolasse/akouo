import { execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { cpus } from 'node:os'
import { delimiter, join } from 'node:path'
import type { TranscribeOptions, TranscribeResult } from './index'

const EXE = process.platform === 'win32' ? '.exe' : ''
const NAMES = ['whisper-cli', 'whisper-cpp', 'whisper']

// Where to look for the whisper.cpp command-line program, in order.
export function whisperCandidates(extraDirs: string[]): string[] {
  const dirs = [
    ...extraDirs,
    ...(process.env.PATH ?? '').split(delimiter),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin'
  ].filter(Boolean)
  const out: string[] = []
  for (const d of dirs) for (const n of NAMES) out.push(join(d, n + EXE))
  return out
}

export function findWhisperBinary(configured: string, extraDirs: string[]): string | null {
  if (configured && existsSync(configured)) return configured
  return whisperCandidates(extraDirs).find((p) => existsSync(p)) ?? null
}

export function whisperVersion(bin: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(bin, ['--version'], { timeout: 5000 }, (err, stdout, stderr) => {
      const text = `${stdout}${stderr}`
      const m = text.match(/version[:\s]+v?([\d.]+)/i)
      resolve(m ? m[1] : err ? null : 'unknown')
    })
  })
}

interface WhisperJson {
  result?: { language?: string }
  transcription?: { text: string }[]
}

export async function transcribeWhisperCpp(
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
    // Reduce made-up text on silence (see whisper.cpp docs on hallucinations).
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
      else reject(new Error(`whisper.cpp exited with code ${code}: ${stderr.split('\n').slice(-5).join(' ').trim()}`))
    })
  })

  const jsonPath = outBase + '.json'
  const data = JSON.parse(readFileSync(jsonPath, 'utf8')) as WhisperJson
  rmSync(jsonPath, { force: true })
  const text = (data.transcription ?? []).map((s) => s.text).join('').trim()
  return { text, language: data.result?.language ?? opts.language }
}
