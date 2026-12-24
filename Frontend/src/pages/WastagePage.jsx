import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, Trash2, X } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { get } from '../lib/api'
import { fmtNum, fmtTime, stepFor } from '../lib/format'
import { useFetch, useName, useSaveState } from '../lib/hooks'
import {
  ChipGroup,
  Container,
  Empty,
  LowPill,
  Page,
  PageHeader,
  Pic,
  SaveButton,
  SectionTitle,
  Sheet,
  SkeletonList,
  Stepper,
  Tabs,
} from '../components/ui'

const CATS = ['all', 'meat', 'vegetables', 'groceries', 'dairy']
const CAT_ICON = { all: '✨', meat: '🍗', vegetables: '🥬', groceries: '🌾', dairy: '🥛' }
const REASONS = ['spoiled', 'spilled', 'returned']

export default function WastagePage() {
  const { t, i18n } = useTranslation()
  const { items, loaded, submitEntry, undoEntry, version } = useData()
  const toast = useToast()
  const nameOf = useName()
  const [saveState, runSave] = useSaveState()

  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState(null)
  const [qty, setQty] = useState(0.5)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')

  const { data: todayList } = useFetch(() => get('/entries', { type: 'wastage', limit: 50 }), [version])
  const activeToday = useMemo(() => (todayList || []).filter((e) => !e.voided), [todayList])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return items.filter((it) => {
      if (it.active === false) return false
      if (cat !== 'all' && it.category !== cat) return false
      if (!term) return true
      return it.name?.en?.toLowerCase().includes(term) || it.name?.ta?.toLowerCase().includes(term)
    })
  }, [items, cat, q])

  const openItem = (it) => {
    setSelected(it)
    setQty(stepFor(it.unit))
    setReason('')
    setErr('')
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!selected) return
    if (!(qty > 0)) return setErr(t('purchases.badQty'))
    if (!reason) return setErr(t('wastage.pickReason'))

    const itemName = nameOf(selected.name)
    await runSave(async () => {
      const res = await submitEntry({
        type: 'wastage',
        reason,
        lines: [{ item: selected._id, qty }],
      })
      setSelected(null)
      toast.show({
        tone: res.queued ? 'offline' : 'success',
        message: t('wastage.savedMsg', { item: itemName }),
        detail: res.queued ? t('sync.savedOffline') : undefined,
        onUndo: () => undoEntry(res),
      })
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const tabs = CATS.map((c) => ({ value: c, label: t(`categories.${c}`), icon: CAT_ICON[c] }))
  const reasonOptions = REASONS.map((r) => ({ value: r, label: t(`wastage.reasons.${r}`) }))

  return (
    <Page accent="waste">
      <PageHeader icon={Trash2} title={t('wastage.title')} subtitle={t('wastage.subtitle')} />

      <Container className="space-y-6">
        <div className="space-y-4">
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
            <SkeletonList rows={5} />
          ) : filtered.length === 0 ? (
            <Empty icon={Search}>{t('common.noResults')}</Empty>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filtered.map((it) => (
                <button
                  key={it._id}
                  type="button"
                  onClick={() => openItem(it)}
                  className="card card-lift flex flex-col items-center gap-2 p-4 text-center hover:border-rose-300"
                >
                  <Pic src={it.photo} size="md" />
                  <p className="line-clamp-2 text-[17px] font-bold leading-snug text-ink">{nameOf(it.name)}</p>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[14px] text-stone-500 tabular">
                    <span>
                      {fmtNum(it.stock)} {t(`units.${it.unit}`)}
                    </span>
                    {it.low && <LowPill />}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Wasted today */}
        <section>
          <SectionTitle>{t('wastage.todayList')}</SectionTitle>
          {activeToday.length === 0 ? (
            <p className="rounded-2xl border border-stone-200 bg-white px-5 py-6 text-center text-[17px] text-stone-500">
              {t('common.nothingYet')}
            </p>
          ) : (
            <div className="card divide-y divide-stone-100">
              {activeToday.map((e) => {
                const line = e.lines?.[0]
                return (
                  <div key={e._id} className="flex items-center gap-3 px-4 py-3.5">
                    <Pic src={line?.item?.photo} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[18px] font-bold text-ink">
                        {nameOf(line?.item?.name)} · {fmtNum(line?.qty)} {t(`units.${line?.item?.unit || 'kg'}`)}
                      </p>
                      <p className="text-[14px] text-stone-500">
                        {fmtTime(e.date, i18n.language)} · {e.user?.name}
                      </p>
                    </div>
                    {e.reason && (
                      <span className="rounded-full bg-rose-100 px-3 py-1 text-[14px] font-bold text-rose-800">
                        {t(`wastage.reasons.${e.reason}`)}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </Container>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? nameOf(selected.name) : ''}
      >
        {selected && (
          <form onSubmit={handleSave} className="space-y-5">
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-rose-300 bg-white p-5">
              <Pic src={selected.photo} size="lg" />
              <p className="text-[17px] font-semibold text-stone-700">{t('wastage.howMuch')}</p>
              <Stepper
                value={qty}
                step={stepFor(selected.unit)}
                min={0}
                size="lg"
                unit={t(`units.${selected.unit}`)}
                onChange={(v) => {
                  setQty(v)
                  setErr('')
                }}
              />
            </div>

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

            {err && <p className="text-[16px] font-semibold text-brand-600">⚠ {err}</p>}

            <SaveButton state={saveState}>{t('wastage.save')}</SaveButton>
          </form>
        )}
      </Sheet>
    </Page>
  )
}
