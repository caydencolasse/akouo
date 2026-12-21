import { BrowserWindow, dialog } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { aiProvider } from '@shared/providers'
import { sanitizeModelOutput } from '@shared/text'
import {
  MERGE_PROMPT,
  SUMMARY_PROMPT,
  basicSummary,
  chunkLines,
  dayKey,
  entriesForDay,
  exportMarkdown,
  markdownToText,
  printableHtml,
  transcriptLines,
  type DailySummary,
  type ExportFormat
} from '@shared/summary'
import { chat } from './ai'
import { dataDir, getHistory, getSettings } from './store'

const file = () => join(dataDir(), 'summaries.json')
let cache: Record<string, DailySummary> | null = null

function load(): Record<string, DailySummary> {
  if (!cache) {
    try {
      cache = existsSync(file()) ? JSON.parse(readFileSync(file(), 'utf8')) : {}
    } catch {
      cache = {}
    }
  }
  return cache!
}

function save(s: DailySummary) {
  const all = load()
  all[s.day] = s
  // Keep the last 60 days.
  const keep = Object.keys(all).sort().slice(-60)
  cache = Object.fromEntries(keep.map((k) => [k, all[k]]))
  writeFileSync(file(), JSON.stringify(cache, null, 2))
}

export interface SummaryState {
  day: string
  entryCount: number // dictations so far that day
  summary: DailySummary | null // last summary written, if any
  stale: boolean // newer dictations exist than the summary covers
}

export function summaryState(day = dayKey()): SummaryState {
  const entries = entriesForDay(getHistory(), day)
  const summary = load()[day] ?? null
  return { day, entryCount: entries.length, summary, stale: !!summary && summary.entryCount !== entries.length }
}

// Apple's on-device model has a small context, so long days are summarised in parts and then merged.
const chunkSize = (provider: string) => (provider === 'apple' ? 5000 : 40000)

export async function makeSummary(day = dayKey()): Promise<DailySummary> {
  const settings = getSettings()
  const entries = entriesForDay(getHistory(), day)
  if (!entries.length) throw new Error('Nothing was dictated on this day yet.')
  const wordCount = entries.reduce((n, e) => n + e.text.split(/\s+/).filter(Boolean).length, 0)
  const base = { day, createdAt: Date.now(), entryCount: entries.length, wordCount }
  const provider = settings.ai.provider
  const name = aiProvider(provider).name

  let result: DailySummary
  try {
    const chunks = chunkLines(transcriptLines(entries), chunkSize(provider))
    const parts: string[] = []
    for (const c of chunks) parts.push(sanitizeModelOutput(await chat(settings, provider, SUMMARY_PROMPT, `<day>\n${c}\n</day>`)))
    let md = parts[0]
    if (parts.length > 1) {
      md = sanitizeModelOutput(await chat(settings, provider, MERGE_PROMPT, `<parts>\n${parts.join('\n\n---\n\n')}\n</parts>`))
    }
    if (!md.trim()) throw new Error('The reply was empty.')
    result = { ...base, markdown: md.trim(), source: 'ai', provider: name }
  } catch (e) {
    console.warn(`[summary] AI summary failed: ${(e as Error).message}`)
    result = {
      ...base,
      markdown: basicSummary(entries),
      source: 'basic',
      note: `${name} couldn't write the summary (${(e as Error).message}), so this is a plain digest.`
    }
  }
  save(result)
  return result
}

export async function exportSummary(win: BrowserWindow | null, day: string, format: ExportFormat): Promise<string | null> {
  const state = summaryState(day)
  const summary = state.summary && !state.stale ? state.summary : await makeSummary(day)
  const md = exportMarkdown(summary, entriesForDay(getHistory(), day))
  const opts = {
    title: 'Export daily summary',
    defaultPath: `akouo-summary-${day}.${format}`,
    filters: [{ name: format.toUpperCase(), extensions: [format] }]
  }
  const pick = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (pick.canceled || !pick.filePath) return null
  const path = pick.filePath

  if (format === 'md') await writeFile(path, md)
  else if (format === 'txt') await writeFile(path, markdownToText(md))
  else await writeFile(path, await toPdf(printableHtml(md, `akouo summary ${day}`)))
  console.log(`[summary] exported ${format} for ${day}`)
  return path
}

async function toPdf(html: string): Promise<Buffer> {
  const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } })
  try {
    await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    return await w.webContents.printToPDF({ pageSize: 'Letter', printBackground: true })
  } finally {
    w.destroy()
  }
}
