import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

/*
 * Animated Dalss Time Park mark (inspired by the brand logo):
 * temple dome draws in → serving cloche pops up → steam rises →
 * DALSS wordmark + "Time Park" fade up → golden swoosh draws underneath.
 * Animation CSS (.dl-*) lives in index.html so the very first splash
 * (before JS loads) and in-app loaders are identical.
 */
export function LogoMark({ className = '' }) {
  return (
    <svg className={`dl-logo ${className}`} viewBox="0 0 240 250" role="img" aria-label="Dalss Time Park">
      <defs>
        <linearGradient id="dl-swoosh" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#f69d26" />
          <stop offset="0.5" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#f69d26" />
        </linearGradient>
      </defs>
      <path className="dl-draw dl-dome" pathLength="1" d="M46 84 C 78 62, 104 52, 120 22 C 136 52, 162 62, 194 84" />
      <path className="dl-draw dl-dome2" pathLength="1" d="M58 86 Q120 56 182 86" />
      <g className="dl-steam">
        <path pathLength="1" d="M106 94 c-5 -6 5 -10 0 -18" />
        <path pathLength="1" d="M120 92 c-5 -6 5 -10 0 -20" />
        <path pathLength="1" d="M134 94 c-5 -6 5 -10 0 -18" />
      </g>
      <g className="dl-cloche">
        <circle cx="120" cy="100" r="4.5" />
        <path d="M86 138 a34 34 0 0 1 68 0 Z" />
        <rect x="78" y="141" width="84" height="5" rx="2.5" />
      </g>
      <text className="dl-word" x="120" y="192" textAnchor="middle">
        D<tspan fill="#dd2a27">A</tspan>LSS
      </text>
      <text className="dl-script" x="120" y="216" textAnchor="middle">
        Time Park
      </text>
      <path className="dl-draw dl-swoosh" pathLength="1" d="M66 228 Q120 248 174 228" />
    </svg>
  )
}

/** Full-screen brand loader (same look as the first-load splash). */
export function FullScreenLoader() {
  return (
    <div className="dl-screen" role="status" aria-live="polite">
      <div className="dl-wrap">
        <LogoMark />
        <div className="dl-bar" />
      </div>
    </div>
  )
}

/** In-content loader used while a page chunk is loading. */
export function PageLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-live="polite">
      <div className="dl-wrap" style={{ width: 'min(160px, 44vw)' }}>
        <LogoMark />
        <div className="dl-bar" />
      </div>
    </div>
  )
}

/** Hides the index.html splash once the first screen is actually painted. */
export function SplashDone() {
  useEffect(() => {
    window.__hideSplash?.()
  }, [])
  return null
}

/** Slim brand-gradient progress bar that runs on every route change. */
export function RouteProgress() {
  const { pathname } = useLocation()
  const [run, setRun] = useState(0)
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setRun((n) => n + 1)
  }, [pathname])

  if (!run) return null
  return <div key={run} className="dl-progress no-print" aria-hidden />
}
