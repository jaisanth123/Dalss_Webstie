import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  Check,
  ClipboardCheck,
  History,
  Pencil,
  RefreshCw,
  ShoppingBasket,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { del, get, post, put } from '../lib/api'
import { addDays, fmtDay, fmtMoney, fmtNum, fmtTime, isoDay, isUrl, round, splitPacks, stepFor } from '../lib/format'
import { useFetch, useName, useSaveState } from '../lib/hooks'
import { DateRangeBar } from '../components/DateRangeBar'
import {
  Container,
  Empty,
  Field,
  LowPill,
  Page,
  PageHeader,
  Pic,
  SaveButton,
  SectionTitle,
  Sheet,
  Skeleton,
  SkeletonList,
  Stepper,
  Tabs,
} from '../components/ui'

const EDIT_CATS = ['meat', 'vegetables', 'groceries', 'dairy']
const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pack']

function HeroImage({ src, alt }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const valid = Boolean(src) && (isUrl(src) || src.startsWith('/')) && failedSrc !== src
  return valid ? (
    <img src={src} alt={alt || ''} onError={() => setFailedSrc(src)} className="size-full object-cover" />
  ) : (
    <div className="grid size-full place-items-center bg-stone-50 text-stone-300">
      <UtensilsCrossed className="size-12" />
    </div>
  )
}

