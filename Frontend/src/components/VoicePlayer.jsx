import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { mediaUrl } from '../lib/api'

function fmtSec(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const total = Math.round(sec)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function VoicePlayer({ src, duration: knownDuration = 0, className = '' }) {
  const audioRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [audioDuration, setAudioDuration] = useState(0)
  const [audioError, setAudioError] = useState(false)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const resetId = setTimeout(() => {
      setPlaying(false)
      setCurrent(0)
      setAudioDuration(0)
      setAudioError(false)
    }, 0)

    const syncDuration = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setAudioDuration(audio.duration)
      }
    }

    const onTimeUpdate = () => {
      setCurrent(audio.currentTime || 0)
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setAudioDuration(audio.duration)
      }
    }

    const onEnded = () => {
      setPlaying(false)
      setCurrent(0)
      audio.currentTime = 0
    }

    const onPause = () => setPlaying(false)
    const onPlay = () => {
      setAudioError(false)
      setPlaying(true)
    }
    const onError = () => {
      setPlaying(false)
      setAudioError(true)
    }

    audio.addEventListener('loadedmetadata', syncDuration)
    audio.addEventListener('durationchange', syncDuration)
    audio.addEventListener('timeupdate', onTimeUpdate)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('error', onError)
    audio.load()

    return () => {
      clearTimeout(resetId)
      audio.pause()
      audio.removeEventListener('loadedmetadata', syncDuration)
      audio.removeEventListener('durationchange', syncDuration)
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('error', onError)
    }
  }, [src])

  const effectiveDuration = audioDuration > 0 ? audioDuration : knownDuration > 0 ? knownDuration : 0

  const togglePlay = (e) => {
    e.stopPropagation()
    const audio = audioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
    } else {
      setAudioError(false)
      if (audio.ended || (effectiveDuration > 0 && audio.currentTime >= effectiveDuration - 0.1)) {
        audio.currentTime = 0
      }
      const p = audio.play()
      if (p?.catch) {
        p.catch(() => {
          setPlaying(false)
          setAudioError(true)
        })
      }
    }
  }

  const seek = (e) => {
    e.stopPropagation()
    const audio = audioRef.current
    if (!audio || !effectiveDuration) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const target = ratio * effectiveDuration
    audio.currentTime = target
    setCurrent(target)
  }

  const pct = effectiveDuration > 0 ? Math.min(100, (current / effectiveDuration) * 100) : 0

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-1.5 ${
        audioError ? 'border-rose-200 bg-rose-50/70' : 'border-stone-200 bg-stone-50'
      } ${className}`}
    >
      <audio ref={audioRef} src={mediaUrl(src)} preload="auto" playsInline className="hidden" />
      <button
        type="button"
        onClick={togglePlay}
        className="grid size-8 shrink-0 place-items-center rounded-full bg-rose-600 text-white shadow-2xs transition hover:bg-rose-700"
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause className="size-3.5 fill-current" /> : <Play className="ml-0.5 size-3.5 fill-current" />}
      </button>

      <div
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={Math.round(effectiveDuration)}
        aria-valuenow={Math.round(current)}
        onClick={seek}
        className="relative h-2 flex-1 cursor-pointer overflow-hidden rounded-full bg-stone-200"
      >
        <div
          className="h-full rounded-full bg-rose-600 transition-[width] duration-100"
          style={{ width: `${pct}%` }}
        />
      </div>

      <span className="shrink-0 text-[12px] font-bold text-stone-600 tabular">
        {fmtSec(current)} / {fmtSec(effectiveDuration)}
      </span>
    </div>
  )
}
