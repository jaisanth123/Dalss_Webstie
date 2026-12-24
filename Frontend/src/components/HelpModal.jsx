import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HelpCircle, Pause, Play } from 'lucide-react'
import { Sheet } from './ui'

const STEP_MS = 5000 // 4 steps × 5s = 20-second looping hint

export function HelpModal({ open, onClose, topic }) {
  const { t } = useTranslation()
  const steps = t(`help.${topic}`, { returnObjects: true })
  const list = Array.isArray(steps) ? steps : []
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [prevKey, setPrevKey] = useState('')

  const openKey = open ? `${topic}` : ''
  if (openKey !== prevKey) {
    setPrevKey(openKey)
    if (open) {
      setIdx(0)
      setPlaying(true)
    }
  }

  useEffect(() => {
    if (!open || !playing || list.length <= 1) return
    const timer = setInterval(() => {
      setIdx((i) => (i + 1) % list.length)
    }, STEP_MS)
    return () => clearInterval(timer)
  }, [open, playing, list.length])

  return (
    <Sheet open={open} onClose={onClose} title={t('help.title')}>
      <div className="space-y-4">
        <div className="flex items-center justify-between text-[14px] font-semibold text-stone-500">
          <span>{t('help.step', { n: idx + 1, total: list.length || 1 })}</span>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-stone-100 px-3 text-[14px] font-semibold text-stone-700 hover:bg-stone-200"
          >
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
            {playing ? '20s' : 'Play'}
          </button>
        </div>

        {/* Visual looping card */}
        <div className="relative overflow-hidden rounded-2xl border border-(--accent-line) bg-(--accent-soft) p-5">
          <div className="mb-3 flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--accent) text-[20px] font-extrabold text-white">
              {idx + 1}
            </span>
            <HelpCircle className="size-6 text-(--accent)" />
          </div>
          <p key={idx} className="min-h-16 animate-rise text-[20px] font-semibold leading-relaxed text-ink">
            {list[idx] || ''}
          </p>
          {playing && list.length > 1 && (
            <span
              key={`bar-${idx}`}
              className="absolute inset-x-0 bottom-0 h-1.5 origin-left bg-(--accent)"
              style={{ animation: `helpbar ${STEP_MS}ms linear forwards` }}
            />
          )}
        </div>

        {/* All steps list — tappable to jump */}
        <div className="space-y-2">
          {list.map((text, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIdx(i)}
              className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                i === idx
                  ? 'border-(--accent) bg-(--accent-soft)/60 text-ink'
                  : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
              }`}
            >
              <span
                className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-[14px] font-bold ${
                  i === idx ? 'bg-(--accent) text-white' : 'bg-stone-100 text-stone-500'
                }`}
              >
                {i + 1}
              </span>
              <span className="text-[16px] leading-snug">{text}</span>
            </button>
          ))}
        </div>
      </div>
      <style>{`@keyframes helpbar{from{transform:scaleX(0)}to{transform:scaleX(1)}}`}</style>
    </Sheet>
  )
}
