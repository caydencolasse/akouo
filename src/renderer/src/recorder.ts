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
// Where the system can find faces (macOS Vision, through the browser's FaceDetector), only a
// close-up of the mouth is recorded: a much smaller clip that uploads faster and that the model
// reads more accurately. Otherwise the whole picture is recorded at a modest size.
type Box = { x: number; y: number; width: number; height: number }
declare const FaceDetector: { new (o?: { fastMode?: boolean; maxDetectedFaces?: number }): { detect(src: CanvasImageSource): Promise<{ boundingBox: DOMRectReadOnly }[]> } } | undefined

export class VideoRecorder {
  stream: MediaStream | null = null // the live camera, for the preview
  private rec: MediaRecorder | null = null
  private parts: Blob[] = []
  private startedAt = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private detectTimer: ReturnType<typeof setInterval> | null = null
  mime = ''
  cropped = false
  private frames: string[] = [] // JPEG stills, 5 per second, for models that read frames

  async start(cameraId: string): Promise<MediaStream> {
    this.parts = []
    this.frames = []
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { deviceId: cameraId ? { exact: cameraId } : undefined, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' }
    })
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = this.stream
    await video.play()

    const detector = typeof FaceDetector !== 'undefined' ? new FaceDetector({ fastMode: true, maxDetectedFaces: 1 }) : null
    this.cropped = !!detector
    const canvas = document.createElement('canvas')
    canvas.width = detector ? 384 : 640
    canvas.height = detector ? 256 : 360
    const ctx = canvas.getContext('2d')!
    let mouth: Box | null = null // smoothed crop around the lower face

    if (detector) {
      const find = async () => {
        try {
          const faces = await detector.detect(video)
          const f = faces[0]?.boundingBox
          if (!f) return
          // From just below the nose to under the chin, a little wider than the face.
          const w = f.width * 1.05
          const h = w * (canvas.height / canvas.width)
          const next = { x: f.x + f.width / 2 - w / 2, y: f.y + f.height * 0.72 - h / 2, width: w, height: h }
          mouth = mouth
            ? { x: mouth.x * 0.6 + next.x * 0.4, y: mouth.y * 0.6 + next.y * 0.4, width: mouth.width * 0.6 + next.width * 0.4, height: mouth.height * 0.6 + next.height * 0.4 }
            : next
        } catch {
          /* keep the last box */
        }
      }
      await find()
      this.detectTimer = setInterval(find, 200)
    }

    const draw = () => {
      const vw = video.videoWidth || 1280
      const vh = video.videoHeight || 720
      if (mouth) ctx.drawImage(video, mouth.x, mouth.y, mouth.width, mouth.height, 0, 0, canvas.width, canvas.height)
      else if (detector) {
        // No face found yet: the lower middle of the picture, where the mouth usually is.
        const w = vw * 0.45
        const h = w * (canvas.height / canvas.width)
        ctx.drawImage(video, (vw - w) / 2, vh * 0.55 - h / 2, w, h, 0, 0, canvas.width, canvas.height)
      } else ctx.drawImage(video, 0, 0, vw, vh, 0, 0, canvas.width, canvas.height)
    }
    let tick = 0
    const drawAndKeep = () => {
      draw()
      // Every 5th picture (5 per second) is kept as a still, up to 2 minutes' worth.
      if (tick++ % 5 === 0 && this.frames.length < 600) this.frames.push(canvas.toDataURL('image/jpeg', 0.7).split(',')[1])
    }
    drawAndKeep()
    this.timer = setInterval(drawAndKeep, 1000 / 25)

    const out = canvas.captureStream(25)
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
    this.mime = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
    this.rec = new MediaRecorder(out, { mimeType: this.mime || undefined, videoBitsPerSecond: detector ? 900_000 : 1_200_000 })
    this.mime = this.rec.mimeType || this.mime || 'video/webm'
    this.rec.ondataavailable = (e) => e.data.size && this.parts.push(e.data)
    this.rec.start(500)
    this.startedAt = performance.now()
    return this.stream
  }

  async stop(): Promise<{ video: Uint8Array; mime: string; durationMs: number; cropped: boolean; frames: string[] }> {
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
    const frames = this.frames
    this.frames = []
    return { video: new Uint8Array(await blob.arrayBuffer()), mime: this.mime.split(';')[0], durationMs, cropped: this.cropped, frames }
  }

  cancel(): void {
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop()
    this.teardown()
    this.parts = []
    this.frames = []
  }

  private teardown() {
    if (this.timer) clearInterval(this.timer)
    if (this.detectTimer) clearInterval(this.detectTimer)
    this.timer = this.detectTimer = null
    this.stream?.getTracks().forEach((t) => t.stop()) // turns the camera light off right away
    this.stream = null
    this.rec = null
  }
}
