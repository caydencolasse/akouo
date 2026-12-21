import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { findModel, localFile } from '@shared/models'
import { sttProvider } from '@shared/providers'
import type { Settings } from '@shared/types'
import { binDir, getSecret, modelsDir } from '../store'
import { resourcesBin } from '../paths'
import { transcribeOpenAICompatible } from './openai'
import { findEngineBinary, transcribeLocal } from './engine'

export interface TranscribeOptions {
  language: string
  translate: boolean
  prompt?: string
  threads: number
  timeoutMs?: number
}

export interface TranscribeResult {
  text: string
  language: string
}

export function engineBinary(settings: Settings): string | null {
  return findEngineBinary(settings.engineBinaryPath, [resourcesBin(), binDir()])
}

export function modelPath(id: string): string | null {
  const m = findModel(id)
  return m ? join(modelsDir(), localFile(m)) : null
}

// The engine accepts a short hint that nudges spelling; vocabulary words go there.
function vocabularyPrompt(settings: Settings): string | undefined {
  if (!settings.vocabulary.length) return undefined
  return settings.vocabulary.slice(0, 60).join(', ')
}

export async function transcribe(settings: Settings, wavPath: string): Promise<TranscribeResult> {
  const opts: TranscribeOptions = {
    language: settings.spokenLanguage,
    translate: settings.translateToEnglish,
    prompt: vocabularyPrompt(settings),
    threads: settings.engineThreads
  }

  if (settings.engine === 'cloud') {
    const p = sttProvider(settings.transcription.provider)
    const key = getSecret(p.id === 'custom' ? 'stt-custom' : p.id)
    if (p.needsKey && !key) throw new Error(`Add your ${p.name} API key in Connections, or switch speech-to-text back to "On this computer".`)
    const baseUrl = (p.editableUrl && settings.transcription.baseUrl) || p.baseUrl
    return transcribeOpenAICompatible(p.name, baseUrl, settings.transcription.model || p.defaultModel, key, wavPath, opts)
  }

  const bin = engineBinary(settings)
  if (!bin) throw new Error('ENGINE_MISSING')
  const model = modelPath(settings.speechModel)
  if (!model || !existsSync(model)) throw new Error('MODEL_MISSING')
  // English-only models can't transcribe or translate other languages.
  if (settings.speechModel.endsWith('.en')) opts.language = 'en'
  return transcribeLocal(bin, model, wavPath, opts)
}
