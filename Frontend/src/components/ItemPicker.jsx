import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Search, UtensilsCrossed, X } from 'lucide-react'
import { mediaUrl } from '../lib/api'
import { fmtNum, isUrl } from '../lib/format'
import { useName } from '../lib/hooks'
import { Empty, LowPill, Sheet, Tabs } from './ui'

const CATS = ['all', 'meat', 'vegetables', 'groceries', 'dairy']
const CAT_ICON = { all: '✨', meat: '🍗', vegetables: '🥬', groceries: '🌾', dairy: '🥛' }

function PickerImage({ src, alt }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const valid = Boolean(src) && (isUrl(src) || src.startsWith('/')) && failedSrc !== src
  return valid ? (
    <img
      src={mediaUrl(src)}
      alt={alt || ''}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  ) : (
    <div className="grid size-full place-items-center bg-stone-100 text-stone-300">
      <UtensilsCrossed className="size-9" />
    </div>
  )
}

/** Visual pick-list of master items — cooks pick by picture, never type names */
export function ItemPicker({ open, onClose, items, onPick, title, excludeIds = [], onAddNew }) {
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
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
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
          {onAddNew && (
            <button
              type="button"
              onClick={() => {
                const draft = q.trim()
                onClose()
                onAddNew(draft)
              }}
              className="btn-accent min-h-12 shrink-0 px-3.5 text-[14px]"
            >
              <Plus className="size-4" />
              {t('stock.addItem')}
            </button>
          )}
        </div>

        <Tabs value={cat} onChange={setCat} options={tabs} />

        {filtered.length === 0 ? (
          <Empty icon={Search}>{t('common.noResults')}</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                  className={`card card-lift group flex flex-col overflow-hidden text-left ${
                    inBill ? 'border-(--accent) ring-1 ring-(--accent)/30' : ''
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
                    <PickerImage src={it.photo} alt={nameOf(it.name)} />
                    {it.low && (
                      <span className="absolute right-2 top-2">
                        <LowPill />
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-0.5 p-2.5">
                    <span className="line-clamp-2 text-[15px] font-bold leading-snug text-ink">{nameOf(it.name)}</span>
                    <span className="text-[13px] font-medium text-stone-500 tabular">
                      {fmtNum(it.stock)} {t(`units.${it.unit}`)}
                    </span>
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
