import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Lock, ShieldAlert, User } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { ApiError } from '../lib/api'
import { LanguageSwitch } from '../components/Navbar'
import { Logo } from '../components/ui'

export default function LoginPage() {
  const { t } = useTranslation()
  const { loginDefault, loginManager, notice } = useAuth()
  const navigate = useNavigate()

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

  return (
    <div data-accent="core" className="flex min-h-dvh flex-col bg-white">
      {/* Top bar with full logo + language toggle */}
      <header className="border-b border-stone-200 bg-white">
        <div className="h-[3px] w-full bg-gradient-to-r from-brand-600 via-saffron-500 to-brand-600" />
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo />
          <LanguageSwitch />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        {notice === 'idle' && (
          <div className="mb-5 flex animate-rise items-center gap-3 rounded-xl border border-amber-400 bg-white px-4 py-3 text-[15px] font-medium text-amber-800">
            <ShieldAlert className="size-5 shrink-0 text-amber-600" />
            {t('login.idleOut')}
          </div>
        )}

        <section className="animate-rise space-y-6">
          <div className="text-center">
            <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-brand-600">{t('brand.app')}</p>
            <h1 className="mt-1 text-[26px] font-extrabold tracking-tight text-ink sm:text-[30px]">
              {t('login.welcomeTitle')}
            </h1>
            <p className="mt-1 text-[15px] text-stone-500">{t('login.welcomeSub')}</p>
          </div>

          {error && (
            <div className="animate-rise rounded-xl border border-brand-500 bg-white px-4 py-2.5 text-center text-[15px] font-semibold text-brand-700">
              {error}
            </div>
          )}

          {/* Default Normal User login (1-click, full standard access) */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white text-stone-700">
                <User className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-bold text-ink">{t('login.normalUser')}</h2>
                <p className="text-[14px] text-stone-500">{t('login.normalUserHint')}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={Boolean(busyMode)}
              onClick={handleDefaultLogin}
              className="btn-accent mt-4 w-full"
            >
              {busyMode === 'user' ? t('common.saving') : t('login.continueUser')}
              <ArrowRight className="size-5" />
            </button>
          </div>

          {/* Manager PIN login (unlocks extra Attendance page) */}
          <form onSubmit={handleManagerLogin} className="rounded-2xl border border-brand-200 bg-white p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-brand-200 bg-white text-brand-600">
                <Lock className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-bold text-ink">{t('login.managerLogin')}</h2>
                <p className="text-[14px] text-stone-500">{t('login.managerHint')}</p>
              </div>
            </div>

            <div className="mt-4 flex gap-2.5">
              <input
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={pin}
                onChange={(e) => {
                  setError('')
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                }}
                placeholder={t('login.enterPin')}
                className="input flex-1 text-center tracking-[0.3em]"
                aria-label={t('login.enterPin')}
              />
              <button
                type="submit"
                disabled={Boolean(busyMode) || pin.length < 4}
                className="btn shrink-0 border border-brand-600 bg-white px-5 text-brand-700 hover:bg-brand-600 hover:text-white"
              >
                {busyMode === 'manager' ? '…' : t('login.signIn')}
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  )
}
