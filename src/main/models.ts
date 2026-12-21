import { createWriteStream, existsSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { MODEL_BASE_URL, MODEL_CATALOG, findModel, localFile } from '@shared/models'
import type { ModelState } from '@shared/types'
import { modelsDir } from './store'

const active = new Map<string, { progress: number; abort: AbortController }>()

// Models downloaded by earlier versions kept the host's file names; give them akouo's names.
export function migrateModelFiles(): void {
  for (const m of MODEL_CATALOG) {
    const oldPath = join(modelsDir(), m.file)
    const newPath = join(modelsDir(), localFile(m))
    if (existsSync(oldPath) && !existsSync(newPath)) renameSync(oldPath, newPath)
  }
}

export function listModels(): ModelState[] {
  return MODEL_CATALOG.map((m) => {
    const file = join(modelsDir(), localFile(m))
    const dl = active.get(m.id)
    return {
      ...m,
      downloaded: existsSync(file) && statSync(file).size > 1_000_000,
      downloading: !!dl,
      progress: dl?.progress ?? 0
    }
  })
}

export async function downloadModel(id: string, onProgress: (id: string, progress: number) => void): Promise<void> {
  const m = findModel(id)
  if (!m) throw new Error(`Unknown model ${id}`)
  if (active.has(id)) return
  const abort = new AbortController()
  active.set(id, { progress: 0, abort })
  const dest = join(modelsDir(), localFile(m))
  const part = dest + '.part'
  try {
    const res = await fetch(MODEL_BASE_URL + m.file, { signal: abort.signal })
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`)
    const total = Number(res.headers.get('content-length')) || m.sizeMB * 1024 * 1024
    let received = 0
    let lastSent = 0
    const body = Readable.fromWeb(res.body as never)
    body.on('data', (chunk: Buffer) => {
      received += chunk.length
      const p = Math.min(1, received / total)
      active.set(id, { progress: p, abort })
      if (p - lastSent > 0.01) {
        lastSent = p
        onProgress(id, p)
      }
    })
    await pipeline(body, createWriteStream(part))
    renameSync(part, dest)
    onProgress(id, 1)
  } catch (e) {
    rmSync(part, { force: true })
    throw e
  } finally {
    active.delete(id)
  }
}

export function cancelDownload(id: string): void {
  active.get(id)?.abort.abort()
}

export function deleteModel(id: string): void {
  const m = findModel(id)
  if (m) rmSync(join(modelsDir(), localFile(m)), { force: true })
}
