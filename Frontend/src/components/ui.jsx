import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Check, Loader2, Minus, Plus, UtensilsCrossed, X } from 'lucide-react'
import { mediaUrl } from '../lib/api'
import { fmtNum, isUrl, round } from '../lib/format'
import { usePrefersReducedMotion } from '../lib/hooks'

/* ---------- Brand ---------- */
export function Logo({ compact = false, className = '' }) {
  const { t } = useTranslation()
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <img src="/brand/logo.jpg" alt="Dalss Time Park" className="size-11 shrink-0 rounded-xl bg-white object-contain ring-1 ring-stone-200" />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-extrabold tracking-tight text-ink">
            DALSS <span className="text-brand-600">TIME PARK</span>
          </span>
          <span className="mt-1 text-[12px] font-medium uppercase tracking-[0.14em] text-saffron-600">{t('brand.tagline')}</span>
        </span>
      )}
    </span>
  )
}

/* ---------- Page shell pieces ---------- */
export function PageHeader({ title, actions, children }) {
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
        <h1 className="min-w-0 truncate text-[17px] font-bold tracking-tight text-ink">{title}</h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  )
}

export function Page({ accent = 'core', children, className = '' }) {
  return (
    <div data-accent={accent} className={`min-h-[calc(100dvh-4.5rem)] ${className}`}>
      {children}
    </div>
  )
}

export function Container({ children, className = '' }) {
  return <div className={`w-full animate-rise px-4 py-6 sm:px-6 ${className}`}>{children}</div>
}

export function SectionTitle({ children, right }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="text-[19px] font-bold tracking-tight text-ink">{children}</h2>
      {right}
    </div>
  )
}

