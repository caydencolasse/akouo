import { describe, expect, it } from 'vitest'
import { encodeWav, resample, rms } from '../src/shared/wav'

describe('wav', () => {
  it('writes a valid 16 kHz mono PCM header', () => {
    const wav = encodeWav(new Float32Array(16000))
    const v = new DataView(wav.buffer)
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF')
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE')
    expect(v.getUint16(22, true)).toBe(1)
    expect(v.getUint32(24, true)).toBe(16000)
    expect(wav.length).toBe(44 + 32000)
  })
  it('resamples 48 kHz to 16 kHz', () => {
    expect(resample(new Float32Array(48000), 48000).length).toBe(16000)
  })
  it('measures loudness', () => {
    expect(rms(new Float32Array(100))).toBe(0)
    expect(rms(new Float32Array(100).fill(0.5))).toBeCloseTo(0.5)
  })
})
