import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ChefHat, RotateCcw, Trash2, X } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { get, post } from '../lib/api'
import { fmtNum, fmtShortDay, isoDay, round } from '../lib/format'
import { useName } from '../lib/hooks'
import { Pic } from './ui'

export default function DashboardDishCard() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { version, bump } = useData()
  const toast = useToast()
  const nameOf = useName()

  const [leftovers, setLeftovers] = useState([])
  const [dismissedIds, setDismissedIds] = useState(() => new Set())
  const [qtyDraft, setQtyDraft] = useState('')
  const [busy, setBusy] = useState(false)

  const loadLeftovers = useCallback(async () => {
    try {
      const res = await get('/cooked-dishes/unmarked-previous')
      setLeftovers(res?.dishes || [])
    } catch {
      // ignore offline
    }
  }, [])

  useEffect(() => {
    const id = setTimeout(() => { void loadLeftovers() }, 0)
    return () => clearTimeout(id)
  }, [loadLeftovers, version])

  const current = leftovers.find((b) => !dismissedIds.has(b._id) && (b.remainingQty || 0) > 0) || null
  const unitLbl = current ? (current.unit === 'kg' ? t('dishes.unitKg') : t('dishes.unitPersons')) : ''
  const effectiveQty = qtyDraft !== '' ? round(Number(qtyDraft) || 0) : round(current?.remainingQty || 0)

  const dismissCurrent = () => {
    if (!current) return
    setDismissedIds((prev) => new Set(prev).add(current._id))
    setQtyDraft('')
  }

  const handleAction = async (action) => {
    if (!current || busy) return
    const q = effectiveQty
    if (!(q > 0) || q > round((current.remainingQty || 0) + 0.0001)) {
      toast.error(t('purchases.badQty'))
      return
    }
    setBusy(true)
    try {
      await post(`/cooked-dishes/${current._id}/action`, {
        action,
        qty: q,
        ...(action === 'reuse' ? { targetDate: isoDay() } : {}),
      })
      const dishName = nameOf(current.dish?.name)
      const qtyText = `${fmtNum(q)} ${unitLbl}`
      toast.success(
        action === 'waste'
          ? t('dishes.wasteSaved', { dish: dishName, qty: qtyText })
          : t('dishes.reuseTodaySaved', { dish: dishName, qty: qtyText }),
      )
      setQtyDraft('')
      bump()
      await loadLeftovers()
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => navigate('/manage-dishes')}
        className="card card-lift group relative overflow-hidden border-emerald-300 bg-gradient-to-br from-emerald-50/90 via-white to-white p-5 text-left hover:border-emerald-500"
      >
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-semibold text-emerald-800">{t('dishes.dashboardTitle')}</span>
          <span className="grid size-10 place-items-center rounded-xl bg-emerald-600 text-white shadow-xs transition-transform duration-200 group-hover:scale-105">
            <ChefHat className="size-5" />
          </span>
        </div>
        <p className="mt-2 text-[22px] font-extrabold tracking-tight text-ink">{t('dishes.dashboardTitle')}</p>
        <p className="mt-1 line-clamp-1 text-[13px] text-stone-600">{t('dishes.dashboardSubtitle')}</p>
        <span className="mt-3 inline-flex items-center gap-1 text-[14px] font-bold text-emerald-700 transition-transform group-hover:translate-x-0.5">
          {t('dishes.dashboardTitle')} <ArrowRight className="size-4" />
        </span>
      </button>

      {/* Previous-day unmarked leftover dish popup */}
      {current &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="absolute inset-0 animate-fade bg-stone-900/50 backdrop-blur-[2px]" onClick={dismissCurrent} />
            <div className="relative z-10 w-full max-w-md animate-sheet overflow-hidden rounded-3xl border-2 border-orange-400 bg-white shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-orange-200 bg-orange-50/90 px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-orange-500 text-white">
                    <RotateCcw className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-extrabold text-orange-900">
                      {t('dishes.leftoverPopupTitle')}
                    </p>
                    <p className="truncate text-[12px] font-medium text-orange-800/80">
                      {t('dishes.leftoverPopupSub', {
                        date: fmtShortDay(current.originalDate, i18n.language),
                      })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissCurrent}
                  className="grid size-9 shrink-0 place-items-center rounded-xl text-stone-500 hover:bg-white/80 hover:text-ink"
                  aria-label={t('common.close')}
                >
                  <X className="size-5" />
                </button>
              </div>

              <div className="space-y-4 p-5">
                <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-3">
                  <Pic src={current.dish?.photo} size="md" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-[17px] font-extrabold text-ink">{nameOf(current.dish?.name)}</p>
                    <p className="mt-1 text-[13px] font-semibold text-stone-600 tabular">
                      {t('dishes.leftQty', { qty: `${fmtNum(current.remainingQty)} ${unitLbl}` })}
                      {' · '}
                      {t('dishes.createdOn', { date: fmtShortDay(current.originalDate, i18n.language) })}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5">
                  <span className="text-[14px] font-bold text-stone-700">{t('common.qty')}</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={current.remainingQty}
                      step="any"
                      value={qtyDraft !== '' ? qtyDraft : String(round(current.remainingQty))}
                      onChange={(e) => setQtyDraft(e.target.value)}
                      className="h-9 w-24 rounded-lg border border-stone-300 bg-white px-2.5 text-right text-[15px] font-bold tabular outline-none focus:border-orange-500"
                    />
                    <span className="text-[13px] font-semibold text-stone-500">{unitLbl}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAction('waste')}
                    className="btn bg-rose-600 text-white hover:bg-rose-700"
                  >
                    <Trash2 className="size-4" />
                    {t('dishes.markWasteBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAction('reuse')}
                    className="btn bg-orange-500 text-white hover:bg-orange-600"
                  >
                    <RotateCcw className="size-4" />
                    {t('dishes.reuseTodayBtn')}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
