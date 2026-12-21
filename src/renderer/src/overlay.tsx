import '@fontsource-variable/dm-sans'
import '@fontsource-variable/inter'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { StatusEvent } from '@shared/types'
import { Recorder, chime } from './recorder'
import './overlay.css'

const BARS = 15

function Overlay() {
  const [status, setStatus] = useState<StatusEvent>({ state: 'idle' })
  const [levels, setLevels] = useState<number[]>(Array(BARS).fill(0.08))
  const recorder = useRef(new Recorder())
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
      api.recorder.onCancel(async () => {
        cancelAnimationFrame(raf.current)
        await recorder.current.cancel()
      })
    ]
    return () => offs.forEach((off) => off())
  }, [])

  const { state } = status
  return (
    <div className={`pill pill-${state}`}>
      {state === 'recording' && (
        <div className="bars">
          {levels.map((l, i) => (
            <span key={i} style={{ height: `${Math.round(6 + l * 26)}px` }} />
          ))}
        </div>
      )}
      {(state === 'transcribing' || state === 'cleaning') && (
        <div className="working">
          <span className="dot" />
          <span className="dot" />
          <span className="dot" />
        </div>
      )}
      {state === 'done' && <div className="label">✓ {(status.text ?? '').slice(0, 26)}{(status.text ?? '').length > 26 ? '…' : ''}</div>}
      {(state === 'error' || state === 'idle') && status.message && <div className="label small">{status.message}</div>}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Overlay />)
