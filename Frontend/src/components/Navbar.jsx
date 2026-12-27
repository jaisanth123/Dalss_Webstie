import { createContext, useContext, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  BookOpen,
  CalendarCheck,
  ChefHat,
  CloudOff,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShoppingBasket,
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

const HeaderActionSlotContext = createContext(null)

export function AppShell({ children }) {
  const { t } = useTranslation()
  const { user, logout, isManager } = useAuth()
  const { online, queue, sync } = useData()
  const { pathname } = useLocation()

  // Drawer is "open for a given path" — navigating anywhere closes it automatically.
  const [mobileOpenPath, setMobileOpenPath] = useState(null)
  const mobileOpen = mobileOpenPath === pathname
  const setMobileOpen = (open) => setMobileOpenPath(open ? pathname : null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [actionSlot, setActionSlot] = useState(null)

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
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/stock', label: t('nav.stock'), icon: Package },
    { to: '/recipes', label: t('nav.recipes'), icon: BookOpen },
    { to: '/purchases', label: t('purchases.newBill'), icon: ShoppingBasket },
    ...(isManager
      ? [
          { to: '/suppliers', label: t('nav.suppliers'), icon: Truck },
          { to: '/staff', label: t('nav.staff'), icon: Users },
          { to: '/kitchen', label: t('nav.kitchen'), icon: ChefHat },
          { to: '/attendance', label: t('nav.attendance'), icon: CalendarCheck },
        ]
      : []),
  ]
  const topic = HELP_TOPIC[pathname] || 'stock'
  const homeTo = '/dashboard'

  const renderNavLinks = (expanded) => (
    <nav className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-2 py-3" aria-label="Main navigation">
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          title={!expanded ? l.label : undefined}
          className={({ isActive }) =>
            `group relative flex min-h-11 items-center gap-3 overflow-hidden rounded-xl border px-[13px] text-[15px] font-semibold transition-[background-color,border-color,color] duration-200 ease-out before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-full before:bg-brand-600 before:transition-[transform,opacity] before:duration-300 before:ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isActive
                ? 'border-brand-300 bg-white text-brand-700 before:scale-y-100 before:opacity-100'
                : 'border-transparent text-stone-600 before:scale-y-0 before:opacity-0 hover:border-stone-200 hover:bg-white hover:text-ink'
            }`
          }
        >
          <l.icon className="size-5 shrink-0 transition-transform duration-200 ease-out group-hover:scale-105" />
          <span
            className={`truncate whitespace-nowrap transition-[opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              expanded
                ? 'translate-x-0 opacity-100 delay-50'
                : 'pointer-events-none -translate-x-2 opacity-0'
            }`}
          >
            {l.label}
          </span>
        </NavLink>
      ))}
    </nav>
  )

  const renderUserFooter = (expanded) => (
    <div className="border-t border-stone-200/80 p-2">
      <div
        className={`flex items-center gap-2.5 overflow-hidden rounded-xl border p-[5px] transition-[background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          expanded
            ? 'border-stone-200/80 bg-stone-50/90'
            : 'border-transparent bg-transparent'
        }`}
      >
        <span
          className="grid size-9 shrink-0 place-items-center rounded-lg text-[14px] font-bold text-white"
          style={{ backgroundColor: user.color || '#dd2a27' }}
          title={!expanded ? `${user.name} · ${t(`roles.${user.role}`)}` : undefined}
        >
          {user.name?.[0]?.toUpperCase() || '?'}
        </span>
        <div
          className={`min-w-0 flex-1 leading-tight transition-[opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            expanded
              ? 'translate-x-0 opacity-100 delay-50'
              : 'pointer-events-none -translate-x-2 opacity-0'
          }`}
        >
          <p className="truncate text-[14px] font-bold text-ink">{user.name}</p>
          <p className="truncate text-[12px] text-stone-500">{t(`roles.${user.role}`)}</p>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className={`grid size-9 shrink-0 place-items-center rounded-lg text-stone-500 transition-[opacity,transform,background-color,color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-brand-50 hover:text-brand-700 ${
            expanded
              ? 'translate-x-0 opacity-100 delay-75'
              : 'pointer-events-none -translate-x-2 opacity-0'
          }`}
          aria-label={t('common.logout')}
          title={t('common.logout')}
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Full-width top bar with horizontal nav tabs on desktop */}
      <header data-accent="core" className="no-print sticky top-0 z-40 border-b border-stone-200 bg-white">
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

            <div className="hidden items-center gap-2 rounded-xl border border-stone-200 bg-stone-50/80 py-1 pl-1.5 pr-1 lg:flex">
              <span
                className="grid size-8 shrink-0 place-items-center rounded-lg text-[13px] font-bold text-white"
                style={{ backgroundColor: user.color || '#dd2a27' }}
                title={`${user.name} · ${t(`roles.${user.role}`)}`}
              >
                {user.name?.[0]?.toUpperCase() || '?'}
              </span>
              <div className="max-w-[120px] leading-tight">
                <p className="truncate text-[13px] font-bold text-ink">{user.name}</p>
                <p className="truncate text-[11px] text-stone-500">{t(`roles.${user.role}`)}</p>
              </div>
              <button
                type="button"
                onClick={() => logout()}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-stone-500 transition hover:bg-brand-50 hover:text-brand-700"
                aria-label={t('common.logout')}
                title={t('common.logout')}
              >
                <LogOut className="size-4" />
              </button>
            </div>
          </div>
        </div>

        <nav
          className="hidden items-center gap-2 border-t border-stone-100 bg-stone-50/70 px-5 py-1.5 lg:flex"
          aria-label="Main navigation"
        >
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 py-2 text-[14px] font-semibold transition-colors ${
                    isActive
                      ? 'border-brand-300 bg-white text-brand-700 shadow-xs'
                      : 'border-transparent text-stone-600 hover:border-stone-200 hover:bg-white hover:text-ink'
                  }`
                }
              >
                <l.icon className="size-4 shrink-0" />
                <span>{l.label}</span>
              </NavLink>
            ))}
          </div>
          <div ref={setActionSlot} className="shrink-0" />
        </nav>
      </header>

      {/* Body below top bar */}
      <div className="relative flex flex-1 flex-col">

        {/* Mobile / tablet slide-over left sidebar */}
        <div
          className={`no-print fixed inset-0 z-50 flex transition-[visibility] duration-300 lg:hidden ${
            mobileOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
          }`}
          role="dialog"
          aria-modal="true"
          aria-hidden={!mobileOpen}
          aria-label={t('nav.menu')}
          inert={!mobileOpen}
        >
          <div
            className={`absolute inset-0 bg-stone-900/45 backdrop-blur-[2px] transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              mobileOpen ? 'opacity-100' : 'opacity-0'
            }`}
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className={`relative flex h-dvh w-72 max-w-[85vw] flex-col bg-white shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
              mobileOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand-600 via-saffron-500 to-brand-600" />
            <div className="flex h-[4.25rem] shrink-0 items-center justify-between gap-2 border-b border-stone-100 px-3.5">
              <NavLink to={homeTo} onClick={() => setMobileOpen(false)}>
                <Logo compact={false} />
              </NavLink>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="grid size-10 place-items-center rounded-xl text-stone-500 transition-colors hover:bg-stone-100"
                aria-label={t('common.close')}
              >
                <X className="size-5" />
              </button>
            </div>
            {renderNavLinks(true)}
            {renderUserFooter(true)}
          </aside>
        </div>

        {/* Main page content */}
        <HeaderActionSlotContext.Provider value={actionSlot}>
          <main key={pathname} className="min-w-0 flex-1 animate-page">{children}</main>
        </HeaderActionSlotContext.Provider>
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} topic={topic} />
    </div>
  )
}

export function HeaderTabAction({ children }) {
  const slot = useContext(HeaderActionSlotContext)
  return slot ? createPortal(children, slot) : null
}

export { AppShell as Navbar }
