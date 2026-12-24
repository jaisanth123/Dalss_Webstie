import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarCheck, ChevronLeft, ChevronRight, Users } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { get, put } from '../lib/api'
import { addDays, fmtDate, isoDay } from '../lib/format'
import { useFetch } from '../lib/hooks'
import { Container, Empty, Page, PageHeader, SkeletonList } from '../components/ui'

const STATUS_OPTIONS = [
  { value: 'present', active: 'border-emerald-600 text-emerald-700 ring-1 ring-emerald-600', idle: 'border-stone-200 text-stone-600 hover:border-emerald-400 hover:text-emerald-700' },
  { value: 'half', active: 'border-amber-600 text-amber-700 ring-1 ring-amber-600', idle: 'border-stone-200 text-stone-600 hover:border-amber-400 hover:text-amber-700' },
  { value: 'absent', active: 'border-rose-600 text-rose-700 ring-1 ring-rose-600', idle: 'border-stone-200 text-stone-600 hover:border-rose-400 hover:text-rose-700' },
  { value: 'leave', active: 'border-indigo-600 text-indigo-700 ring-1 ring-indigo-600', idle: 'border-stone-200 text-stone-600 hover:border-indigo-400 hover:text-indigo-700' },
]

export default function AttendancePage() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const [date, setDate] = useState(() => isoDay())
  const [savingId, setSavingId] = useState(null)

  const { data, loading, reload } = useFetch(() => get('/attendance', { date }), [date])
  const today = isoDay()

  const shiftDate = (delta) => {
    const next = isoDay(addDays(new Date(`${date}T12:00:00`), delta))
    if (next <= today) setDate(next)
  }

  const markStatus = async (row, status) => {
    setSavingId(row.user._id)
    try {
      await put('/attendance', {
        userId: row.user._id,
        date,
        status,
        checkIn: row.checkIn || (status === 'present' || status === 'half' ? new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : ''),
        checkOut: row.checkOut || '',
        note: row.note || '',
      })
      await reload()
      toast.success(t('attendance.saved'))
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    } finally {
      setSavingId(null)
    }
  }

  const summary = data?.summary || { total: 0, present: 0, half: 0, absent: 0, leave: 0 }
  const rows = data?.rows || []

  return (
    <Page accent="core">
      <PageHeader
        icon={CalendarCheck}
        title={t('attendance.title')}
        subtitle={t('attendance.subtitle')}
        actions={
          <div className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white p-1">
            <button
              type="button"
              onClick={() => shiftDate(-1)}
              className="grid size-10 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 hover:text-ink"
              aria-label="Previous day"
            >
              <ChevronLeft className="size-5" />
            </button>
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="h-10 bg-transparent px-2 text-[15px] font-semibold text-ink outline-none"
              aria-label={t('common.date')}
            />
            <button
              type="button"
              disabled={date >= today}
              onClick={() => shiftDate(1)}
              className="grid size-10 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 hover:text-ink disabled:opacity-35"
              aria-label="Next day"
            >
              <ChevronRight className="size-5" />
            </button>
            {date !== today && (
              <button
                type="button"
                onClick={() => setDate(today)}
                className="rounded-lg border border-brand-200 px-3 py-1.5 text-[14px] font-semibold text-brand-700 hover:border-brand-500"
              >
                {t('common.today')}
              </button>
            )}
          </div>
        }
      />

      <Container className="space-y-5">
        {/* Summary strip — clean white cards with thin colored outlines */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-emerald-300 bg-white p-4">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-stone-500">{t('attendance.present')}</p>
            <p className="mt-1 text-[26px] font-extrabold text-emerald-700 tabular">{summary.present}</p>
          </div>
          <div className="rounded-2xl border border-amber-300 bg-white p-4">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-stone-500">{t('attendance.half')}</p>
            <p className="mt-1 text-[26px] font-extrabold text-amber-700 tabular">{summary.half}</p>
          </div>
          <div className="rounded-2xl border border-rose-300 bg-white p-4">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-stone-500">{t('attendance.absent')}</p>
            <p className="mt-1 text-[26px] font-extrabold text-rose-700 tabular">{summary.absent}</p>
          </div>
          <div className="rounded-2xl border border-indigo-300 bg-white p-4">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-stone-500">{t('attendance.leave')}</p>
            <p className="mt-1 text-[26px] font-extrabold text-indigo-700 tabular">{summary.leave}</p>
          </div>
        </div>

        <p className="text-[14px] font-semibold text-stone-500">
          {fmtDate(`${date}T12:00:00`, i18n.language)} · {rows.length} {t('nav.staff')}
        </p>

        {loading && !data ? (
          <SkeletonList rows={4} />
        ) : rows.length === 0 ? (
          <Empty icon={Users}>{t('attendance.noStaff')}</Empty>
        ) : (
          <div className="space-y-2.5">
            {rows.map((row) => (
              <div
                key={row.user._id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-[17px] font-bold text-white"
                    style={{ backgroundColor: row.user.color || '#dd2a27' }}
                  >
                    {row.user.name?.[0]?.toUpperCase() || '?'}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[17px] font-bold text-ink">{row.user.name}</p>
                    <p className="text-[13px] text-stone-500">
                      {t(`roles.${row.user.role}`)}
                      {row.checkIn ? ` · ${t('attendance.in')} ${row.checkIn}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {STATUS_OPTIONS.map((opt) => {
                    const isSelected = row.status === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={savingId === row.user._id}
                        onClick={() => markStatus(row, opt.value)}
                        className={`min-h-10 rounded-xl border bg-white px-3.5 text-[14px] font-semibold transition ${
                          isSelected ? opt.active : opt.idle
                        }`}
                        aria-pressed={isSelected}
                      >
                        {t(`attendance.${opt.value}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Container>
    </Page>
  )
}
