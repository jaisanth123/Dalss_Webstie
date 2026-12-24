import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BarChart3, ChevronDown, ChevronUp, FileSpreadsheet, FileText } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import * as XLSX from 'xlsx'
import { useData } from '../context/DataContext'
import { get } from '../lib/api'
import { addDays, fmtDate, fmtMoney, fmtShortDay, isoDay } from '../lib/format'
import { useFetch, usePrefersReducedMotion } from '../lib/hooks'
import { DateRangeBar } from '../components/DateRangeBar'
import { Container, Empty, Page, PageHeader, SectionTitle, Skeleton } from '../components/ui'

const CATS = ['meat', 'vegetables', 'groceries', 'dairy']

export default function DailyCostReportPage() {
  const { t, i18n } = useTranslation()
  const { version } = useData()
  const reduce = usePrefersReducedMotion()

  const [range, setRange] = useState(() => ({
    preset: 'd7',
    from: isoDay(addDays(new Date(), -6)),
    to: isoDay(),
  }))
  const [expandedDay, setExpandedDay] = useState(null)

  const { data, loading } = useFetch(
    () => get('/reports/daily-cost', { from: range.from, to: range.to }),
    [range.from, range.to, version],
  )

  const days = data?.days || []
  const totals = data?.totals || { bought: 0, used: 0, wasted: 0 }
  const wastePct = totals.used + totals.wasted > 0 ? ((totals.wasted / (totals.used + totals.wasted)) * 100).toFixed(1) : '0.0'

  const chartData = days.map((d) => ({
    ...d,
    label: fmtShortDay(`${d.date}T12:00:00+05:30`, i18n.language),
  }))

  const exportPDF = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
    doc.setFontSize(18)
    doc.text('Dalss Time Park Restaurant & Cafe', 40, 44)
    doc.setFontSize(12)
    doc.setTextColor(90)
    doc.text(`Daily Cost Report (${range.from} to ${range.to})`, 40, 64)

    autoTable(doc, {
      startY: 84,
      head: [['Date', 'Bought (INR)', 'Used (INR)', 'Wasted (INR)']],
      body: [
        ...days.map((d) => [d.date, d.bought.toFixed(2), d.used.toFixed(2), d.wasted.toFixed(2)]),
        ['TOTAL', totals.bought.toFixed(2), totals.used.toFixed(2), totals.wasted.toFixed(2)],
      ],
      headStyles: { fillColor: [79, 70, 229] },
      footStyles: { fontStyle: 'bold' },
    })

    doc.save(`dalss-daily-cost-${range.from}-to-${range.to}.pdf`)
  }

  const exportExcel = () => {
    const summaryRows = days.map((d) => ({
      Date: d.date,
      'Bought (₹)': d.bought,
      'Used (₹)': d.used,
      'Wasted (₹)': d.wasted,
    }))
    summaryRows.push({ Date: 'TOTAL', 'Bought (₹)': totals.bought, 'Used (₹)': totals.used, 'Wasted (₹)': totals.wasted })

    const catRows = []
    for (const d of days) {
      for (const c of CATS) {
        const v = d.byCategory?.[c] || { bought: 0, used: 0, wasted: 0 }
        catRows.push({ Date: d.date, Category: c, 'Bought (₹)': v.bought, 'Used (₹)': v.used, 'Wasted (₹)': v.wasted })
      }
    }

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Daily Summary')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catRows), 'By Category')
    XLSX.writeFile(wb, `dalss-daily-cost-${range.from}-to-${range.to}.xlsx`)
  }

  return (
    <Page accent="report">
      <PageHeader
        icon={BarChart3}
        title={t('report.title')}
        subtitle={t('report.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeBar {...range} onChange={setRange} />
            <button type="button" onClick={exportPDF} disabled={!days.length} className="btn-ghost min-h-11 px-3.5 text-[15px]">
              <FileText className="size-4 text-rose-600" />
              {t('report.exportPdf')}
            </button>
            <button type="button" onClick={exportExcel} disabled={!days.length} className="btn-ghost min-h-11 px-3.5 text-[15px]">
              <FileSpreadsheet className="size-4 text-emerald-600" />
              {t('report.exportExcel')}
            </button>
          </div>
        }
      />

      <Container className="space-y-6">
        {/* Summary totals */}
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <div className="card p-4">
            <p className="text-[14px] font-semibold text-stone-500">{t('common.bought')}</p>
            <p className="mt-1 text-[26px] font-extrabold text-saffron-700 tabular">{fmtMoney(totals.bought, true)}</p>
          </div>
          <div className="card p-4">
            <p className="text-[14px] font-semibold text-stone-500">{t('common.used')}</p>
            <p className="mt-1 text-[26px] font-extrabold text-emerald-700 tabular">{fmtMoney(totals.used, true)}</p>
          </div>
          <div className="card p-4">
            <p className="text-[14px] font-semibold text-stone-500">{t('common.wasted')}</p>
            <p className="mt-1 text-[26px] font-extrabold text-rose-700 tabular">{fmtMoney(totals.wasted, true)}</p>
          </div>
          <div className="card p-4">
            <p className="text-[14px] font-semibold text-stone-500">{t('report.wastePct')}</p>
            <p className="mt-1 text-[26px] font-extrabold text-indigo-700 tabular">{wastePct}%</p>
          </div>
        </div>

        {/* Grouped bar chart */}
        <div className="card p-5">
          <SectionTitle>{t('report.perDay')}</SectionTitle>
          {loading && !data ? (
            <Skeleton className="h-72 w-full rounded-xl" />
          ) : days.length === 0 ? (
            <Empty icon={BarChart3}>{t('report.noData')}</Empty>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#57534e', fontSize: 13 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                    tick={{ fill: '#57534e', fontSize: 13 }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    formatter={(val, name) => [fmtMoney(val), name]}
                    contentStyle={{ borderRadius: 12, border: '1px solid #e7e5e4', fontSize: 15 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 14 }} />
                  <Bar dataKey="bought" name={t('common.bought')} fill="#e07e0c" radius={[6, 6, 0, 0]} isAnimationActive={!reduce} />
                  <Bar dataKey="used" name={t('common.used')} fill="#16a34a" radius={[6, 6, 0, 0]} isAnimationActive={!reduce} />
                  <Bar dataKey="wasted" name={t('common.wasted')} fill="#e11d48" radius={[6, 6, 0, 0]} isAnimationActive={!reduce} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Expandable daily breakdown by category */}
        {days.length > 0 && (
          <div className="card overflow-hidden">
            <div className="border-b border-stone-100 bg-stone-50 px-4 py-3 text-[14px] font-bold uppercase tracking-wide text-stone-500">
              {t('report.byCategory')}
            </div>
            <div className="divide-y divide-stone-100">
              {[...days].reverse().map((d) => {
                const open = expandedDay === d.date
                return (
                  <div key={d.date}>
                    <button
                      type="button"
                      onClick={() => setExpandedDay(open ? null : d.date)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-4 text-left hover:bg-stone-50"
                    >
                      <span className="text-[17px] font-bold text-ink">
                        {fmtDate(`${d.date}T12:00:00+05:30`, i18n.language)}
                      </span>
                      <div className="flex flex-wrap items-center gap-4 text-[15px] tabular">
                        <span className="font-semibold text-saffron-700">
                          {t('common.bought')}: {fmtMoney(d.bought, true)}
                        </span>
                        <span className="font-semibold text-emerald-700">
                          {t('common.used')}: {fmtMoney(d.used, true)}
                        </span>
                        <span className="font-semibold text-rose-700">
                          {t('common.wasted')}: {fmtMoney(d.wasted, true)}
                        </span>
                        {open ? <ChevronUp className="size-5 text-stone-400" /> : <ChevronDown className="size-5 text-stone-400" />}
                      </div>
                    </button>

                    {open && (
                      <div className="grid grid-cols-1 gap-2.5 bg-stone-50/70 px-4 pb-4 pt-1 sm:grid-cols-2 lg:grid-cols-4">
                        {CATS.map((c) => {
                          const v = d.byCategory?.[c] || { bought: 0, used: 0, wasted: 0 }
                          return (
                            <div key={c} className="rounded-xl border border-stone-200 bg-white p-3 text-[15px]">
                              <p className="font-bold text-ink">{t(`categories.${c}`)}</p>
                              <div className="mt-1.5 space-y-0.5 tabular">
                                <p className="flex justify-between">
                                  <span className="text-stone-500">{t('common.bought')}</span>
                                  <span className="font-semibold text-saffron-700">{fmtMoney(v.bought, true)}</span>
                                </p>
                                <p className="flex justify-between">
                                  <span className="text-stone-500">{t('common.used')}</span>
                                  <span className="font-semibold text-emerald-700">{fmtMoney(v.used, true)}</span>
                                </p>
                                <p className="flex justify-between">
                                  <span className="text-stone-500">{t('common.wasted')}</span>
                                  <span className="font-semibold text-rose-700">{fmtMoney(v.wasted, true)}</span>
                                </p>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </Container>
    </Page>
  )
}
