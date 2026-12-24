import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChefHat } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { get } from '../lib/api'
import { fmtNum, round } from '../lib/format'
import { useFetch, useName, useSaveState } from '../lib/hooks'
import {
  Container,
  Empty,
  Page,
  PageHeader,
  Pic,
  SaveButton,
  Sheet,
  Skeleton,
  Stepper,
} from '../components/ui'

export default function DishesMadePage() {
  const { t } = useTranslation()
  const { dishes, loaded, submitEntry, undoEntry, version } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [selected, setSelected] = useState(null)
  const [portions, setPortions] = useState(10)

  const { data: todayEntries } = useFetch(() => get('/entries', { type: 'dish', limit: 100 }), [version])

  const madeTodayByDish = useMemo(() => {
    const map = new Map()
    for (const e of todayEntries || []) {
      if (e.voided || !e.dish?._id) continue
      map.set(e.dish._id, (map.get(e.dish._id) || 0) + (e.portions || 0))
    }
    return map
  }, [todayEntries])

  const openDish = (dish) => {
    setSelected(dish)
    setPortions(10)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!selected || portions <= 0) return
    const dishName = nameOf(selected.name)
    const count = portions
    await runSave(async () => {
      const res = await submitEntry({ type: 'dish', dish: selected._id, portions: count })
      setSelected(null)
      toast.show({
        tone: res.queued ? 'offline' : 'success',
        message: t('dishes.savedMsg', { dish: dishName, count }),
        detail: res.queued ? t('sync.savedOffline') : undefined,
        onUndo: () => undoEntry(res),
      })
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  return (
    <Page accent="use">
      <PageHeader icon={ChefHat} title={t('dishes.title')} subtitle={t('dishes.subtitle')} />

      <Container>
        {!loaded ? (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="card flex flex-col items-center gap-3 p-5">
                <Skeleton className="size-20 rounded-2xl" />
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
        ) : dishes.length === 0 ? (
          <Empty icon={ChefHat}>{t('dishes.noDishes')}</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
            {dishes.map((d) => {
              const count = madeTodayByDish.get(d._id) || 0
              return (
                <button
                  key={d._id}
                  type="button"
                  onClick={() => openDish(d)}
                  className="card card-lift flex flex-col items-center gap-3 p-5 text-center hover:border-emerald-300"
                >
                  <Pic src={d.photo} size="lg" />
                  <p className="text-[19px] font-bold leading-snug text-ink">{nameOf(d.name)}</p>
                  <span
                    className={`rounded-full px-3 py-1 text-[14px] font-semibold tabular ${
                      count > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {t('dishes.madeToday', { count })}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </Container>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? nameOf(selected.name) : ''}
      >
        {selected && (
          <form onSubmit={handleSave} className="space-y-5">
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-300 bg-white p-5">
              <Pic src={selected.photo} size="lg" />
              <p className="text-[17px] font-semibold text-stone-700">{t('dishes.howMany')}</p>
              <Stepper
                value={portions}
                step={5}
                min={1}
                allowDecimal={false}
                size="lg"
                unit={t('common.portions')}
                onChange={(v) => setPortions(Math.max(1, Math.round(v)))}
              />
              {/* Quick portion chips */}
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {[5, 10, 20, 30, 50].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPortions(n)}
                    className={`min-h-10 rounded-full px-4 text-[15px] font-bold tabular transition ${
                      portions === n ? 'bg-emerald-600 text-white' : 'bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {selected.recipe?.length ? (
              <div>
                <p className="label">{t('dishes.willUse')}</p>
                <div className="max-h-52 divide-y divide-stone-100 overflow-y-auto rounded-2xl border border-stone-200 bg-white">
                  {selected.recipe.map((r, i) => (
                    <div key={i} className="flex items-center justify-between px-4 py-2.5 text-[16px]">
                      <span className="font-medium text-ink">{nameOf(r.item?.name)}</span>
                      <span className="font-bold text-emerald-700 tabular">
                        −{fmtNum(round(r.qty * portions))} {t(`units.${r.item?.unit || 'kg'}`)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="rounded-xl bg-amber-50 p-3 text-[15px] font-medium text-amber-900">{t('dishes.noRecipe')}</p>
            )}

            <SaveButton state={saveState} disabled={!selected.recipe?.length || portions <= 0}>
              {t('dishes.savePortions', { count: portions })}
            </SaveButton>
          </form>
        )}
      </Sheet>
    </Page>
  )
}
