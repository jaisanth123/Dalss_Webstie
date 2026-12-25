import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Calendar, Check, PackageX, Search, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { get } from '../lib/api'
import { addDays, fmtMoney, fmtNum, fmtShortDay, fmtTime, isoDay, round } from '../lib/format'
import { useName, useSaveState } from '../lib/hooks'
import { ItemPicker } from './ItemPicker'
import { ChipGroup, Pic, SaveButton } from './ui'

const REASONS = ['spoiled', 'spilled', 'returned']

export function WasteForm({ initialItem = null, onSaved }) {
  const { t, i18n } = useTranslation()
  const { items, submitEntry, undoEntry, refresh, bump } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [selected, setSelected] = useState(initialItem)
  const [searchQ, setSearchQ] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)

  // 'full' | 'batch' | 'custom'
  const [mode, setMode] = useState('custom')
  const [qtyInput, setQtyInput] = useState('')
  const [reason, setReason] = useState('spoiled')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')

  const [batches, setBatches] = useState([])
  const [loadedBatchItemId, setLoadedBatchItemId] = useState(null)
  const [selectedBatchId, setSelectedBatchId] = useState(null)
  const loadingBatches = Boolean(selected?._id) && loadedBatchItemId !== selected._id

  const selectItem = (it) => {
    setSelected(it)
    setSearchQ('')
    setErr('')
    setMode(it.stock > 0 ? 'batch' : 'custom')
    setQtyInput('')
    setSelectedBatchId(null)
    setNote('')
    setReason('spoiled')
  }

  // Load recent purchase batches whenever an item is selected
  useEffect(() => {
    const itemId = selected?._id
    if (!itemId) return
    let active = true
    const from = isoDay(addDays(new Date(), -60))
    const to = isoDay()
    get('/entries', {
      type: 'purchase',
      item: itemId,
      from,
      to,
      includeVoided: 'false',
      limit: 25,
    })
      .then((rows) => {
        if (!active) return
        const list = (rows || [])
          .filter((e) => !e.voided)
          .map((e) => {
            const line = (e.lines || []).find((l) => (l.item?._id || l.item) === itemId)
            return line ? { entry: e, line } : null
          })
          .filter(Boolean)
        setBatches(list)
      })
      .catch(() => {
        if (active) setBatches([])
      })
      .finally(() => {
        if (active) setLoadedBatchItemId(itemId)
      })
    return () => {
      active = false
    }
  }, [selected?._id])

  const searchResults = useMemo(() => {
    const q = searchQ.trim().toLowerCase()
    if (!q) return []
    return items
      .filter((it) => it.active !== false)
      .filter((it) => (it.name?.en || '').toLowerCase().includes(q) || (it.name?.ta || '').toLowerCase().includes(q))
      .slice(0, 8)
  }, [items, searchQ])

  const currentStock = Math.max(0, Number(selected?.stock) || 0)
  const unitLbl = selected ? t(`units.${selected.unit}`) : ''

  const effectiveQty = useMemo(() => {
    if (!selected) return 0
    if (mode === 'full') return round(currentStock)
    return round(Math.max(0, Number(qtyInput) || 0))
  }, [selected, mode, currentStock, qtyInput])

  const estLoss = useMemo(() => {
    if (!selected) return 0
    const batch = batches.find((b) => b.entry._id === selectedBatchId)
    const rate = batch?.line?.unitPrice || selected.lastPrice || 0
    return round(effectiveQty * rate, 2)
  }, [selected, batches, selectedBatchId, effectiveQty])

  const nextStock = round(Math.max(0, currentStock - effectiveQty))

  const pickBatch = (b) => {
    setSelectedBatchId(b.entry._id)
    const maxWastable = currentStock > 0 ? Math.min(b.line.qty, currentStock) : b.line.qty
    setQtyInput(String(round(maxWastable)))
    const dateStr = fmtShortDay(b.entry.date, i18n.language)
    const sup = b.entry.supplier?.name || t('purchases.noSupplier')
    setNote(t('wastage.fromBatchNote', { date: dateStr, supplier: sup }))
    setErr('')
  }

  const handleModeChange = (nextMode) => {
    setMode(nextMode)
    setErr('')
    if (nextMode === 'full') {
      setSelectedBatchId(null)
      setQtyInput(String(round(currentStock)))
    } else if (nextMode === 'custom') {
      setSelectedBatchId(null)
    }
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!selected) return
    if (!(effectiveQty > 0)) return setErr(t('purchases.badQty'))
    if (!reason) return setErr(t('wastage.pickReason'))

    const itemName = nameOf(selected.name)
    await runSave(async () => {
      const res = await submitEntry({
        type: 'wastage',
        reason,
        note: note.trim() || undefined,
        lines: [{ item: selected._id, qty: effectiveQty }],
      })
      await refresh()
      bump()
      toast.show({
        tone: res.queued ? 'offline' : 'success',
        message: t('wastage.savedMsg', { item: itemName }),
        detail: res.queued ? t('sync.savedOffline') : undefined,
        onUndo: () => undoEntry(res),
      })
      setSelected(null)
      setQtyInput('')
      setNote('')
      setSelectedBatchId(null)
      onSaved?.(res)
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const reasonOptions = REASONS.map((r) => ({ value: r, label: t(`wastage.reasons.${r}`) }))

  return (
    <>
      <form onSubmit={handleSave} className="space-y-4">
        {/* Step 1: Select item (or show selected item header) */}
        {!selected ? (
          <div className="space-y-3">
            <div className="relative flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="search"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchResults.length > 0) {
                      e.preventDefault()
                      selectItem(searchResults[0])
                    }
                  }}
                  placeholder={t('wastage.searchItem')}
                  className="input min-h-11 pl-9 text-[15px]"
                  autoComplete="off"
                />
                {searchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 divide-y divide-stone-100 overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-xl">
                    {searchResults.map((it) => {
                      const u = t(`units.${it.unit}`)
                      return (
                        <button
                          key={it._id}
                          type="button"
                          onClick={() => selectItem(it)}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-rose-50/70"
                        >
                          <Pic src={it.photo} size="sm" />
                          <div className="min-w-0 flex-1 leading-tight">
                            <p className="truncate text-[15px] font-bold text-ink">{nameOf(it.name)}</p>
                            <p className="truncate text-[12px] text-stone-500">{t(`categories.${it.category}`)}</p>
                          </div>
                          <span
                            className={`shrink-0 rounded-lg px-2 py-0.5 text-[12px] font-bold tabular ${
                              it.low ? 'bg-amber-100 text-amber-800' : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {fmtNum(it.stock)} {u}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="btn-accent min-h-11 shrink-0 px-3.5 text-[14px]"
              >
                {t('common.item')}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {items
                .filter((it) => it.active !== false && it.stock > 0)
                .slice(0, 6)
                .map((it) => (
                  <button
                    key={it._id}
                    type="button"
                    onClick={() => selectItem(it)}
                    className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white p-2 text-left transition-colors hover:border-rose-300 hover:bg-rose-50/40"
                  >
                    <Pic src={it.photo} size="xs" />
                    <div className="min-w-0 flex-1 leading-tight">
                      <p className="truncate text-[13px] font-bold text-ink">{nameOf(it.name)}</p>
                      <p className="text-[11px] text-stone-500 tabular">
                        {fmtNum(it.stock)} {t(`units.${it.unit}`)}
                      </p>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        ) : (
          <>
            {/* Selected Item Header */}
            <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50/50 p-3">
              <Pic src={selected.photo} size="sm" />
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-[16px] font-extrabold text-ink">{nameOf(selected.name)}</p>
                <p className="mt-0.5 text-[13px] text-stone-600 tabular">
                  {t('purchases.stockLabel')}: <span className="font-bold">{fmtNum(currentStock)} {unitLbl}</span>
                  {selected.lastPrice > 0 ? ` · ${fmtMoney(selected.lastPrice)}/${unitLbl}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="btn-ghost min-h-8 shrink-0 px-3 text-[13px]"
              >
                {t('wastage.changeItem')}
              </button>
            </div>

            {/* Waste Mode Selector */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'full', label: t('wastage.modeFull'), icon: PackageX },
                { id: 'batch', label: t('wastage.modeBatch'), icon: Calendar },
                { id: 'custom', label: t('wastage.modeCustom'), icon: SlidersHorizontal },
              ].map((m) => {
                const active = mode === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleModeChange(m.id)}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center text-[13px] font-bold transition-colors ${
                      active
                        ? 'border-rose-500 bg-rose-600 text-white shadow-xs'
                        : 'border-stone-200 bg-white text-stone-600 hover:border-rose-300 hover:text-ink'
                    }`}
                  >
                    <m.icon className="size-4" />
                    <span className="leading-tight">{m.label}</span>
                  </button>
                )
              })}
            </div>

            {/* Mode Content */}
            {mode === 'full' && (
              <div className="rounded-xl border border-rose-200 bg-white p-3.5 text-[14px]">
                {currentStock > 0 ? (
                  <p className="font-semibold text-rose-800">
                    {t('wastage.fullStockDesc', { qty: `${fmtNum(currentStock)} ${unitLbl}` })}
                  </p>
                ) : (
                  <p className="font-medium text-stone-500">{t('wastage.noStock')}</p>
                )}
              </div>
            )}

            {mode === 'batch' && (
              <div className="space-y-2.5">
                <p className="text-[13px] font-semibold text-stone-600">{t('wastage.pickBatch')}</p>
                {loadingBatches ? (
                  <p className="rounded-xl border border-stone-200 bg-white p-4 text-center text-[14px] text-stone-500">
                    {t('wastage.loadingBatches')}
                  </p>
                ) : batches.length === 0 ? (
                  <p className="rounded-xl border border-stone-200 bg-white p-4 text-center text-[14px] text-stone-500">
                    {t('wastage.noBatches')}
                  </p>
                ) : (
                  <div className="max-h-44 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 bg-white">
                    {batches.map((b) => {
                      const active = selectedBatchId === b.entry._id
                      return (
                        <button
                          key={b.entry._id}
                          type="button"
                          onClick={() => pickBatch(b)}
                          className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                            active ? 'bg-rose-50' : 'hover:bg-stone-50'
                          }`}
                        >
                          <span
                            className={`grid size-5 shrink-0 place-items-center rounded-full border ${
                              active ? 'border-rose-600 bg-rose-600 text-white' : 'border-stone-300'
                            }`}
                          >
                            {active && <Check className="size-3" />}
                          </span>
                          <div className="min-w-0 flex-1 leading-tight">
                            <p className="text-[14px] font-bold text-ink">
                              {fmtShortDay(b.entry.date, i18n.language)} · {fmtTime(b.entry.date, i18n.language)}
                            </p>
                            <p className="truncate text-[12px] text-stone-500">
                              {b.entry.supplier?.name || t('purchases.noSupplier')}
                            </p>
                          </div>
                          <div className="shrink-0 text-right tabular">
                            <p className="text-[14px] font-extrabold text-ink">
                              {fmtNum(b.line.qty)} {unitLbl}
                            </p>
                            <p className="text-[12px] text-stone-500">{fmtMoney(b.line.amount)}</p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                {selectedBatchId && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2">
                    <span className="text-[13px] font-semibold text-stone-600">{t('common.qty')}</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={qtyInput}
                        onChange={(e) => {
                          setQtyInput(e.target.value)
                          setErr('')
                        }}
                        className="h-9 w-24 rounded-lg border border-stone-300 bg-white px-2.5 text-right text-[15px] font-bold tabular outline-none focus:border-rose-500"
                      />
                      <span className="text-[13px] font-semibold text-stone-500">{unitLbl}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {mode === 'custom' && (
              <div className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] font-semibold text-stone-700">{t('wastage.howMuch')}</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={qtyInput}
                      onChange={(e) => {
                        setQtyInput(e.target.value)
                        setErr('')
                      }}
                      placeholder="0"
                      className="h-9 w-24 rounded-lg border border-stone-300 bg-white px-2.5 text-right text-[15px] font-bold tabular outline-none focus:border-rose-500"
                    />
                    <span className="text-[13px] font-semibold text-stone-500">{unitLbl}</span>
                  </div>
                </div>
                {currentStock > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {[0.25, 0.5, 0.75, 1].map((pct) => {
                      const val = round(currentStock * pct)
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => {
                            setQtyInput(String(val))
                            setErr('')
                          }}
                          className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[12px] font-bold text-stone-700 hover:border-rose-400 hover:text-rose-700 tabular"
                        >
                          {Math.round(pct * 100)}% ({fmtNum(val)})
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Reason & Note */}
            <div>
              <p className="label">{t('wastage.why')}</p>
              <ChipGroup
                value={reason}
                onChange={(r) => {
                  setReason(r)
                  setErr('')
                }}
                options={reasonOptions}
              />
            </div>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('wastage.notePlaceholder')}
              className="input min-h-10 text-[14px]"
            />

            {/* Impact Summary */}
            {effectiveQty > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-[14px] tabular">
                <span className="font-semibold text-stone-700">
                  {t('wastage.stockAfter')}:{' '}
                  <strong className="text-ink">
                    {fmtNum(nextStock)} {unitLbl}
                  </strong>
                </span>
                <span className="font-extrabold text-rose-700">
                  {t('wastage.estLoss')}: {fmtMoney(estLoss)}
                </span>
              </div>
            )}

            {err && <p className="text-[15px] font-semibold text-brand-600">⚠ {err}</p>}

            <SaveButton state={saveState}>
              <Trash2 className="size-4" />
              {t('wastage.save')}
            </SaveButton>
          </>
        )}
      </form>

      <ItemPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        items={items}
        onPick={selectItem}
        title={t('wastage.markWaste')}
      />
    </>
  )
}
