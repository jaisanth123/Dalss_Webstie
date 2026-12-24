import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  ChefHat,
  CloudOff,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Truck,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { HelpModal } from './HelpModal'
import { Logo } from './ui'

const HELP_TOPIC = {
  '/kitchen': 'home',
  '/purchases': 'purchases',
  '/used': 'used',
  '/dishes': 'dishes',
  '/wastage': 'wastage',
  '/dashboard': 'dashboard',
  '/stock': 'stock',
  '/report': 'report',
  '/recipes': 'recipes',
  '/suppliers': 'suppliers',
  '/staff': 'staff',
  '/attendance': 'staff',
}

export function LanguageSwitch({ className = '' }) {
  const { i18n } = useTranslation()
  const { setLang } = useAuth()
  const isTa = i18n.language === 'ta'

  return (
    <div
      className={`inline-flex min-h-11 items-center rounded-xl border border-stone-200 bg-stone-100/90 p-1 ${className}`}
      role="group"
      aria-label="Language switch"
    >
      <button
        type="button"
        onClick={() => setLang('ta')}
        className={`min-h-9 rounded-lg px-3 text-[15px] font-bold transition ${
          isTa ? 'bg-brand-600 text-white shadow-xs' : 'text-stone-600 hover:text-ink'
        }`}
        aria-pressed={isTa}
      >
        தமிழ்
      </button>
      <span className="px-0.5 text-stone-300" aria-hidden>|</span>
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`min-h-9 rounded-lg px-3 text-[15px] font-bold transition ${
          !isTa ? 'bg-brand-600 text-white shadow-xs' : 'text-stone-600 hover:text-ink'
        }`}
        aria-pressed={!isTa}
      >
        EN
      </button>
    </div>
  )
}

