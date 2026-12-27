import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Search, ShoppingBasket, Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { post } from '../lib/api'
import { fmtMoney, fmtNum, round } from '../lib/format'
import { useName, useSaveState } from '../lib/hooks'
import { ItemPicker } from './ItemPicker'
import { PhotoCapture } from './PhotoCapture'
import { Field, Pic, SaveButton, Sheet } from './ui'

const CATS = ['groceries', 'vegetables', 'meat', 'dairy']
const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pack']

function lineQty(l) {
  const packSize = Number(l.item.packSize) || 0
  if (packSize > 0) {
    return round((Number(l.racks) || 0) * packSize + (Number(l.loose) || 0))
  }
  return round(Number(l.qty) || 0)
}

function lineAmount(l) {
  if (l.priceMode === 'amount') return round(Number(l.amount) || 0, 2)
  return round(lineQty(l) * (Number(l.unitPrice) || 0), 2)
}

function lineUnitPrice(l) {
  const q = lineQty(l)
  if (l.priceMode === 'amount') {
    return q > 0 ? round((Number(l.amount) || 0) / q, 2) : 0
  }
  return round(Number(l.unitPrice) || 0, 2)
}

export function PurchaseBillForm({ onSaved, compact = false }) {
  const { t } = useTranslation()
  const { items, suppliers, submitEntry, undoEntry, refresh, bump } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [supplierId, setSupplierId] = useState('')
  const [note, setNote] = useState('')
  const [searchQ, setSearchQ] = useState('')
  const [lines, setLines] = useState([])
  const [paidInput, setPaidInput] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [newItemOpen, setNewItemOpen] = useState(false)
  const [newItemForm, setNewItemForm] = useState({
    nameEn: '',
    nameTa: '',
    category: 'groceries',
    unit: 'kg',
    lastPrice: '',
    photo: '',
  })
  const [newItemErr, setNewItemErr] = useState('')
  const [newItemSaveState, runNewItemSave] = useSaveState()
  const [err, setErr] = useState('')

  const inBillIds = useMemo(() => new Set(lines.map((l) => l.item._id)), [lines])

  const searchResults = useMemo(() => {
    const q = searchQ.trim().toLowerCase()
    if (!q) return []
    return items
      .filter((it) => (it.name?.en || '').toLowerCase().includes(q) || (it.name?.ta || '').toLowerCase().includes(q))
      .slice(0, 8)
  }, [items, searchQ])

  const subtotal = useMemo(() => round(lines.reduce((s, l) => s + lineAmount(l), 0), 2), [lines])

  const hasCustomPaid = paidInput.trim() !== ''
  const netTotal = useMemo(() => {
    if (!hasCustomPaid) return subtotal
    return round(Math.max(0, Number(paidInput) || 0), 2)
  }, [hasCustomPaid, paidInput, subtotal])

  const addItem = (item) => {
    setErr('')
    setSearchQ('')
    if (inBillIds.has(item._id)) {
      toast.show({ tone: 'info', message: t('purchases.alreadyAdded') })
      return
    }
    setLines((prev) => [
      ...prev,
      {
        item,
        qty: '',
        racks: '',
        loose: '',
        unitPrice: item.lastPrice ? String(item.lastPrice) : '',
        amount: '',
        priceMode: 'unit',
      },
    ])
  }

  const updateLine = (idx, patch) => {
    setErr('')
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)))
  }

  const removeLine = (idx) => setLines((prev) => prev.filter((_, i) => i !== idx))

  const openQuickNewItem = (prefill = '') => {
    const text = String(prefill || '').trim()
    const isTamil = /[\u0B80-\u0BFF]/.test(text)
    setNewItemForm({
      nameEn: isTamil ? '' : text,
      nameTa: isTamil ? text : '',
      category: 'groceries',
      unit: 'kg',
      lastPrice: '',
      photo: '',
    })
    setNewItemErr('')
    setNewItemOpen(true)
  }

  const saveQuickNewItem = async (e) => {
    e.preventDefault()
    if (!newItemForm.nameEn.trim() && !newItemForm.nameTa.trim()) {
      return setNewItemErr(t('stock.nameRequired'))
    }
    await runNewItemSave(async () => {
      const created = await post('/items', {
        name: { en: newItemForm.nameEn.trim(), ta: newItemForm.nameTa.trim() },
        category: newItemForm.category,
        unit: newItemForm.unit,
        lastPrice: Number(newItemForm.lastPrice) || 0,
        stock: 0,
        ...(newItemForm.photo ? { photo: newItemForm.photo } : {}),
      })
      setNewItemOpen(false)
      await refresh()
      bump()
      if (created?._id) addItem(created)
      toast.success(t('stock.savedItem'))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter' && searchResults.length > 0) {
      e.preventDefault()
      addItem(searchResults[0])
    }
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!lines.length) {
      setErr(t('purchases.noLines'))
      toast.error(t('purchases.noLines'))
      return
    }
    const prepared = []
    for (const l of lines) {
      const qty = lineQty(l)
      const amount = lineAmount(l)
      let unitPrice = lineUnitPrice(l)
      if (!(qty > 0)) {
        setErr(t('purchases.badQty'))
        toast.error(t('purchases.badQty'))
        return
      }
      if (amount < 0 || unitPrice < 0) {
        setErr(t('purchases.badPrice'))
        toast.error(t('purchases.badPrice'))
        return
      }
      // If a single-item bill has no per-unit price entered but Final bill paid was entered, derive unitPrice
      if (lines.length === 1 && l.unitPrice === '' && l.amount === '' && hasCustomPaid && netTotal > 0) {
        unitPrice = round(netTotal / qty, 2)
      }
      prepared.push({ item: l.item._id, qty, unitPrice })
    }

    const totalBeforeReset = netTotal
    await runSave(async () => {
      const res = await submitEntry({
        type: 'purchase',
        supplier: supplierId || undefined,
        ...(hasCustomPaid ? { paidTotal: netTotal } : {}),
        note: note.trim() || undefined,
        lines: prepared,
      })
      setLines([])
      setPaidInput('')
      setNote('')
      await refresh()
      bump()
      toast.show({
        tone: res.queued ? 'offline' : 'success',
        message: t('purchases.savedMsg', { total: fmtMoney(totalBeforeReset) }),
        detail: res.queued ? t('sync.savedOffline') : undefined,
        onUndo: () => undoEntry(res),
      })
      onSaved?.(res)
    }).catch((ex) => {
      toast.error(ex?.message || t('errors.generic'))
    })
  }

  return (
    <>
    <form onSubmit={handleSave} className="space-y-4">
      {/* Supplier & Bill Note */}
      <div className="grid grid-cols-2 gap-2">
        <select
          value={supplierId}
          onChange={(e) => setSupplierId(e.target.value)}
          className="input min-h-11 text-[15px]"
          aria-label={t('purchases.pickSupplier')}
        >
          <option value="">{t('purchases.noSupplier')}</option>
          {suppliers.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="input min-h-11 text-[15px]"
          placeholder={t('purchases.billNotePlaceholder')}
        />
      </div>

      {/* Live Product Search (shows stock of each product) + Browse button */}
      <div className="relative flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={t('purchases.searchAdd')}
            className="input min-h-11 pl-9 text-[15px]"
            autoComplete="off"
          />
          {searchQ.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 divide-y divide-stone-100 overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-xl">
              {searchResults.map((it) => {
                const unitLbl = t(`units.${it.unit}`)
                const added = inBillIds.has(it._id)
                return (
                  <button
                    key={it._id}
                    type="button"
                    onClick={() => addItem(it)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-saffron-50/70"
                  >
                    <Pic src={it.photo} size="sm" />
                    <div className="min-w-0 flex-1 leading-tight">
                      <p className="truncate text-[15px] font-bold text-ink">{nameOf(it.name)}</p>
                      <p className="truncate text-[12px] text-stone-500 tabular">
                        {it.lastPrice > 0 ? `${fmtMoney(it.lastPrice)}/${unitLbl}` : t(`categories.${it.category}`)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2 py-0.5 text-[12px] font-bold tabular ${
                        it.low ? 'bg-amber-100 text-amber-800' : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {t('purchases.stockLabel')}: {fmtNum(it.stock)} {unitLbl}
                    </span>
                    {added && (
                      <span className="shrink-0 text-[12px] font-bold text-saffron-700">{t('purchases.inBill')}</span>
                    )}
                  </button>
                )
              })}
              <button
                type="button"
                onClick={() => {
                  const q = searchQ.trim()
                  setSearchQ('')
                  openQuickNewItem(q)
                }}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[14px] font-bold text-saffron-700 hover:bg-saffron-50/70"
              >
                <Plus className="size-4 shrink-0" />
                <span>
                  {t('stock.addItem')} “{searchQ.trim()}”
                </span>
              </button>
            </div>
          )}
        </div>

        <button type="button" onClick={() => setPickerOpen(true)} className="btn-accent min-h-11 shrink-0 px-3.5 text-[14px] whitespace-nowrap">
          <Plus className="size-4 shrink-0" />
          <span>{t('purchases.addItem')}</span>
        </button>
      </div>

      {/* Bill Lines — compact 1-row-per-item billing table */}
      <div className={`overflow-hidden rounded-2xl border border-stone-200 bg-white ${compact ? 'max-h-[42vh] overflow-y-auto' : ''}`}>
        {lines.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-stone-400">
            <ShoppingBasket className="size-9" />
            <p className="text-[15px] font-medium text-stone-500">{t('purchases.billEmpty')}</p>
          </div>
        ) : (
          <div>
            <div className="hidden items-center gap-2 border-b border-stone-100 bg-stone-50/80 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-stone-500 sm:flex">
              <span className="flex-1">{t('common.item')}</span>
              <span className="w-28 text-right">{t('common.qty')}</span>
              <span className="w-32 text-right">{t('common.price')}</span>
              <span className="w-20 text-right">{t('common.total')}</span>
              <span className="w-7" />
            </div>
            <div className="divide-y divide-stone-100">
              {lines.map((l, idx) => {
                const packSize = Number(l.item.packSize) || 0
                const unitLbl = t(`units.${l.item.unit}`)
                const q = lineQty(l)
                const amt = lineAmount(l)
                const nextStock = round((l.item.stock || 0) + q)
                const smallInput =
                  'h-8 rounded-lg border border-stone-300 bg-white px-2 text-right text-[14px] text-ink outline-none transition focus:border-saffron-500 focus:ring-2 focus:ring-saffron-500/15 tabular'
                return (
                  <div
                    key={l.item._id}
                    className="flex items-center gap-2.5 px-2.5 py-2.5 sm:px-3 sm:py-2"
                  >
                    <Pic
                      src={l.item.photo}
                      size="md"
                      className="size-16 shrink-0 rounded-xl sm:size-11"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5 sm:flex sm:items-center sm:gap-2 sm:space-y-0">
                      <div className="flex items-start justify-between gap-2 sm:min-w-[140px] sm:flex-1 sm:items-center">
                        <div className="min-w-0 flex-1 leading-tight">
                          <p className="truncate text-[14px] font-bold text-ink">{nameOf(l.item.name)}</p>
                          <p className="truncate text-[12px] text-stone-500 tabular">
                            <span className={l.item.low ? 'font-semibold text-amber-700' : ''}>
                              {fmtNum(l.item.stock)} {unitLbl}
                            </span>
                            {q > 0 && (
                              <span className="font-bold text-emerald-700">
                                {' '}→ {fmtNum(nextStock)} {unitLbl}
                              </span>
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          className="grid size-7 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600 sm:hidden"
                          aria-label={t('common.remove')}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:flex-nowrap sm:justify-end sm:gap-2">
                        <div className="flex shrink-0 items-center gap-1 sm:w-28 sm:justify-end">
                          {packSize > 0 ? (
                            <>
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                step="1"
                                value={l.racks}
                                onChange={(e) => updateLine(idx, { racks: e.target.value })}
                                className={`${smallInput} w-12`}
                                placeholder={l.item.packUnit || 'rk'}
                                title={t('purchases.racks')}
                              />
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                step="1"
                                value={l.loose}
                                onChange={(e) => updateLine(idx, { loose: e.target.value })}
                                className={`${smallInput} w-12`}
                                placeholder={`+${unitLbl}`}
                                title={t('purchases.looseCount')}
                              />
                            </>
                          ) : (
                            <>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={l.qty}
                                onChange={(e) => updateLine(idx, { qty: e.target.value })}
                                className={`${smallInput} w-16 sm:w-20`}
                                placeholder="0"
                                aria-label={`${nameOf(l.item.name)} ${t('common.qty')}`}
                              />
                              <span className="text-[12px] font-semibold text-stone-500 sm:w-7">{unitLbl}</span>
                            </>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1 sm:w-32 sm:justify-end">
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            value={l.priceMode === 'amount' ? l.amount : l.unitPrice}
                            onChange={(e) =>
                              updateLine(idx, l.priceMode === 'amount' ? { amount: e.target.value } : { unitPrice: e.target.value })
                            }
                            className={`${smallInput} w-16 sm:w-20`}
                            placeholder="0"
                            aria-label={l.priceMode === 'amount' ? t('purchases.totalAmount') : t('purchases.pricePer', { unit: unitLbl })}
                          />
                          <button
                            type="button"
                            onClick={() => updateLine(idx, { priceMode: l.priceMode === 'amount' ? 'unit' : 'amount' })}
                            title={l.priceMode === 'amount' ? t('purchases.totalAmount') : t('purchases.pricePer', { unit: unitLbl })}
                            className="h-8 w-9 shrink-0 rounded-lg border border-stone-200 bg-stone-50 text-[11px] font-bold text-saffron-700 hover:border-saffron-400 sm:w-10"
                          >
                            {l.priceMode === 'amount' ? 'Tot' : `/${unitLbl}`}
                          </button>
                        </div>

                        <div className="shrink-0 text-right text-[14px] font-extrabold text-saffron-700 tabular sm:w-20">
                          {fmtMoney(amt)}
                        </div>

                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          className="hidden size-7 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600 sm:grid"
                          aria-label={t('common.remove')}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Final bill (compact single editable row) */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-saffron-200 bg-saffron-50/60 px-3.5 py-2">
        <span className="text-[15px] font-extrabold text-ink">{t('purchases.netTotal')}</span>
        <div className="flex items-center gap-1.5">
          <span className="text-[15px] font-bold text-stone-500">₹</span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={paidInput}
            onChange={(e) => setPaidInput(e.target.value)}
            className="h-9 w-28 rounded-xl border border-saffron-300 bg-white px-2.5 text-right text-[16px] font-extrabold text-saffron-700 outline-none focus:border-saffron-500 focus:ring-2 focus:ring-saffron-500/15 tabular"
            placeholder={subtotal ? String(subtotal) : '0'}
            aria-label={t('purchases.netTotal')}
          />
        </div>
      </div>

      {err && <p className="text-[15px] font-semibold text-brand-600">⚠ {err}</p>}

      <SaveButton state={saveState}>{t('purchases.saveBill')}</SaveButton>
    </form>

      <ItemPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        items={items}
        onPick={addItem}
        excludeIds={[...inBillIds]}
        title={t('purchases.addItem')}
        onAddNew={openQuickNewItem}
      />

      <Sheet open={newItemOpen} onClose={() => setNewItemOpen(false)} title={t('stock.addItem')}>
        <form onSubmit={saveQuickNewItem} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('common.nameEn')}>
              <input
                type="text"
                value={newItemForm.nameEn}
                onChange={(e) => setNewItemForm({ ...newItemForm, nameEn: e.target.value })}
                className="input"
                placeholder="Onion"
              />
            </Field>
            <Field label={t('common.nameTa')}>
              <input
                type="text"
                value={newItemForm.nameTa}
                onChange={(e) => setNewItemForm({ ...newItemForm, nameTa: e.target.value })}
                className="input"
                placeholder="வெங்காயம்"
              />
            </Field>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Field label={t('common.category')}>
              <select
                value={newItemForm.category}
                onChange={(e) => setNewItemForm({ ...newItemForm, category: e.target.value })}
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
              <select
                value={newItemForm.unit}
                onChange={(e) => setNewItemForm({ ...newItemForm, unit: e.target.value })}
                className="input"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {t(`units.${u}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('common.price')}>
              <input
                type="number"
                min="0"
                step="any"
                value={newItemForm.lastPrice}
                onChange={(e) => setNewItemForm({ ...newItemForm, lastPrice: e.target.value })}
                className="input tabular"
                placeholder="0"
              />
            </Field>
          </div>

          <PhotoCapture
            value={newItemForm.photo}
            onChange={(photo) => setNewItemForm({ ...newItemForm, photo })}
          />

          {newItemErr && <p className="text-[15px] font-semibold text-brand-600">⚠ {newItemErr}</p>}

          <SaveButton state={newItemSaveState}>{t('stock.createAndAdd')}</SaveButton>
        </form>
      </Sheet>
    </>
  )
}
