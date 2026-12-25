import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  Check,
  ClipboardCheck,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBasket,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { HeaderTabAction } from '../components/Navbar'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { del, get, post, put } from '../lib/api'
import { addDays, fmtMoney, fmtNum, isoDay, isUrl, round, splitPacks, stepFor } from '../lib/format'
import { useFetch, useName, useSaveState } from '../lib/hooks'
import {
  Container,
  Empty,
  Field,
  LowPill,
  Page,
  Pic,
  SaveButton,
  Sheet,
  Skeleton,
  Stepper,
  Tabs,
} from '../components/ui'

const CATS = ['groceries', 'vegetables', 'meat', 'dairy']
const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pack']

const BLANK_ITEM = {
  nameEn: '',
  nameTa: '',
  category: 'vegetables',
  unit: 'kg',
  reorderLevel: 5,
  lastPrice: 0,
  stock: 0,
  packUnit: '',
  packSize: 0,
  photo: '',
  refreshPhoto: false,
}

const normName = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function editDist(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const next = prev[j]
      prev[j] = a[i - 1] === b[j - 1] ? diag : 1 + Math.min(diag, prev[j], prev[j - 1])
      diag = next
    }
  }
  return prev[b.length]
}

function matchStockItem(qEn, qTa, item) {
  const iEn = normName(item.name?.en)
  const iTa = normName(item.name?.ta)

  if ((qEn && iEn && qEn === iEn) || (qTa && iTa && qTa === iTa)) {
    return { item, score: 100, exact: true }
  }

  let score = 0
  if (qEn.length >= 2 && iEn) {
    if (iEn.startsWith(qEn) || qEn.startsWith(iEn)) score = Math.max(score, 85)
    else if (iEn.includes(qEn) || qEn.includes(iEn)) score = Math.max(score, 75)
  }
  if (qTa.length >= 2 && iTa) {
    if (iTa.startsWith(qTa) || qTa.startsWith(iTa)) score = Math.max(score, 85)
    else if (iTa.includes(qTa) || qTa.includes(iTa)) score = Math.max(score, 75)
  }

  if (score === 0 && qEn.length >= 3 && iEn) {
    const qWords = qEn.split(' ').filter((w) => w.length >= 3)
    const iWords = iEn.split(' ').filter((w) => w.length >= 3)
    for (const qw of qWords) {
      for (const iw of iWords) {
        if (qw === iw || iw.includes(qw) || qw.includes(iw)) {
          score = Math.max(score, 65)
        } else if (qw.length >= 4 && iw.length >= 4 && editDist(qw, iw) <= (iw.length >= 6 ? 2 : 1)) {
          score = Math.max(score, 55)
        }
      }
    }
  }

  return score > 0 ? { item, score, exact: false } : null
}

function CardImage({ src, alt }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const valid = Boolean(src) && (isUrl(src) || src.startsWith('/')) && failedSrc !== src
  return valid ? (
    <img
      src={src}
      alt={alt || ''}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  ) : (
    <div className="grid size-full place-items-center bg-stone-50 text-stone-300">
      <UtensilsCrossed className="size-10" />
    </div>
  )
}

