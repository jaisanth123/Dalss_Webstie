import { useTranslation } from 'react-i18next'
import { addDays, isoDay } from '../lib/format'

/** Date range selector for Manager Dashboard, Stock Levels & Daily Cost Report */
export function DateRangeBar({ preset, from, to, onChange }) {
  const { t } = useTranslation()

  const pickPreset = (p) => {
    const today = isoDay()
    if (p === 'today') onChange({ preset: 'today', from: today, to: today })
    else if (p === 'd7') onChange({ preset: 'd7', from: isoDay(addDays(new Date(), -6)), to: today })
    else if (p === 'd30') onChange({ preset: 'd30', from: isoDay(addDays(new Date(), -29)), to: today })
    else onChange({ preset: 'custom', from, to })
  }

  const presets = ['today', 'd7', 'd30', 'custom']

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
        {presets.map((p) => {
          const active = preset === p
          return (
            <button
              key={p}
              type="button"
              onClick={() => pickPreset(p)}
              className={`min-h-8 rounded-md px-3 text-[13px] font-semibold transition-colors ${
                active ? 'bg-(--accent) text-white' : 'text-stone-600 hover:text-ink'
              }`}
            >
              {t(`dashboard.ranges.${p}`)}
            </button>
          )
        })}
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => onChange({ preset: 'custom', from: e.target.value, to })}
            className="input min-h-9 w-auto px-2.5 text-[14px]"
            aria-label={t('common.from')}
          />
          <span className="text-stone-400">→</span>
          <input
            type="date"
            value={to}
            min={from}
            max={isoDay()}
            onChange={(e) => onChange({ preset: 'custom', from, to: e.target.value })}
            className="input min-h-9 w-auto px-2.5 text-[14px]"
            aria-label={t('common.to')}
          />
        </div>
      )}
    </div>
  )
}
