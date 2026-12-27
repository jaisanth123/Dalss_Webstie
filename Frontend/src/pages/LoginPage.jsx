import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  ArrowRight,
  BarChart3,
  BellRing,
  ChefHat,
  Lock,
  Package,
  ShieldAlert,
  UtensilsCrossed,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { ApiError, mediaUrl } from '../lib/api'
import { LanguageSwitch } from '../components/Navbar'
import { Logo, Sheet } from '../components/ui'

const SHOWCASE = [
  { src: '/food-images/chicken-biryani.jpg', label: 'Chicken Biryani' },
  { src: '/food-images/dosa.jpg', label: 'Dosa' },
  { src: '/food-images/sambar.jpg', label: 'Sambar' },
  { src: '/food-images/filter-coffee.jpg', label: 'Filter Coffee' },
]

function ShowcaseThumb({ src, label, className = '' }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-stone-200/80 bg-stone-100 shadow-sm ${className}`}>
      {!failed ? (
        <img
          src={mediaUrl(src)}
          alt={label}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <div className="grid size-full place-items-center text-stone-300">
          <UtensilsCrossed className="size-10" />
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/25 to-transparent px-3 py-2">
        <p className="truncate text-[13px] font-bold text-white">{label}</p>
      </div>
    </div>
  )
}

export default function LoginPage() {
  const { t } = useTranslation()
  const { loginDefault, loginManager, notice } = useAuth()
  const navigate = useNavigate()

  const [managerOpen, setManagerOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busyMode, setBusyMode] = useState(null) // null | 'user' | 'manager'

  const handleDefaultLogin = async () => {
    if (busyMode) return
    setBusyMode('user')
    setError('')
    try {
      await loginDefault()
      navigate('/dashboard', { replace: true })
    } catch {
      setError(t('login.serverDown'))
    } finally {
      setBusyMode(null)
    }
  }

  const handleManagerLogin = async (e) => {
    e.preventDefault()
    if (busyMode) return
    const cleanPin = pin.trim()
    if (cleanPin.length < 4) {
      setError(t('staff.pinRequired'))
      return
    }
    setBusyMode('manager')
    setError('')
    try {
      await loginManager(cleanPin)
      setManagerOpen(false)
      navigate('/dashboard', { replace: true })
    } catch (ex) {
      setPin('')
      if (ex instanceof ApiError && ex.status === 429) setError(t('login.tooMany'))
      else if (ex instanceof ApiError && ex.status === 401) setError(t('login.wrongPin'))
      else setError(t('login.serverDown'))
    } finally {
      setBusyMode(null)
    }
  }

  const openManagerModal = () => {
    setError('')
    setPin('')
    setManagerOpen(true)
  }

  const features = [
    { icon: Package, title: t('login.feat1Title'), desc: t('login.feat1Desc'), tone: 'bg-saffron-50 text-saffron-700 border-saffron-200' },
    { icon: ChefHat, title: t('login.feat2Title'), desc: t('login.feat2Desc'), tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    { icon: BarChart3, title: t('login.feat3Title'), desc: t('login.feat3Desc'), tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
    { icon: BellRing, title: t('login.feat4Title'), desc: t('login.feat4Desc'), tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  ]

  return (
    <div data-accent="core" className="flex min-h-dvh flex-col bg-gradient-to-b from-saffron-50/40 via-white to-stone-50">
      {/* Top bar with Logo on left, Login as Manager + Language switch on right */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
        <div className="h-[3px] w-full bg-gradient-to-r from-brand-600 via-saffron-500 to-brand-600" />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={openManagerModal}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-brand-300 bg-brand-50/70 px-3.5 text-[14px] font-bold text-brand-700 transition hover:bg-brand-600 hover:text-white"
            >
              <Lock className="size-4 shrink-0" />
              <span>{t('login.managerLogin')}</span>
            </button>
            <LanguageSwitch />
          </div>
        </div>
      </header>

      {/* Main informative & imagetic hero + center Continue as Cooks button */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-10 px-4 py-8 sm:px-6 lg:py-12">
        {notice === 'idle' && (
          <div className="flex animate-rise items-center gap-3 rounded-xl border border-amber-400 bg-white px-4 py-3 text-[15px] font-medium text-amber-800">
            <ShieldAlert className="size-5 shrink-0 text-amber-600" />
            {t('login.idleOut')}
          </div>
        )}

        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left: Info + Center Continue as Cooks CTA */}
          <div className="animate-rise space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-saffron-300 bg-saffron-50 px-3.5 py-1 text-[13px] font-bold uppercase tracking-wider text-saffron-800">
              <ChefHat className="size-4" />
              {t('login.heroTag')}
            </div>

            <h1 className="text-[30px] font-extrabold leading-[1.15] tracking-tight text-ink sm:text-[40px]">
              {t('login.heroTitle')}
            </h1>

            <p className="text-[16px] leading-relaxed text-stone-600 sm:text-[17px]">
              {t('login.heroDesc')}
            </p>

            {error && !managerOpen && (
              <div className="rounded-xl border border-brand-500 bg-white px-4 py-2.5 text-[15px] font-semibold text-brand-700">
                {error}
              </div>
            )}

            {/* Prominent Continue as Cooks button */}
            <div className="pt-1">
              <button
                type="button"
                disabled={Boolean(busyMode)}
                onClick={handleDefaultLogin}
                className="btn-accent min-h-14 w-full rounded-2xl px-7 text-[18px] font-extrabold shadow-lg shadow-brand-600/20 sm:w-auto"
              >
                <ChefHat className="size-5" />
                <span>{busyMode === 'user' ? t('common.saving') : t('login.continueUser')}</span>
                <ArrowRight className="size-5" />
              </button>
              <p className="mt-2 text-[13px] font-medium text-stone-500">{t('login.normalUserHint')}</p>
            </div>
          </div>

          {/* Right: Imagetic food & kitchen showcase grid */}
          <div className="animate-rise grid grid-cols-2 gap-3 sm:gap-4 lg:col-span-6">
            <ShowcaseThumb src={SHOWCASE[0].src} label={SHOWCASE[0].label} className="aspect-[4/3]" />
            <ShowcaseThumb src={SHOWCASE[1].src} label={SHOWCASE[1].label} className="mt-4 aspect-[4/3]" />
            <ShowcaseThumb src={SHOWCASE[2].src} label={SHOWCASE[2].label} className="-mt-2 aspect-[4/3]" />
            <ShowcaseThumb src={SHOWCASE[3].src} label={SHOWCASE[3].label} className="mt-2 aspect-[4/3]" />
          </div>
        </div>

        {/* Bottom 4 feature info cards */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="card flex items-start gap-3 p-4">
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl border ${f.tone}`}>
                <f.icon className="size-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold text-ink">{f.title}</h2>
                <p className="mt-0.5 text-[13px] leading-snug text-stone-500">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* Manager PIN / Password Modal */}
      <Sheet open={managerOpen} onClose={() => setManagerOpen(false)} title={t('login.managerLogin')}>
        <form onSubmit={handleManagerLogin} className="space-y-4">
          <p className="text-[14px] text-stone-600">{t('login.managerHint')}</p>

          {error && (
            <div className="rounded-xl border border-brand-500 bg-brand-50 px-4 py-2.5 text-center text-[14px] font-semibold text-brand-700">
              {error}
            </div>
          )}

          <input
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={4}
            value={pin}
            onChange={(e) => {
              setError('')
              setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
            }}
            placeholder={t('login.enterPin')}
            className="input text-center text-[22px] font-extrabold tracking-[0.35em]"
            aria-label={t('login.enterPin')}
          />

          <button
            type="submit"
            disabled={Boolean(busyMode) || pin.length < 4}
            className="btn-accent w-full"
          >
            {busyMode === 'manager' ? '…' : t('login.signIn')}
          </button>
        </form>
      </Sheet>
    </div>
  )
}
