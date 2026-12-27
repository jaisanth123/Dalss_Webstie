import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Check, CloudOff, RotateCcw, X } from 'lucide-react'

/**
 * One toast at a time, bottom-centre. Success toasts can carry an Undo action
 * that stays available for 30 seconds — no confirmation pop-ups.
 */
const ToastCtx = createContext(null)
const UNDO_MS = 4_000

export function ToastProvider({ children }) {
  const { t } = useTranslation()
  const [toast, setToast] = useState(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef()

  const dismiss = useCallback(() => {
    clearTimeout(timer.current)
    setToast(null)
  }, [])

  const show = useCallback((opts) => {
    clearTimeout(timer.current)
    const id = Math.random()
    const duration = opts.onUndo ? UNDO_MS : opts.tone === 'error' ? 1500 : 1000
    setToast({ ...opts, id, duration, start: Date.now() })
    timer.current = setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), duration)
  }, [])

  const success = useCallback((message, extra) => show({ tone: 'success', message, ...extra }), [show])
  const error = useCallback((message, extra) => show({ tone: 'error', message, ...extra }), [show])

  useEffect(() => () => clearTimeout(timer.current), [])

  const doUndo = async () => {
    if (!toast?.onUndo || busy) return
    setBusy(true)
    try {
      await toast.onUndo()
      show({ tone: 'info', message: t('common.undone') })
    } catch (e) {
      show({ tone: 'error', message: e?.code === 'undo_expired' ? e.message : t('errors.generic') })
    } finally {
      setBusy(false)
    }
  }

  const value = useMemo(() => ({ show, success, error, dismiss }), [show, success, error, dismiss])

  const tones = {
    success: 'bg-emerald-600',
    info: 'bg-stone-800',
    offline: 'bg-amber-600',
    error: 'bg-brand-600',
  }
  const Icon = { success: Check, info: RotateCcw, offline: CloudOff, error: AlertCircle }[toast?.tone] ?? Check

  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col items-end" aria-live="polite">
        {toast && (
          <div
            key={toast.id}
            className="pointer-events-auto relative flex w-full max-w-lg animate-sheet items-center gap-3 overflow-hidden rounded-2xl bg-stone-900 py-3 pl-3 pr-2 text-white shadow-2xl shadow-black/25"
            role="status"
          >
            <span className={`grid size-10 shrink-0 animate-pop place-items-center rounded-full ${tones[toast.tone]}`}>
              <Icon className="size-6" strokeWidth={3} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold leading-snug">{toast.message}</p>
              {toast.detail && <p className="text-[15px] leading-snug text-white/70">{toast.detail}</p>}
            </div>
            {toast.onUndo ? (
              <button
                onClick={doUndo}
                disabled={busy}
                className="btn min-h-12 shrink-0 bg-white/12 px-4 text-white ring-1 ring-white/20 hover:bg-white/20"
              >
                <RotateCcw className="size-5" />
                {t('common.undo')}
              </button>
            ) : (
              <button onClick={dismiss} className="grid size-12 shrink-0 place-items-center rounded-xl text-white/70 hover:bg-white/10" aria-label={t('common.close')}>
                <X className="size-5" />
              </button>
            )}
            <span
              className="absolute inset-x-0 bottom-0 h-1 origin-left bg-white/35"
              style={{ animation: `toastbar ${toast.duration}ms linear forwards` }}
            />
          </div>
        )}
      </div>
      <style>{`@keyframes toastbar{from{transform:scaleX(1)}to{transform:scaleX(0)}}`}</style>
    </ToastCtx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastCtx)
