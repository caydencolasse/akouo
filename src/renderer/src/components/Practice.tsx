import { useCallback, useEffect, useRef, useState } from 'react'
import type { PracticeResult, PracticeState } from '@shared/types'
import { nextSentence } from '@shared/practice'
import { silentModel } from '@shared/silentModels'
import { useT } from '../i18n'
import { useApp } from '../state'
import { VideoRecorder } from '../recorder'
import { Notice, Toggle } from './ui'

// Practice for silent dictation: mouth the sentence on screen, and the clip is kept with its words.
export function Practice() {
  const t = useT()
  const { settings: s } = useApp()
  const camera = useRef(new VideoRecorder())
  const preview = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<PracticeState | null>(null)
  const [sentence, setSentence] = useState<string | null>(null)
  const [skipped, setSkipped] = useState<string[]>([])
  const [phase, setPhase] = useState<'idle' | 'recording' | 'saving'>('idle')
  const [score, setScore] = useState(false)
  const [result, setResult] = useState<PracticeResult | null>(null)
  const [error, setError] = useState('')
  const model = silentModel(s.silent.model).name

  const load = useCallback(async (skip: string[]) => {
    const next = await window.akouo.practice.state()
    setState(next)
    setSentence(nextSentence(next.pool, next.stats.done, skip))
  }, [])
  useEffect(() => {
    void load([])
    const cam = camera.current
    return () => cam.cancel() // leaving the page turns the camera off
  }, [load])

  const record = async () => {
    setError('')
    setResult(null)
    try {
      const stream = await camera.current.start(s.silent.cameraId)
      setPhase('recording')
      if (preview.current) preview.current.srcObject = stream
    } catch {
      setError(t('practice.noCamera'))
    }
  }

  const done = async () => {
    if (!sentence) return
    setPhase('saving')
    const { video, mime, durationMs, cropped, frames } = await camera.current.stop()
    const saved = await window.akouo.practice.save(video, mime, durationMs, cropped, frames, sentence, score)
    setResult(saved)
    setPhase('idle')
    if (saved.saved) {
      setSkipped([])
      await load([])
    }
  }

  const another = () => {
    if (!state || !sentence) return
    const skip = [...skipped, sentence]
    setSkipped(skip)
    setResult(null)
    setSentence(nextSentence(state.pool, state.stats.done, skip))
  }

  if (!state) return null
  const { stats } = state
  const right = stats.scored.words - stats.scored.wrong
  return (
    <div className="practice">
      {!sentence ? (
        <Notice>{t('practice.empty')}</Notice>
      ) : (
        <>
          <div className="practice-stage">
            <video ref={preview} className={`practice-cam ${phase === 'recording' ? 'on' : ''}`} autoPlay muted playsInline />
            <div className="practice-text">
              <div className="practice-label">{t('practice.say')}</div>
              <div className="practice-sentence">{sentence}</div>
            </div>
          </div>
          <div className="button-row">
            {phase === 'recording' ? (
              <button className="btn" onClick={done}>
                {t('practice.done')}
              </button>
            ) : (
              <button className="btn" onClick={record} disabled={phase === 'saving'}>
                {phase === 'saving' ? t(score ? 'practice.reading' : 'practice.saving') : t('practice.record')}
              </button>
            )}
            <button className="btn ghost" onClick={another} disabled={phase !== 'idle' || state.pool.length < 2}>
              {t('practice.skip')}
            </button>
          </div>
        </>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {result && !result.saved && <Notice kind="warn">{result.message}</Notice>}
      {result?.saved && (
        <Notice kind={result.message ? 'warn' : 'ok'}>
          {t('practice.saved')}{' '}
          {typeof result.read === 'string' &&
            (result.read
              ? t('practice.read', { read: result.read, right: Math.max(0, (result.words ?? 0) - (result.wrong ?? 0)), words: result.words ?? 0 })
              : t('practice.readNothing'))}
          {result.message}
        </Notice>
      )}
      <label className="practice-score" title={t('practice.scoreHint')}>
        <Toggle checked={score} onChange={setScore} />
        <span>
          {t('practice.score', { model })}
          <small>{t('practice.scoreHint')}</small>
        </span>
      </label>
      {stats.clips > 0 && (
        <div className="practice-stats">
          {t('practice.count', { clips: stats.clips, time: stats.seconds < 60 ? `${Math.round(stats.seconds)} s` : `${Math.round(stats.seconds / 60)} min` })}
          {stats.scored.words > 0 && <> · {t('practice.accuracy', { model, percent: Math.round((100 * right) / stats.scored.words), clips: stats.scored.clips })}</>}
        </div>
      )}
    </div>
  )
}
