import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, ShoppingBasket, Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { get } from '../lib/api'
import { fmtMoney, fmtNum, fmtTime, round, splitPacks } from '../lib/format'
import { useFetch, useName, useSaveState } from '../lib/hooks'
import { ItemPicker } from '../components/ItemPicker'
import {
  ChipGroup,
  Container,
  Empty,
  Page,
  PageHeader,
  Pic,
  SaveButton,
  SectionTitle,
  SkeletonList,
} from '../components/ui'

function lineQty(l) {
  const packSize = Number(l.item.packSize) || 0
  if (packSize > 0) {
    return round((Number(l.racks) || 0) * packSize + (Number(l.loose) || 0))
  }
  return round(Number(l.qty) || 0)
}

function lineAmount(l) {
  if (l.priceMode === 'amount') return round(Number(l.amount) || 0, 2)
  const q = lineQty(l)
  return round(q * (Number(l.unitPrice) || 0), 2)
}

function lineUnitPrice(l) {
  const q = lineQty(l)
  if (l.priceMode === 'amount') {
    if (q <= 0) return 0
    return round((Number(l.amount) || 0) / q, 2)
  }
  return round(Number(l.unitPrice) || 0, 2)
}

export default function PurchasesPage() {
  const { t, i18n } = useTranslation()
  const { items, suppliers, submitEntry, undoEntry, version } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [supplierId, setSupplierId] = useState('')
  // No default qty or price — user enters manual count/rack and price or total amount
  const [lines, setLines] = useState([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [err, setErr] = useState('')

  const { data: todayList, loading } = useFetch(() => get('/entries', { type: 'purchase', limit: 50 }), [version])

  const activeToday = useMemo(() => (todayList || []).filter((e) => !e.voided), [todayList])
  const todayTotal = useMemo(() => activeToday.reduce((s, e) => s + (e.total || 0), 0), [activeToday])
  const billTotal = useMemo(() => round(lines.reduce((s, l) => s + lineAmount(l), 0), 2), [lines])

  const addItem = (item) => {
    setErr('')
    const idx = lines.findIndex((l) => l.item._id === item._id)
    if (idx >= 0) {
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

  const handleSave = async (e) => {
    e.preventDefault()
    if (!lines.length) return setErr(t('purchases.noLines'))
    const prepared = []
    for (const l of lines) {
      const qty = lineQty(l)
      const amount = lineAmount(l)
      const unitPrice = lineUnitPrice(l)
      if (!(qty > 0)) return setErr(t('purchases.badQty'))
      if (l.unitPrice === '' && l.amount === '') return setErr(t('purchases.badPrice'))
      if (amount < 0 || unitPrice < 0) return setErr(t('purchases.badPrice'))
      prepared.push({ item: l.item._id, qty, unitPrice })
    }

    const totalBeforeReset = billTotal
    await runSave(async () => {
      const res = await submitEntry({
        type: 'purchase',
        supplier: supplierId || undefined,
        lines: prepared,
      })
      setLines([])
      toast.show({
        tone: res.queued ? 'offline' : 'success',
        message: t('purchases.savedMsg', { total: fmtMoney(totalBeforeReset) }),
        detail: res.queued ? t('sync.savedOffline') : undefined,
        onUndo: () => undoEntry(res),
      })
    }).catch((ex) => {
      toast.error(ex?.message || t('errors.generic'))
    })
  }

  const supplierOptions = [
    { value: '', label: t('purchases.noSupplier') },
    ...suppliers.map((s) => ({ value: s._id, label: s.name })),
  ]

  return (
    <Page accent="purchase">
      <PageHeader
        title={t('purchases.title')}
        actions={
          <div className="rounded-xl border border-saffron-300 bg-white px-3.5 py-1 text-right">
            <span className="mr-2 text-[12px] font-semibold uppercase text-stone-500">{t('purchases.todayTotal')}</span>
            <span className="text-[17px] font-extrabold text-saffron-700 tabular">{fmtMoney(todayTotal)}</span>
          </div>
        }
      />

      <Container className="space-y-6">
        <form onSubmit={handleSave} className="space-y-5">
          {/* Supplier pick */}
          <div className="card p-4 sm:p-5">
            <p className="label">{t('purchases.pickSupplier')}</p>
            <ChipGroup value={supplierId} onChange={setSupplierId} options={supplierOptions} />
          </div>

          {/* Bill items */}
          <div className="card p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[19px] font-bold text-ink">
                {t('purchases.newBill')} {lines.length > 0 && `(${lines.length})`}
              </h2>
              <button type="button" onClick={() => setPickerOpen(true)} className="btn-accent min-h-10 px-4 text-[15px]">
                <Plus className="size-4" />
                {t('purchases.addItem')}
              </button>
            </div>

            {lines.length === 0 ? (
              <Empty
                icon={ShoppingBasket}
                action={
                  <button type="button" onClick={() => setPickerOpen(true)} className="btn-soft">
                    <Plus className="size-5" />
                    {t('purchases.addItem')}
                  </button>
                }
              >
                {t('purchases.billEmpty')}
              </Empty>
            ) : (
              <div className="space-y-3">
                {lines.map((l, idx) => {
                  const unitLabel = t(`units.${l.item.unit}`)
                  const packSize = Number(l.item.packSize) || 0
                  const packLabel = l.item.packUnit || 'rack'
                  const qty = lineQty(l)
                  const amount = lineAmount(l)
                  const unitPrice = lineUnitPrice(l)
                  const stockPack = splitPacks(l.item.stock, packSize)

                  return (
                    <div key={l.item._id} className="rounded-2xl border border-stone-200 bg-white p-3.5 sm:p-4">
                      <div className="flex items-center gap-3">
                        <Pic src={l.item.photo} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[17px] font-bold text-ink">{nameOf(l.item.name)}</p>
                          <p className="text-[13px] text-stone-500 tabular">
                            {t('common.inStock')}:{' '}
                            {stockPack
                              ? `${stockPack.packs} ${packLabel}${stockPack.loose ? ` + ${fmtNum(stockPack.loose)} ${unitLabel}` : ''} (${fmtNum(l.item.stock)} ${unitLabel})`
                              : `${fmtNum(l.item.stock)} ${unitLabel}`}
                            {packSize > 0 && ` · ${t('purchases.perRack', { pack: packLabel, size: packSize, unit: unitLabel })}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          className="grid size-10 shrink-0 place-items-center rounded-xl text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={t('common.remove')}
                        >
                          <Trash2 className="size-5" />
                        </button>
                      </div>

                      {/* Manual count / rack + manual price or total amount */}
                      <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-stone-100 pt-3 sm:grid-cols-4">
                        {packSize > 0 ? (
                          <>
                            <label className="block">
                              <span className="mb-1 block text-[12px] font-semibold text-stone-500">
                                {t('purchases.racks')} ({packLabel})
                              </span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                step="1"
                                value={l.racks}
                                placeholder="0"
                                onChange={(e) => updateLine(idx, { racks: e.target.value })}
                                className="input min-h-11 px-3 text-[16px] tabular"
                              />
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-[12px] font-semibold text-stone-500">
                                {t('purchases.looseCount')} ({unitLabel})
                              </span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                step="1"
                                value={l.loose}
                                placeholder="0"
                                onChange={(e) => updateLine(idx, { loose: e.target.value })}
                                className="input min-h-11 px-3 text-[16px] tabular"
                              />
                            </label>
                          </>
                        ) : (
                          <label className="col-span-2 block sm:col-span-2">
                            <span className="mb-1 block text-[12px] font-semibold text-stone-500">
                              {t('common.qty')} ({unitLabel})
                            </span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              value={l.qty}
                              placeholder={`0 ${unitLabel}`}
                              onChange={(e) => updateLine(idx, { qty: e.target.value })}
                              className="input min-h-11 px-3 text-[16px] tabular"
                            />
                          </label>
                        )}

                        <label className="block">
                          <span className="mb-1 block text-[12px] font-semibold text-stone-500">
                            {t('purchases.totalAmount')} (₹)
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            value={l.priceMode === 'amount' ? l.amount : amount > 0 ? amount : ''}
                            placeholder="₹ 0"
                            onChange={(e) =>
                              updateLine(idx, {
                                priceMode: 'amount',
                                amount: e.target.value,
                                unitPrice: '',
                              })
                            }
                            className="input min-h-11 px-3 text-[16px] font-bold text-saffron-700 tabular"
                          />
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-[12px] font-semibold text-stone-500">
                            {t('purchases.pricePer', { unit: unitLabel })} (₹)
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            value={l.priceMode === 'unit' ? l.unitPrice : unitPrice > 0 ? unitPrice : ''}
                            placeholder={l.item.lastPrice ? `Last ₹${l.item.lastPrice}` : '₹ 0'}
                            onChange={(e) =>
                              updateLine(idx, {
                                priceMode: 'unit',
                                unitPrice: e.target.value,
                                amount: '',
                              })
                            }
                            className="input min-h-11 px-3 text-[16px] tabular"
                          />
                        </label>
                      </div>

                      {packSize > 0 && qty > 0 && (
                        <p className="mt-2 text-[13px] font-semibold text-stone-600 tabular">
                          {t('common.total')}: <strong className="text-ink">{fmtNum(qty)} {unitLabel}</strong>
                          {unitPrice > 0 && ` · ${fmtMoney(unitPrice)} / ${unitLabel}`}
                        </p>
                      )}
                    </div>
                  )
                })}

                <button type="button" onClick={() => setPickerOpen(true)} className="btn-ghost w-full border-dashed">
                  <Plus className="size-5" />
                  {t('purchases.addItem')}
                </button>
              </div>
            )}

            {err && <p className="mt-3 text-[15px] font-semibold text-brand-600">⚠ {err}</p>}

            {lines.length > 0 && (
              <div className="mt-5 space-y-3 border-t border-stone-200 pt-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-[18px] font-bold text-stone-600">{t('purchases.billTotal')}</span>
                  <span className="text-[26px] font-extrabold text-ink tabular">{fmtMoney(billTotal)}</span>
                </div>
                <SaveButton state={saveState}>{t('purchases.saveBill')}</SaveButton>
              </div>
            )}
          </div>
        </form>

        {/* Bought today list */}
        <section>
          <SectionTitle>{t('purchases.boughtToday')}</SectionTitle>
          {loading && !todayList ? (
            <SkeletonList rows={3} />
          ) : activeToday.length === 0 ? (
            <p className="rounded-2xl border border-stone-200 bg-white px-5 py-6 text-center text-[17px] text-stone-500">
              {t('common.nothingYet')}
            </p>
          ) : (
            <div className="space-y-3">
              {activeToday.map((e) => (
                <div key={e._id} className="card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2">
                    <div className="text-[15px] font-semibold text-stone-600">
                      {e.supplier?.name || t('purchases.noSupplier')} · {fmtTime(e.date, i18n.language)}
                    </div>
                    <span className="text-[19px] font-extrabold text-saffron-700 tabular">{fmtMoney(e.total)}</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {e.lines?.map((l, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[15px] font-medium text-ink tabular"
                      >
                        <Pic src={l.item?.photo} size="xs" />
                        {nameOf(l.item?.name)} · {fmtNum(l.qty)} {t(`units.${l.item?.unit || 'kg'}`)} ({fmtMoney(l.amount)})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </Container>

      <ItemPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        items={items}
        onPick={addItem}
        excludeIds={lines.map((l) => l.item._id)}
        title={t('purchases.addItem')}
      />
    </Page>
  )
}
