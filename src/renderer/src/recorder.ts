import { encodeWav, resample, rms } from '@shared/wav'

// Captures the microphone while dictating and produces a 16 kHz mono WAV for the speech engine.
export class Recorder {
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private node: ScriptProcessorNode | null = null
  private analyser: AnalyserNode | null = null
  private chunks: Float32Array[] = []
  private startedAt = 0

  async start(microphoneId: string): Promise<void> {
    this.chunks = []
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: microphoneId ? { exact: microphoneId } : undefined,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    })
    this.ctx = new AudioContext()
    const source = this.ctx.createMediaStreamSource(this.stream)
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 256
    this.node = this.ctx.createScriptProcessor(4096, 1, 1)
    this.node.onaudioprocess = (e) => this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)))
    source.connect(this.analyser)
    source.connect(this.node)
    this.node.connect(this.ctx.destination)
    this.startedAt = performance.now()
  }

  // 0..1 loudness for the waveform animation.
  level(): number {
    if (!this.analyser) return 0
    const data = new Uint8Array(this.analyser.fftSize)
    this.analyser.getByteTimeDomainData(data)
    let peak = 0
    for (const v of data) peak = Math.max(peak, Math.abs(v - 128))
    return Math.min(1, peak / 64)
  }

  async stop(): Promise<{ wav: Uint8Array; durationMs: number; level: number }> {
    const durationMs = performance.now() - this.startedAt
    const rate = this.ctx?.sampleRate ?? 48000
    await this.teardown()
    const total = this.chunks.reduce((n, c) => n + c.length, 0)
    const all = new Float32Array(total)
    let o = 0
    for (const c of this.chunks) {
      all.set(c, o)
      o += c.length
    }
    this.chunks = []
    const pcm = resample(all, rate)
    return { wav: encodeWav(pcm), durationMs, level: rms(pcm) }
  }

  async cancel(): Promise<void> {
    await this.teardown()
    this.chunks = []
  }

  private async teardown() {
    this.node?.disconnect()
    this.analyser?.disconnect()
    this.stream?.getTracks().forEach((t) => t.stop()) // turns the mic light off right away
    await this.ctx?.close().catch(() => {})
    this.node = null
    this.analyser = null
    this.stream = null
    this.ctx = null
  }
}

// Short, soft start/stop chimes.
export function chime(kind: 'start' | 'stop') {
  const ctx = new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  const [a, b] = kind === 'start' ? [660, 880] : [880, 560]
  osc.frequency.setValueAtTime(a, ctx.currentTime)
  osc.frequency.linearRampToValueAtTime(b, ctx.currentTime + 0.09)
  gain.gain.setValueAtTime(0.0001, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16)
  osc.connect(gain).connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + 0.18)
  osc.onended = () => void ctx.close()
}

// Records the camera for silent dictation. Only video is kept; the microphone is never opened.
export class VideoRecorder {
  stream: MediaStream | null = null
  private rec: MediaRecorder | null = null
  private parts: Blob[] = []
  private startedAt = 0
  mime = ''

  async start(cameraId: string): Promise<MediaStream> {
    this.parts = []
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        deviceId: cameraId ? { exact: cameraId } : undefined,
        width: { ideal: 960 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
        facingMode: 'user'
      }
    })
    // MP4 where the system can make it (Macs), WebM elsewhere.
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
    this.mime = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
    this.rec = new MediaRecorder(this.stream, { mimeType: this.mime || undefined, videoBitsPerSecond: 2_500_000 })
    this.mime = this.rec.mimeType || this.mime || 'video/webm'
    this.rec.ondataavailable = (e) => e.data.size && this.parts.push(e.data)
    this.rec.start(500)
    this.startedAt = performance.now()
    return this.stream
  }

  async stop(): Promise<{ video: Uint8Array; mime: string; durationMs: number }> {
    const durationMs = performance.now() - this.startedAt
    const rec = this.rec
    if (rec && rec.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve()
        rec.stop()
      })
    }
    this.teardown()
    const blob = new Blob(this.parts, { type: this.mime })
    this.parts = []
    return { video: new Uint8Array(await blob.arrayBuffer()), mime: this.mime.split(';')[0], durationMs }
  }

  cancel(): void {
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop()
    this.teardown()
    this.parts = []
  }

  private teardown() {
    this.stream?.getTracks().forEach((t) => t.stop()) // turns the camera light off right away
    this.stream = null
    this.rec = null
  }
}
