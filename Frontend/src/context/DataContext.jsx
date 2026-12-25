import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, NetworkError, get, post } from '../lib/api'
import { round, uid } from '../lib/format'
import { useAuth } from './AuthContext'

/**
 * Catalog (items, suppliers, dishes) + entry submission with offline queue.
 * Entries that cannot reach the server are stored on the device and synced later.
 */
const DataCtx = createContext(null)
const CACHE_KEY = 'dalss.catalog'
const QUEUE_KEY = 'dalss.queue'

const readJSON = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? fallback
  } catch {
    return fallback
  }
}

/** Signed stock change each line causes, used for optimistic offline updates */
function stockDeltas(payload, dishes) {
  const sign = payload.type === 'purchase' ? 1 : -1
  if (payload.type === 'dish') {
    if (Array.isArray(payload.lines)) return payload.lines.map((line) => ({ item: line.item, delta: -line.qty }))
    const dish = dishes.find((d) => d._id === payload.dish)
    return (dish?.recipe ?? []).map((r) => ({ item: r.item?._id ?? r.item, delta: -r.qty * payload.portions }))
  }
  return payload.lines.map((l) => ({ item: l.item, delta: sign * l.qty }))
}

export function DataProvider({ children }) {
  const { user } = useAuth()
  const cached = readJSON(CACHE_KEY, {})
  const [items, setItems] = useState(cached.items ?? [])
  const [suppliers, setSuppliers] = useState(cached.suppliers ?? [])
  const [dishes, setDishes] = useState(cached.dishes ?? [])
  const [loaded, setLoaded] = useState(Boolean(cached.items))
  const [queue, setQueue] = useState(() => readJSON(QUEUE_KEY, []))
  const [online, setOnline] = useState(navigator.onLine)
  const [version, setVersion] = useState(0) // bump → pages refetch lists
  const bump = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ items, suppliers, dishes }))
  }, [items, suppliers, dishes])
  useEffect(() => {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
  }, [queue])

  const refresh = useCallback(async () => {
    try {
      const [i, s, d] = await Promise.all([get('/items'), get('/suppliers'), get('/dishes')])
      setItems(i)
      setSuppliers(s)
      setDishes(d)
      setOnline(true)
    } catch (e) {
      if (e instanceof NetworkError) setOnline(false)
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    if (!user) return
    const id = setTimeout(() => { refresh() }, 0)
    return () => clearTimeout(id)
  }, [user, refresh])

  const mergeItems = useCallback((updated = []) => {
    if (!updated.length) return
    setItems((prev) => {
      const map = new Map(updated.map((u) => [u._id, u]))
      return prev.map((p) => map.get(p._id) ?? p)
    })
  }, [])

  const applyDeltas = useCallback((deltas, dir = 1) => {
    setItems((prev) =>
      prev.map((it) => {
        const total = deltas.filter((d) => d.item === it._id).reduce((s, d) => s + d.delta, 0)
        if (!total) return it
        const stock = round(it.stock + dir * total)
        return { ...it, stock, low: stock < it.reorderLevel }
      }),
    )
  }, [])

  /** Save an entry. Resolves { entry, queued, clientId, warnings } */
  const submitEntry = useCallback(
    async (payload) => {
      const body = { ...payload, clientId: payload.clientId ?? uid(), date: payload.date ?? new Date().toISOString() }
      try {
        const res = await post('/entries', body)
        mergeItems(res.items)
        setOnline(true)
        bump()
        return { entry: res.entry, warnings: res.warnings ?? [], queued: false, clientId: body.clientId }
      } catch (e) {
        if (!(e instanceof NetworkError)) throw e
        setOnline(false)
        setQueue((q) => [...q, { ...body, _queuedAt: Date.now(), _user: user?.name }])
        applyDeltas(stockDeltas(body, dishes))
        return { entry: null, queued: true, clientId: body.clientId }
      }
    },
    [mergeItems, applyDeltas, dishes, bump, user],
  )

  /** Undo the result of submitEntry */
  const undoEntry = useCallback(
    async (result) => {
      if (result.queued) {
        const pending = queue.find((q) => q.clientId === result.clientId)
        if (pending) {
          setQueue((q) => q.filter((x) => x.clientId !== result.clientId))
          applyDeltas(stockDeltas(pending, dishes), -1)
          return
        }
        // already synced — fall through and find it on the server
      }
      const id = result.entry?._id ?? result.serverId
      if (!id) throw new Error('not_synced')
      const res = await post(`/entries/${id}/undo`)
      if (res?.items) mergeItems(res.items)
      else refresh()
      bump()
    },
    [queue, applyDeltas, dishes, mergeItems, refresh, bump],
  )

  // Background sync of the offline queue
  const syncing = useRef(false)
  const sync = useCallback(async () => {
    if (syncing.current || !queue.length || !user) return
    syncing.current = true
    const done = []
    for (const entry of queue) {
      // eslint-disable-next-line no-unused-vars
      const { _queuedAt, _user, ...body } = entry
      try {
        await post('/entries', body)
        done.push(entry.clientId)
      } catch (e) {
        if (e instanceof NetworkError) break
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) done.push(entry.clientId) // invalid, drop
        else break
      }
    }
    syncing.current = false
    if (done.length) {
      setQueue((q) => q.filter((x) => !done.includes(x.clientId)))
      setOnline(true)
      refresh()
      bump()
    }
  }, [queue, user, refresh, bump])

  useEffect(() => {
    const on = () => {
      setOnline(true)
      sync()
    }
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    const t = setInterval(() => queue.length && sync(), 15_000)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      clearInterval(t)
    }
  }, [sync, queue.length])

  useEffect(() => {
    if (!queue.length || !online) return
    const id = setTimeout(() => { sync() }, 0)
    return () => clearTimeout(id)
  }, [queue.length, online, sync])

  const value = useMemo(
    () => ({
      items,
      suppliers,
      dishes,
      loaded,
      online,
      queue,
      version,
      bump,
      refresh,
      mergeItems,
      setItems,
      setSuppliers,
      setDishes,
      submitEntry,
      undoEntry,
      sync,
      lowItems: items.filter((i) => i.active !== false && i.stock < i.reorderLevel),
    }),
    [items, suppliers, dishes, loaded, online, queue, version, bump, refresh, mergeItems, submitEntry, undoEntry, sync],
  )
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useData = () => useContext(DataCtx)
