import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChefHat,
  Flame,
  ShoppingBasket,
  Trash2,
} from 'lucide-react'
import { useData } from '../context/DataContext'
import { get } from '../lib/api'
import { fmtMoney, fmtNum, fmtTime } from '../lib/format'
import { useFetch, useName } from '../lib/hooks'
import { Container, Page, Pic, SectionTitle, SkeletonList } from '../components/ui'

export default function KitchenHome() {
  const { t, i18n } = useTranslation()
  const { lowItems, version } = useData()
  const nameOf = useName()

  const { data: entries, loading } = useFetch(() => get('/entries', { limit: 12 }), [version])

  const tasks = [
    {
      to: '/purchases',
      title: t('home.purchases'),
      hint: t('home.purchasesHint'),
      icon: ShoppingBasket,
      iconCls: 'border-saffron-400 text-saffron-600',
      cardCls: 'border-saffron-300 hover:border-saffron-500',
      text: 'text-saffron-700',
    },
    {
      to: '/used',
      title: t('home.used'),
      hint: t('home.usedHint'),
      icon: Flame,
      iconCls: 'border-emerald-400 text-emerald-600',
      cardCls: 'border-emerald-300 hover:border-emerald-500',
      text: 'text-emerald-700',
    },
    {
      to: '/dishes',
      title: t('home.dishes'),
      hint: t('home.dishesHint'),
      icon: ChefHat,
      iconCls: 'border-emerald-400 text-emerald-600',
      cardCls: 'border-emerald-300 hover:border-emerald-500',
      text: 'text-emerald-700',
    },
    {
      to: '/wastage',
      title: t('home.wastage'),
      hint: t('home.wastageHint'),
      icon: Trash2,
      iconCls: 'border-rose-400 text-rose-600',
      cardCls: 'border-rose-300 hover:border-rose-500',
      text: 'text-rose-700',
    },
  ]

  const activeEntries = (entries || []).filter((e) => !e.voided).slice(0, 6)

  return (
    <Page accent="core">
      <Container className="space-y-6">
        {/* Low stock amber alert */}
        {lowItems.length > 0 ? (
          <div className="rounded-2xl border border-amber-400 bg-white p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-amber-400 bg-white text-amber-600">
                <AlertTriangle className="size-6" />
              </span>
              <p className="text-[19px] font-bold text-ink">
                {t('home.lowTitle', { count: lowItems.length })}
              </p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {lowItems.slice(0, 8).map((it) => (
                <span
                  key={it._id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-[15px] font-semibold text-ink tabular"
                >
                  <Pic src={it.photo} size="xs" />
                  {nameOf(it.name)}
                  <span className="text-amber-700">
                    · {fmtNum(it.stock)} {t(`units.${it.unit}`)}
                  </span>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-400 bg-white px-4 py-3 text-[16px] font-semibold text-emerald-800">
            <CheckCircle2 className="size-6 shrink-0 text-emerald-600" />
            {t('home.allGood')}
          </div>
        )}

        {/* Four large task buttons */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {tasks.map((task) => (
            <Link
              key={task.to}
              to={task.to}
              className={`group flex min-h-32 items-center gap-5 rounded-2xl border bg-white p-6 transition-colors ${task.cardCls}`}
            >
              <span
                className={`grid size-14 shrink-0 place-items-center rounded-xl border bg-white ${task.iconCls}`}
              >
                <task.icon className="size-7" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[21px] font-bold leading-tight text-ink">{task.title}</p>
                <p className={`mt-1 text-[15px] font-medium ${task.text}`}>{task.hint}</p>
              </div>
              <ArrowRight className={`size-6 shrink-0 transition-transform group-hover:translate-x-1 ${task.text}`} />
            </Link>
          ))}
        </div>

        {/* Today's recent entries */}
        <section className="pt-2">
          <SectionTitle>{t('home.todayEntries')}</SectionTitle>
          {loading && !entries ? (
            <SkeletonList rows={3} />
          ) : activeEntries.length === 0 ? (
            <p className="rounded-2xl border border-stone-200 bg-white px-5 py-6 text-center text-[17px] text-stone-500">
              {t('common.nothingYet')}
            </p>
          ) : (
            <div className="card divide-y divide-stone-100">
              {activeEntries.map((e) => {
                const badgeCls = {
                  purchase: 'border border-saffron-300 bg-white text-saffron-700',
                  usage: 'border border-emerald-300 bg-white text-emerald-700',
                  dish: 'border border-emerald-300 bg-white text-emerald-700',
                  wastage: 'border border-rose-300 bg-white text-rose-700',
                  adjustment: 'border border-indigo-300 bg-white text-indigo-700',
                }[e.type]

                const summary =
                  e.type === 'dish' && e.dish
                    ? `${nameOf(e.dish.name)} × ${fmtNum(e.portions)}`
                    : e.lines
                        ?.slice(0, 2)
                        .map((l) => `${nameOf(l.item?.name)} (${fmtNum(l.qty)} ${t(`units.${l.item?.unit || 'kg'}`)})`)
                        .join(', ') + (e.lines?.length > 2 ? ` +${e.lines.length - 2}` : '')

                return (
                  <div key={e._id} className="flex items-center gap-3 px-4 py-3.5">
                    <Pic src={e.dish?.photo || e.lines?.[0]?.item?.photo} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-lg px-2 py-0.5 text-[13px] font-bold ${badgeCls}`}>
                          {t(`entryTypes.${e.type}`)}
                        </span>
                        <span className="text-[14px] text-stone-500">
                          {fmtTime(e.date, i18n.language)} · {e.user?.name}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[17px] font-semibold text-ink">{summary}</p>
                    </div>
                    {e.total > 0 && (
                      <span className="shrink-0 text-[16px] font-bold text-stone-700 tabular">{fmtMoney(e.total)}</span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </Container>
    </Page>
  )
}
