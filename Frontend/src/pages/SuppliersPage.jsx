import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Phone, Plus, Trash2, TrendingUp, Truck } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { HeaderTabAction } from '../components/Navbar'
import { del, get, post, put } from '../lib/api'
import { fmtDate, fmtMoney, fmtNum, fmtShortDay } from '../lib/format'
import { useFetch, useName, usePrefersReducedMotion, useSaveState } from '../lib/hooks'
import { Container, Empty, Field, Page, PageHeader, SaveButton, SectionTitle, Sheet, Skeleton } from '../components/ui'

export default function SuppliersPage() {
  const { t, i18n } = useTranslation()
  const { suppliers, items, refresh, version } = useData()
  const toast = useToast()
  const nameOf = useName()
  const reduce = usePrefersReducedMotion()
  const [saveState, runSave] = useSaveState()

  const [selectedItemId, setSelectedItemId] = useState('')
  const activeItemId = selectedItemId || items[0]?._id || ''

  const { data: history, loading } = useFetch(
    () => (activeItemId ? get('/reports/supplier-prices', { item: activeItemId }) : Promise.resolve([])),
    [activeItemId, version],
  )

  const [editing, setEditing] = useState(null) // null | 'new' | Supplier
  const [form, setForm] = useState({ name: '', phone: '', notes: '' })
  const [err, setErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const openNew = () => {
    setEditing('new')
    setForm({ name: '', phone: '', notes: '' })
    setErr('')
    setConfirmDel(false)
  }

  const openEdit = (s) => {
    setEditing(s)
    setForm({ name: s.name || '', phone: s.phone || '', notes: s.notes || '' })
    setErr('')
    setConfirmDel(false)
  }

  const saveSupplier = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) return setErr(t('suppliers.nameRequired'))
    const payload = { name: form.name.trim(), phone: form.phone.trim(), notes: form.notes.trim() }
    await runSave(async () => {
      if (editing === 'new') await post('/suppliers', payload)
      else await put(`/suppliers/${editing._id}`, payload)
      setEditing(null)
      await refresh()
      toast.success(t('suppliers.saved'))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const deleteSupplier = async () => {
    if (!confirmDel) return setConfirmDel(true)
    try {
      await del(`/suppliers/${editing._id}`)
      setEditing(null)
      await refresh()
      toast.success(t('suppliers.removed'))
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    }
  }

  const rows = useMemo(() => history || [], [history])
  const stats = useMemo(() => {
    if (!rows.length) return null
    const prices = rows.map((r) => r.unitPrice)
    return {
      latest: prices[0],
      lowest: Math.min(...prices),
      highest: Math.max(...prices),
    }
  }, [rows])

  const chartData = useMemo(
    () =>
      [...rows].reverse().map((r) => ({
        date: fmtShortDay(r.date, i18n.language),
        price: r.unitPrice,
        supplier: r.supplier?.name || t('purchases.noSupplier'),
      })),
    [rows, i18n.language, t],
  )

  return (
    <Page accent="report">
      <HeaderTabAction>
        <button type="button" onClick={openNew} data-accent="report" className="btn-accent min-h-9 px-3.5 text-[14px]">
          <Plus className="size-4" />
          {t('suppliers.addSupplier')}
        </button>
      </HeaderTabAction>

      <PageHeader
        icon={Truck}
        title={t('suppliers.title')}
        subtitle={t('suppliers.subtitle')}
        actions={
          <button type="button" onClick={openNew} className="btn-accent lg:hidden">
            <Plus className="size-5" />
            {t('suppliers.addSupplier')}
          </button>
        }
      />

      <Container className="space-y-6">
        {/* Supplier cards */}
        <section>
          <SectionTitle>{t('suppliers.list')}</SectionTitle>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {suppliers.map((s) => (
              <div key={s._id} className="card flex flex-col justify-between gap-3 p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[19px] font-bold text-ink">{s.name}</h3>
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      className="grid size-10 shrink-0 place-items-center rounded-xl text-stone-500 hover:bg-stone-100"
                      aria-label={t('common.edit')}
                    >
                      <Pencil className="size-4" />
                    </button>
                  </div>
                  {s.phone && <p className="mt-1 text-[16px] font-semibold text-indigo-700 tabular">{s.phone}</p>}
                  {s.notes && <p className="mt-1 text-[14px] text-stone-500">{s.notes}</p>}
                </div>

                {s.phone && (
                  <a href={`tel:${s.phone.replace(/\s+/g, '')}`} className="btn-soft min-h-11 text-[15px]">
                    <Phone className="size-4" />
                    {t('suppliers.call')}
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Price history */}
        <section className="card space-y-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[20px] font-bold text-ink">{t('suppliers.priceHistory')}</h2>
            <select
              value={activeItemId}
              onChange={(e) => setSelectedItemId(e.target.value)}
              className="input w-full sm:w-72"
              aria-label={t('suppliers.pickItem')}
            >
              {items.map((it) => (
                <option key={it._id} value={it._id}>
                  {nameOf(it.name)} ({t(`units.${it.unit}`)})
                </option>
              ))}
            </select>
          </div>

          {stats && (
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[13px] font-semibold text-stone-500">{t('suppliers.latest')}</p>
                <p className="text-[22px] font-extrabold text-indigo-700 tabular">{fmtMoney(stats.latest)}</p>
              </div>
              <div className="rounded-xl bg-emerald-50/70 p-3">
                <p className="text-[13px] font-semibold text-emerald-700">{t('suppliers.lowest')}</p>
                <p className="text-[22px] font-extrabold text-emerald-800 tabular">{fmtMoney(stats.lowest)}</p>
              </div>
              <div className="rounded-xl bg-rose-50/70 p-3">
                <p className="text-[13px] font-semibold text-rose-700">{t('suppliers.highest')}</p>
                <p className="text-[22px] font-extrabold text-rose-800 tabular">{fmtMoney(stats.highest)}</p>
              </div>
            </div>
          )}

          {loading ? (
            <Skeleton className="h-60 w-full rounded-xl" />
          ) : rows.length === 0 ? (
            <Empty icon={TrendingUp}>{t('suppliers.noHistory')}</Empty>
          ) : (
            <>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: '#57534e', fontSize: 13 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tickFormatter={(v) => `₹${v}`}
                      tick={{ fill: '#57534e', fontSize: 13 }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                    />
                    <Tooltip
                      formatter={(val) => [fmtMoney(val), t('common.price')]}
                      contentStyle={{ borderRadius: 12, border: '1px solid #e7e5e4', fontSize: 15 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="price"
                      stroke="#4f46e5"
                      strokeWidth={3}
                      dot={{ r: 4, fill: '#4f46e5' }}
                      isAnimationActive={!reduce}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[15px]">
                  <thead className="border-b border-stone-200 text-stone-500">
                    <tr>
                      <th className="py-2.5 pr-3">{t('common.date')}</th>
                      <th className="py-2.5 pr-3">{t('common.supplier')}</th>
                      <th className="py-2.5 pr-3 text-right">{t('common.qty')}</th>
                      <th className="py-2.5 text-right">{t('common.price')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 tabular">
                    {rows.slice(0, 20).map((r, i) => (
                      <tr key={i}>
                        <td className="py-2.5 pr-3 font-medium text-ink">{fmtDate(r.date, i18n.language)}</td>
                        <td className="py-2.5 pr-3 text-stone-600">{r.supplier?.name || t('purchases.noSupplier')}</td>
                        <td className="py-2.5 pr-3 text-right text-stone-600">
                          {fmtNum(r.qty)} {t(`units.${r.item?.unit || 'kg'}`)}
                        </td>
                        <td className="py-2.5 text-right font-bold text-ink">{fmtMoney(r.unitPrice)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </Container>

      <Sheet
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? t('suppliers.addSupplier') : t('suppliers.editSupplier')}
      >
        <form onSubmit={saveSupplier} className="space-y-4">
          <Field label={t('common.name')}>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
          </Field>
          <Field label={t('common.phone')}>
            <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input" placeholder="+91 98431 27645" />
          </Field>
          <Field label={`${t('common.note')} (${t('common.optional')})`}>
            <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="input" />
          </Field>

          {err && <p className="text-[15px] font-semibold text-brand-600">⚠ {err}</p>}

          <SaveButton state={saveState}>{t('common.save')}</SaveButton>

          {editing && editing !== 'new' && (
            <button type="button" onClick={deleteSupplier} className="btn-ghost w-full text-rose-700 hover:bg-rose-50">
              <Trash2 className="size-4" />
              {confirmDel ? t('stock.removeConfirm') : t('common.delete')}
            </button>
          )}
        </form>
      </Sheet>
    </Page>
  )
}
