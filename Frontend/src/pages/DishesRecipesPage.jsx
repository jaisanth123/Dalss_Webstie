import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { del, post, put } from '../lib/api'
import { fmtMoney, fmtNum, round } from '../lib/format'
import { convertQuantity, isWeightUnit } from '../lib/quantity'
import { useName, useSaveState } from '../lib/hooks'
import { HeaderTabAction } from '../components/Navbar'
import { ItemPicker } from '../components/ItemPicker'
import { PhotoCapture } from '../components/PhotoCapture'
import { Container, Empty, Field, Page, PageHeader, Pic, SaveButton, Sheet, SkeletonList } from '../components/ui'

const DISH_UNITS = ['persons', 'kg', 'g', 'pcs', 'ml', 'L']

export default function DishesRecipesPage() {
  const { t } = useTranslation()
  const { dishes, items, loaded, refresh } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [editing, setEditing] = useState(null) // null | 'new' | Dish
  const [nameEn, setNameEn] = useState('')
  const [nameTa, setNameTa] = useState('')
  const [unit, setUnit] = useState('persons')
  const [photo, setPhoto] = useState('')
  const [refreshPhoto, setRefreshPhoto] = useState(false)
  const [fetchingPhoto, setFetchingPhoto] = useState(false)
  const [photoVariant, setPhotoVariant] = useState(0)
  const [recipe, setRecipe] = useState([]) // [{ item: Item, qty }]
  const [pickerOpen, setPickerOpen] = useState(false)
  const [err, setErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const itemById = useMemo(() => new Map(items.map((i) => [i._id, i])), [items])

  const openNew = () => {
    setEditing('new')
    setNameEn('')
    setNameTa('')
    setUnit('persons')
    setPhoto('')
    setRefreshPhoto(false)
    setPhotoVariant(0)
    setRecipe([])
    setErr('')
    setConfirmDel(false)
  }

  const openEdit = (d) => {
    setEditing(d)
    setNameEn(d.name?.en || '')
    setNameTa(d.name?.ta || '')
    setUnit(d.unit || 'persons')
    setPhoto(d.photo || '')
    setRefreshPhoto(false)
    setPhotoVariant(0)
    setRecipe(
      (d.recipe || []).map((r) => ({
        item: itemById.get(r.item?._id || r.item) || r.item,
        qty: r.qty,
        inputUnit: (itemById.get(r.item?._id || r.item) || r.item)?.unit || 'kg',
      })),
    )
    setErr('')
    setConfirmDel(false)
  }

  const refetchImage = async () => {
    const query = (nameEn || nameTa).trim()
    if (!query || fetchingPhoto) return
    const nextVariant = photoVariant + 1
    setPhotoVariant(nextVariant)
    setFetchingPhoto(true)
    try {
      const res = await post('/items/fetch-photo', { nameEn: query, kind: 'dish', variant: nextVariant })
      if (res?.photo) {
        setPhoto(res.photo)
        setRefreshPhoto(false)
      } else {
        toast.error(t('errors.generic'))
      }
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    } finally {
      setFetchingPhoto(false)
    }
  }

  const addIngredient = (item) => {
    if (recipe.some((r) => (r.item?._id || r.item) === item._id)) return
    const qty = item.unit === 'pcs' ? 1 : item.unit === 'g' ? 50 : 0.05
    setRecipe((prev) => [...prev, { item, qty, inputUnit: item.unit }])
  }

  const updateQty = (idx, value) => {
    setRecipe((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r
        return { ...r, qty: convertQuantity(value, r.inputUnit, r.item?.unit || r.inputUnit) }
      }),
    )
  }

  const updateInputUnit = (idx, inputUnit) => {
    setRecipe((prev) => prev.map((r, i) => (i === idx ? { ...r, inputUnit } : r)))
  }

  const removeIng = (idx) => setRecipe((prev) => prev.filter((_, i) => i !== idx))

  const handleSave = async (e) => {
    e.preventDefault()
    if (!nameEn.trim() && !nameTa.trim()) return setErr(t('stock.nameRequired'))
    const cleanRecipe = recipe
      .filter((r) => r.item && Number(r.qty) > 0)
      .map((r) => ({ item: r.item._id || r.item, qty: Number(r.qty) }))

    const payload = {
      name: { en: nameEn.trim(), ta: nameTa.trim() },
      unit,
      ...(photo ? { photo } : {}),
      ...(refreshPhoto ? { refreshPhoto: true } : {}),
      recipe: cleanRecipe,
    }

    await runSave(async () => {
      if (editing === 'new') await post('/dishes', payload)
      else await put(`/dishes/${editing._id}`, payload)
      setEditing(null)
      await refresh()
      toast.success(t('recipes.saved'))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const handleDelete = async () => {
    if (!confirmDel) return setConfirmDel(true)
    try {
      await del(`/dishes/${editing._id}`)
      setEditing(null)
      await refresh()
      toast.success(t('recipes.removed'))
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    }
  }

  const dishCost = (d) =>
    round(
      (d.recipe || []).reduce((sum, r) => {
        const it = itemById.get(r.item?._id || r.item)
        return sum + (r.qty || 0) * (it?.lastPrice || 0)
      }, 0),
      2,
    )

  return (
    <Page accent="core">
      <HeaderTabAction>
        <button type="button" onClick={openNew} className="btn-accent min-h-9 px-3.5 text-[14px]">
          <Plus className="size-4" />
          {t('recipes.addDish')}
        </button>
      </HeaderTabAction>

      <PageHeader
        icon={BookOpen}
        title={t('recipes.title')}
        subtitle={t('recipes.subtitle')}
        actions={
          <button type="button" onClick={openNew} className="btn-accent lg:hidden">
            <Plus className="size-5" />
            {t('recipes.addDish')}
          </button>
        }
      />

      <Container>
        {!loaded ? (
          <SkeletonList rows={5} />
        ) : dishes.length === 0 ? (
          <Empty
            icon={BookOpen}
            action={
              <button type="button" onClick={openNew} className="btn-accent">
                <Plus className="size-5" />
                {t('recipes.addDish')}
              </button>
            }
          >
            {t('dishes.noDishes')}
          </Empty>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {dishes.map((d) => {
              const cost = dishCost(d)
              return (
                <div key={d._id} className="card flex flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <Pic src={d.photo} size="md" />
                      <div>
                        <h3 className="text-[20px] font-bold text-ink">{nameOf(d.name)}</h3>
                        <p className="text-[14px] text-stone-500 tabular">
                          {t('recipes.ingredientCount', { count: d.recipe?.length || 0 })} · {t('recipes.costPerPortion')}:{' '}
                          <strong className="text-ink">{fmtMoney(cost)}</strong>
                        </p>
                      </div>
                    </div>
                    <button type="button" onClick={() => openEdit(d)} className="btn-ghost min-h-11 px-3.5 text-[15px]">
                      <Pencil className="size-4" />
                      {t('common.edit')}
                    </button>
                  </div>

                  {d.recipe?.length > 0 ? (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-3.5">
                      {d.recipe.map((r, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-stone-50 px-3 py-1 text-[14px] font-medium text-stone-700 ring-1 ring-stone-200 tabular"
                        >
                          {nameOf(r.item?.name)} ·{' '}
                          <strong>
                            {fmtNum(r.qty)} {t(`units.${r.item?.unit || 'kg'}`)}
                          </strong>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 text-[15px] text-stone-400">{t('recipes.noIngredients')}</p>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Container>

      <Sheet
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? t('recipes.addDish') : t('recipes.editDish')}
        wide
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('common.nameEn')}>
              <input type="text" value={nameEn} onChange={(e) => setNameEn(e.target.value)} className="input" placeholder="Chicken Biryani" />
            </Field>
            <Field label={t('common.nameTa')}>
              <input type="text" value={nameTa} onChange={(e) => setNameTa(e.target.value)} className="input" placeholder="சிக்கன் பிரியாணி" />
            </Field>
          </div>

          <Field label={t('stock.unit')}>
            <select value={unit} onChange={(e) => setUnit(e.target.value)} className="input">
              {DISH_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u === 'persons' ? t('dishes.unitPersons') : t(`units.${u}`)}
                </option>
              ))}
            </select>
          </Field>

          <PhotoCapture
            value={photo}
            onChange={(val) => {
              setPhoto(val)
              setRefreshPhoto(false)
            }}
            onRefetch={refetchImage}
            refetching={fetchingPhoto}
            showRefetch={Boolean(editing && editing !== 'new')}
          />

          <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[16px] font-bold text-ink">{t('recipes.ingredients')}</span>
              <button type="button" onClick={() => setPickerOpen(true)} className="btn-soft min-h-10 px-3.5 text-[15px]">
                <Plus className="size-4" />
                {t('recipes.addIngredient')}
              </button>
            </div>

            {recipe.length === 0 ? (
              <p className="py-4 text-center text-[15px] text-stone-500">{t('recipes.noIngredients')}</p>
            ) : (
              <div className="space-y-2">
                {recipe.map((r, idx) => (
                  <div key={r.item?._id || idx} className="flex items-center gap-2.5 rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
                    <Pic src={r.item?.photo} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-ink">{nameOf(r.item?.name)}</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={convertQuantity(r.qty, r.item?.unit || 'kg', r.inputUnit || r.item?.unit || 'kg')}
                      onChange={(e) => updateQty(idx, e.target.value)}
                      className="input min-h-10 w-24 px-2.5 text-right tabular"
                    />
                    {isWeightUnit(r.item?.unit) ? (
                      <select
                        value={r.inputUnit || r.item.unit}
                        onChange={(e) => updateInputUnit(idx, e.target.value)}
                        className="input min-h-10 w-20 px-2 text-[14px]"
                        aria-label={`${nameOf(r.item?.name)} ${t('common.unit')}`}
                      >
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                      </select>
                    ) : (
                      <span className="w-12 text-[14px] font-semibold text-stone-500">{t(`units.${r.item?.unit || 'kg'}`)}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeIng(idx)}
                      className="grid size-10 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={t('common.remove')}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {err && <p className="text-[15px] font-semibold text-brand-600">⚠ {err}</p>}

          <SaveButton state={saveState}>{t('common.save')}</SaveButton>

          {editing && editing !== 'new' && (
            <button type="button" onClick={handleDelete} className="btn-ghost w-full text-rose-700 hover:bg-rose-50">
              <Trash2 className="size-4" />
              {confirmDel ? t('stock.removeConfirm') : t('common.delete')}
            </button>
          )}
        </form>
      </Sheet>

      <ItemPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        items={items}
        onPick={addIngredient}
        excludeIds={recipe.map((r) => r.item?._id).filter(Boolean)}
        title={t('recipes.addIngredient')}
      />
    </Page>
  )
}
