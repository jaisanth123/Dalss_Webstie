import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useData } from '../context/DataContext'
import { get } from '../lib/api'
import { fmtMoney, fmtNum, fmtTime } from '../lib/format'
import { useFetch, useName } from '../lib/hooks'
import { PurchaseBillForm } from '../components/PurchaseBill'
import {
  Container,
  Page,
  PageHeader,
  Pic,
  SectionTitle,
  SkeletonList,
} from '../components/ui'

export default function PurchasesPage() {
  const { t, i18n } = useTranslation()
  const { version } = useData()
  const nameOf = useName()

  const { data: todayList, loading } = useFetch(() => get('/entries', { type: 'purchase', limit: 50 }), [version])

  const activeToday = useMemo(() => (todayList || []).filter((e) => !e.voided), [todayList])
  const todayTotal = useMemo(() => activeToday.reduce((s, e) => s + (e.total || 0), 0), [activeToday])

  return (
    <Page accent="purchase">
      <PageHeader
        title={t('purchases.title')}
        actions={
          <div className="rounded-xl border border-saffron-300 bg-white px-3.5 py-1 text-right">
            <span className="mr-2 text-[12px] font-semibold uppercase text-stone-500">{t('purchases.todayTotal')}</span>
            <span className="text-[17px] font-extrabold text-saffron-700 tabular">{fmtMoney(todayTotal)}</span>
          </div>
        }
      />

      <Container className="space-y-6">
        <div className="card p-4 sm:p-5">
          <h2 className="mb-3 text-[19px] font-bold text-ink">{t('purchases.newBill')}</h2>
          <PurchaseBillForm />
        </div>

        {/* Bought today list */}
        <section>
          <SectionTitle>{t('purchases.boughtToday')}</SectionTitle>
          {loading && !todayList ? (
            <SkeletonList rows={3} />
          ) : activeToday.length === 0 ? (
            <p className="rounded-2xl border border-stone-200 bg-white px-5 py-6 text-center text-[17px] text-stone-500">
              {t('common.nothingYet')}
            </p>
          ) : (
            <div className="space-y-3">
              {activeToday.map((e) => (
                <div key={e._id} className="card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2">
                    <div className="text-[15px] font-semibold text-stone-600">
                      {e.supplier?.name || t('purchases.noSupplier')} · {fmtTime(e.date, i18n.language)}
                      {e.discount > 0 ? ` · ${t('purchases.discount')}: −${fmtMoney(e.discount)}` : ''}
                    </div>
                    <span className="text-[19px] font-extrabold text-saffron-700 tabular">{fmtMoney(e.total)}</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {e.lines?.map((l, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-[15px] font-medium text-ink tabular"
                      >
                        <Pic src={l.item?.photo} size="xs" />
                        {nameOf(l.item?.name)} · {fmtNum(l.qty)} {t(`units.${l.item?.unit || 'kg'}`)} ({fmtMoney(l.amount)})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </Container>
    </Page>
  )
}
