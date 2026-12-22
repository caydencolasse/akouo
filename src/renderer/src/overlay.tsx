import '@fontsource-variable/dm-sans'
import '@fontsource-variable/inter'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { StatusEvent } from '@shared/types'
import { Recorder, VideoRecorder, chime } from './recorder'
import './overlay.css'

const BARS = 15

function Overlay() {
  const [status, setStatus] = useState<StatusEvent>({ state: 'idle' })
  const [levels, setLevels] = useState<number[]>(Array(BARS).fill(0.08))
  const recorder = useRef(new Recorder())
  const camera = useRef(new VideoRecorder())
  const preview = useRef<HTMLVideoElement>(null)
  const [watching, setWatching] = useState(false)
  const sounds = useRef(true)
  const raf = useRef(0)

  useEffect(() => {
    const api = window.akouo
    const offs = [
      api.dictation.onStatus(setStatus),
      api.recorder.onStart(async ({ microphoneId, playSounds }) => {
        sounds.current = playSounds
        try {
          await recorder.current.start(microphoneId)
          if (playSounds) chime('start')
          const tick = () => {
            const l = recorder.current.level()
            setLevels((prev) => [...prev.slice(1), Math.max(0.08, l)])
            raf.current = requestAnimationFrame(tick)
          }
          tick()
        } catch (e) {
          await api.recorder.fail((e as Error).message)
        }
      }),
      api.recorder.onStop(async () => {
        cancelAnimationFrame(raf.current)
        if (sounds.current) chime('stop')
        const { wav, durationMs, level } = await recorder.current.stop()
        await api.recorder.submit(wav, durationMs, level)
      }),
      api.recorder.onStartVideo(async ({ cameraId, playSounds }) => {
        sounds.current = playSounds
        try {
          const stream = await camera.current.start(cameraId)
          setWatching(true)
          if (preview.current) preview.current.srcObject = stream
          if (playSounds) chime('start')
        } catch (e) {
          setWatching(false)
          await api.recorder.fail((e as Error).message)
        }
      }),
      api.recorder.onStopVideo(async () => {
        if (sounds.current) chime('stop')
        setWatching(false)
        const { video, mime, durationMs, cropped, frames } = await camera.current.stop()
        await api.recorder.submitVideo(video, mime, durationMs, cropped, frames)
      }),
      api.recorder.onCancel(async () => {
        cancelAnimationFrame(raf.current)
        await recorder.current.cancel()
        camera.current.cancel()
        setWatching(false)
      })
    ]
    return () => offs.forEach((off) => off())
  }, [])

  const { state } = status
  // How long akouo has been working on this one, so a long wait doesn't look stuck.
  const working = state === 'transcribing' || state === 'cleaning'
  const [since, setSince] = useState(0)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!working) return
    setSince(Date.now())
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [working])
  const seconds = working && since ? Math.floor((Date.now() - since) / 1000) : 0
  const waitLabel = status.silent
    ? `${seconds >= 20 ? 'Still reading lips' : 'Reading lips'}… ${seconds}s`
    : seconds >= 3
      ? `${seconds >= 10 ? 'Still working' : 'Working'}… ${seconds}s`
      : ''
  // Keeps the preview attached when the pill re-renders.
  useEffect(() => {
    if (preview.current && camera.current.stream && preview.current.srcObject !== camera.current.stream) preview.current.srcObject = camera.current.stream
  })
  return (
    <div className={`pill pill-${state}${status.silent ? ' pill-silent' : ''}`}>
      {state === 'recording' && status.silent && (
        <div className="silent">
          <video ref={preview} className={`cam ${watching ? 'on' : ''}`} autoPlay muted playsInline />
          <span className="label">Silent · reading lips</span>
        </div>
      )}
      {state === 'recording' && !status.silent && (
        <div className="bars">
          {levels.map((l, i) => (
            <span key={i} style={{ height: `${Math.round(6 + l * 26)}px` }} />
          ))}
        </div>
      )}
      {working && (
        <div className="working">
          <span className="dot" />
          <span className="dot" />
          <span className="dot" />
          {(waitLabel || status.message) && <span className="label small wait">{status.message ? `${status.message} ${seconds}s` : waitLabel}</span>}
        </div>
      )}
      {state === 'done' && <div className="label">✓ {(status.text ?? '').slice(0, 26)}{(status.text ?? '').length > 26 ? '…' : ''}</div>}
      {(state === 'error' || state === 'idle') && status.message && <div className="label small">{status.message}</div>}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Overlay />)
