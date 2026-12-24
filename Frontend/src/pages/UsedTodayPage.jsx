import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Flame, Search, X } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { fmtNum, round, stepFor } from '../lib/format'
import { useName, useSaveState } from '../lib/hooks'
import {
  Container,
  Empty,
  LowPill,
  Page,
  PageHeader,
  Pic,
  SaveButton,
  SkeletonList,
  Stepper,
  Tabs,
} from '../components/ui'

const CATS = ['all', 'meat', 'vegetables', 'groceries', 'dairy']
const CAT_ICON = { all: '✨', meat: '🍗', vegetables: '🥬', groceries: '🌾', dairy: '🥛' }

export default function UsedTodayPage() {
  const { t } = useTranslation()
  const { items, loaded, submitEntry, undoEntry } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [qtyMap, setQtyMap] = useState({}) // itemId -> number

  const setQty = (id, val) => {
    setQtyMap((prev) => {
      const next = { ...prev }
      if (val > 0) next[id] = round(val)
      else delete next[id]
      return next
    })
  }

  const pickedIds = Object.keys(qtyMap)
  const pickedCount = pickedIds.length

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return items.filter((it) => {
      if (it.active === false) return false
      if (cat !== 'all' && it.category !== cat) return false
      if (!term) return true
      return it.name?.en?.toLowerCase().includes(term) || it.name?.ta?.toLowerCase().includes(term)
    })
  }, [items, cat, q])

  const handleSave = async (e) => {
    e.preventDefault()
    if (!pickedCount) return
    const lines = pickedIds.map((id) => ({ item: id, qty: qtyMap[id] }))
    const count = lines.length
    await runSave(async () => {
      const res = await submitEntry({ type: 'usage', lines })
      setQtyMap({})
      toast.show({
        tone: res.queued ? 'offline' : 'success',
        message: t('used.savedMsg', { count }),
        detail: res.queued ? t('sync.savedOffline') : undefined,
        onUndo: () => undoEntry(res),
      })
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const tabs = CATS.map((c) => ({ value: c, label: t(`categories.${c}`), icon: CAT_ICON[c] }))

  return (
    <Page accent="use" className="pb-28">
      <PageHeader icon={Flame} title={t('used.title')} subtitle={t('used.subtitle')} />

      <Container className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('common.searchItems')}
            className="input pl-12 pr-12"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ('')}
              className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-stone-400 hover:bg-stone-100"
            >
              <X className="size-5" />
            </button>
          )}
        </div>

        <Tabs value={cat} onChange={setCat} options={tabs} />

        {!loaded ? (
          <SkeletonList rows={6} />
        ) : filtered.length === 0 ? (
          <Empty icon={Search}>{t('common.noResults')}</Empty>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((it) => {
              const used = qtyMap[it._id] || 0
              const unitLabel = t(`units.${it.unit}`)
              const after = round(it.stock - used)
              return (
                <div
                  key={it._id}
                  className={`card flex flex-wrap items-center justify-between gap-3 p-3.5 transition ${
                    used > 0 ? 'border-emerald-400 bg-emerald-50/40 ring-1 ring-emerald-200' : ''
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Pic src={it.photo} size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[19px] font-bold leading-snug text-ink">{nameOf(it.name)}</p>
                        {it.low && <LowPill />}
                      </div>
                      <p className="text-[15px] text-stone-500 tabular">
                        {t('common.inStock')}:{' '}
                        <strong className="text-stone-700">
                          {fmtNum(it.stock)} {unitLabel}
                        </strong>
                        {used > 0 && (
                          <span className={`ml-2 font-semibold ${after < it.reorderLevel ? 'text-amber-700' : 'text-emerald-700'}`}>
                            → {fmtNum(after)} {unitLabel}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <Stepper
                    value={used}
                    step={stepFor(it.unit)}
                    unit={unitLabel}
                    onChange={(v) => setQty(it._id, v)}
                  />
                </div>
              )
            })}
          </div>
        )}
      </Container>

      {/* Sticky bottom save bar */}
      <form
        onSubmit={handleSave}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 px-4 py-3 pb-safe shadow-lg backdrop-blur-md"
      >
        <div className="mx-auto max-w-3xl">
          <SaveButton state={saveState} disabled={pickedCount === 0}>
            {pickedCount > 0 ? t('used.saveCount', { count: pickedCount }) : t('used.nothing')}
          </SaveButton>
        </div>
      </form>
    </Page>
  )
}
