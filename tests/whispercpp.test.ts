import { mkdtempSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findWhisperBinary, transcribeWhisperCpp } from '../src/main/transcribe/whispercpp'
import { encodeWav } from '../src/shared/wav'

const fake = resolve(__dirname, 'fixtures/fake-whisper.sh')

describe('whisper.cpp runner', () => {
  it('runs the engine, reads its JSON and reports the detected language', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'akouo-test-'))
    const wav = join(dir, 'a.wav')
    writeFileSync(wav, encodeWav(new Float32Array(16000)))
    const res = await transcribeWhisperCpp(fake, '/models/ggml-base.bin', wav, { language: 'auto', translate: false, threads: 2 })
    expect(res).toEqual({ text: 'hola, um, ¿qué tal?', language: 'es' })
    expect(existsSync(join(dir, 'a.json'))).toBe(false) // cleans up after itself
  })

  it('prefers a configured path when it exists', () => {
    expect(findWhisperBinary(fake, [])).toBe(fake)
    expect(findWhisperBinary('/nope/whisper-cli', [resolve(__dirname, 'fixtures')])).toBeNull()
  })
})
