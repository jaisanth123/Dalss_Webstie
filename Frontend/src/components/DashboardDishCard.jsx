import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, BookOpen, Pencil } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { fmtNum, isoDay, round } from '../lib/format'
import { convertQuantity, isWeightUnit } from '../lib/quantity'
import { useName, useSaveState } from '../lib/hooks'
import { Empty, Field, Pic, SaveButton, Sheet, Stepper } from './ui'

const DEFAULT_PORTIONS = 1

export default function DashboardDishCard() {
  const { t } = useTranslation()
  const { dishes, items, loaded, submitEntry, undoEntry } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()
  const [browseOpen, setBrowseOpen] = useState(false)
  const [selected, setSelected] = useState(null)
  const [portions, setPortions] = useState(DEFAULT_PORTIONS)
  const [date, setDate] = useState(isoDay())
  const [tab, setTab] = useState('recipe')
  const [quantities, setQuantities] = useState([])
  const itemMap = new Map(items.map((item) => [item._id, item]))

  const resolveItem = (item) => (item?._id ? item : itemMap.get(item))

  const openDish = (dish) => {
    setSelected(dish)
    setPortions(DEFAULT_PORTIONS)
    setDate(isoDay())
    setTab('recipe')
    setQuantities(
      (dish.recipe || []).map((line) => {
        const item = resolveItem(line.item)
        return {
          item: line.item,
          qty: round(Number(line.qty) * DEFAULT_PORTIONS),
          inputUnit: item?.unit || 'kg',
        }
      }),
    )
  }

  const closeFlow = () => {
    setSelected(null)
    setBrowseOpen(false)
  }

  const changePortions = (next) => {
    const safeNext = Math.max(1, Math.round(next))
    const ratio = safeNext / portions
    setQuantities((current) => current.map((line) => ({ ...line, qty: round(Number(line.qty || 0) * ratio) })))
    setPortions(safeNext)
  }

  const updateQuantity = (index, value) => {
    setQuantities((current) =>
      current.map((line, i) => {
        if (i !== index) return line
        const item = resolveItem(line.item)
        return { ...line, qty: convertQuantity(value, line.inputUnit, item?.unit || line.inputUnit) }
      }),
    )
  }

  const updateInputUnit = (index, inputUnit) => {
    setQuantities((current) => current.map((line, i) => (i === index ? { ...line, inputUnit } : line)))
  }

  const handleSave = async (event) => {
    event.preventDefault()
    if (!selected || !date || !quantities.length || quantities.some((line) => !Number.isFinite(Number(line.qty)) || Number(line.qty) <= 0)) {
      toast.error(t('dishes.invalidQuantities'))
      return
    }

    const dishName = nameOf(selected.name)
    await runSave(async () => {
      const result = await submitEntry({
        type: 'dish',
        dish: selected._id,
        portions,
        date,
        lines: quantities.map((line) => ({ item: line.item?._id || line.item, qty: Number(line.qty) })),
      })
      closeFlow()
      toast.show({
        tone: result.queued ? 'offline' : 'success',
        message: t('dishes.savedMsg', { dish: dishName, count: portions }),
        detail: result.queued ? t('sync.savedOffline') : undefined,
        onUndo: () => undoEntry(result),
      })
    }).catch((error) => toast.error(error?.message || t('errors.generic')))
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setBrowseOpen(true)}
        className="card card-lift group relative overflow-hidden border-emerald-300 bg-gradient-to-br from-emerald-50/90 via-white to-white p-5 text-left hover:border-emerald-500"
      >
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-semibold text-emerald-800">{t('dishes.dashboardTitle')}</span>
          <span className="grid size-10 place-items-center rounded-xl bg-emerald-600 text-white shadow-xs transition-transform duration-200 group-hover:scale-105">
            <BookOpen className="size-5" />
          </span>
        </div>
        <p className="mt-2 text-[22px] font-extrabold tracking-tight text-ink">{t('dishes.dashboardTitle')}</p>
        <p className="mt-1 line-clamp-1 text-[13px] text-stone-600">{t('dishes.dashboardSubtitle')}</p>
        <span className="mt-3 inline-flex items-center gap-1 text-[14px] font-bold text-emerald-700 transition-transform group-hover:translate-x-0.5">
          {t('dishes.browseRecipes')} <ArrowRight className="size-4" />
        </span>
      </button>

      <Sheet
        open={browseOpen}
        onClose={closeFlow}
        title={selected ? nameOf(selected.name) : t('dishes.dashboardTitle')}
        wide
      >
        {!selected ? (
          !loaded ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="rounded-lg border border-stone-200 p-3">
                  <div className="flex items-center gap-3">
                    <div className="skeleton size-12 rounded-xl" />
                    <div className="flex-1 space-y-2">
                      <div className="skeleton h-4 w-32" />
                      <div className="skeleton h-3 w-3/4" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : dishes.length === 0 ? (
            <Empty icon={BookOpen}>{t('dishes.noDishes')}</Empty>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {dishes.map((dish) => (
                <button
                  key={dish._id}
                  type="button"
                  onClick={() => openDish(dish)}
                  disabled={!dish.recipe?.length}
                  className="group flex w-full flex-col rounded-lg border border-stone-200 bg-white p-3 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <span className="flex w-full items-center gap-3">
                    <Pic src={dish.photo} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-[17px] font-bold text-ink">{nameOf(dish.name)}</span>
                    {dish.recipe?.length > 0 && <ArrowRight className="size-5 shrink-0 text-stone-400 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-700" />}
                  </span>
                  {dish.recipe?.length ? (
                    <span className="mt-3 flex w-full flex-wrap gap-1.5">
                      {dish.recipe.map((line, index) => {
                        const item = line.item?._id ? line.item : itemMap.get(line.item)
                        return (
                          <span key={`${item?._id || index}`} className="rounded-md bg-stone-100 px-2 py-1 text-[12px] font-medium text-stone-700">
                            {nameOf(item?.name)} · {fmtNum(line.qty)} {t(`units.${item?.unit || 'kg'}`)}
                          </span>
                        )
                      })}
                    </span>
                  ) : (
                    <span className="mt-2 text-[13px] text-stone-500">{t('dishes.noRecipe')}</span>
                  )}
                </button>
              ))}
            </div>
          )
        ) : (
          <>
            <button type="button" onClick={() => setSelected(null)} className="btn-ghost mb-3 min-h-10 px-3 text-[14px]">
              <ArrowLeft className="size-4" /> {t('common.back')}
            </button>
        {selected && (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
              <Pic src={selected.photo} size="md" />
              <div className="min-w-0 flex-1">
                <p className="mb-2 text-[14px] font-semibold text-stone-600">{t('dishes.howMany')}</p>
                <Stepper value={portions} step={1} min={1} allowDecimal={false} unit={t('common.portions')} onChange={changePortions} />
              </div>
              <Field label={t('dishes.dateMade')} className="w-full sm:w-48">
                <input type="date" value={date} max={isoDay()} onChange={(event) => setDate(event.target.value)} className="input" required />
              </Field>
            </div>

            <div className="flex w-fit gap-1 rounded-xl bg-stone-100 p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'recipe'}
                onClick={() => setTab('recipe')}
                className={`min-h-10 rounded-lg px-3 text-[14px] font-semibold ${tab === 'recipe' ? 'bg-white text-ink shadow-xs' : 'text-stone-600'}`}
              >
                <BookOpen className="mr-1.5 inline size-4" /> {t('dishes.recipeQuantities')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'edit'}
                onClick={() => setTab('edit')}
                className={`min-h-10 rounded-lg px-3 text-[14px] font-semibold ${tab === 'edit' ? 'bg-white text-ink shadow-xs' : 'text-stone-600'}`}
              >
                <Pencil className="mr-1.5 inline size-4" /> {t('dishes.editQuantities')}
              </button>
            </div>

            <div className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
              {quantities.map((line, index) => {
                const item = resolveItem(line.item)
                const invalid = !Number.isFinite(Number(line.qty)) || Number(line.qty) <= 0
                return (
                  <div key={item?._id || index} className="flex items-center gap-3 px-3 py-3">
                    <Pic src={item?.photo} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{nameOf(item?.name)}</span>
                    {tab === 'edit' ? (
                      <input
                        type="number"
                        min="0.001"
                        step="any"
                        value={convertQuantity(line.qty, item?.unit || 'kg', line.inputUnit || item?.unit || 'kg')}
                        onChange={(event) => updateQuantity(index, event.target.value)}
                        className={`input min-h-11 w-28 px-2 text-right tabular ${invalid ? 'border-rose-400' : ''}`}
                        aria-label={`${nameOf(item?.name)} ${t('common.qty')}`}
                        required
                      />
                    ) : (
                      <span className="shrink-0 text-right text-[15px] font-bold text-emerald-700 tabular">{fmtNum(line.qty)}</span>
                    )}
                    {tab === 'edit' && isWeightUnit(item?.unit) ? (
                      <select
                        value={line.inputUnit || item.unit}
                        onChange={(event) => updateInputUnit(index, event.target.value)}
                        className="input min-h-11 w-20 px-2 text-[14px]"
                        aria-label={`${nameOf(item?.name)} ${t('common.unit')}`}
                      >
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                      </select>
                    ) : (
                      <span className="w-12 shrink-0 text-[13px] font-semibold text-stone-500">{t(`units.${item?.unit || 'kg'}`)}</span>
                    )}
                  </div>
                )
              })}
            </div>

            <p className="text-[13px] text-stone-500">{t('dishes.quantityTotalHint')}</p>
            <SaveButton state={saveState}>{t('dishes.saveAndUpdateStock')}</SaveButton>
          </form>
        )}
          </>
        )}
      </Sheet>
    </>
  )
}