export function AppShell({ children }) {
  const { t } = useTranslation()
  const { user, logout, isManager } = useAuth()
  const { online, queue, sync } = useData()
  const { pathname } = useLocation()

  const [hovered, setHovered] = useState(false)
  // Drawer is "open for a given path" — navigating anywhere closes it automatically.
  const [mobileOpenPath, setMobileOpenPath] = useState(null)
  const mobileOpen = mobileOpenPath === pathname
  const setMobileOpen = (open) => setMobileOpenPath(open ? pathname : null)
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e) => e.key === 'Escape' && setMobileOpenPath(null)
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [mobileOpen])

  if (!user) return children

  const links = [
    { to: '/stock', label: t('nav.stock'), icon: Package },
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/report', label: t('nav.report'), icon: BarChart3 },
    { to: '/recipes', label: t('nav.recipes'), icon: BookOpen },
    { to: '/suppliers', label: t('nav.suppliers'), icon: Truck },
    { to: '/staff', label: t('nav.staff'), icon: Users },
    { to: '/kitchen', label: t('nav.kitchen'), icon: ChefHat },
    ...(isManager ? [{ to: '/attendance', label: t('nav.attendance'), icon: CalendarCheck }] : []),
  ]
  const topic = HELP_TOPIC[pathname] || 'stock'
  const homeTo = '/stock'

  const renderNavLinks = (expanded) => (
    <nav className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-2 py-3" aria-label="Main navigation">
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          title={!expanded ? l.label : undefined}
          className={({ isActive }) =>
            `relative flex min-h-11 items-center rounded-xl border text-[15px] font-semibold transition-colors ${
              expanded ? 'gap-3 px-3' : 'justify-center px-0'
            } ${
              isActive
                ? 'border-brand-300 bg-white text-brand-700 before:absolute before:inset-y-2 before:-left-2 before:w-1 before:rounded-r-full before:bg-brand-600'
                : 'border-transparent text-stone-600 hover:border-stone-200 hover:bg-white hover:text-ink'
            }`
          }
        >
          <l.icon className="size-5 shrink-0" />
          {expanded && <span className="truncate whitespace-nowrap">{l.label}</span>}
        </NavLink>
      ))}
    </nav>
  )

  const renderUserFooter = (expanded) => (
    <div className="border-t border-stone-200/80 p-2">
      {!expanded ? (
        <div className="flex flex-col items-center gap-1.5">
          <span
            className="grid size-9 place-items-center rounded-lg text-[14px] font-bold text-white"
            style={{ backgroundColor: user.color || '#dd2a27' }}
            title={`${user.name} · ${t(`roles.${user.role}`)}`}
          >
            {user.name?.[0]?.toUpperCase() || '?'}
          </span>
          <button
            type="button"
            onClick={() => logout()}
            className="grid size-9 place-items-center rounded-lg text-stone-500 transition hover:bg-brand-50 hover:text-brand-700"
            aria-label={t('common.logout')}
            title={t('common.logout')}
          >
            <LogOut className="size-4" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-xl border border-stone-200/80 bg-stone-50/90 p-2">
          <span
            className="grid size-9 shrink-0 place-items-center rounded-lg text-[14px] font-bold text-white"
            style={{ backgroundColor: user.color || '#dd2a27' }}
          >
            {user.name?.[0]?.toUpperCase() || '?'}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[14px] font-bold text-ink">{user.name}</p>
            <p className="truncate text-[12px] text-stone-500">{t(`roles.${user.role}`)}</p>
          </div>
          <button
            type="button"
            onClick={() => logout()}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-stone-500 transition hover:bg-brand-50 hover:text-brand-700"
            aria-label={t('common.logout')}
            title={t('common.logout')}
          >
            <LogOut className="size-4" />
          </button>
        </div>
      )}
    </div>
  )

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Full-width top bar — independent of sidebar, always shows full logo + text */}
      <header className="no-print sticky top-0 z-40 border-b border-stone-200 bg-white">
        <div className="h-[3px] w-full bg-gradient-to-r from-brand-600 via-saffron-500 to-brand-600" />
        <div className="flex h-[4.25rem] items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 lg:hidden"
              aria-label={t('nav.menu')}
            >
              <Menu className="size-6" />
            </button>
            <NavLink to={homeTo} className="shrink-0">
              <Logo compact={false} />
            </NavLink>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {(!online || queue.length > 0) && (
              <button
                type="button"
                onClick={sync}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-100 px-2.5 text-[14px] font-semibold text-amber-900 ring-1 ring-amber-300"
                title={t('sync.waiting', { count: queue.length })}
              >
                <CloudOff className="size-4 shrink-0" />
                <span className="hidden sm:inline">
                  {queue.length > 0 ? t('sync.waiting', { count: queue.length }) : t('sync.offline')}
                </span>
                {queue.length > 0 && <span className="sm:hidden">{queue.length}</span>}
              </button>
            )}

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-100 hover:text-ink"
              aria-label={t('common.help')}
              title={t('common.help')}
            >
              <HelpCircle className="size-5" />
            </button>

            <LanguageSwitch />
          </div>
        </div>
      </header>

      {/* Body row below top bar */}
      <div className="relative flex min-h-[calc(100dvh-4.5rem)] flex-1">
        {/* Desktop slim left sidebar — expands smoothly on hover without shifting page content */}
        <div className="no-print hidden w-16 shrink-0 lg:block" aria-hidden />
        <aside
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          className={`no-print fixed left-0 top-[4.5rem] z-30 hidden h-[calc(100dvh-4.5rem)] flex-col border-r border-stone-200 bg-white transition-[width] duration-200 ease-out lg:flex ${
            hovered ? 'w-60 border-r-stone-300' : 'w-16'
          }`}
        >
          {renderNavLinks(hovered)}
          {renderUserFooter(hovered)}
        </aside>

        {/* Mobile / tablet slide-over left sidebar */}
        {mobileOpen && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label={t('nav.menu')}>
            <div
              className="absolute inset-0 animate-fade bg-stone-900/45 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative flex h-dvh w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
              <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand-600 via-saffron-500 to-brand-600" />
              <div className="flex h-[4.25rem] shrink-0 items-center justify-between gap-2 border-b border-stone-100 px-3.5">
                <NavLink to={homeTo} onClick={() => setMobileOpen(false)}>
                  <Logo compact={false} />
                </NavLink>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="grid size-10 place-items-center rounded-xl text-stone-500 hover:bg-stone-100"
                  aria-label={t('common.close')}
                >
                  <X className="size-5" />
                </button>
              </div>
              {renderNavLinks(true)}
              {renderUserFooter(true)}
            </aside>
          </div>
        )}

        {/* Main page content */}
        <main key={pathname} className="min-w-0 flex-1 animate-page">{children}</main>
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} topic={topic} />
    </div>
  )
}

export { AppShell as Navbar }