export default function StockDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t, i18n } = useTranslation()
  const { isManager } = useAuth()
  const { suppliers, submitEntry, refresh, version, bump } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [range, setRange] = useState(() => ({
    preset: 'd30',
    from: isoDay(addDays(new Date(), -29)),
    to: isoDay(),
  }))
  const [historyTab, setHistoryTab] = useState('all')

  // Inline price edit
  const [editingPrice, setEditingPrice] = useState(false)
  const [priceDraft, setPriceDraft] = useState('')
  const [savingPrice, setSavingPrice] = useState(false)

  // Buy sheet
  const [buyOpen, setBuyOpen] = useState(false)
  const [buySupplierId, setBuySupplierId] = useState('')
  const [buyQty, setBuyQty] = useState('')
  const [buyRacks, setBuyRacks] = useState('')
  const [buyLoose, setBuyLoose] = useState('')
  const [buyAmount, setBuyAmount] = useState('')
  const [buyUnitPrice, setBuyUnitPrice] = useState('')
  const [buyPriceMode, setBuyPriceMode] = useState('unit')
  const [buyErr, setBuyErr] = useState('')

  // Count sheet
  const [countOpen, setCountOpen] = useState(false)
  const [newCount, setNewCount] = useState(0)
  const [countRacks, setCountRacks] = useState('')
  const [countLoose, setCountLoose] = useState('')
  const [countNote, setCountNote] = useState('')

  // Edit sheet
  const [editOpen, setEditOpen] = useState(false)
  const [form, setForm] = useState(null)
  const [formErr, setFormErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const [fetchingPhoto, setFetchingPhoto] = useState(false)
  const [photoVariant, setPhotoVariant] = useState(0)

  const { data: item, loading: loadingItem, reload: reloadItem } = useFetch(() => get(`/items/${id}`), [id, version])
  const { data: entries, loading: loadingEntries, reload: reloadEntries } = useFetch(
    () =>
      get('/entries', {
        from: range.from,
        to: range.to,
        item: id,
        includeVoided: false,
        limit: 500,
      }),
    [id, range.from, range.to, version],
  )

  // Compute period totals (bought, used, wasted) + day-by-day history groups for this item
  const { periodStats, historyGroups } = useMemo(() => {
    const stats = { bought: 0, used: 0, wasted: 0 }
    const typeFilter = {
      all: null,
      purchase: new Set(['purchase']),
      used: new Set(['dish', 'usage']),
      other: new Set(['wastage', 'adjustment']),
    }[historyTab]

    const dayMap = new Map()
    for (const e of entries || []) {
      if (e.voided) continue
      const dayKey = isoDay(e.date)

      for (let i = 0; i < (e.lines || []).length; i++) {
        const line = e.lines[i]
        const itemId = line.item?._id || line.item
        if (String(itemId) !== String(id)) continue

        if (e.type === 'purchase') stats.bought = round(stats.bought + (line.qty || 0))
        else if (e.type === 'dish' || e.type === 'usage') stats.used = round(stats.used + (line.qty || 0))
        else if (e.type === 'wastage') stats.wasted = round(stats.wasted + (line.qty || 0))

        if (typeFilter && !typeFilter.has(e.type)) continue
        if (!dayMap.has(dayKey)) dayMap.set(dayKey, [])
        dayMap.get(dayKey).push({
          key: `${e._id}-${i}`,
          type: e.type,
          date: e.date,
          qty: line.qty,
          unitPrice: line.unitPrice,
          amount: line.amount,
          supplier: e.supplier,
          dish: e.dish,
          portions: e.portions,
          reason: e.reason,
          note: e.note,
          user: e.user,
        })
      }
    }

    const groups = [...dayMap.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([day, moves]) => ({ day, moves }))

    return { periodStats: stats, historyGroups: groups }
  }, [entries, historyTab, id])

  const reloadAll = async () => {
    await refresh()
    bump()
    reloadItem()
    reloadEntries()
  }

  const saveInlinePrice = async (e) => {
    e.preventDefault()
    if (!item) return
    const nextPrice = Math.max(0, Number(priceDraft) || 0)
    setSavingPrice(true)
    try {
      await put(`/items/${item._id}`, { lastPrice: nextPrice })
      setEditingPrice(false)
      await reloadAll()
      toast.success(t('stock.priceUpdated'))
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    } finally {
      setSavingPrice(false)
    }
  }

  const openBuy = () => {
    if (!item) return
    setBuyOpen(true)
    setBuySupplierId('')
    setBuyQty('')
    setBuyRacks('')
    setBuyLoose('')
    setBuyAmount('')
    setBuyUnitPrice(item.lastPrice ? String(item.lastPrice) : '')
    setBuyPriceMode('unit')
    setBuyErr('')
  }

  const saveBuy = async (e) => {
    e.preventDefault()
    if (!item) return
    const packSize = Number(item.packSize) || 0
    const qty = packSize > 0
      ? round((Number(buyRacks) || 0) * packSize + (Number(buyLoose) || 0))
      : round(Number(buyQty) || 0)
    if (!(qty > 0)) return setBuyErr(t('purchases.badQty'))
    if (buyAmount === '' && buyUnitPrice === '') return setBuyErr(t('purchases.badPrice'))

    const unitPrice = buyPriceMode === 'amount'
      ? round((Number(buyAmount) || 0) / qty, 2)
      : round(Number(buyUnitPrice) || 0, 2)
    const total = buyPriceMode === 'amount'
      ? round(Number(buyAmount) || 0, 2)
      : round(qty * unitPrice, 2)
    if (unitPrice < 0 || total < 0) return setBuyErr(t('purchases.badPrice'))

    await runSave(async () => {
      await submitEntry({
        type: 'purchase',
        supplier: buySupplierId || undefined,
        lines: [{ item: item._id, qty, unitPrice }],
      })
      setBuyOpen(false)
      await reloadAll()
      toast.success(t('purchases.savedMsg', { total: fmtMoney(total) }))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const openCount = () => {
    if (!item) return
    setCountOpen(true)
    setNewCount(item.stock)
    const sp = splitPacks(item.stock, item.packSize)
    setCountRacks(sp ? String(sp.packs) : '')
    setCountLoose(sp ? String(sp.loose) : '')
    setCountNote('')
  }

  const saveCount = async (e) => {
    e.preventDefault()
    if (!item) return
    const packSize = Number(item.packSize) || 0
    const finalCount = packSize > 0
      ? round((Number(countRacks) || 0) * packSize + (Number(countLoose) || 0))
      : Number(newCount) || 0
    await runSave(async () => {
      await post(`/items/${item._id}/count`, { count: finalCount, note: countNote.trim() })
      setCountOpen(false)
      await reloadAll()
      toast.success(t('stock.savedCount'))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const openEdit = () => {
    if (!item) return
    setEditOpen(true)
    setForm({
      nameEn: item.name?.en || '',
      nameTa: item.name?.ta || '',
      category: item.category,
      unit: item.unit,
      reorderLevel: item.reorderLevel ?? 0,
      lastPrice: item.lastPrice ?? 0,
      packUnit: item.packUnit || '',
      packSize: item.packSize ?? 0,
      photo: item.photo || '',
      refreshPhoto: false,
    })
    setFormErr('')
    setConfirmDel(false)
    setPhotoVariant(0)
  }

  const refetchImage = async () => {
    const query = (form?.nameEn || form?.nameTa || '').trim()
    if (!query || fetchingPhoto) return
    const nextVariant = photoVariant + 1
    setPhotoVariant(nextVariant)
    setFetchingPhoto(true)
    try {
      const res = await post('/items/fetch-photo', { nameEn: query, kind: 'item', variant: nextVariant })
      if (res?.photo) {
        setForm((prev) => ({ ...prev, photo: res.photo, refreshPhoto: false }))
      } else {
        toast.error(t('errors.generic'))
      }
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    } finally {
      setFetchingPhoto(false)
    }
  }

  const saveEdit = async (e) => {
    e.preventDefault()
    if (!item || !form) return
    if (!form.nameEn.trim() && !form.nameTa.trim()) return setFormErr(t('stock.nameRequired'))
    const payload = {
      name: { en: form.nameEn.trim(), ta: form.nameTa.trim() },
      category: form.category,
      unit: form.unit,
      reorderLevel: Number(form.reorderLevel) || 0,
      lastPrice: Number(form.lastPrice) || 0,
      ...(isManager ? { packUnit: form.packUnit.trim(), packSize: Math.max(0, Math.round(Number(form.packSize) || 0)) } : {}),
      ...(form.photo ? { photo: form.photo } : {}),
      ...(form.refreshPhoto ? { refreshPhoto: true } : {}),
    }
    await runSave(async () => {
      await put(`/items/${item._id}`, payload)
      setEditOpen(false)
      await reloadAll()
      toast.success(t('stock.savedItem'))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const removeItem = async () => {
    if (!item) return
    if (!confirmDel) return setConfirmDel(true)
    try {
      await del(`/items/${item._id}`)
      await refresh()
      bump()
      toast.success(t('stock.removed'))
      navigate('/stock', { replace: true })
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    }
  }

  const historyTabs = [
    { value: 'all', label: t('stock.historyAll') },
    { value: 'purchase', label: t('stock.historyBought') },
    { value: 'used', label: t('stock.historyUsed') },
    { value: 'other', label: t('stock.historyOther') },
  ]

  const unitLabel = item ? t(`units.${item.unit}`) : ''
  const packSize = Number(item?.packSize) || 0
  const packLabel = item?.packUnit || 'rack'
  const stockPack = item ? splitPacks(item.stock, packSize) : null

  return (
    <Page accent="core">
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2.5">
            <Link
              to="/stock"
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[13px] font-semibold text-stone-600 transition-colors hover:border-stone-400 hover:text-ink"
            >
              <ArrowLeft className="size-4" />
              {t('nav.stock')}
            </Link>
            <span className="truncate">{item ? nameOf(item.name) : t('nav.stock')}</span>
          </span>
        }
        actions={
          <>
            <DateRangeBar {...range} onChange={setRange} />
            {item && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={openBuy}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-saffron-400 bg-white px-3 text-[13px] font-semibold text-saffron-700 transition-colors hover:bg-saffron-500 hover:text-white"
                >
                  <ShoppingBasket className="size-4" />
                  {t('stock.buy')}
                </button>
                <button
                  type="button"
                  onClick={openCount}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-[13px] font-semibold text-stone-700 transition-colors hover:border-stone-400 hover:text-ink"
                >
                  <ClipboardCheck className="size-4" />
                  {t('stock.count')}
                </button>
                <button
                  type="button"
                  onClick={openEdit}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-[13px] font-semibold text-stone-700 transition-colors hover:border-stone-400 hover:text-ink"
                >
                  <Pencil className="size-4" />
                  {t('common.edit')}
                </button>
              </div>
            )}
          </>
        }
      />

      <Container className="space-y-6">
        {loadingItem && !item ? (
          <div className="card flex flex-col gap-5 p-5 sm:flex-row">
            <Skeleton className="aspect-[4/3] w-full rounded-xl sm:w-56" />
            <div className="flex-1 space-y-3">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-9 w-36" />
              <Skeleton className="h-5 w-64" />
            </div>
          </div>
        ) : !item ? (
          <Empty icon={History}>
            {t('common.noResults')}
          </Empty>
        ) : (
          <>
            {/* Top Stock Details Card */}
            <div className={`card overflow-hidden ${item.low ? 'border-amber-400' : ''}`}>
              <div className="flex flex-col sm:flex-row">
                <div className="relative aspect-[4/3] w-full shrink-0 border-b border-stone-100 bg-stone-50 sm:w-64 sm:border-b-0 sm:border-r">
                  <HeroImage src={item.photo} alt={nameOf(item.name)} />
                  {item.low && (
                    <div className="absolute right-2.5 top-2.5">
                      <LowPill />
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-stone-200 bg-white px-2.5 py-0.5 text-[12px] font-semibold uppercase tracking-wide text-stone-500">
                        {t(`categories.${item.category}`)}
                      </span>
                      <span className="text-[13px] font-medium text-stone-500 tabular">
                        {t('stock.reorderAt')}: {fmtNum(item.reorderLevel)} {unitLabel}
                      </span>
                    </div>

                    <h2 className="mt-1.5 text-[24px] font-extrabold tracking-tight text-ink">
                      {item.name?.en}
                      {item.name?.ta && <span className="ml-2 text-[18px] font-semibold text-stone-500">· {item.name.ta}</span>}
                    </h2>

                    {/* Prominent Current Stock */}
                    <div className="mt-3 flex flex-wrap items-baseline gap-3 tabular">
                      {stockPack ? (
                        <div>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className={`text-[32px] font-extrabold leading-none ${item.low ? 'text-amber-700' : 'text-ink'}`}>
                              {stockPack.packs} {packLabel}
                            </span>
                            {stockPack.loose > 0 && (
                              <span className="text-[20px] font-bold text-stone-600">
                                + {fmtNum(stockPack.loose)} {unitLabel}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[14px] font-semibold text-stone-500">
                            {fmtNum(item.stock)} {unitLabel} · {t('purchases.perRack', { pack: packLabel, size: packSize, unit: unitLabel })}
                          </p>
                        </div>
                      ) : (
                        <div className="flex items-baseline gap-1.5">
                          <span className={`text-[34px] font-extrabold leading-none ${item.low ? 'text-amber-700' : 'text-ink'}`}>
                            {fmtNum(item.stock)}
                          </span>
                          <span className="text-[17px] font-semibold text-stone-500">{unitLabel}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Inline editable price */}
                  <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-3.5">
                    {editingPrice ? (
                      <form onSubmit={saveInlinePrice} className="flex items-center gap-1.5 rounded-xl border border-brand-500 bg-white px-3 py-1.5">
                        <span className="text-[15px] font-bold text-stone-400">₹</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          autoFocus
                          value={priceDraft}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => setPriceDraft(e.target.value)}
                          className="w-24 bg-transparent text-[16px] font-bold text-ink outline-none tabular"
                        />
                        <span className="text-[13px] text-stone-400">/ {unitLabel}</span>
                        <button
                          type="submit"
                          disabled={savingPrice}
                          className="grid size-7 place-items-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          aria-label={t('common.save')}
                        >
                          <Check className="size-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPrice(false)}
                          className="grid size-7 place-items-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-ink"
                          aria-label={t('common.cancel')}
                        >
                          <X className="size-4" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPriceDraft(String(item.lastPrice ?? 0))
                          setEditingPrice(true)
                        }}
                        className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-[15px] font-bold text-ink transition-colors hover:border-brand-400 hover:text-brand-700 tabular"
                        title={t('stock.tapPrice')}
                      >
                        <span>
                          {fmtMoney(item.lastPrice)} / {unitLabel}
                        </span>
                        <Pencil className="size-3.5 text-stone-400" />
                      </button>
                    )}

                    <span className="text-[14px] text-stone-500 tabular">
                      {t('dashboard.stockValue')}: <strong className="text-ink">{fmtMoney(round((item.stock || 0) * (item.lastPrice || 0), 2), true)}</strong>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Period Summary Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-stone-500">{t('common.left')}</p>
                <p className="mt-1 text-[22px] font-extrabold text-ink tabular">
                  {fmtNum(item.stock)} {unitLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-saffron-300 bg-white p-4">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-stone-500">{t('common.bought')}</p>
                <p className="mt-1 text-[22px] font-extrabold text-saffron-700 tabular">
                  +{fmtNum(periodStats.bought)} {unitLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-300 bg-white p-4">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-stone-500">{t('common.used')}</p>
                <p className="mt-1 text-[22px] font-extrabold text-emerald-700 tabular">
                  −{fmtNum(periodStats.used)} {unitLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-rose-300 bg-white p-4">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-stone-500">{t('common.wasted')}</p>
                <p className="mt-1 text-[22px] font-extrabold text-rose-700 tabular">
                  −{fmtNum(periodStats.wasted)} {unitLabel}
                </p>
              </div>
            </div>

            {/* Detailed History Section */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionTitle className="mb-0">
                  <span className="inline-flex items-center gap-2">
                    <History className="size-5 text-brand-600" />
                    {t('stock.historyTitle')}
                  </span>
                </SectionTitle>
                <Tabs value={historyTab} onChange={setHistoryTab} options={historyTabs} />
              </div>

              {loadingEntries && !entries ? (
                <SkeletonList rows={4} />
              ) : historyGroups.length === 0 ? (
                <Empty icon={History}>{t('stock.noHistory')}</Empty>
              ) : (
                <div className="space-y-4">
                  {historyGroups.map(({ day, moves }) => (
                    <div key={day} className="space-y-2">
                      <h3 className="text-[13px] font-bold uppercase tracking-wider text-stone-500">
                        {fmtDay(`${day}T12:00:00+05:30`, i18n.language)}
                      </h3>
                      <div className="card divide-y divide-stone-100">
                        {moves.map((m) => {
                          const isPositive = m.type === 'purchase' || (m.type === 'adjustment' && m.qty > 0)
                          const sign = m.type === 'adjustment' ? (m.qty >= 0 ? '+' : '') : isPositive ? '+' : '−'
                          const movePack = splitPacks(Math.abs(m.qty), packSize)

                          const badgeCls = {
                            purchase: 'border-saffron-400 text-saffron-700',
                            dish: 'border-emerald-400 text-emerald-700',
                            usage: 'border-emerald-300 text-emerald-700',
                            wastage: 'border-rose-400 text-rose-700',
                            adjustment: 'border-indigo-400 text-indigo-700',
                          }[m.type]

                          const qtyCls =
                            m.type === 'purchase'
                              ? 'text-saffron-700'
                              : m.type === 'wastage'
                                ? 'text-rose-700'
                                : m.type === 'adjustment'
                                  ? 'text-indigo-700'
                                  : 'text-emerald-700'

                          return (
                            <div key={m.key} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                              {m.type === 'dish' && m.dish ? (
                                <Pic src={m.dish.photo} size="sm" />
                              ) : (
                                <Pic src={item.photo} size="sm" />
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded-md border bg-white px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${badgeCls}`}
                                  >
                                    {t(`entryTypes.${m.type}`)}
                                  </span>

                                  {m.type === 'purchase' && (
                                    <span className="text-[15px] font-bold text-ink">
                                      {m.supplier?.name || t('purchases.noSupplier')}
                                    </span>
                                  )}

                                  {m.type === 'dish' && m.dish && (
                                    <span className="text-[15px] font-bold text-ink">
                                      {t('stock.usedInDish', { dish: nameOf(m.dish.name), portions: m.portions })}
                                    </span>
                                  )}

                                  {m.type === 'usage' && (
                                    <span className="text-[15px] font-bold text-ink">{t('stock.directUsage')}</span>
                                  )}

                                  {m.type === 'wastage' && m.reason && (
                                    <span className="text-[15px] font-bold text-rose-700">
                                      {t(`wastage.reasons.${m.reason}`)}
                                    </span>
                                  )}

                                  {m.type === 'adjustment' && (
                                    <span className="text-[15px] font-bold text-ink">{m.note || t('entryTypes.adjustment')}</span>
                                  )}
                                </div>

                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-stone-500">
                                  {m.type === 'purchase' && (
                                    <>
                                      <span className="font-semibold text-stone-700 tabular">
                                        @ {fmtMoney(m.unitPrice)} / {unitLabel}
                                      </span>
                                      <span>·</span>
                                    </>
                                  )}
                                  <span>{fmtTime(m.date, i18n.language)}</span>
                                  {m.user?.name && (
                                    <>
                                      <span>·</span>
                                      <span>{m.user.name}</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="text-right tabular">
                                <p className={`text-[16px] font-extrabold ${qtyCls}`}>
                                  {sign}
                                  {fmtNum(m.qty)} {unitLabel}
                                </p>
                                {movePack && movePack.packs > 0 && (
                                  <p className="text-[12px] font-semibold text-stone-500">
                                    {movePack.packs} {packLabel}
                                    {movePack.loose > 0 ? ` + ${fmtNum(movePack.loose)}` : ''}
                                  </p>
                                )}
                                {m.amount > 0 && (
                                  <p className="text-[13px] font-medium text-stone-500">{fmtMoney(m.amount)}</p>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </Container>

      {/* Buy Stock Sheet */}
      <Sheet open={buyOpen} onClose={() => setBuyOpen(false)} title={t('stock.buyTitle')}>
        {item && (() => {
          const qty = packSize > 0
            ? round((Number(buyRacks) || 0) * packSize + (Number(buyLoose) || 0))
            : round(Number(buyQty) || 0)
          const computedUnit = buyPriceMode === 'amount' && qty > 0 ? round((Number(buyAmount) || 0) / qty, 2) : Number(buyUnitPrice) || 0
          const computedAmount = buyPriceMode === 'unit' && qty > 0 ? round(qty * (Number(buyUnitPrice) || 0), 2) : Number(buyAmount) || 0

          return (
            <form onSubmit={saveBuy} className="space-y-4">
              <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3.5">
                <Pic src={item.photo} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[18px] font-bold text-ink">{nameOf(item.name)}</p>
                  <p className="text-[14px] text-stone-500 tabular">
                    {t('common.inStock')}: {fmtNum(item.stock)} {unitLabel}
                    {packSize > 0 && ` · ${t('purchases.perRack', { pack: packLabel, size: packSize, unit: unitLabel })}`}
                  </p>
                </div>
              </div>

              {packSize > 0 ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={`${t('purchases.racks')} (${packLabel})`}>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      autoFocus
                      value={buyRacks}
                      placeholder="0"
                      onChange={(e) => { setBuyRacks(e.target.value); setBuyErr('') }}
                      className="input tabular"
                    />
                  </Field>
                  <Field label={`${t('purchases.looseCount')} (${unitLabel})`}>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      value={buyLoose}
                      placeholder="0"
                      onChange={(e) => { setBuyLoose(e.target.value); setBuyErr('') }}
                      className="input tabular"
                    />
                  </Field>
                </div>
              ) : (
                <Field label={`${t('common.qty')} (${unitLabel})`}>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    autoFocus
                    value={buyQty}
                    placeholder={`Enter ${unitLabel}`}
                    onChange={(e) => { setBuyQty(e.target.value); setBuyErr('') }}
                    className="input tabular"
                  />
                </Field>
              )}

              {packSize > 0 && qty > 0 && (
                <p className="text-[14px] font-semibold text-stone-600 tabular">
                  {t('common.total')}: <strong className="text-ink">{fmtNum(qty)} {unitLabel}</strong>
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Field label={`${t('purchases.totalAmount')} (₹)`}>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={buyPriceMode === 'amount' ? buyAmount : computedAmount > 0 ? computedAmount : ''}
                    placeholder="₹ 0"
                    onChange={(e) => {
                      setBuyPriceMode('amount')
                      setBuyAmount(e.target.value)
                      setBuyUnitPrice('')
                      setBuyErr('')
                    }}
                    className="input font-bold text-saffron-700 tabular"
                  />
                </Field>
                <Field label={`${t('purchases.pricePer', { unit: unitLabel })} (₹)`}>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={buyPriceMode === 'unit' ? buyUnitPrice : computedUnit > 0 ? computedUnit : ''}
                    placeholder={item.lastPrice ? `Last ₹${item.lastPrice}` : '₹ 0'}
                    onChange={(e) => {
                      setBuyPriceMode('unit')
                      setBuyUnitPrice(e.target.value)
                      setBuyAmount('')
                      setBuyErr('')
                    }}
                    className="input tabular"
                  />
                </Field>
              </div>

              <Field label={`${t('common.supplier')} (${t('common.optional')})`}>
                <select value={buySupplierId} onChange={(e) => setBuySupplierId(e.target.value)} className="input">
                  <option value="">{t('purchases.noSupplier')}</option>
                  {suppliers.map((s) => (
                    <option key={s._id} value={s._id}>{s.name}</option>
                  ))}
                </select>
              </Field>

              {buyErr && <p className="text-[15px] font-semibold text-brand-600">⚠ {buyErr}</p>}

              <SaveButton state={saveState}>{t('purchases.saveBill')}</SaveButton>
            </form>
          )
        })()}
      </Sheet>

      {/* Manual Count Sheet */}
      <Sheet open={countOpen} onClose={() => setCountOpen(false)} title={t('stock.countTitle')}>
        {item && (() => {
          const effectiveCount = packSize > 0
            ? round((Number(countRacks) || 0) * packSize + (Number(countLoose) || 0))
            : Number(newCount) || 0
          return (
            <form onSubmit={saveCount} className="space-y-4">
              <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3.5">
                <Pic src={item.photo} size="md" />
                <div>
                  <p className="text-[18px] font-bold text-ink">{nameOf(item.name)}</p>
                  <p className="text-[15px] text-stone-500 tabular">
                    {t('stock.systemSays')}: {fmtNum(item.stock)} {unitLabel}
                  </p>
                </div>
              </div>
              <p className="text-[15px] text-stone-600">{t('stock.countHelp')}</p>

              {packSize > 0 ? (
                <div className="space-y-3 py-1">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={`${t('purchases.racks')} (${packLabel})`}>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        value={countRacks}
                        onChange={(e) => setCountRacks(e.target.value)}
                        className="input tabular"
                      />
                    </Field>
                    <Field label={`${t('purchases.looseCount')} (${unitLabel})`}>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        value={countLoose}
                        onChange={(e) => setCountLoose(e.target.value)}
                        className="input tabular"
                      />
                    </Field>
                  </div>
                  <p className="text-center text-[15px] font-semibold text-stone-600 tabular">
                    {t('common.total')}: <strong className="text-ink">{fmtNum(effectiveCount)} {unitLabel}</strong> ·{' '}
                    {t('stock.difference')}:{' '}
                    <span className={effectiveCount - item.stock >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {effectiveCount - item.stock >= 0 ? '+' : ''}
                      {fmtNum(round(effectiveCount - item.stock))} {unitLabel}
                    </span>
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Stepper value={newCount} step={stepFor(item.unit)} size="lg" unit={unitLabel} onChange={setNewCount} />
                  <p className="text-[15px] font-semibold text-stone-600 tabular">
                    {t('stock.difference')}:{' '}
                    <span className={newCount - item.stock >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {newCount - item.stock >= 0 ? '+' : ''}
                      {fmtNum(round(newCount - item.stock))} {unitLabel}
                    </span>
                  </p>
                </div>
              )}

              <Field label={`${t('common.note')} (${t('common.optional')})`}>
                <input
                  type="text"
                  value={countNote}
                  onChange={(e) => setCountNote(e.target.value)}
                  className="input"
                  placeholder="Morning physical count"
                />
              </Field>

              <SaveButton state={saveState}>{t('common.saveChanges')}</SaveButton>
            </form>
          )
        })()}
      </Sheet>

      {/* Edit Item Sheet */}
      <Sheet open={editOpen} onClose={() => setEditOpen(false)} title={t('stock.editItem')}>
        {form && (
          <form onSubmit={saveEdit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('common.nameEn')}>
                <input type="text" value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} className="input" />
              </Field>
              <Field label={t('common.nameTa')}>
                <input type="text" value={form.nameTa} onChange={(e) => setForm({ ...form, nameTa: e.target.value })} className="input" />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('common.category')}>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input">
                  {EDIT_CATS.map((c) => (
                    <option key={c} value={c}>{t(`categories.${c}`)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('common.unit')}>
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="input">
                  {UNITS.map((u) => (
                    <option key={u} value={u}>{t(`units.${u}`)}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('common.reorderLevel')}>
                <input type="number" step="any" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} className="input" />
              </Field>
              <Field label={t('stock.lastPrice')}>
                <input type="number" step="any" min="0" value={form.lastPrice} onChange={(e) => setForm({ ...form, lastPrice: e.target.value })} className="input" />
              </Field>
            </div>

            {isManager && (
              <div className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('stock.packUnit')}>
                    <input type="text" value={form.packUnit} onChange={(e) => setForm({ ...form, packUnit: e.target.value })} className="input" placeholder="rack" />
                  </Field>
                  <Field label={t('stock.packSize')}>
                    <input type="number" inputMode="numeric" min="0" step="1" value={form.packSize} onChange={(e) => setForm({ ...form, packSize: e.target.value })} className="input tabular" placeholder="30" />
                  </Field>
                </div>
                <p className="text-[13px] text-stone-500">{t('stock.packHint')}</p>
              </div>
            )}

            <div className="flex items-center gap-3">
              <Pic src={form.photo} size="md" />
              <button
                type="button"
                onClick={refetchImage}
                disabled={fetchingPhoto}
                className="btn-soft min-h-9 px-3 text-[14px]"
              >
                <RefreshCw className={`size-4 ${fetchingPhoto ? 'animate-spin' : ''}`} />
                {t('stock.refetchPhoto')}
              </button>
            </div>

            {formErr && <p className="text-[15px] font-semibold text-brand-600">⚠ {formErr}</p>}

            <SaveButton state={saveState}>{t('common.save')}</SaveButton>

            <button type="button" onClick={removeItem} className="btn-ghost w-full text-rose-700 hover:border-rose-400">
              <Trash2 className="size-4" />
              {confirmDel ? t('stock.removeConfirm') : t('common.delete')}
            </button>
          </form>
        )}
      </Sheet>
    </Page>
  )
}
