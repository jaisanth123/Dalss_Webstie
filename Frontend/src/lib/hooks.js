import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pickName } from '../i18n'

export function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduce, setReduce] = useState(() => window.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const m = window.matchMedia?.(query)
    if (!m) return
    const fn = () => setReduce(m.matches)
    m.addEventListener('change', fn)
    return () => m.removeEventListener('change', fn)
  }, [])
  return reduce
}

/** Bilingual name helper bound to the current language */
export function useName() {
  const { i18n } = useTranslation()
  return useCallback((n) => pickName(n, i18n.language), [i18n.language])
}

/** Fetch helper with loading/error and a refetch key */
export function useFetch(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const fnRef = useRef(fn)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    fnRef.current = fn
  })
  useEffect(() => {
    let alive = true
    Promise.resolve()
      .then(() => {
        if (alive) setState((s) => ({ ...s, loading: true, error: null }))
        return fnRef.current()
      })
      .then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((error) => alive && setState((s) => ({ data: s.data, loading: false, error })))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  const reload = useCallback(() => setTick((x) => x + 1), [])
  return { ...state, reload, setData: (data) => setState((s) => ({ ...s, data })) }
}

/** Save button state machine: idle → saving → done (1.4s) → idle */
export function useSaveState() {
  const [state, setState] = useState('idle')
  const t = useRef()
  useEffect(() => () => clearTimeout(t.current), [])
  const run = useCallback(async (fn) => {
    setState('saving')
    try {
      const r = await fn()
      setState('done')
      clearTimeout(t.current)
      t.current = setTimeout(() => setState('idle'), 1400)
      return r
    } catch (e) {
      setState('idle')
      throw e
    }
  }, [])
  return [state, run]
}
