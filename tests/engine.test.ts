import { mkdtempSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findEngineBinary, transcribeLocal } from '../src/main/transcribe/engine'
import { encodeWav } from '../src/shared/wav'

const fake = resolve(__dirname, 'fixtures/fake-engine.sh')

describe('speech engine runner', () => {
  it('runs the engine, reads its JSON and reports the detected language', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'akouo-test-'))
    const wav = join(dir, 'a.wav')
    writeFileSync(wav, encodeWav(new Float32Array(16000)))
    const res = await transcribeLocal(fake, '/models/ggml-base.bin', wav, { language: 'auto', translate: false, threads: 2 })
    expect(res).toEqual({ text: 'hola, um, ¿qué tal?', language: 'es' })
    expect(existsSync(join(dir, 'a.json'))).toBe(false) // cleans up after itself
  })

  it('prefers a configured path when it exists', () => {
    expect(findEngineBinary(fake, [])).toBe(fake)
    expect(findEngineBinary('/nope/akouo-engine', [resolve(__dirname, 'fixtures')])).toBeNull()
  })
})

import { engineFailure } from '../src/main/transcribe/engine'
describe('engine crash messages', () => {
  it('explains a processor that lacks an instruction', () => {
    expect(engineFailure(3221225501, '')).toMatch(/processor/)
    expect(engineFailure(3221225781, '')).toMatch(/missing/)
    expect(engineFailure(1, 'line one\nbad model')).toBe('The speech engine stopped (code 1): line one bad model')
  })
})
