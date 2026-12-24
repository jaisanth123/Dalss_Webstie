// Formatting helpers — one consistent number/date format in both languages.
const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 })
const money0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export const fmtNum = (n) => nf.format(Number(n) || 0)
export const fmtInt = (n) => nf0.format(Number(n) || 0)
export const fmtMoney = (n, whole = false) => (whole ? money0 : money).format(Number(n) || 0)

const locale = (lang) => (lang === 'ta' ? 'ta-IN-u-nu-latn' : 'en-IN')

export const fmtDate = (d, lang = 'en', opts = {}) =>
  new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata', ...opts }).format(new Date(d))

export const fmtDay = (d, lang = 'en') =>
  new Intl.DateTimeFormat(locale(lang), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(d))

export const fmtShortDay = (d, lang = 'en') =>
  new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(d))

export const fmtTime = (d, lang = 'en') =>
  new Intl.DateTimeFormat(locale(lang), { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(d))

/** YYYY-MM-DD in IST */
export const isoDay = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d))

export const addDays = (d, n) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/** Stepper increment that feels natural for each unit */
export const stepFor = (unit) => ({ kg: 0.5, g: 50, L: 0.5, ml: 100, pcs: 1, pack: 1 })[unit] ?? 1

export const round = (n, d = 3) => Math.round((Number(n) || 0) * 10 ** d) / 10 ** d

export const uid = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)

export const isUrl = (s) => typeof s === 'string' && /^(https?:)?\/\//.test(s)

/** Break a count into whole racks/packs + loose remainder when item.packSize > 0. */
export function splitPacks(qty, packSize) {
  const size = Number(packSize) || 0
  const total = Math.max(0, Number(qty) || 0)
  if (size <= 0) return null
  const packs = Math.floor(total / size)
  const loose = round(total - packs * size, 2)
  return { packs, loose, total }
}
