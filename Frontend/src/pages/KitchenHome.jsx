import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChefHat,
  Flame,
  RotateCcw,
  ShoppingBasket,
  Trash2,
} from 'lucide-react'
import { useData } from '../context/DataContext'
import { get } from '../lib/api'
import { fmtMoney, fmtNum, fmtTime, isoDay } from '../lib/format'
import { useFetch, useName } from '../lib/hooks'
import { Container, Page, Pic, SectionTitle, SkeletonList } from '../components/ui'

export default function KitchenHome() {
  const { t, i18n } = useTranslation()
  const { lowItems, version } = useData()
  const nameOf = useName()
  const today = isoDay()

  const { data: entries, loading: entriesLoading } = useFetch(
    () => get('/entries', { from: today, to: today, includeVoided: false, limit: 20 }),
    [today, version],
  )
  const { data: cookedData, loading: cookedLoading } = useFetch(
    () => get('/cooked-dishes', { date: today }),
    [today, version],
  )
  const { data: dashData } = useFetch(
    () => get('/reports/dashboard', { from: today, to: today }),
    [today, version],
  )

  const activeEntries = (entries || []).filter((e) => !e.voided)
  const purchaseCount = activeEntries.filter((e) => e.type === 'purchase').length
  const usageCount = activeEntries.filter((e) => e.type === 'usage').length
  const wastageCount = activeEntries.filter((e) => e.type === 'wastage').length

  const cookedBatches = cookedData?.dishes || []
  const tomorrowReused = cookedData?.tomorrowReused || []
  const reusedBatches = [
    ...cookedBatches.filter((b) => b.reusedQty > 0 || b.isReusedFromPrevious),
    ...tomorrowReused.filter((tb) => !cookedBatches.some((cb) => cb._id === tb._id)),
  ]
  const disposedBatches = cookedBatches.filter((b) => b.wastedQty > 0)

  const unitLabel = (u) => (!u || u === 'persons' ? t('dishes.unitPersons') : t(`units.${u}`))

  const tasks = [
    {
      to: '/purchases',
      title: t('home.purchases'),
      hint: t('home.purchasesHint'),
      stat: `${fmtMoney(dashData?.summary?.todaySpend || 0)} · ${purchaseCount}`,
      icon: ShoppingBasket,
      iconCls: 'border-saffron-400 text-saffron-600',
      cardCls: 'border-saffron-300 hover:border-saffron-500',
      badgeCls: 'bg-saffron-100 text-saffron-800',
      text: 'text-saffron-700',
    },
    {
      to: '/used',
      title: t('home.used'),
      hint: t('home.usedHint'),
      stat: `${fmtMoney(dashData?.summary?.todayUsedCost || 0)} · ${usageCount}`,
      icon: Flame,
      iconCls: 'border-emerald-400 text-emerald-600',
      cardCls: 'border-emerald-300 hover:border-emerald-500',
      badgeCls: 'bg-emerald-100 text-emerald-800',
      text: 'text-emerald-700',
    },
    {
      to: '/manage-dishes',
      title: t('home.dishes'),
      hint: t('home.dishesHint'),
      stat: String(cookedBatches.length),
      icon: ChefHat,
      iconCls: 'border-emerald-400 text-emerald-600',
      cardCls: 'border-emerald-300 hover:border-emerald-500',
      badgeCls: 'bg-emerald-100 text-emerald-800',
      text: 'text-emerald-700',
    },
    {
      to: '/manage-dishes?tab=wasteReuse',
      title: t('home.dishesReused'),
      hint: t('home.dishesReusedHint'),
      stat: String(reusedBatches.length),
      icon: RotateCcw,
      iconCls: 'border-orange-400 text-orange-600',
      cardCls: 'border-orange-300 hover:border-orange-500',
      badgeCls: 'bg-orange-100 text-orange-800',
      text: 'text-orange-700',
    },
    {
      to: '/manage-dishes?tab=wasteReuse',
      title: t('home.dishesDisposed'),
      hint: t('home.dishesDisposedHint'),
      stat: String(disposedBatches.length),
      icon: Trash2,
      iconCls: 'border-rose-400 text-rose-600',
      cardCls: 'border-rose-300 hover:border-rose-500',
      badgeCls: 'bg-rose-100 text-rose-800',
      text: 'text-rose-700',
    },
    {
      to: '/wastage',
      title: t('home.wastage'),
      hint: t('home.wastageHint'),
      stat: `${fmtMoney(dashData?.summary?.todayWasteCost || 0)} · ${wastageCount}`,
      icon: Trash2,
      iconCls: 'border-rose-400 text-rose-600',
      cardCls: 'border-rose-300 hover:border-rose-500',
      badgeCls: 'bg-rose-100 text-rose-800',
      text: 'text-rose-700',
    },
  ]

  const recentEntries = activeEntries.slice(0, 8)
  const loading = entriesLoading || cookedLoading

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

        {/* Synced Kitchen action cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map((task) => (
            <Link
              key={task.title}
              to={task.to}
              className={`group flex min-h-28 items-center gap-4 rounded-2xl border bg-white p-5 transition-colors ${task.cardCls}`}
            >
              <span
                className={`grid size-12 shrink-0 place-items-center rounded-xl border bg-white ${task.iconCls}`}
              >
                <task.icon className="size-6" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[18px] font-bold leading-tight text-ink">{task.title}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-extrabold tabular ${task.badgeCls}`}>
                    {task.stat}
                  </span>
                </div>
                <p className={`mt-1 truncate text-[14px] font-medium ${task.text}`}>{task.hint}</p>
              </div>
              <ArrowRight className={`size-5 shrink-0 transition-transform group-hover:translate-x-1 ${task.text}`} />
            </Link>
          ))}
        </div>

        {/* Dishes reused & disposed today */}
        {(reusedBatches.length > 0 || disposedBatches.length > 0) && (
          <section className="space-y-2.5">
            <SectionTitle>{t('home.reusedDisposedTitle')}</SectionTitle>
            <div className="card divide-y divide-stone-100">
              {reusedBatches.map((b) => (
                <div key={`reuse-${b._id}`} className="flex items-center gap-3 px-4 py-3">
                  <Pic src={b.dish?.photo} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold text-ink">{nameOf(b.dish?.name)}</p>
                    <p className="text-[13px] text-orange-700 tabular">
                      {t('dishes.reusedQty', { qty: `${fmtNum(b.reusedQty || b.qty)} ${unitLabel(b.unit)}` })}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-0.5 text-[12px] font-bold text-orange-800">
                    {t('dishes.reusedBadge')}
                  </span>
                </div>
              ))}
              {disposedBatches.map((b) => (
                <div key={`waste-${b._id}`} className="flex items-center gap-3 px-4 py-3">
                  <Pic src={b.dish?.photo} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold text-ink">{nameOf(b.dish?.name)}</p>
                    <p className="text-[13px] text-rose-700 tabular">
                      {t('dishes.wastedQty', { qty: `${fmtNum(b.wastedQty)} ${unitLabel(b.unit)}` })}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-[12px] font-bold text-rose-800">
                    {t('home.dishesDisposed')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Today's recent entries */}
        <section className="pt-2">
          <SectionTitle>{t('home.todayEntries')}</SectionTitle>
          {loading && !entries ? (
            <SkeletonList rows={3} />
          ) : recentEntries.length === 0 ? (
            <p className="rounded-2xl border border-stone-200 bg-white px-5 py-6 text-center text-[17px] text-stone-500">
              {t('common.nothingYet')}
            </p>
          ) : (
            <div className="card divide-y divide-stone-100">
              {recentEntries.map((e) => {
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
