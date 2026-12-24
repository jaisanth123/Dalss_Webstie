import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Delete } from 'lucide-react'
import { Sheet } from './ui'

/** Touch-friendly numeric keypad sheet so cooks never fight mobile keyboards */
export function NumPad({ open, onClose, title, value, unit, prefix = '', allowDecimal = true, onDone }) {
  const { t } = useTranslation()
  const [raw, setRaw] = useState('')
  const [prevOpen, setPrevOpen] = useState(false)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) setRaw(value ? String(value) : '')
  }

  const tap = (k) => {
    if (k === 'C') return setRaw('')
    if (k === 'BS') return setRaw((s) => s.slice(0, -1))
    if (k === '.') {
      if (!allowDecimal || raw.includes('.')) return
      return setRaw((s) => (s ? `${s}.` : '0.'))
    }
    setRaw((s) => (s === '0' ? k : s.length < 9 ? s + k : s))
  }

  const commit = () => {
    const n = parseFloat(raw)
    onDone(Number.isFinite(n) ? n : 0)
    onClose()
  }

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', allowDecimal ? '.' : 'C', '0', 'BS']

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="space-y-4">
        <div className="flex min-h-18 items-baseline justify-center gap-2 rounded-2xl border-2 border-stone-200 bg-stone-50 px-4 py-3 tabular">
          {prefix && <span className="text-[26px] font-bold text-stone-400">{prefix}</span>}
          <span className="text-[36px] font-extrabold tracking-tight text-ink">{raw || '0'}</span>
          {unit && <span className="text-[18px] font-semibold text-stone-500">{unit}</span>}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => tap(k)}
              className="flex min-h-16 items-center justify-center rounded-2xl border border-stone-200 bg-white text-[26px] font-bold text-ink shadow-xs transition hover:bg-stone-50 active:scale-95 active:bg-stone-100"
            >
              {k === 'BS' ? <Delete className="size-7 text-stone-600" /> : k === 'C' ? t('login.clear') : k}
            </button>
          ))}
        </div>

        <div className="flex gap-2.5 pt-1">
          <button type="button" onClick={() => setRaw('')} className="btn-ghost min-h-14 flex-1">
            {t('login.clear')}
          </button>
          <button type="button" onClick={commit} className="btn-accent min-h-14 flex-[2] text-[19px]">
            {t('common.done')}
          </button>
        </div>
      </div>
    </Sheet>
  )
}
