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
  const [duration, setDuration] = useState(() => (knownDuration > 0 ? knownDuration : 0))

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    let fixingDuration = false

    const syncDuration = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration)
      } else if (audio.duration === Infinity && !fixingDuration) {
        // Fix Chrome MediaRecorder WebM missing duration header
        fixingDuration = true
        audio.currentTime = 1e7
      }
    }

    const onTimeUpdate = () => {
      if (fixingDuration) {
        fixingDuration = false
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration)
        }
        audio.currentTime = 0
        setCurrent(0)
        return
      }
      setCurrent(audio.currentTime || 0)
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration)
      }
    }

    const onEnded = () => {
      setPlaying(false)
      setCurrent(0)
      audio.currentTime = 0
    }

    const onPause = () => setPlaying(false)
    const onPlay = () => setPlaying(true)

    audio.addEventListener('loadedmetadata', syncDuration)
    audio.addEventListener('durationchange', syncDuration)
    audio.addEventListener('timeupdate', onTimeUpdate)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('play', onPlay)

    return () => {
      audio.removeEventListener('loadedmetadata', syncDuration)
      audio.removeEventListener('durationchange', syncDuration)
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('play', onPlay)
    }
  }, [src])

  const togglePlay = (e) => {
    e.stopPropagation()
    const audio = audioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
    } else {
      audio.play().catch(() => {})
    }
  }

  const seek = (e) => {
    e.stopPropagation()
    const audio = audioRef.current
    if (!audio || !duration) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const target = ratio * duration
    audio.currentTime = target
    setCurrent(target)
  }

  const effectiveDuration = duration > 0 ? duration : knownDuration
  const pct = effectiveDuration > 0 ? Math.min(100, (current / effectiveDuration) * 100) : 0

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`flex items-center gap-2.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 ${className}`}
    >
      <audio ref={audioRef} src={mediaUrl(src)} preload="metadata" className="hidden" />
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
