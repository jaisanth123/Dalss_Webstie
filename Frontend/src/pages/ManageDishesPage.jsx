import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  Calendar,
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { HeaderTabAction } from '../components/Navbar'
import { get, mediaUrl, post } from '../lib/api'
import { addDays, fmtNum, fmtShortDay, fmtTime, isoDay, isUrl, round } from '../lib/format'
import { convertQuantity, isWeightUnit } from '../lib/quantity'
import { useFetch, useName, useSaveState } from '../lib/hooks'
import { Container, Empty, Page, Pic, SaveButton, Sheet, Skeleton } from '../components/ui'

const DISH_UNITS = ['persons', 'kg', 'g', 'pcs', 'ml', 'L']

const unitLabelFor = (t, u) => (!u || u === 'persons' ? t('dishes.unitPersons') : t(`units.${u}`))

function DishCardImage({ src, alt }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const valid = Boolean(src) && (isUrl(src) || src.startsWith('/')) && failedSrc !== src
  return valid ? (
    <img
      src={mediaUrl(src)}
      alt={alt || ''}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className="size-full object-cover"
    />
  ) : (
    <div className="grid size-full place-items-center bg-stone-100 text-stone-300">
      <UtensilsCrossed className="size-10" />
    </div>
  )
}

export default function ManageDishesPage() {
  const { t, i18n } = useTranslation()
  const { dishes, items, refresh, version, bump } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()
  const [actionSaveState, runActionSave] = useSaveState()

  const [searchParams] = useSearchParams()
  const initialTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(() =>
    ['today', 'served', 'wasteReuse'].includes(initialTab) ? initialTab : 'today',
  ) // 'today' | 'served' | 'wasteReuse'
  const todayStr = isoDay()
  const [selectedDate, setSelectedDate] = useState(todayStr)
  const isToday = selectedDate === todayStr

  const { data, loading, reload } = useFetch(() => get('/cooked-dishes', { date: selectedDate }), [selectedDate, version])
  const todayBatches = useMemo(() => data?.dishes || [], [data])
  const bulkBatches = useMemo(() => todayBatches.filter((b) => b.cookMode !== 'serve_now'), [todayBatches])
  const servedBatches = useMemo(
    () => todayBatches.filter((b) => b.cookMode === 'serve_now' || (b.usedQty || 0) > 0),
    [todayBatches],
  )
  const tomorrowReused = useMemo(() => data?.tomorrowReused || [], [data])
  const readyBatches = useMemo(() => todayBatches.filter((b) => (b.remainingQty || 0) > 0), [todayBatches])

  const [cookingStep, setCookingStep] = useState('') // '' | step text while cooking & updating stock

  const shiftDate = (delta) => {
    const next = isoDay(addDays(new Date(`${selectedDate}T12:00:00+05:30`), delta))
    if (next <= todayStr) setSelectedDate(next)
  }

  const itemMap = useMemo(() => new Map(items.map((it) => [it._id, it])), [items])
  const resolveItem = (it) => (it?._id ? it : itemMap.get(it))

  // --- Add Dish (Multi-select names -> Bill-like Cook List -> Optional Ingredient Edit Popup) ---
  const [addOpen, setAddOpen] = useState(false)
  const [addStep, setAddStep] = useState('pick') // 'pick' | 'list'
  const [pickSearch, setPickSearch] = useState('')
  const [pickedIds, setPickedIds] = useState([])
  // cookRows: [{ dish, qty: string, unit: 'persons'|'kg', customLines: null | [{ item, qty, inputUnit }] }]
  const [cookRows, setCookRows] = useState([])
  const [editingRowIdx, setEditingRowIdx] = useState(null)
  const [ingDraft, setIngDraft] = useState([])

  // --- Waste / Reuse Action Sheet ---
  const [actionBatch, setActionBatch] = useState(null)
  const [actionQty, setActionQty] = useState('')
  const [actionNote, setActionNote] = useState('')
  const [actionErr, setActionErr] = useState('')

  const unitLabel = (u) => unitLabelFor(t, u)

  const openAddDishes = () => {
    setAddOpen(true)
    setAddStep('pick')
    setPickSearch('')
    setPickedIds([])
    setCookRows([])
    setEditingRowIdx(null)
  }

  const togglePick = (id) => {
    setPickedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const filteredDishes = useMemo(() => {
    const q = pickSearch.trim().toLowerCase()
    return dishes.filter((d) => {
      if (d.active === false) return false
      if (!q) return true
      return (d.name?.en || '').toLowerCase().includes(q) || (d.name?.ta || '').toLowerCase().includes(q)
    })
  }, [dishes, pickSearch])

  const confirmPicked = () => {
    if (!pickedIds.length) return
    const dishById = new Map(dishes.map((d) => [d._id, d]))
    const rows = pickedIds
      .map((id) => dishById.get(id))
      .filter(Boolean)
      .map((dish) => ({
        dish,
        qty: '10',
        unit: dish.unit || 'persons',
        cookMode: activeTab === 'served' ? 'serve_now' : 'bulk',
        customLines: null,
      }))
    setCookRows(rows)
    setAddStep('list')
  }

  const updateCookRow = (idx, patch) => {
    setCookRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row
        const next = { ...row, ...patch }
        // If qty changed and customLines exist, scale them proportionally
        if (patch.qty !== undefined && row.customLines) {
          const oldQ = Number(row.qty) || 0
          const newQ = Number(patch.qty) || 0
          if (oldQ > 0 && newQ > 0) {
            const ratio = newQ / oldQ
            next.customLines = row.customLines.map((l) => ({ ...l, qty: round(Number(l.qty || 0) * ratio) }))
          }
        }
        return next
      }),
    )
  }

  const removeCookRow = (idx) => {
    setCookRows((prev) => {
      const next = prev.filter((_, i) => i !== idx)
      if (next.length === 0) setAddStep('pick')
      return next
    })
  }

  const openIngredientPopup = (idx) => {
    const row = cookRows[idx]
    if (!row) return
    const q = Math.max(0.1, Number(row.qty) || 1)
    const base = row.customLines
      ? row.customLines.map((l) => ({ ...l }))
      : (row.dish.recipe || []).map((r) => {
          const it = resolveItem(r.item)
          return {
            item: r.item,
            qty: round(Number(r.qty || 0) * q),
            inputUnit: it?.unit || 'kg',
          }
        })
    setIngDraft(base)
    setEditingRowIdx(idx)
  }

  const updateIngDraftQty = (idx, rawVal) => {
    setIngDraft((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line
        const it = resolveItem(line.item)
        return { ...line, qty: convertQuantity(rawVal, line.inputUnit, it?.unit || line.inputUnit) }
      }),
    )
  }

  const updateIngDraftUnit = (idx, inputUnit) => {
    setIngDraft((prev) => prev.map((line, i) => (i === idx ? { ...line, inputUnit } : line)))
  }

  const saveIngredientPopup = (e) => {
    e.preventDefault()
    if (ingDraft.some((l) => !Number.isFinite(Number(l.qty)) || Number(l.qty) <= 0)) {
      toast.error(t('dishes.invalidQuantities'))
      return
    }
    setCookRows((prev) =>
      prev.map((r, i) => (i === editingRowIdx ? { ...r, customLines: ingDraft.map((l) => ({ ...l })) } : r)),
    )
    setEditingRowIdx(null)
  }

  const saveCookList = async (e) => {
    e.preventDefault()
    if (!cookRows.length) return
    for (const r of cookRows) {
      if (!(Number(r.qty) > 0)) {
        toast.error(t('purchases.badQty'))
        return
      }
    }

    const payloadItems = cookRows.map((r) => ({
      dish: r.dish._id,
      qty: round(Number(r.qty)),
      unit: r.unit,
      cookMode: r.cookMode || 'bulk',
      ...(r.customLines?.length
        ? { lines: r.customLines.map((l) => ({ item: l.item?._id || l.item, qty: Number(l.qty) })) }
        : {}),
    }))

    setCookingStep(t('dishes.cookingStep1'))
    try {
      await runSave(async () => {
        await post('/cooked-dishes', { items: payloadItems, date: selectedDate })
        setCookingStep(t('dishes.cookingStep2'))
        await refresh()
        bump()
        await reload()
        setAddOpen(false)
        toast.success(t('dishes.cookedSaved', { count: payloadItems.length }))
      })
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    } finally {
      setCookingStep('')
    }
  }

  const openActionSheet = (batch) => {
    setActionBatch(batch)
    setActionQty(String(round(batch.remainingQty)))
    setActionNote('')
    setActionErr('')
  }

  const submitBatchAction = async (action) => {
    if (!actionBatch) return
    const q = round(Number(actionQty) || 0)
    if (!(q > 0) || q > round((actionBatch.remainingQty || 0) + 0.0001)) {
      return setActionErr(t('purchases.badQty'))
    }
    const dishName = nameOf(actionBatch.dish?.name)
    const qtyText = `${fmtNum(q)} ${unitLabel(actionBatch.unit)}`

    await runActionSave(async () => {
      await post(`/cooked-dishes/${actionBatch._id}/action`, {
        action,
        qty: q,
        note: actionNote.trim() || undefined,
      })
      setActionBatch(null)
      bump()
      reload()
      toast.success(
        action === 'use'
          ? t('dishes.usedSaved', { dish: dishName, qty: qtyText })
          : action === 'waste'
            ? t('dishes.wasteSaved', { dish: dishName, qty: qtyText })
            : t('dishes.reuseSaved', { dish: dishName, qty: qtyText }),
      )
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const renderDishCard = (b, { clickable = false } = {}) => {
    const isReused = b.source === 'reused'
    const borderCls = isReused
      ? 'border-2 border-orange-400 bg-orange-50/35 hover:border-orange-500'
      : 'border-2 border-emerald-400 bg-emerald-50/25 hover:border-emerald-500'
    const badgeCls = isReused
      ? 'bg-orange-500 text-white'
      : 'bg-emerald-600 text-white'
    const uLbl = unitLabel(b.unit)
    const Wrapper = clickable ? 'button' : 'div'

    return (
      <Wrapper
        key={b._id}
        type={clickable ? 'button' : undefined}
        onClick={clickable ? () => openActionSheet(b) : undefined}
        className={`card flex flex-col overflow-hidden text-left transition ${borderCls} ${clickable ? 'card-lift cursor-pointer' : ''}`}
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
          <DishCardImage src={b.dish?.photo} alt={nameOf(b.dish?.name)} />
          <span className={`absolute left-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[12px] font-bold shadow-xs ${badgeCls}`}>
            {isReused ? t('dishes.reusedBadge') : t('dishes.freshToday')}
          </span>
          <span className="absolute bottom-2 right-2 rounded-lg bg-stone-900/75 px-2 py-0.5 text-[12px] font-bold text-white backdrop-blur-xs tabular">
            {fmtNum(b.remainingQty)} / {fmtNum(b.qty)} {uLbl}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-1.5 p-3">
          <p className="line-clamp-1 text-[16px] font-extrabold text-ink">{nameOf(b.dish?.name)}</p>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] font-medium text-stone-600">
            <span className="inline-flex items-center gap-1">
              <Calendar className="size-3.5 text-stone-400" />
              {t('dishes.createdOn', { date: fmtShortDay(b.originalDate, i18n.language) })}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5 text-stone-400" />
              {fmtTime(b.originalDate, i18n.language)}
            </span>
          </div>

          {(b.usedQty > 0 || b.wastedQty > 0 || b.reusedQty > 0) && (
            <div className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] font-bold tabular">
              {b.usedQty > 0 && (
                <span className="rounded-md bg-sky-100 px-2 py-0.5 text-sky-800">
                  {t('dishes.usedQtyLabel', { qty: `${fmtNum(b.usedQty)} ${uLbl}` })}
                </span>
              )}
              {b.wastedQty > 0 && (
                <span className="rounded-md bg-rose-100 px-2 py-0.5 text-rose-800">
                  {t('dishes.wastedQty', { qty: `${fmtNum(b.wastedQty)} ${uLbl}` })}
                </span>
              )}
              {b.reusedQty > 0 && (
                <span className="rounded-md bg-orange-100 px-2 py-0.5 text-orange-800">
                  {t('dishes.reusedQty', { qty: `${fmtNum(b.reusedQty)} ${uLbl}` })}
                </span>
              )}
            </div>
          )}
        </div>
      </Wrapper>
    )
  }

  return (
    <Page accent="use">
      <HeaderTabAction>
        <button type="button" onClick={openAddDishes} data-accent="use" className="btn-accent min-h-9 px-3.5 text-[14px]">
          <Plus className="size-4" />
          {t('dishes.addDishesBtn')}
        </button>
      </HeaderTabAction>

      <Container className="space-y-5 pt-4 sm:pt-5">
        {/* Top bar: 3 aligned tabs + date selector + mobile Add dish button */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="grid w-full grid-cols-3 gap-1 rounded-2xl border border-stone-200 bg-white p-1 shadow-2xs sm:inline-flex sm:w-auto" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'today'}
              onClick={() => setActiveTab('today')}
              className={`inline-flex min-h-9 items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-bold transition-all sm:min-h-10 sm:gap-1.5 sm:px-3.5 sm:text-[13px] ${
                activeTab === 'today'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-stone-600 hover:bg-stone-50 hover:text-ink'
              }`}
            >
              <ChefHat className="hidden size-3.5 shrink-0 sm:block sm:size-4" />
              <span className="truncate">{t('dishes.manageTabToday')}</span>
              <span
                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] tabular sm:px-2 sm:text-[11px] ${
                  activeTab === 'today' ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
                }`}
              >
                {bulkBatches.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'served'}
              onClick={() => setActiveTab('served')}
              className={`inline-flex min-h-9 items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-bold transition-all sm:min-h-10 sm:gap-1.5 sm:px-3.5 sm:text-[13px] ${
                activeTab === 'served'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-stone-600 hover:bg-stone-50 hover:text-ink'
              }`}
            >
              <Flame className="hidden size-3.5 shrink-0 sm:block sm:size-4" />
              <span className="truncate">{t('dishes.manageTabServeNow')}</span>
              <span
                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] tabular sm:px-2 sm:text-[11px] ${
                  activeTab === 'served' ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
                }`}
              >
                {servedBatches.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'wasteReuse'}
              onClick={() => setActiveTab('wasteReuse')}
              className={`inline-flex min-h-9 items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-bold transition-all sm:min-h-10 sm:gap-1.5 sm:px-3.5 sm:text-[13px] ${
                activeTab === 'wasteReuse'
                  ? 'bg-orange-500 text-white shadow-xs'
                  : 'text-stone-600 hover:bg-stone-50 hover:text-ink'
              }`}
            >
              <RotateCcw className="hidden size-3.5 shrink-0 sm:block sm:size-4" />
              <span className="truncate">{t('dishes.manageTabWasteReuse')}</span>
              <span
                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] tabular sm:px-2 sm:text-[11px] ${
                  activeTab === 'wasteReuse' ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
                }`}
              >
                {readyBatches.length}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Date selector (default today, browse past dates) */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => shiftDate(-1)}
                className="grid size-8 place-items-center rounded-lg text-stone-600 hover:bg-stone-100"
                aria-label={t('common.back')}
              >
                <ChevronLeft className="size-4" />
              </button>
              <input
                type="date"
                value={selectedDate}
                max={todayStr}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="h-8 rounded-lg border-0 bg-transparent px-1.5 text-[13px] font-bold text-ink outline-none"
                aria-label={t('dishes.dateMade')}
              />
              <button
                type="button"
                disabled={isToday}
                onClick={() => shiftDate(1)}
                className="grid size-8 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 disabled:opacity-35"
                aria-label={t('common.next')}
              >
                <ChevronRight className="size-4" />
              </button>
              {!isToday && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  {t('dashboard.ranges.today')}
                </button>
              )}
            </div>

            <button type="button" onClick={openAddDishes} className="btn-accent min-h-10 px-4 text-[14px] lg:hidden">
              <Plus className="size-4" />
              {t('dishes.addDishesBtn')}
            </button>
          </div>
        </div>

        {/* TAB 1: Today's available dishes */}
        {loading ? (
          <div className="space-y-3">
            <div className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-[14px] font-semibold text-stone-600 shadow-2xs">
              <Loader2 className="size-4 animate-spin text-emerald-600" />
              <span>
                {t('common.loading')} ({fmtShortDay(`${selectedDate}T12:00:00+05:30`, i18n.language)})
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="card overflow-hidden">
                  <Skeleton className="aspect-[4/3] w-full rounded-none" />
                  <div className="space-y-2 p-3">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
        {activeTab === 'today' && (
          <>
            {bulkBatches.length === 0 ? (
              <Empty icon={ChefHat}>
                <div className="space-y-3">
                  <p>
                    {isToday
                      ? t('dishes.noCookedToday')
                      : t('dishes.noCookedOnDate', { date: fmtShortDay(`${selectedDate}T12:00:00+05:30`, i18n.language) })}
                  </p>
                  <button type="button" onClick={openAddDishes} className="btn-accent mx-auto min-h-10 px-4 text-[14px]">
                    <Plus className="size-4" />
                    {t('dishes.addDishesBtn')}
                  </button>
                </div>
              </Empty>
            ) : (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {bulkBatches.map((b) => renderDishCard(b, { clickable: b.remainingQty > 0 }))}
              </div>
            )}
          </>
        )}

        {/* TAB 2: Serve Now (real-time cooked to order / used dishes) */}
        {activeTab === 'served' && (
          <>
            {servedBatches.length === 0 ? (
              <Empty icon={Flame}>
                <div className="space-y-3">
                  <p>{t('dishes.noServedYet')}</p>
                  <button type="button" onClick={openAddDishes} className="btn-accent mx-auto min-h-10 px-4 text-[14px]">
                    <Plus className="size-4" />
                    {t('dishes.addDishesBtn')}
                  </button>
                </div>
              </Empty>
            ) : (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {servedBatches.map((b) => renderDishCard(b, { clickable: false }))}
              </div>
            )}
          </>
        )}

        {/* TAB 3: Manage Waste & Reuse */}
        {activeTab === 'wasteReuse' && (
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="text-[17px] font-extrabold text-ink">{t('dishes.readyDishes')}</h2>
              {readyBatches.length === 0 ? (
                <Empty icon={RotateCcw}>{t('dishes.noReadyDishes')}</Empty>
              ) : (
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {readyBatches.map((b) => renderDishCard(b, { clickable: true }))}
                </div>
              )}
            </section>

            {tomorrowReused.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-[17px] font-extrabold text-orange-800">{t('dishes.tomorrowQueue')}</h2>
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {tomorrowReused.map((b) => renderDishCard(b, { clickable: false }))}
                </div>
              </section>
            )}
          </div>
        )}
          </>
        )}
      </Container>

      {/* ADD DISHES FLOW: Step 1 (Name-only multi-select) -> Step 2 (Bill-like Cook List) */}
      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={addStep === 'pick' ? t('dishes.selectDishesTitle') : t('dishes.cookListTitle')}
        wide
      >
        {addStep === 'pick' ? (
          <div className="space-y-4">
            <p className="text-[14px] text-stone-500">{t('dishes.selectDishesHint')}</p>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={pickSearch}
                onChange={(e) => setPickSearch(e.target.value)}
                placeholder={t('common.search')}
                className="input min-h-11 pl-10 text-[15px]"
              />
            </div>

            {filteredDishes.length === 0 ? (
              <Empty icon={ChefHat}>{t('dishes.noDishes')}</Empty>
            ) : (
              <div className="grid max-h-[54vh] grid-cols-2 gap-3 overflow-y-auto p-0.5 sm:grid-cols-3">
                {filteredDishes.map((d) => {
                  const selected = pickedIds.includes(d._id)
                  return (
                    <button
                      key={d._id}
                      type="button"
                      onClick={() => togglePick(d._id)}
                      className={`card card-lift group flex flex-col overflow-hidden text-left transition-all ${
                        selected
                          ? 'border-2 border-emerald-500 ring-2 ring-emerald-500/20'
                          : 'border-stone-200 hover:border-emerald-300'
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
                        <DishCardImage src={d.photo} alt={nameOf(d.name)} />
                        <span
                          className={`absolute right-2 top-2 grid size-6 place-items-center rounded-full border-2 shadow-xs transition-colors ${
                            selected
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-white/90 bg-white/80 text-transparent'
                          }`}
                        >
                          <Check className="size-3.5" strokeWidth={3} />
                        </span>
                      </div>
                      <div className={`px-2.5 py-2 ${selected ? 'bg-emerald-50/70' : 'bg-white'}`}>
                        <span className="line-clamp-1 text-[15px] font-bold text-ink">{nameOf(d.name)}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-stone-100 pt-3">
              <button type="button" onClick={() => setAddOpen(false)} className="btn-ghost min-h-11 px-4 text-[14px]">
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!pickedIds.length}
                onClick={confirmPicked}
                className="btn-accent min-h-11 px-5 text-[15px]"
              >
                {t('dishes.confirmSelected', { count: pickedIds.length })}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={saveCookList} className="space-y-4">
            <button
              type="button"
              onClick={() => setAddStep('pick')}
              className="btn-ghost min-h-9 px-3 text-[13px]"
            >
              <ArrowLeft className="size-4" />
              {t('common.back')}
            </button>

            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
              <div className="divide-y divide-stone-100">
                {cookRows.map((row, idx) => (
                  <div key={row.dish._id} className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 sm:flex-nowrap">
                    <div className="flex min-w-[150px] flex-1 items-center gap-2.5">
                      <Pic src={row.dish.photo} size="xs" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-bold text-ink">{nameOf(row.dish.name)}</p>
                        {row.customLines && (
                          <span className="inline-block rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            {t('dishes.editedBadge')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Qty + Unit */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0.1"
                        step="any"
                        value={row.qty}
                        onChange={(e) => updateCookRow(idx, { qty: e.target.value })}
                        className="h-9 w-20 rounded-lg border border-stone-300 bg-white px-2 text-right text-[14px] font-bold tabular outline-none focus:border-emerald-500"
                        placeholder="0"
                        required
                      />
                      <select
                        value={row.unit}
                        onChange={(e) => updateCookRow(idx, { unit: e.target.value })}
                        className="h-9 rounded-lg border border-stone-300 bg-white px-2 text-[13px] font-semibold text-stone-700 outline-none focus:border-emerald-500"
                      >
                        {DISH_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {unitLabel(u)}
                          </option>
                        ))}
                      </select>
                      <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-[12px] font-bold">
                        <button
                          type="button"
                          onClick={() => updateCookRow(idx, { cookMode: 'bulk' })}
                          className={`rounded-md px-2 py-1 ${
                            row.cookMode !== 'serve_now' ? 'bg-emerald-600 text-white' : 'text-stone-600'
                          }`}
                        >
                          {t('dishes.modeBulk')}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCookRow(idx, { cookMode: 'serve_now' })}
                          className={`rounded-md px-2 py-1 ${
                            row.cookMode === 'serve_now' ? 'bg-sky-600 text-white' : 'text-stone-600'
                          }`}
                        >
                          {t('dishes.modeServeNow')}
                        </button>
                      </div>
                    </div>

                    {/* Edit default ingredients popup */}
                    {row.dish.recipe?.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openIngredientPopup(idx)}
                        className="btn-ghost min-h-9 shrink-0 px-2.5 text-[13px]"
                        title={t('dishes.editIngredients')}
                      >
                        <Pencil className="size-3.5" />
                        <span className="hidden sm:inline">{t('common.edit')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => removeCookRow(idx)}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={t('common.remove')}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <SaveButton state={saveState}>
              {t('dishes.cookAllSave', { count: cookRows.length })}
            </SaveButton>
          </form>
        )}
      </Sheet>

      {/* INGREDIENT EDIT POPUP FOR A PARTICULAR DISH */}
      <Sheet
        open={editingRowIdx !== null}
        onClose={() => setEditingRowIdx(null)}
        title={editingRowIdx !== null ? nameOf(cookRows[editingRowIdx]?.dish?.name) : ''}
      >
        {editingRowIdx !== null && (
          <form onSubmit={saveIngredientPopup} className="space-y-4">
            <p className="text-[13px] text-stone-500">{t('dishes.quantityTotalHint')}</p>
            <div className="max-h-[50vh] divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 bg-white">
              {ingDraft.map((line, i) => {
                const it = resolveItem(line.item)
                const invalid = !Number.isFinite(Number(line.qty)) || Number(line.qty) <= 0
                return (
                  <div key={it?._id || i} className="flex items-center gap-2.5 px-3 py-2.5">
                    <Pic src={it?.photo} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{nameOf(it?.name)}</span>
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      value={convertQuantity(line.qty, it?.unit || 'kg', line.inputUnit || it?.unit || 'kg')}
                      onChange={(e) => updateIngDraftQty(i, e.target.value)}
                      className={`h-9 w-24 rounded-lg border bg-white px-2 text-right text-[14px] font-bold tabular outline-none focus:border-emerald-500 ${
                        invalid ? 'border-rose-400' : 'border-stone-300'
                      }`}
                      required
                    />
                    {isWeightUnit(it?.unit) ? (
                      <select
                        value={line.inputUnit || it.unit}
                        onChange={(e) => updateIngDraftUnit(i, e.target.value)}
                        className="h-9 w-16 rounded-lg border border-stone-300 bg-white px-1.5 text-[13px] font-semibold"
                      >
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                      </select>
                    ) : (
                      <span className="w-10 shrink-0 text-[12px] font-semibold text-stone-500">
                        {t(`units.${it?.unit || 'kg'}`)}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
            <button type="submit" className="btn-accent w-full">
              {t('common.saveChanges')}
            </button>
          </form>
        )}
      </Sheet>

      {/* WASTE OR REUSE POPUP */}
      <Sheet
        open={Boolean(actionBatch)}
        onClose={() => setActionBatch(null)}
        title={actionBatch ? nameOf(actionBatch.dish?.name) : t('dishes.actionTitle')}
      >
        {actionBatch && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
              <Pic src={actionBatch.dish?.photo} size="sm" />
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-[16px] font-extrabold text-ink">{nameOf(actionBatch.dish?.name)}</p>
                <p className="mt-0.5 text-[13px] text-stone-600 tabular">
                  {t('dishes.leftQty', { qty: `${fmtNum(actionBatch.remainingQty)} ${unitLabel(actionBatch.unit)}` })}
                  {' · '}
                  {t('dishes.createdOn', { date: fmtShortDay(actionBatch.originalDate, i18n.language) })}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[14px] font-bold text-stone-700">{t('common.qty')}</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={actionBatch.remainingQty}
                    step="any"
                    value={actionQty}
                    onChange={(e) => {
                      setActionQty(e.target.value)
                      setActionErr('')
                    }}
                    className="h-10 w-24 rounded-lg border border-stone-300 bg-white px-2.5 text-right text-[16px] font-bold tabular outline-none focus:border-orange-500"
                  />
                  <span className="text-[13px] font-semibold text-stone-500">{unitLabel(actionBatch.unit)}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[0.25, 0.5, 0.75, 1].map((pct) => {
                  const val = round((actionBatch.remainingQty || 0) * pct)
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setActionQty(String(val))
                        setActionErr('')
                      }}
                      className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[12px] font-bold text-stone-700 hover:border-orange-400 hover:text-orange-700 tabular"
                    >
                      {Math.round(pct * 100)}% ({fmtNum(val)})
                    </button>
                  )
                })}
              </div>
            </div>

            <input
              type="text"
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
              placeholder={t('dishes.noteOptional')}
              className="input min-h-10 text-[14px]"
            />

            {actionErr && <p className="text-[14px] font-semibold text-brand-600">⚠ {actionErr}</p>}

            <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
              <button
                type="button"
                disabled={actionSaveState === 'saving'}
                onClick={() => submitBatchAction('use')}
                className="btn bg-sky-600 text-white hover:bg-sky-700"
              >
                <Check className="size-4" />
                {t('dishes.markUsedBtn')}
              </button>
              <button
                type="button"
                disabled={actionSaveState === 'saving'}
                onClick={() => submitBatchAction('waste')}
                className="btn bg-rose-600 text-white hover:bg-rose-700"
              >
                <Trash2 className="size-4" />
                {t('dishes.markWasteBtn')}
              </button>
              <button
                type="button"
                disabled={actionSaveState === 'saving'}
                onClick={() => submitBatchAction('reuse')}
                className="btn bg-orange-500 text-white hover:bg-orange-600"
              >
                <RotateCcw className="size-4" />
                {t('dishes.markReuseBtn')}
              </button>
            </div>
          </div>
        )}
      </Sheet>

      {/* Full-screen loading overlay while cooking & updating stock */}
      {cookingStep &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-900/55 p-4 backdrop-blur-[2px]">
            <div className="flex w-full max-w-sm flex-col items-center gap-3.5 rounded-3xl border border-emerald-200 bg-white p-7 text-center shadow-2xl">
              <div className="grid size-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                <Loader2 className="size-8 animate-spin" />
              </div>
              <p className="text-[17px] font-extrabold text-ink">{t('dishes.dashboardTitle')}</p>
              <p className="text-[14px] font-medium text-stone-600">{cookingStep}</p>
            </div>
          </div>,
          document.body,
        )}
    </Page>
  )
}
