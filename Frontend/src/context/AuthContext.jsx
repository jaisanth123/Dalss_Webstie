import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import i18n from '../i18n'
import { ApiError, get, patch, post, setUnauthorizedHandler, tokenStore } from '../lib/api'

const AuthCtx = createContext(null)
const USER_KEY = 'dalss.user'

// Auto-logout after idle time — shorter on the shared kitchen tablet.
const IDLE_MS = { cook: 5 * 60_000, storekeeper: 5 * 60_000, manager: 20 * 60_000 }

const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY))
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (tokenStore.get() ? readUser() : null))
  const [ready, setReady] = useState(!tokenStore.get())
  const [notice, setNotice] = useState(null) // e.g. 'idle'

  const saveUser = useCallback((u) => {
    setUser(u)
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u))
    else localStorage.removeItem(USER_KEY)
  }, [])

  const logout = useCallback(
    (reason) => {
      tokenStore.set(null)
      saveUser(null)
      setNotice(reason || null)
    },
    [saveUser],
  )

  useEffect(() => setUnauthorizedHandler(() => logout()), [logout])

  // Validate the stored token once on load (keep cached user when offline).
  useEffect(() => {
    if (!tokenStore.get()) return
    get('/auth/me')
      .then(({ user: u }) => {
        saveUser(u)
        if (u?.lang) i18n.changeLanguage(u.lang)
      })
      .catch((e) => {
        if (e instanceof ApiError) logout()
      })
      .finally(() => setReady(true))
  }, [saveUser, logout])

  const login = useCallback(
    async (userId, pin) => {
      const { token, user: u } = await post('/auth/login', { userId, pin })
      tokenStore.set(token)
      saveUser(u)
      setNotice(null)
      if (u?.lang) i18n.changeLanguage(u.lang)
      return u
    },
    [saveUser],
  )

  const loginDefault = useCallback(async () => {
    const { token, user: u } = await post('/auth/default-login', {})
    tokenStore.set(token)
    saveUser(u)
    setNotice(null)
    if (u?.lang) i18n.changeLanguage(u.lang)
    return u
  }, [saveUser])

  const loginManager = useCallback(
    async (pin) => {
      const { token, user: u } = await post('/auth/manager-login', { pin })
      tokenStore.set(token)
      saveUser(u)
      setNotice(null)
      if (u?.lang) i18n.changeLanguage(u.lang)
      return u
    },
    [saveUser],
  )

  const setLang = useCallback(
    (lng) => {
      i18n.changeLanguage(lng)
      if (user && user.lang !== lng) {
        saveUser({ ...user, lang: lng })
        patch('/auth/me', { lang: lng }).catch(() => {})
      }
    },
    [user, saveUser],
  )

  // Idle timer
  const timer = useRef()
  useEffect(() => {
    if (!user) return
    const ms = IDLE_MS[user.role] ?? IDLE_MS.cook
    const reset = () => {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => logout('idle'), ms)
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart']
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    reset()
    return () => {
      clearTimeout(timer.current)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [user, logout])

  const value = useMemo(
    () => ({ user, ready, login, loginDefault, loginManager, logout, setLang, notice, isManager: user?.role === 'manager' }),
    [user, ready, login, loginDefault, loginManager, logout, setLang, notice],
  )
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthCtx)
