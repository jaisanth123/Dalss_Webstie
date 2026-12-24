import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, X } from 'lucide-react'
import { fmtNum } from '../lib/format'
import { useName } from '../lib/hooks'
import { Empty, LowPill, Pic, Sheet, Tabs } from './ui'

const CATS = ['all', 'meat', 'vegetables', 'groceries', 'dairy']
const CAT_ICON = { all: '✨', meat: '🍗', vegetables: '🥬', groceries: '🌾', dairy: '🥛' }

/** Visual pick-list of master items — cooks pick by picture, never type names */
export function ItemPicker({ open, onClose, items, onPick, title, excludeIds = [] }) {
  const { t } = useTranslation()
  const nameOf = useName()
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')

  const excluded = useMemo(() => new Set(excludeIds), [excludeIds])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return items.filter((it) => {
      if (it.active === false) return false
      if (cat !== 'all' && it.category !== cat) return false
      if (!term) return true
      return (
        it.name?.en?.toLowerCase().includes(term) ||
        it.name?.ta?.toLowerCase().includes(term)
      )
    })
  }, [items, cat, q])

  const tabs = CATS.map((c) => ({ value: c, label: t(`categories.${c}`), icon: CAT_ICON[c] }))

  return (
    <Sheet open={open} onClose={onClose} title={title || t('common.item')} wide>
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

        {filtered.length === 0 ? (
          <Empty icon={Search}>{t('common.noResults')}</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {filtered.map((it) => {
              const inBill = excluded.has(it._id)
              return (
                <button
                  key={it._id}
                  type="button"
                  onClick={() => {
                    onPick(it)
                    onClose()
                  }}
                  className={`card card-lift flex flex-col items-center gap-2 p-3.5 text-center ${
                    inBill ? 'border-(--accent) bg-(--accent-soft)/50' : ''
                  }`}
                >
                  <Pic src={it.photo} size="md" />
                  <span className="line-clamp-2 text-[17px] font-bold leading-snug text-ink">{nameOf(it.name)}</span>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[14px] text-stone-500 tabular">
                    <span>
                      {fmtNum(it.stock)} {t(`units.${it.unit}`)}
                    </span>
                    {it.low && <LowPill />}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </Sheet>
  )
}
