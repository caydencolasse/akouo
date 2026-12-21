import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Writes akouo's own messages to a log file in its data folder (logs/akouo.log), so problems
// on someone's computer can be looked into. It holds app events only, never what you dictate.
let file = ''

function write(level: string, args: unknown[]) {
  if (!file) return
  const line = `${new Date().toISOString()} ${level} ${args
    .map((a) => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : JSON.stringify(a)))
    .join(' ')}\n`
  try {
    appendFileSync(file, line)
  } catch {
    /* logging must never break the app */
  }
}

export function startLog() {
  const dir = join(app.getPath('userData'), 'logs')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  file = join(dir, 'akouo.log')
  try {
    if (existsSync(file) && statSync(file).size > 2_000_000) renameSync(file, file + '.old')
  } catch {
    /* ignore */
  }
  for (const level of ['log', 'warn', 'error'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      original(...args)
      write(level.toUpperCase(), args)
    }
  }
  console.log(`akouo ${app.getVersion()} starting on ${process.platform} ${process.arch}`)
}
