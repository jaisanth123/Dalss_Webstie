import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flame,
  IndianRupee,
  LayoutDashboard,
  Package,
  ShoppingBasket,
  Trash2,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useData } from '../context/DataContext'
import { get } from '../lib/api'
import { addDays, fmtMoney, fmtNum, fmtShortDay, fmtTime, isoDay } from '../lib/format'
import { useFetch, useName, usePrefersReducedMotion } from '../lib/hooks'
import { DateRangeBar } from '../components/DateRangeBar'
import { PurchaseBillForm } from '../components/PurchaseBill'
import { WasteForm } from '../components/WasteForm'
import DashboardDishCard from '../components/DashboardDishCard'
import DashboardMessages from '../components/DashboardMessages'
import {
  Container,
  CountUp,
  Page,
  PageHeader,
  Pic,
  SectionTitle,
  Sheet,
  Skeleton,
  SkeletonList,
} from '../components/ui'

export default function DashboardPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { version } = useData()
  const nameOf = useName()
  const reduce = usePrefersReducedMotion()

  const [billOpen, setBillOpen] = useState(false)
  const [wasteOpen, setWasteOpen] = useState(false)
  const [range, setRange] = useState(() => ({
    preset: 'd7',
    from: isoDay(addDays(new Date(), -6)),
    to: isoDay(),
  }))

  const { data, loading } = useFetch(
    () => get('/reports/dashboard', { from: range.from, to: range.to }),
    [range.from, range.to, version],
  )

  const chartData = (data?.spendByDay || []).map((d) => ({
    ...d,
    label: fmtShortDay(`${d.date}T12:00:00+05:30`, i18n.language),
  }))

  const lowStock = data?.lowStock || []
  const recent = data?.recent || []

  const openBill = () => {
    if (window.matchMedia('(min-width: 640px)').matches) {
      setBillOpen(true)
    } else {
      navigate('/purchases')
    }
  }

  const openWaste = () => {
    if (window.matchMedia('(min-width: 640px)').matches) {
      setWasteOpen(true)
    } else {
      navigate('/wastage')
    }
  }

  return (
    <Page accent="report">
      <PageHeader
        icon={LayoutDashboard}
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        actions={<DateRangeBar {...range} onChange={setRange} />}
      />

      <Container className="space-y-6">
        {/* Quick action stats card above the KPI row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={openBill}
            className="card card-lift group relative overflow-hidden border-saffron-300 bg-gradient-to-br from-saffron-50/90 via-white to-white p-5 text-left hover:border-saffron-500"
          >
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold text-saffron-800">{t('purchases.takeBill')}</span>
              <span className="grid size-10 place-items-center rounded-xl bg-saffron-500 text-white shadow-xs transition-transform duration-200 group-hover:scale-105">
                <ShoppingBasket className="size-5" />
              </span>
            </div>
            <p className="mt-2 text-[22px] font-extrabold tracking-tight text-ink">{t('purchases.newBill')}</p>
            <p className="mt-1 line-clamp-1 text-[13px] text-stone-600">{t('purchases.takeBillHint')}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-[14px] font-bold text-saffron-700 group-hover:translate-x-0.5 transition-transform">
              + {t('purchases.newBill')} <ArrowRight className="size-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={openWaste}
            className="card card-lift group relative overflow-hidden border-rose-300 bg-gradient-to-br from-rose-50/90 via-white to-white p-5 text-left hover:border-rose-500"
          >
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold text-rose-800">{t('wastage.title')}</span>
              <span className="grid size-10 place-items-center rounded-xl bg-rose-600 text-white shadow-xs transition-transform duration-200 group-hover:scale-105">
                <Trash2 className="size-5" />
              </span>
            </div>
            <p className="mt-2 text-[22px] font-extrabold tracking-tight text-ink">{t('wastage.markWaste')}</p>
            <p className="mt-1 line-clamp-1 text-[13px] text-stone-600">{t('wastage.markWasteHint')}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-[14px] font-bold text-rose-700 group-hover:translate-x-0.5 transition-transform">
              + {t('wastage.markWaste')} <ArrowRight className="size-4" />
            </span>
          </button>

          <DashboardDishCard />
        </div>

        <DashboardMessages />

        {/* Top KPI cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {loading && !data ? (
            [0, 1, 2, 3].map((i) => (
              <div key={i} className="card space-y-3 p-5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-9 w-36" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))
          ) : (
            <>
              <div className="card border-indigo-200 p-5">
                <div className="flex items-center justify-between text-stone-500">
                  <span className="text-[15px] font-semibold">{t('dashboard.stockValue')}</span>
                  <span className="grid size-10 place-items-center rounded-xl border border-indigo-200 bg-white text-indigo-600">
                    <Package className="size-5" />
                  </span>
                </div>
                <p className="mt-2 text-[30px] font-extrabold tracking-tight text-ink">
                  <CountUp value={data?.stockValue || 0} format={(v) => fmtMoney(v, true)} />
                </p>
                <p className="mt-1 text-[14px] text-stone-500">
                  {t('dashboard.itemsTracked', { count: data?.itemsCount || 0 })}
                </p>
              </div>

              <div className="card border-saffron-200 p-5">
                <div className="flex items-center justify-between text-stone-500">
                  <span className="text-[15px] font-semibold">
                    {range.preset === 'today' ? t('dashboard.todaySpend') : t('dashboard.rangeSpend')}
                  </span>
                  <span className="grid size-10 place-items-center rounded-xl border border-saffron-200 bg-white text-saffron-600">
                    <IndianRupee className="size-5" />
                  </span>
                </div>
                <p className="mt-2 text-[30px] font-extrabold tracking-tight text-ink">
                  <CountUp
                    value={range.preset === 'today' ? data?.todaySpend || 0 : data?.rangeSpend || 0}
                    format={(v) => fmtMoney(v, true)}
                  />
                </p>
                <p className="mt-1 text-[14px] text-stone-500 tabular">
                  {t('dashboard.todaySpend')}: {fmtMoney(data?.todaySpend || 0, true)}
                </p>
              </div>

              <Link
                to="/stock"
                className={`card card-lift p-5 ${lowStock.length > 0 ? 'border-amber-400' : 'border-emerald-200'}`}
              >
                <div className="flex items-center justify-between text-stone-600">
                  <span className="text-[15px] font-semibold">{t('dashboard.lowItems')}</span>
                  <span
                    className={`grid size-10 place-items-center rounded-xl border bg-white ${
                      lowStock.length > 0 ? 'border-amber-400 text-amber-600' : 'border-emerald-300 text-emerald-600'
                    }`}
                  >
                    {lowStock.length > 0 ? <AlertTriangle className="size-5" /> : <CheckCircle2 className="size-5" />}
                  </span>
                </div>
                <p className="mt-2 text-[30px] font-extrabold tracking-tight text-ink">
                  <CountUp value={lowStock.length} format={(v) => Math.round(v)} />
                </p>
                <p className="mt-1 inline-flex items-center gap-1 text-[14px] font-semibold text-amber-800">
                  {t('nav.stock')} <ArrowRight className="size-4" />
                </p>
              </Link>

              <div className="card border-emerald-200 p-5">
                <div className="flex items-center justify-between text-stone-500">
                  <span className="text-[15px] font-semibold">{t('dashboard.usedToday')}</span>
                  <span className="grid size-10 place-items-center rounded-xl border border-emerald-200 bg-white text-emerald-600">
                    <Flame className="size-5" />
                  </span>
                </div>
                <p className="mt-2 text-[30px] font-extrabold tracking-tight text-ink">
                  <CountUp value={data?.todayUsedCost || 0} format={(v) => fmtMoney(v, true)} />
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-[14px] font-medium text-rose-700 tabular">
                  <Trash2 className="size-3.5" />
                  {t('dashboard.wasteToday')}: {fmtMoney(data?.todayWasteCost || 0, true)}
                </p>
              </div>
            </>
          )}
        </div>

        {/* 7-day spend chart + Low-stock list */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="card p-5 lg:col-span-3">
            <SectionTitle
              right={
                <Link to="/report" className="text-[15px] font-semibold text-indigo-600 hover:underline">
                  {t('nav.report')} →
                </Link>
              }
            >
              {t('dashboard.spendChart')}
            </SectionTitle>
            {loading && !data ? (
              <Skeleton className="h-64 w-full rounded-xl" />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#57534e', fontSize: 13 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tickFormatter={(v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                      tick={{ fill: '#57534e', fontSize: 13 }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                    />
                    <Tooltip
                      formatter={(val) => [fmtMoney(val), t('common.bought')]}
                      contentStyle={{ borderRadius: 12, border: '1px solid #e7e5e4', fontSize: 15 }}
                    />
                    <Bar
                      dataKey="amount"
                      fill="#4f46e5"
                      radius={[8, 8, 0, 0]}
                      maxBarSize={44}
                      isAnimationActive={!reduce}
                      animationDuration={450}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="card p-5 lg:col-span-2">
            <SectionTitle
              right={
                <Link to="/stock" className="text-[15px] font-semibold text-indigo-600 hover:underline">
                  {t('nav.stock')} →
                </Link>
              }
            >
              {t('dashboard.lowTitle')}
            </SectionTitle>
            {loading && !data ? (
              <SkeletonList rows={3} />
            ) : lowStock.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-emerald-700">
                <CheckCircle2 className="size-10" />
                <p className="text-[16px] font-semibold">{t('dashboard.allGood')}</p>
              </div>
            ) : (
              <div className="max-h-64 divide-y divide-stone-100 overflow-y-auto">
                {lowStock.map((it) => (
                  <div key={it._id} className="flex items-center gap-3 py-2.5">
                    <Pic src={it.photo} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[16px] font-bold text-ink">{nameOf(it.name)}</p>
                      <p className="text-[13px] text-stone-500 tabular">
                        {t('dashboard.reorderAt', { qty: `${fmtNum(it.reorderLevel)} ${t(`units.${it.unit}`)}` })}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-[15px] font-extrabold text-amber-800 tabular">
                      {fmtNum(it.stock)} {t(`units.${it.unit}`)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Latest entries */}
        <section>
          <SectionTitle>{t('dashboard.recent')}</SectionTitle>
          {loading && !data ? (
            <SkeletonList rows={4} />
          ) : recent.length === 0 ? (
            <p className="card p-6 text-center text-stone-500">{t('common.nothingYet')}</p>
          ) : (
            <div className="card divide-y divide-stone-100">
              {recent.map((e) => {
                const badgeCls = {
                  purchase: 'bg-saffron-100 text-saffron-700',
                  usage: 'bg-emerald-100 text-emerald-800',
                  dish: 'bg-emerald-100 text-emerald-800',
                  wastage: 'bg-rose-100 text-rose-800',
                  adjustment: 'bg-indigo-100 text-indigo-800',
                }[e.type]

                const summary =
                  e.type === 'dish' && e.dish
                    ? `${nameOf(e.dish.name)} × ${fmtNum(e.portions)}`
                    : e.lines
                        ?.slice(0, 3)
                        .map((l) => `${nameOf(l.item?.name)} (${fmtNum(l.qty)} ${t(`units.${l.item?.unit || 'kg'}`)})`)
                        .join(', ') + (e.lines?.length > 3 ? ` +${e.lines.length - 3}` : '')

                return (
                  <div key={e._id} className="flex items-center gap-3 px-4 py-3.5">
                    <Pic src={e.dish?.photo || e.lines?.[0]?.item?.photo} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-lg px-2 py-0.5 text-[13px] font-bold ${badgeCls}`}>
                          {t(`entryTypes.${e.type}`)}
                        </span>
                        <span className="text-[14px] text-stone-500">
                          {fmtShortDay(e.date, i18n.language)} · {fmtTime(e.date, i18n.language)} · {e.user?.name}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[16px] font-semibold text-ink">{summary}</p>
                    </div>
                    <span className="shrink-0 text-[16px] font-bold text-stone-700 tabular">{fmtMoney(e.total)}</span>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </Container>

      <Sheet open={billOpen} onClose={() => setBillOpen(false)} title={t('purchases.newBill')} wide>
        <div data-accent="purchase">
          <PurchaseBillForm compact onSaved={() => setBillOpen(false)} />
        </div>
      </Sheet>

      <Sheet open={wasteOpen} onClose={() => setWasteOpen(false)} title={t('wastage.markWaste')} wide>
        <div data-accent="waste">
          <WasteForm onSaved={() => setWasteOpen(false)} />
        </div>
      </Sheet>
    </Page>
  )
}
