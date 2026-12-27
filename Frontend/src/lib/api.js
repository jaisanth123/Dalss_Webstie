// Thin fetch wrapper around the Express API.
const TOKEN_KEY = 'dalss.token'
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

/** Prefix backend-hosted media paths (/food-images/, /voice-notes/) with VITE_API_URL when deployed separately. */
export function mediaUrl(src) {
  if (!src || typeof src !== 'string') return ''
  if (src.startsWith('/food-images/') || src.startsWith('/voice-notes/')) return `${API_BASE}${src}`
  return src
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY)),
}

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || body?.error || `HTTP ${status}`)
    this.status = status
    this.code = body?.error
    this.field = body?.field
    this.body = body
  }
}

/** Network-level failure (offline, server down). Lets callers queue the work. */
export class NetworkError extends Error {
  constructor() {
    super('network')
    this.code = 'network'
  }
}

let onUnauthorized = () => {}
export const setUnauthorizedHandler = (fn) => (onUnauthorized = fn)

export async function api(path, { method = 'GET', body, params, signal } = {}) {
  let url = `${API_BASE}/api${path}`
  if (params) {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
    ).toString()
    if (qs) url += `?${qs}`
  }
  const headers = { Accept: 'application/json' }
  const token = tokenStore.get()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let res
  try {
    res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal })
  } catch (e) {
    if (e.name === 'AbortError') throw e
    throw new NetworkError()
  }
  // Vite proxy returns 502/504 when the backend is down — treat as network.
  if (res.status === 502 || res.status === 503 || res.status === 504) throw new NetworkError()

  const text = await res.text()
  let data
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { message: text }
  }
  if (!res.ok) {
    if (res.status === 401 && token && path !== '/auth/login') onUnauthorized()
    throw new ApiError(res.status, data)
  }
  return data
}

export const get = (p, params, opts) => api(p, { ...opts, params })
export const post = (p, body) => api(p, { method: 'POST', body })
export const put = (p, body) => api(p, { method: 'PUT', body })
export const patch = (p, body) => api(p, { method: 'PATCH', body })
export const del = (p) => api(p, { method: 'DELETE' })