export default function StockLevelsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { isManager } = useAuth()
  const { items, loaded, suppliers, submitEntry, refresh, version, bump } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [cat, setCat] = useState('groceries')
  const [lowOnly, setLowOnly] = useState(false)
  const [q, setQ] = useState('')

  // Fetch last 30 days usage to sort items by most used first
  const { data: stockStats } = useFetch(
    () => get('/reports/stock', { from: isoDay(addDays(new Date(), -29)), to: isoDay() }),
    [version],
  )

  const usageById = useMemo(() => {
    const map = new Map()
    for (const r of stockStats || []) {
      map.set(r.item._id, (r.used || 0) + (r.wasted || 0))
    }
    return map
  }, [stockStats])

  // Inline price editor state on a card
  const [priceEditId, setPriceEditId] = useState(null)
  const [priceDraft, setPriceDraft] = useState('')
  const [savingPriceId, setSavingPriceId] = useState(null)

  // Manual count correction sheet
  const [countTarget, setCountTarget] = useState(null)
  const [newCount, setNewCount] = useState(0)
  const [countRacks, setCountRacks] = useState('')
  const [countLoose, setCountLoose] = useState('')
  const [countNote, setCountNote] = useState('')

  // Quick Buy Stock sheet (manual qty/rack, default editable price)
  const [buyTarget, setBuyTarget] = useState(null)
  const [buySupplierId, setBuySupplierId] = useState('')
  const [buyQty, setBuyQty] = useState('')
  const [buyRacks, setBuyRacks] = useState('')
  const [buyLoose, setBuyLoose] = useState('')
  const [buyAmount, setBuyAmount] = useState('')
  const [buyUnitPrice, setBuyUnitPrice] = useState('')
  const [buyPriceMode, setBuyPriceMode] = useState('unit')
  const [buyErr, setBuyErr] = useState('')

  // Add / edit item sheet
  const [editItem, setEditItem] = useState(null) // null | 'new' | Item
  const [form, setForm] = useState(BLANK_ITEM)
  const [formErr, setFormErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const [fetchingPhoto, setFetchingPhoto] = useState(false)
  const [photoVariant, setPhotoVariant] = useState(0)

  const countsByCat = useMemo(() => {
    const m = { groceries: 0, vegetables: 0, meat: 0, dairy: 0, low: 0 }
    for (const it of items) {
      if (m[it.category] !== undefined) m[it.category]++
      if (it.low && it.category === cat) m.low++
    }
    return m
  }, [items, cat])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return items
      .filter((it) => {
        if (it.category !== cat) return false
        if (lowOnly && !it.low) return false
        if (!term) return true
        return (
          it.name?.en?.toLowerCase().includes(term) ||
          it.name?.ta?.toLowerCase().includes(term)
        )
      })
      .sort((a, b) => {
        const diff = (usageById.get(b._id) || 0) - (usageById.get(a._id) || 0)
        if (diff !== 0) return diff
        return (a.name?.en || '').localeCompare(b.name?.en || '', 'en', { sensitivity: 'base' })
      })
  }, [items, cat, lowOnly, q, usageById])

  const openNew = () => {
    setEditItem('new')
    setForm({ ...BLANK_ITEM, category: CATS.includes(cat) ? cat : 'vegetables' })
    setFormErr('')
    setConfirmDel(false)
    setPhotoVariant(0)
  }

  const similarItems = useMemo(() => {
    if (!editItem) return []
    const qEn = normName(form.nameEn)
    const qTa = normName(form.nameTa)
    if (qEn.length < 2 && qTa.length < 2) return []
    const skipId = editItem !== 'new' ? editItem._id : null
    return items
      .filter((it) => it._id !== skipId)
      .map((it) => matchStockItem(qEn, qTa, it))
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
  }, [editItem, form.nameEn, form.nameTa, items])

  const exactMatch = similarItems.find((m) => m.exact)?.item || null

  const openEdit = (it) => {
    setEditItem(it)
    setForm({
      nameEn: it.name?.en || '',
      nameTa: it.name?.ta || '',
      category: it.category,
      unit: it.unit,
      reorderLevel: it.reorderLevel ?? 0,
      lastPrice: it.lastPrice ?? 0,
      stock: it.stock ?? 0,
      packUnit: it.packUnit || '',
      packSize: it.packSize ?? 0,
      photo: it.photo || '',
      refreshPhoto: false,
    })
    setFormErr('')
    setConfirmDel(false)
    setPhotoVariant(0)
  }

  const refetchImage = async () => {
    const query = (form.nameEn || form.nameTa).trim()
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

  const saveItem = async (e) => {
    e.preventDefault()
    if (!form.nameEn.trim() && !form.nameTa.trim()) return setFormErr(t('stock.nameRequired'))
    if (editItem === 'new' && exactMatch) {
      return setFormErr(t('stock.duplicateExists', { name: nameOf(exactMatch.name) }))
    }
    const payload = {
      name: { en: form.nameEn.trim(), ta: form.nameTa.trim() },
      category: form.category,
      unit: form.unit,
      reorderLevel: Number(form.reorderLevel) || 0,
      lastPrice: Number(form.lastPrice) || 0,
      ...(isManager ? { packUnit: form.packUnit.trim(), packSize: Math.max(0, Math.round(Number(form.packSize) || 0)) } : {}),
      ...(form.photo ? { photo: form.photo } : {}),
      ...(form.refreshPhoto ? { refreshPhoto: true } : {}),
      ...(editItem === 'new' ? { stock: Number(form.stock) || 0 } : {}),
    }
    await runSave(async () => {
      if (editItem === 'new') await post('/items', payload)
      else await put(`/items/${editItem._id}`, payload)
      setEditItem(null)
      await refresh()
      bump()
      toast.success(t('stock.savedItem'))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const removeItem = async () => {
    if (!confirmDel) return setConfirmDel(true)
    try {
      await del(`/items/${editItem._id}`)
      setEditItem(null)
      await refresh()
      bump()
      toast.success(t('stock.removed'))
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    }
  }

  const startPriceEdit = (e, it) => {
    e.stopPropagation()
    setPriceEditId(it._id)
    setPriceDraft(String(it.lastPrice ?? 0))
  }

  const saveInlinePrice = async (e, it) => {
    e?.preventDefault?.()
    e?.stopPropagation?.()
    const nextPrice = Math.max(0, Number(priceDraft) || 0)
    setSavingPriceId(it._id)
    try {
      await put(`/items/${it._id}`, { lastPrice: nextPrice })
      setPriceEditId(null)
      await refresh()
      toast.success(t('stock.priceUpdated'))
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    } finally {
      setSavingPriceId(null)
    }
  }

  const openBuy = (e, it) => {
    e.stopPropagation()
    setBuyTarget(it)
    setBuySupplierId('')
    setBuyQty('')
    setBuyRacks('')
    setBuyLoose('')
    setBuyAmount('')
    setBuyUnitPrice(it.lastPrice ? String(it.lastPrice) : '')
    setBuyPriceMode('unit')
    setBuyErr('')
  }

  const saveBuy = async (e) => {
    e.preventDefault()
    if (!buyTarget) return
    const packSize = Number(buyTarget.packSize) || 0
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
        lines: [{ item: buyTarget._id, qty, unitPrice }],
      })
      setBuyTarget(null)
      await refresh()
      bump()
      toast.success(t('purchases.savedMsg', { total: fmtMoney(total) }))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const openCount = (e, it) => {
    e.stopPropagation()
    setCountTarget(it)
    setNewCount(it.stock)
    const sp = splitPacks(it.stock, it.packSize)
    setCountRacks(sp ? String(sp.packs) : '')
    setCountLoose(sp ? String(sp.loose) : '')
    setCountNote('')
  }

  const saveCount = async (e) => {
    e.preventDefault()
    if (!countTarget) return
    const packSize = Number(countTarget.packSize) || 0
    const finalCount = packSize > 0
      ? round((Number(countRacks) || 0) * packSize + (Number(countLoose) || 0))
      : Number(newCount) || 0
    await runSave(async () => {
      await post(`/items/${countTarget._id}/count`, { count: finalCount, note: countNote.trim() })
      setCountTarget(null)
      await refresh()
      bump()
      toast.success(t('stock.savedCount'))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const tabs = CATS.map((c) => ({ value: c, label: t(`categories.${c}`), count: countsByCat[c] }))

  return (
    <Page accent="core">
      <HeaderTabAction>
        <button type="button" onClick={openNew} className="btn-accent min-h-9 px-3.5 text-[14px]">
          <Plus className="size-4" />
          {t('stock.addItem')}
        </button>
      </HeaderTabAction>

      <Container className="space-y-5 pt-4 sm:pt-5">
        <div className="flex justify-end lg:hidden">
          <button type="button" onClick={openNew} className="btn-accent min-h-9 px-3.5 text-[14px]">
            <Plus className="size-4" />
            {t('stock.addItem')}
          </button>
        </div>
        {/* Category tabs + Low-only toggle + Search */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Tabs value={cat} onChange={setCat} options={tabs} />
            <button
              type="button"
              onClick={() => setLowOnly((v) => !v)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold transition-colors ${
                lowOnly
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-amber-300 bg-white text-amber-800 hover:border-amber-500'
              }`}
              aria-pressed={lowOnly}
            >
              <AlertTriangle className="size-4" />
              {t('stock.lowOnly')}
              <span
                className={`rounded-full px-1.5 text-[12px] font-bold ${
                  lowOnly ? 'bg-white/25 text-white' : 'border border-amber-200 text-amber-800'
                }`}
              >
                {countsByCat.low}
              </span>
            </button>
          </div>

          <div className="relative lg:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('common.searchItems')}
              className="input min-h-10 pl-10 pr-9 text-[15px]"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-stone-400 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>

        {/* Prominent-image square cards grid — clicking a card opens /stock/:id */}
        {!loaded ? (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="card overflow-hidden">
                <Skeleton className="aspect-[4/3] w-full rounded-none" />
                <div className="space-y-2 p-3">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-6 w-1/2" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <Empty icon={Package}>{t('common.noResults')}</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {filtered.map((it) => {
                const unitLabel = t(`units.${it.unit}`)
                const isEditingPrice = priceEditId === it._id
                const sp = splitPacks(it.stock, it.packSize)
                const packLabel = it.packUnit || 'rack'

                return (
                  <div
                    key={it._id}
                    onClick={() => navigate(`/stock/${it._id}`)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        navigate(`/stock/${it._id}`)
                      }
                    }}
                    className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-colors ${
                      it.low
                        ? 'border-amber-400 hover:border-amber-500'
                        : 'border-stone-200 hover:border-stone-400'
                    }`}
                  >
                    {/* Prominent Food Photo */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-stone-100 bg-stone-50">
                      <CardImage src={it.photo} alt={nameOf(it.name)} />
                      {it.low && (
                        <div className="absolute right-2 top-2">
                          <LowPill />
                        </div>
                      )}
                    </div>

                    {/* Card Body: Name + Big Quantity + Inline Price */}
                    <div className="flex flex-1 flex-col p-3">
                      <h3 className="truncate text-[15px] font-bold text-ink" title={nameOf(it.name)}>
                        {nameOf(it.name)}
                      </h3>

                      {sp ? (
                        <div className="mt-1 tabular">
                          <div className="flex flex-wrap items-baseline gap-1">
                            <span className={`text-[21px] font-extrabold leading-tight ${it.low ? 'text-amber-700' : 'text-ink'}`}>
                              {sp.packs} {packLabel}
                            </span>
                            {sp.loose > 0 && (
                              <span className="text-[14px] font-bold text-stone-600">
                                + {fmtNum(sp.loose)} {unitLabel}
                              </span>
                            )}
                          </div>
                          <p className="text-[12px] font-semibold text-stone-500">
                            {fmtNum(it.stock)} {unitLabel} · {t('purchases.perRack', { pack: packLabel, size: it.packSize, unit: unitLabel })}
                          </p>
                        </div>
                      ) : (
                        <div className="mt-1 flex items-baseline gap-1 tabular">
                          <span className={`text-[24px] font-extrabold leading-tight ${it.low ? 'text-amber-700' : 'text-ink'}`}>
                            {fmtNum(it.stock)}
                          </span>
                          <span className="text-[14px] font-semibold text-stone-500">{unitLabel}</span>
                        </div>
                      )}

                      {/* Inline price edit right inside the stock card */}
                      <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                        {isEditingPrice ? (
                          <form
                            onSubmit={(e) => saveInlinePrice(e, it)}
                            className="flex items-center gap-1 rounded-lg border border-brand-500 bg-white px-2 py-1"
                          >
                            <span className="text-[13px] font-bold text-stone-400">₹</span>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              autoFocus
                              value={priceDraft}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setPriceDraft(e.target.value)}
                              className="w-full min-w-0 bg-transparent text-[14px] font-bold text-ink outline-none tabular"
                              aria-label={t('stock.lastPrice')}
                            />
                            <button
                              type="submit"
                              disabled={savingPriceId === it._id}
                              className="grid size-6 shrink-0 place-items-center rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
                              aria-label={t('common.save')}
                            >
                              <Check className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPriceEditId(null)}
                              className="grid size-6 shrink-0 place-items-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-ink"
                              aria-label={t('common.cancel')}
                            >
                              <X className="size-3.5" />
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => startPriceEdit(e, it)}
                            title={t('stock.tapPrice')}
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-[13px] font-semibold text-stone-600 transition-colors hover:border-brand-400 hover:text-brand-700 tabular"
                          >
                            <span>
                              {fmtMoney(it.lastPrice)} / {unitLabel}
                            </span>
                            <Pencil className="size-3 opacity-60" />
                          </button>
                        )}
                      </div>

                      {/* Bottom compact actions */}
                      <div
                        className="mt-3 flex items-center gap-1.5 border-t border-stone-100 pt-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => openBuy(e, it)}
                          className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-saffron-400 bg-white px-2 text-[13px] font-semibold text-saffron-700 transition-colors hover:bg-saffron-500 hover:text-white"
                        >
                          <ShoppingBasket className="size-3.5" />
                          {t('stock.buy')}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => openCount(e, it)}
                          className="grid size-8 shrink-0 place-items-center rounded-lg border border-stone-200 bg-white text-stone-600 transition-colors hover:border-brand-400 hover:text-brand-700"
                          aria-label={t('stock.count')}
                          title={t('stock.count')}
                        >
                          <ClipboardCheck className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            openEdit(it)
                          }}
                          className="grid size-8 shrink-0 place-items-center rounded-lg border border-stone-200 bg-white text-stone-600 transition-colors hover:border-stone-400 hover:text-ink"
                          aria-label={t('common.edit')}
                          title={t('common.edit')}
                        >
                          <Pencil className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
          </div>
        )}
      </Container>

      {/* Quick Buy Stock Sheet */}
      <Sheet open={Boolean(buyTarget)} onClose={() => setBuyTarget(null)} title={t('stock.buyTitle')}>
        {buyTarget && (() => {
          const unitLabel = t(`units.${buyTarget.unit}`)
          const packSize = Number(buyTarget.packSize) || 0
          const packLabel = buyTarget.packUnit || 'rack'
          const qty = packSize > 0
            ? round((Number(buyRacks) || 0) * packSize + (Number(buyLoose) || 0))
            : round(Number(buyQty) || 0)
          const computedUnit = buyPriceMode === 'amount' && qty > 0 ? round((Number(buyAmount) || 0) / qty, 2) : Number(buyUnitPrice) || 0
          const computedAmount = buyPriceMode === 'unit' && qty > 0 ? round(qty * (Number(buyUnitPrice) || 0), 2) : Number(buyAmount) || 0

          return (
            <form onSubmit={saveBuy} className="space-y-4">
              <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3.5">
                <Pic src={buyTarget.photo} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[18px] font-bold text-ink">{nameOf(buyTarget.name)}</p>
                  <p className="text-[14px] text-stone-500 tabular">
                    {t('common.inStock')}: {fmtNum(buyTarget.stock)} {unitLabel}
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
                    placeholder={buyTarget.lastPrice ? `Last ₹${buyTarget.lastPrice}` : '₹ 0'}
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

      {/* Manual Count Correction Sheet */}
      <Sheet open={Boolean(countTarget)} onClose={() => setCountTarget(null)} title={t('stock.countTitle')}>
        {countTarget && (() => {
          const packSize = Number(countTarget.packSize) || 0
          const packLabel = countTarget.packUnit || 'rack'
          const unitLabel = t(`units.${countTarget.unit}`)
          const effectiveCount = packSize > 0
            ? round((Number(countRacks) || 0) * packSize + (Number(countLoose) || 0))
            : Number(newCount) || 0
          return (
            <form onSubmit={saveCount} className="space-y-4">
              <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3.5">
                <Pic src={countTarget.photo} size="md" />
                <div>
                  <p className="text-[18px] font-bold text-ink">{nameOf(countTarget.name)}</p>
                  <p className="text-[15px] text-stone-500 tabular">
                    {t('stock.systemSays')}: {fmtNum(countTarget.stock)} {unitLabel}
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
                    <span className={effectiveCount - countTarget.stock >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {effectiveCount - countTarget.stock >= 0 ? '+' : ''}
                      {fmtNum(round(effectiveCount - countTarget.stock))} {unitLabel}
                    </span>
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Stepper value={newCount} step={stepFor(countTarget.unit)} size="lg" unit={unitLabel} onChange={setNewCount} />
                  <p className="text-[15px] font-semibold text-stone-600 tabular">
                    {t('stock.difference')}:{' '}
                    <span className={newCount - countTarget.stock >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {newCount - countTarget.stock >= 0 ? '+' : ''}
                      {fmtNum(round(newCount - countTarget.stock))} {unitLabel}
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

      {/* Add / Edit Item Sheet */}
      <Sheet
        open={Boolean(editItem)}
        onClose={() => setEditItem(null)}
        title={editItem === 'new' ? t('stock.addItem') : t('stock.editItem')}
      >
        <form onSubmit={saveItem} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('common.nameEn')}>
              <input
                type="text"
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                className="input"
                placeholder="Onion"
              />
            </Field>
            <Field label={t('common.nameTa')}>
              <input
                type="text"
                value={form.nameTa}
                onChange={(e) => setForm({ ...form, nameTa: e.target.value })}
                className="input"
                placeholder="வெங்காயம்"
              />
            </Field>
          </div>

          {similarItems.length > 0 && (
            <div
              className={`space-y-2 rounded-xl border p-3 ${
                exactMatch ? 'border-rose-200 bg-rose-50/70' : 'border-amber-200 bg-amber-50/70'
              }`}
            >
              <div
                className={`flex items-center gap-2 text-[14px] font-bold ${
                  exactMatch ? 'text-rose-800' : 'text-amber-900'
                }`}
              >
                <AlertTriangle className="size-4 shrink-0" />
                <span>{exactMatch ? t('stock.exactMatchTitle') : t('stock.similarMatchTitle')}</span>
              </div>
              <div className="space-y-1.5">
                {similarItems.map(({ item: it, exact }) => {
                  const unitLbl = t(`units.${it.unit}`)
                  const subName = it.name?.en && it.name?.ta && it.name.en !== it.name.ta
                    ? `${it.name.en} · ${it.name.ta}`
                    : nameOf(it.name)
                  return (
                    <div
                      key={it._id}
                      className={`flex items-center gap-2.5 rounded-lg border bg-white p-2 ${
                        exact ? 'border-rose-200' : 'border-stone-200/80'
                      }`}
                    >
                      <Pic src={it.photo} size="sm" />
                      <div className="min-w-0 flex-1 leading-tight">
                        <p className="truncate text-[14px] font-semibold text-ink">{subName}</p>
                        <p className="truncate text-[12px] text-stone-500">
                          {t(`categories.${it.category}`)} · {fmtNum(it.stock)} {unitLbl}
                          {it.lastPrice > 0 ? ` · ${fmtMoney(it.lastPrice)}` : ''}
                          {it.packUnit && it.packSize > 0 ? ` · ${it.packSize}/${it.packUnit}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEdit(it)}
                        className="btn-ghost min-h-8 shrink-0 px-2.5 text-[13px]"
                      >
                        {t('stock.editExisting')}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label={t('common.category')}>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="input"
              >
                {CATS.map((c) => (
                  <option key={c} value={c}>
                    {t(`categories.${c}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('common.unit')}>
              <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="input">
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {t(`units.${u}`)}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t('common.reorderLevel')}>
              <input
                type="number"
                step="any"
                min="0"
                value={form.reorderLevel}
                onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })}
                className="input"
              />
            </Field>
            <Field label={t('stock.lastPrice')}>
              <input
                type="number"
                step="any"
                min="0"
                value={form.lastPrice}
                onChange={(e) => setForm({ ...form, lastPrice: e.target.value })}
                className="input"
              />
            </Field>
          </div>

          {editItem === 'new' && (
            <Field label={t('stock.openingStock')}>
              <input
                type="number"
                step="any"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="input"
              />
            </Field>
          )}

          {isManager && (
            <div className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3.5">
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('stock.packUnit')}>
                  <input
                    type="text"
                    value={form.packUnit}
                    onChange={(e) => setForm({ ...form, packUnit: e.target.value })}
                    className="input"
                    placeholder="rack"
                  />
                </Field>
                <Field label={t('stock.packSize')}>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={form.packSize}
                    onChange={(e) => setForm({ ...form, packSize: e.target.value })}
                    className="input tabular"
                    placeholder="30"
                  />
                </Field>
              </div>
              <p className="text-[13px] text-stone-500">{t('stock.packHint')}</p>
            </div>
          )}

          {editItem && editItem !== 'new' && (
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
          )}

          {formErr && <p className="text-[15px] font-semibold text-brand-600">⚠ {formErr}</p>}

          <SaveButton state={saveState}>{t('common.save')}</SaveButton>

          {editItem && editItem !== 'new' && (
            <button
              type="button"
              onClick={removeItem}
              className="btn-ghost w-full text-rose-700 hover:border-rose-400"
            >
              <Trash2 className="size-4" />
              {confirmDel ? t('stock.removeConfirm') : t('common.delete')}
            </button>
          )}
        </form>
      </Sheet>
    </Page>
  )
}