/* ---------- Item / dish picture (saved image, url, or fallback) ---------- */
export function Pic({ src, size = 'md', className = '' }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const sizes = {
    xs: 'size-6 text-sm rounded-md',
    sm: 'size-10 text-2xl rounded-xl',
    md: 'size-14 text-3xl rounded-2xl',
    lg: 'size-20 text-5xl rounded-2xl',
    xl: 'size-24 text-6xl rounded-3xl',
  }
  const iconSizes = { xs: 'size-3.5', sm: 'size-5', md: 'size-6', lg: 'size-9', xl: 'size-10' }
  const resolved = mediaUrl(src)
  const isImage = Boolean(src) && (isUrl(src) || src.startsWith('/') || src.startsWith('data:image/')) && failedSrc !== src
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden bg-stone-100 ring-1 ring-stone-200/70 ${sizes[size]} ${className}`}>
      {isImage ? (
        <img
          src={resolved}
          alt=""
          loading="lazy"
          onError={() => setFailedSrc(src)}
          className="size-full object-cover"
        />
      ) : src && !isUrl(src) && !src.startsWith('/') ? (
        <span aria-hidden>{src}</span>
      ) : (
        <UtensilsCrossed className={`text-stone-400 ${iconSizes[size]}`} aria-hidden />
      )}
    </span>
  )
}

/* ---------- Stepper with big +/- and native keyboard numeric input ---------- */
export function Stepper({ value, onChange, step = 1, min = 0, max = 99999, unit, allowDecimal = true, size = 'md', tone = 'accent' }) {
  const v = Number(value) || 0
  const [draft, setDraft] = useState(null)
  const dec = () => {
    setDraft(null)
    onChange(Math.max(min, round(v - step)))
  }
  const inc = () => {
    setDraft(null)
    onChange(Math.min(max, round(v + step)))
  }
  const big = size === 'lg'
  const btn = `grid shrink-0 place-items-center rounded-xl transition active:scale-90 disabled:opacity-35 ${big ? 'size-16' : 'size-12'}`
  const toneCls = tone === 'accent' ? 'bg-(--accent) text-white hover:bg-(--accent-strong)' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'

  const handleChange = (e) => {
    let raw = e.target.value.replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '')
    if (allowDecimal) {
      const dot = raw.indexOf('.')
      if (dot !== -1) raw = raw.slice(0, dot + 1) + raw.slice(dot + 1).replace(/\./g, '')
    }
    setDraft(raw)
    if (raw === '' || raw === '.') {
      onChange(min)
      return
    }
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) {
      onChange(Math.min(max, Math.max(min, round(parsed))))
    }
  }

  const handleBlur = () => {
    setDraft(null)
  }

  return (
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={dec} disabled={v <= min} className={`${btn} bg-stone-100 text-stone-700 hover:bg-stone-200`} aria-label="minus">
        <Minus className={big ? 'size-7' : 'size-6'} strokeWidth={2.6} />
      </button>
      <label
        className={`flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-white px-1.5 tabular focus-within:border-(--accent) focus-within:ring-2 focus-within:ring-(--accent)/20 ${big ? 'min-h-16 w-28' : 'min-h-12 w-24'}`}
      >
        <input
          type="text"
          inputMode={allowDecimal ? 'decimal' : 'numeric'}
          value={draft !== null ? draft : fmtNum(v).replace(/,/g, '')}
          onFocus={(e) => {
            setDraft(v === 0 ? '' : String(v))
            requestAnimationFrame(() => e.target.select())
          }}
          onChange={handleChange}
          onBlur={handleBlur}
          aria-label={unit || 'value'}
          className={`w-full bg-transparent text-center font-bold leading-none text-ink outline-none ${big ? 'text-[30px]' : 'text-[21px]'}`}
        />
        {unit && <span className="mt-0.5 text-[12px] font-medium leading-none text-stone-500">{unit}</span>}
      </label>
      <button type="button" onClick={inc} disabled={v >= max} className={`${btn} ${toneCls}`} aria-label="plus">
        <Plus className={big ? 'size-7' : 'size-6'} strokeWidth={2.6} />
      </button>
    </div>
  )
}

/* ---------- Save button that morphs into a green tick ---------- */
export function SaveButton({ state = 'idle', children, className = '', ...props }) {
  const { t } = useTranslation()
  const ok = state === 'done'
  return (
    <button
      type="submit"
      disabled={state === 'saving' || props.disabled}
      className={`btn min-h-14 w-full text-[18px] text-white transition-colors duration-200 ${
        ok ? 'bg-emerald-600' : 'bg-(--accent) hover:bg-(--accent-strong)'
      } ${className}`}
      {...props}
    >
      {state === 'saving' && <Loader2 className="size-6 animate-spin" />}
      {ok ? (
        <span className="flex animate-pop items-center gap-2">
          <Check className="size-7" strokeWidth={3} /> {t('common.saved')}
        </span>
      ) : state === 'saving' ? (
        t('common.saving')
      ) : (
        children
      )}
    </button>
  )
}

/* ---------- Skeletons ---------- */
export function Skeleton({ className = '' }) {
  return <div className={`skeleton ${className}`} />
}
export function SkeletonList({ rows = 4, className = '' }) {
  return (
    <div className={`space-y-3 ${className}`}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="card flex items-center gap-3 p-3">
          <Skeleton className="size-14 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-12 w-32 rounded-xl" />
        </div>
      ))}
    </div>
  )
}

export function Empty({ icon: Icon, children, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-stone-200 px-6 py-10 text-center">
      {Icon && (
        <span className="grid size-14 place-items-center rounded-2xl bg-stone-100 text-stone-400">
          <Icon className="size-7" />
        </span>
      )}
      <p className="max-w-sm text-[17px] text-stone-500">{children}</p>
      {action}
    </div>
  )
}

/* ---------- Tabs / segmented ---------- */
export function Tabs({ value, onChange, options, className = '' }) {
  return (
    <div className={`-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] ${className}`} role="tablist">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`chip shrink-0 whitespace-nowrap ${
              active ? 'border-(--accent) bg-(--accent) text-white shadow-sm' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
            }`}
          >
            {o.icon && <span aria-hidden>{o.icon}</span>}
            {o.label}
            {o.count != null && (
              <span className={`rounded-full px-2 text-[13px] font-semibold ${active ? 'bg-white/25' : 'bg-stone-100 text-stone-500'}`}>{o.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/* ---------- Modal / bottom sheet ---------- */
export function Sheet({ open, onClose, title, children, footer, wide = false }) {
  const { t } = useTranslation()
  const ref = useRef()
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current?.()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open])
  if (!open) return null
  const accent = document.activeElement?.closest?.('[data-accent]')?.dataset.accent
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" data-accent={accent || 'core'}>
      <div className="absolute inset-0 animate-fade bg-stone-900/45 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative flex max-h-[92dvh] w-full animate-sheet flex-col rounded-t-3xl bg-white shadow-2xl outline-none sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-stone-200 sm:hidden" />
        <div className="flex items-center gap-3 px-5 pb-2 pt-3 sm:pt-5">
          <h2 className="min-w-0 flex-1 text-[21px] font-bold tracking-tight">{title}</h2>
          <button onClick={onClose} className="grid size-12 place-items-center rounded-xl text-stone-500 hover:bg-stone-100" aria-label={t('common.close')}>
            <X className="size-6" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="border-t border-stone-100 px-5 py-4 pb-safe">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* ---------- Animated count-up for dashboard numbers ---------- */
export function CountUp({ value, format = fmtNum, duration = 280 }) {
  const reduce = usePrefersReducedMotion()
  const [shown, setShown] = useState(reduce ? value : 0)
  const from = useRef(0)
  useEffect(() => {
    if (reduce) return
    let raf
    const start = performance.now()
    const a = from.current
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      setShown(a + (value - a) * eased)
      if (p < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration, reduce])
  return <span className="tabular">{format(reduce ? value : shown)}</span>
}

/* ---------- Form field with inline plain-language error ---------- */
export function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="label">{label}</span>}
      {children}
      {error ? (
        <span className="mt-1.5 flex animate-rise items-center gap-1.5 text-[15px] font-medium text-brand-600">⚠ {error}</span>
      ) : (
        hint && <span className="mt-1.5 block text-[14px] text-stone-500">{hint}</span>
      )}
    </label>
  )
}

/* ---------- Choice chips ---------- */
export function ChipGroup({ value, onChange, options, className = '' }) {
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {options.map((o) => {
        const active = value === o.value
        return (
          <button
            type="button"
            key={o.value}
            onClick={() => onChange(o.value)}
            className={`chip ${active ? 'border-(--accent) bg-(--accent) text-white shadow-sm' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'}`}
            aria-pressed={active}
          >
            {o.icon}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/* ---------- Low stock pill ---------- */
export function LowPill({ children }) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-white px-2.5 py-0.5 text-[13px] font-semibold text-amber-800">
      <span className="size-1.5 rounded-full bg-amber-500" />
      {children ?? t('common.low')}
    </span>
  )
}
