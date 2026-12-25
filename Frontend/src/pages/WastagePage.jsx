import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { get } from '../lib/api'
import { fmtMoney, fmtNum, fmtTime } from '../lib/format'
import { useFetch, useName } from '../lib/hooks'
import { WasteForm } from '../components/WasteForm'
import {
  Container,
  Page,
  PageHeader,
  Pic,
  SectionTitle,
} from '../components/ui'

export default function WastagePage() {
  const { t, i18n } = useTranslation()
  const { version } = useData()
  const nameOf = useName()

  const { data: todayList } = useFetch(() => get('/entries', { type: 'wastage', limit: 50 }), [version])
  const activeToday = useMemo(() => (todayList || []).filter((e) => !e.voided), [todayList])

  return (
    <Page accent="waste">
      <PageHeader icon={Trash2} title={t('wastage.title')} subtitle={t('wastage.subtitle')} />

      <Container className="space-y-6">
        <div className="card p-4 sm:p-5">
          <WasteForm />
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
                      <p className="text-[17px] font-bold text-ink">
                        {nameOf(line?.item?.name)} · {fmtNum(line?.qty)} {t(`units.${line?.item?.unit || 'kg'}`)}
                      </p>
                      <p className="text-[14px] text-stone-500">
                        {fmtTime(e.date, i18n.language)} · {e.user?.name}
                        {e.note ? ` · ${e.note}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {e.reason && (
                        <span className="rounded-full bg-rose-100 px-3 py-0.5 text-[13px] font-bold text-rose-800">
                          {t(`wastage.reasons.${e.reason}`)}
                        </span>
                      )}
                      {e.total > 0 && (
                        <span className="text-[13px] font-bold text-stone-600 tabular">{fmtMoney(e.total)}</span>
                      )}
                    </div>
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
