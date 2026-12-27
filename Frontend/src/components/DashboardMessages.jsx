import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Check,
  CheckCheck,
  ClipboardList,
  Clock3,
  MessageSquareText,
  Mic,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { del, get, patch, post } from '../lib/api'
import { fmtDate } from '../lib/format'
import { useSaveState } from '../lib/hooks'
import { Empty, Field, SaveButton, Sheet } from './ui'
import { VoicePlayer } from './VoicePlayer'

const TasksCtx = createContext(null)
const TEN_MIN_MS = 10 * 60 * 1000

const statusStyles = {
  pending: 'bg-amber-100 text-amber-900',
  in_progress: 'bg-sky-100 text-sky-900',
  done: 'bg-emerald-100 text-emerald-900',
}

const categoryStyles = {
  general: 'bg-stone-100 text-stone-700',
  task: 'bg-indigo-100 text-indigo-800',
  reminder: 'bg-amber-100 text-amber-900',
  urgent: 'bg-rose-100 text-rose-800',
}

const urgencyLeftBorder = {
  urgent: 'border-l-rose-500',
  reminder: 'border-l-amber-500',
  task: 'border-l-indigo-500',
  general: 'border-l-stone-300',
}

const summaryBorderStyles = {
  pending: 'border-amber-400',
  in_progress: 'border-sky-500',
  done: 'border-emerald-500',
}

function formatRemaining(ms) {
  const absMin = Math.max(1, Math.round(Math.abs(ms) / 60_000))
  if (absMin < 60) return `${absMin}m`
  const h = Math.floor(absMin / 60)
  const m = absMin % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

function formatRecTime(sec) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function encodeWavFromFloat32(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buf)
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    offset += 2
  }
  return new Blob([buf], { type: 'audio/wav' })
}

async function blobToUniversalAudioDataUrl(blob) {
  let finalBlob = blob
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (AudioCtx) {
      const ctx = new AudioCtx()
      try {
        const arr = await blob.arrayBuffer()
        const decoded = await ctx.decodeAudioData(arr)
        const targetRate = 16000
        let monoSamples
        let usedRate = decoded.sampleRate
        if (typeof OfflineAudioContext !== 'undefined') {
          const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate))
          const offline = new OfflineAudioContext(1, frameCount, targetRate)
          const src = offline.createBufferSource()
          src.buffer = decoded
          src.connect(offline.destination)
          src.start(0)
          const rendered = await offline.startRendering()
          monoSamples = rendered.getChannelData(0)
          usedRate = targetRate
        } else {
          monoSamples = decoded.getChannelData(0)
        }
        finalBlob = encodeWavFromFloat32(monoSamples, usedRate)
      } finally {
        ctx.close?.().catch?.(() => {})
      }
    }
  } catch {
    // Fallback to original recorded blob if decodeAudioData is unavailable
  }

  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => resolve('')
    reader.readAsDataURL(finalBlob)
  })
}

export function DashboardTasksProvider({ children }) {
  const { t, i18n } = useTranslation()
  const { isManager } = useAuth()
  const toast = useToast()
  const [saveState, runSave] = useSaveState()

  const [open, setOpen] = useState(false)
  const [statusTab, setStatusTab] = useState('active')
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [updatingId, setUpdatingId] = useState('')
  const [deleteConfirmId, setDeleteConfirmId] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [dismissedOverdueKeys, setDismissedOverdueKeys] = useState(() => new Set())

  // Manager compose form state (always for All Cooks)
  const [category, setCategory] = useState('task')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [duePreset, setDuePreset] = useState('')
  const [customDueAt, setCustomDueAt] = useState('')

  // Voice note recorder state
  const [recording, setRecording] = useState(false)
  const [recSeconds, setRecSeconds] = useState(0)
  const [voiceNoteData, setVoiceNoteData] = useState('')
  const [voiceDuration, setVoiceDuration] = useState(0)
  const mediaRecorderRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const chunksRef = useRef([])
  const recTimerRef = useRef(null)
  const recStartRef = useRef(0)

  const loadMessages = useCallback(async (quiet = false) => {
    try {
      const rows = await get('/messages')
      setMessages(rows)
      setLoadError('')
    } catch (error) {
      if (!quiet) setLoadError(error?.message || t('errors.generic'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    const initialFetch = setTimeout(() => loadMessages(), 0)
    const pollTimer = setInterval(() => loadMessages(true), 20_000)
    const clockTimer = setInterval(() => setNow(Date.now()), 10_000)
    return () => {
      clearTimeout(initialFetch)
      clearInterval(pollTimer)
      clearInterval(clockTimer)
    }
  }, [loadMessages])

  const stopTracks = useCallback(() => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current)
      recTimerRef.current = null
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop())
      mediaStreamRef.current = null
    }
  }, [])

  useEffect(() => () => stopTracks(), [stopTracks])

  const startRecording = async () => {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast.error(t('managerMessages.voiceNotSupported'))
      return
    }
    stopTracks()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      chunksRef.current = []
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) =>
        MediaRecorder.isTypeSupported?.(m),
      )
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }
      recorder.onstop = async () => {
        const elapsed = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000))
        setVoiceDuration(elapsed)
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        stopTracks()
        setRecording(false)
        const dataUrl = await blobToUniversalAudioDataUrl(blob)
        if (dataUrl) setVoiceNoteData(dataUrl)
      }

      recStartRef.current = Date.now()
      recorder.start()
      setVoiceNoteData('')
      setVoiceDuration(0)
      setRecSeconds(0)
      setRecording(true)
      recTimerRef.current = setInterval(() => {
        setRecSeconds(Math.floor((Date.now() - recStartRef.current) / 1000))
      }, 250)
    } catch {
      stopTracks()
      toast.error(t('managerMessages.micDenied'))
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
  }

  const activeMessages = useMemo(() => messages.filter((m) => m.status !== 'done'), [messages])

  const counts = useMemo(
    () => ({
      active: messages.filter((m) => m.status !== 'done').length,
      pending: messages.filter((m) => m.status === 'pending').length,
      in_progress: messages.filter((m) => m.status === 'in_progress').length,
      done: messages.filter((m) => m.status === 'done').length,
    }),
    [messages],
  )

  const filteredMessages = useMemo(() => {
    if (statusTab === 'in_progress') return messages.filter((m) => m.status === 'in_progress')
    if (statusTab === 'done') return messages.filter((m) => m.status === 'done')
    return activeMessages
  }, [activeMessages, messages, statusTab])

  const urgentTickerTasks = useMemo(
    () =>
      activeMessages
        .filter((m) => m.dueAt && new Date(m.dueAt).getTime() - now <= TEN_MIN_MS)
        .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()),
    [activeMessages, now],
  )

  const acknowledgeMessage = useCallback(async (message) => {
    setUpdatingId(message._id)
    try {
      const updated = await patch(`/messages/${message._id}/ack`, {})
      setMessages((cur) => cur.map((entry) => (entry._id === updated._id ? updated : entry)))
    } catch (error) {
      toast.error(error?.message || t('errors.generic'))
    } finally {
      setUpdatingId('')
    }
  }, [toast, t])

  const updateStatus = useCallback(async (message, status) => {
    setUpdatingId(message._id)
    try {
      const updated = await patch(`/messages/${message._id}/status`, { status })
      setMessages((cur) => cur.map((entry) => (entry._id === updated._id ? updated : entry)))
    } catch (error) {
      toast.error(error?.message || t('errors.generic'))
    } finally {
      setUpdatingId('')
    }
  }, [toast, t])

  const pushAlert = useCallback(async (message) => {
    setUpdatingId(message._id)
    try {
      const updated = await post(`/messages/${message._id}/push`, {})
      setMessages((cur) => cur.map((entry) => (entry._id === updated._id ? updated : entry)))
      toast.success(t('managerMessages.pushedSuccess'))
    } catch (error) {
      toast.error(error?.message || t('errors.generic'))
    } finally {
      setUpdatingId('')
    }
  }, [toast, t])

  // Determine the active centered popup (priority: unacknowledged task for Cooks -> overdue task for both)
  const popupState = useMemo(() => {
    if (open) return null
    if (!isManager) {
      const unacked = activeMessages.find((m) => !m.acknowledgedAt)
      if (unacked) return { kind: 'new', message: unacked }
    }
    const overdue = activeMessages.find((m) => {
      if (!m.dueAt || new Date(m.dueAt).getTime() > now) return false
      const key = `${m._id}-${m.pushCount || 0}`
      return !dismissedOverdueKeys.has(key)
    })
    if (overdue) return { kind: 'overdue', message: overdue }
    return null
  }, [activeMessages, dismissedOverdueKeys, isManager, now, open])

  const dismissPopup = () => {
    if (!popupState) return
    const { kind, message } = popupState
    if (kind === 'new' && !isManager) {
      void acknowledgeMessage(message)
    } else {
      const key = `${message._id}-${message.pushCount || 0}`
      setDismissedOverdueKeys((prev) => new Set(prev).add(key))
    }
  }

  const sendMessage = async (event) => {
    event.preventDefault()
    if (!body.trim() && !voiceNoteData) return
    const payload = {
      category,
      title: title.trim(),
      body: body.trim(),
      ...(voiceNoteData ? { voiceNoteData, voiceDuration } : {}),
    }
    if (duePreset === 'custom' && customDueAt) {
      payload.dueAt = new Date(customDueAt).toISOString()
    } else if (duePreset && duePreset !== 'custom') {
      payload.dueMinutes = Number(duePreset)
    }

    await runSave(async () => {
      const message = await post('/messages', payload)
      setMessages((cur) => [message, ...cur])
      setCategory('task')
      setTitle('')
      setBody('')
      setVoiceNoteData('')
      setVoiceDuration(0)
      setDuePreset('')
      setCustomDueAt('')
      toast.success(t('managerMessages.sent'))
    }).catch((error) => toast.error(error?.message || t('errors.generic')))
  }

  const deleteMessage = async (message) => {
    if (deleteConfirmId !== message._id) {
      setDeleteConfirmId(message._id)
      return
    }
    setUpdatingId(message._id)
    try {
      await del(`/messages/${message._id}`)
      setMessages((cur) => cur.filter((entry) => entry._id !== message._id))
      setDeleteConfirmId('')
      toast.success(t('managerMessages.deleted'))
    } catch (error) {
      toast.error(error?.message || t('errors.generic'))
    } finally {
      setUpdatingId('')
    }
  }

  const statusLabel = (s) => t(`managerMessages.status.${s}`)
  const formatDate = (d) => fmtDate(d, i18n.language)

  const ctxValue = useMemo(
    () => ({
      messages,
      activeMessages,
      counts,
      urgentTickerTasks,
      now,
      isManager,
      openModal: () => setOpen(true),
    }),
    [messages, activeMessages, counts, urgentTickerTasks, now, isManager],
  )

  const renderDueBadge = (m) => {
    if (!m.dueAt || m.status === 'done') return null
    const diff = new Date(m.dueAt).getTime() - now
    if (diff <= 0) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white tabular">
          <AlertTriangle className="size-3" /> {t('managerMessages.overdueBy', { time: formatRemaining(diff) })}
        </span>
      )
    }
    const urgent = diff <= TEN_MIN_MS
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular ${
          urgent ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300' : 'bg-stone-100 text-stone-700'
        }`}
      >
        <Clock3 className="size-3" /> {t('managerMessages.dueIn', { time: formatRemaining(diff) })}
      </span>
    )
  }

  const popupIsUrgent = Boolean(
    popupState &&
      (popupState.kind === 'overdue' ||
        popupState.message.category === 'urgent' ||
        (popupState.message.dueAt && new Date(popupState.message.dueAt).getTime() - now <= TEN_MIN_MS)),
  )

  return (
    <TasksCtx.Provider value={ctxValue}>
      {children}

      {/* Centered Popup Modal for Urgent / New / Overdue Tasks */}
      {popupState &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="absolute inset-0 animate-fade bg-stone-900/50 backdrop-blur-[2px]" onClick={dismissPopup} />
            <div
              className={`relative z-10 w-full max-w-md animate-sheet overflow-hidden rounded-3xl bg-white shadow-2xl ${
                popupIsUrgent ? 'border-2 border-rose-500 shadow-rose-900/20' : 'border-2 border-amber-400'
              }`}
            >
              <div
                className={`flex items-center justify-between gap-3 border-b px-5 py-3.5 ${
                  popupIsUrgent ? 'border-rose-200 bg-rose-50/90' : 'border-amber-200 bg-amber-50/80'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`grid size-9 shrink-0 place-items-center rounded-xl text-white ${
                      popupIsUrgent ? 'bg-rose-600' : 'bg-amber-500'
                    }`}
                  >
                    {popupIsUrgent ? <AlertTriangle className="size-5" /> : <BellRing className="size-5" />}
                  </span>
                  <div className="min-w-0">
                    <p className={`truncate text-[15px] font-extrabold ${popupIsUrgent ? 'text-rose-800' : 'text-amber-900'}`}>
                      {popupState.kind === 'overdue'
                        ? t('managerMessages.overdueTitle')
                        : t('managerMessages.popupTitle', {
                            name: popupState.message.sender?.name || t('roles.manager'),
                          })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissPopup}
                  disabled={updatingId === popupState.message._id}
                  className="grid size-9 shrink-0 place-items-center rounded-xl text-stone-500 hover:bg-white/80 hover:text-ink"
                  aria-label={t('common.close')}
                >
                  <X className="size-5" />
                </button>
              </div>

              <div className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${categoryStyles[popupState.message.category || 'task']}`}>
                    {t(`managerMessages.category.${popupState.message.category || 'task'}`)}
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${statusStyles[popupState.message.status]}`}>
                    {statusLabel(popupState.message.status)}
                  </span>
                  {renderDueBadge(popupState.message)}
                </div>

                {popupState.message.title && (
                  <h3 className="text-[18px] font-extrabold leading-snug text-ink">{popupState.message.title}</h3>
                )}
                {popupState.message.body && (
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-stone-700">{popupState.message.body}</p>
                )}
                {popupState.message.voiceNote && (
                  <VoicePlayer src={popupState.message.voiceNote} duration={popupState.message.voiceDuration} />
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-100 pt-3.5">
                  {isManager ? (
                    <>
                      <button
                        type="button"
                        onClick={dismissPopup}
                        className="btn-ghost min-h-10 px-4 text-[14px]"
                      >
                        {t('common.close')}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await pushAlert(popupState.message)
                          dismissPopup()
                        }}
                        disabled={updatingId === popupState.message._id}
                        className="btn min-h-10 bg-rose-600 px-4 text-[14px] text-white hover:bg-rose-700"
                      >
                        <BellRing className="size-4" /> {t('managerMessages.pushNotification')}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={dismissPopup}
                        disabled={updatingId === popupState.message._id}
                        className="btn-ghost min-h-10 px-3.5 text-[14px]"
                      >
                        {t('managerMessages.okay')}
                      </button>
                      {popupState.message.status === 'pending' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateStatus(popupState.message, 'in_progress')
                            if (popupState.kind === 'overdue') dismissPopup()
                          }}
                          disabled={updatingId === popupState.message._id}
                          className="btn min-h-10 bg-sky-600 px-3.5 text-[14px] text-white hover:bg-sky-700"
                        >
                          <Check className="size-4" /> {t('managerMessages.markInProgress')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => updateStatus(popupState.message, 'done')}
                        disabled={updatingId === popupState.message._id}
                        className="btn min-h-10 bg-emerald-700 px-3.5 text-[14px] text-white hover:bg-emerald-800"
                      >
                        <CheckCheck className="size-4" /> {t('managerMessages.markDone')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Full Tasks Sheet (opened from Tasks card or urgent ticker) */}
      <Sheet
        open={open}
        onClose={() => {
          if (recording) stopRecording()
          setOpen(false)
        }}
        title={t(isManager ? 'managerMessages.managerTitle' : 'managerMessages.inboxTitle')}
        wide
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { id: 'active', label: t('managerMessages.activeTab'), count: counts.active, border: summaryBorderStyles.pending, activeRing: 'ring-2 ring-amber-400 bg-amber-50/50' },
              { id: 'in_progress', label: statusLabel('in_progress'), count: counts.in_progress, border: summaryBorderStyles.in_progress, activeRing: 'ring-2 ring-sky-400 bg-sky-50/50' },
              { id: 'done', label: statusLabel('done'), count: counts.done, border: summaryBorderStyles.done, activeRing: 'ring-2 ring-emerald-400 bg-emerald-50/50' },
            ].map((tab) => {
              const selected = statusTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusTab(tab.id)}
                  className={`rounded-xl border border-stone-200 border-l-4 ${tab.border} px-3 py-2 text-left transition ${
                    selected ? tab.activeRing : 'bg-white hover:bg-stone-50'
                  }`}
                >
                  <p className="text-[20px] font-extrabold leading-none text-ink tabular">{tab.count}</p>
                  <p className="mt-1 text-[12px] font-semibold text-stone-600">{tab.label}</p>
                </button>
              )
            })}
          </div>

          {isManager ? (
            <div className="space-y-4">
              <form onSubmit={sendMessage} className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/70 p-4">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-9 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
                      <Send className="size-4" />
                    </span>
                    <h3 className="text-[16px] font-bold text-ink">{t('managerMessages.newMessage')}</h3>
                  </div>
                  <span className="rounded-full bg-saffron-100 px-2.5 py-1 text-[12px] font-bold text-saffron-800">
                    {t('managerMessages.allCooks')}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Field label={t('managerMessages.categoryLabel')}>
                    <select value={category} onChange={(e) => setCategory(e.target.value)} className="input min-h-10 text-[15px]" required>
                      {['task', 'urgent', 'reminder', 'general'].map((type) => (
                        <option key={type} value={type}>{t(`managerMessages.category.${type}`)}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t('managerMessages.title')} hint={t('common.optional')}>
                    <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="input min-h-10 text-[15px]" />
                  </Field>
                </div>

                {/* Timeline selector */}
                <div>
                  <span className="label">{t('managerMessages.timelineLabel')}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { v: '', label: t('managerMessages.noTimeline') },
                      { v: '10', label: '+10m' },
                      { v: '15', label: '+15m' },
                      { v: '30', label: '+30m' },
                      { v: '60', label: '+1h' },
                      { v: '120', label: '+2h' },
                      { v: 'custom', label: t('managerMessages.customTime') },
                    ].map((opt) => (
                      <button
                        key={opt.v || 'none'}
                        type="button"
                        onClick={() => setDuePreset(opt.v)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[13px] font-bold transition-colors ${
                          duePreset === opt.v
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-stone-200 bg-white text-stone-600 hover:border-indigo-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {duePreset === 'custom' && (
                    <input
                      type="datetime-local"
                      value={customDueAt}
                      onChange={(e) => setCustomDueAt(e.target.value)}
                      className="input mt-2 min-h-10 text-[15px]"
                      required
                    />
                  )}
                </div>

                <Field label={t('managerMessages.instruction')}>
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    rows={2}
                    maxLength={2000}
                    className="input min-h-20 resize-y text-[15px]"
                  />
                </Field>

                {/* Voice note recorder */}
                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-stone-200 bg-white p-2.5">
                  {!recording ? (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 text-[13px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <Mic className="size-4" />
                      {t('managerMessages.recordVoice')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex min-h-9 animate-pulse items-center gap-2 rounded-lg bg-rose-600 px-3 text-[13px] font-bold text-white hover:bg-rose-700 tabular"
                    >
                      <Square className="size-3.5 fill-current" />
                      {t('managerMessages.stopRecording')} · {formatRecTime(recSeconds)}
                    </button>
                  )}

                  {voiceNoteData && !recording && (
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <VoicePlayer src={voiceNoteData} duration={voiceDuration} className="min-w-0 flex-1" />
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceNoteData('')
                          setVoiceDuration(0)
                        }}
                        className="grid size-8 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label={t('common.remove')}
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  )}
                </div>

                <SaveButton state={saveState} disabled={recording || (!body.trim() && !voiceNoteData)}>
                  {t('managerMessages.send')}
                </SaveButton>
              </form>

              <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
                {loading ? (
                  <p className="p-5 text-[14px] text-stone-500">{t('managerMessages.loading')}</p>
                ) : filteredMessages.length === 0 ? (
                  <div className="p-4"><Empty icon={MessageSquareText}>{t('managerMessages.noMessages')}</Empty></div>
                ) : (
                  <div className="max-h-[42vh] divide-y divide-stone-100 overflow-y-auto">
                    {filteredMessages.map((message) => (
                      <article
                        key={message._id}
                        className={`flex flex-col gap-2.5 border-l-4 px-4 py-3.5 sm:flex-row sm:items-start ${urgencyLeftBorder[message.category || 'task']}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-saffron-100 px-2 py-0.5 text-[11px] font-bold text-saffron-800">
                              {t('managerMessages.allCooks')}
                            </span>
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${categoryStyles[message.category || 'task']}`}>
                              {t(`managerMessages.category.${message.category || 'task'}`)}
                            </span>
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusStyles[message.status]}`}>
                              {statusLabel(message.status)}
                            </span>
                            {renderDueBadge(message)}
                          </div>
                          {message.title && <h4 className="mt-1 text-[15px] font-bold text-ink">{message.title}</h4>}
                          {message.body && <p className="mt-0.5 whitespace-pre-wrap text-[14px] text-stone-700">{message.body}</p>}
                          {message.voiceNote && (
                            <VoicePlayer src={message.voiceNote} duration={message.voiceDuration} className="mt-2 max-w-xs" />
                          )}
                          <p className="mt-1.5 text-[12px] text-stone-500">{formatDate(message.createdAt)}</p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {message.status !== 'done' && (
                            <button
                              type="button"
                              onClick={() => pushAlert(message)}
                              disabled={updatingId === message._id}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[12px] font-bold text-rose-700 hover:bg-rose-100"
                              title={t('managerMessages.pushNotification')}
                            >
                              <BellRing className="size-3.5" />
                              <span>{t('managerMessages.pushNotification')}</span>
                            </button>
                          )}
                          {deleteConfirmId === message._id ? (
                            <span className="flex items-center gap-1.5">
                              <button type="button" onClick={() => deleteMessage(message)} disabled={updatingId === message._id} className="text-[12px] font-bold text-rose-700 hover:underline">
                                {t('managerMessages.confirmDelete')}
                              </button>
                              <button type="button" onClick={() => setDeleteConfirmId('')} className="grid size-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100" aria-label={t('common.cancel')}>
                                <X className="size-4" />
                              </button>
                            </span>
                          ) : (
                            <button type="button" onClick={() => deleteMessage(message)} className="grid size-9 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-700" aria-label={t('managerMessages.deleteMessage')}>
                              <Trash2 className="size-4" />
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
              {loading ? (
                <p className="p-5 text-[14px] text-stone-500">{t('managerMessages.loading')}</p>
              ) : loadError ? (
                <p className="p-5 text-[14px] text-rose-700">{loadError}</p>
              ) : filteredMessages.length === 0 ? (
                <div className="p-4"><Empty icon={MessageSquareText}>{t('managerMessages.noMessages')}</Empty></div>
              ) : (
                <div className="max-h-[55vh] divide-y divide-stone-100 overflow-y-auto">
                  {filteredMessages.map((message) => (
                    <article
                      key={message._id}
                      className={`flex flex-col gap-3 border-l-4 px-4 py-3.5 sm:flex-row sm:items-start ${urgencyLeftBorder[message.category || 'task']}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-[12px] font-semibold text-stone-500">
                            {t('managerMessages.senderName', { name: message.sender?.name || t('roles.manager') })}
                          </p>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${categoryStyles[message.category || 'task']}`}>
                            {t(`managerMessages.category.${message.category || 'task'}`)}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusStyles[message.status]}`}>
                            {statusLabel(message.status)}
                          </span>
                          {renderDueBadge(message)}
                        </div>
                        {message.title && <h3 className="mt-1 text-[15px] font-bold text-ink">{message.title}</h3>}
                        {message.body && <p className="mt-0.5 whitespace-pre-wrap text-[14px] text-stone-700">{message.body}</p>}
                        {message.voiceNote && (
                          <VoicePlayer src={message.voiceNote} duration={message.voiceDuration} className="mt-2 max-w-xs" />
                        )}
                        <p className="mt-1.5 text-[12px] text-stone-500">{formatDate(message.createdAt)}</p>
                      </div>
                      {message.status !== 'done' && (
                        <div className="flex shrink-0 flex-wrap gap-2">
                          {message.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(message, 'in_progress')}
                              disabled={updatingId === message._id}
                              className="btn-soft min-h-9 px-3 text-[13px]"
                            >
                              <Check className="size-4" /> {t('managerMessages.markInProgress')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => updateStatus(message, 'done')}
                            disabled={updatingId === message._id}
                            className="btn min-h-9 bg-emerald-700 px-3 text-[13px] text-white hover:bg-emerald-800"
                          >
                            <CheckCheck className="size-4" /> {t('managerMessages.markDone')}
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Sheet>
    </TasksCtx.Provider>
  )
}

export function DashboardTasksCard() {
  const { t } = useTranslation()
  const ctx = useContext(TasksCtx)
  if (!ctx) return null

  const { activeMessages, now, isManager, openModal } = ctx
  const hasOverdueOrUrgent = activeMessages.some(
    (m) => m.category === 'urgent' || (m.dueAt && new Date(m.dueAt).getTime() - now <= TEN_MIN_MS),
  )
  const hasReminderOrPending = activeMessages.some((m) => m.category === 'reminder' || m.status === 'pending')
  const hasActive = activeMessages.length > 0

  const theme = hasOverdueOrUrgent
    ? {
        card: 'border-rose-400 bg-gradient-to-br from-rose-50 via-white to-white hover:border-rose-500',
        label: 'text-rose-800',
        badge: 'bg-rose-600 text-white',
        cta: 'text-rose-700',
      }
    : hasReminderOrPending
      ? {
          card: 'border-amber-400 bg-gradient-to-br from-amber-50/90 via-white to-white hover:border-amber-500',
          label: 'text-amber-800',
          badge: 'bg-amber-500 text-white',
          cta: 'text-amber-800',
        }
      : hasActive
        ? {
            card: 'border-indigo-300 bg-gradient-to-br from-indigo-50/90 via-white to-white hover:border-indigo-500',
            label: 'text-indigo-800',
            badge: 'bg-indigo-600 text-white',
            cta: 'text-indigo-700',
          }
        : {
            card: 'border-stone-200 bg-white hover:border-stone-400',
            label: 'text-stone-600',
            badge: 'bg-stone-700 text-white',
            cta: 'text-stone-700',
          }

  return (
    <button
      type="button"
      onClick={openModal}
      className={`card card-lift group relative overflow-hidden p-5 text-left ${theme.card}`}
    >
      <div className="flex items-center justify-between">
        <span className={`text-[15px] font-semibold ${theme.label}`}>{t('managerMessages.tasksCardTitle')}</span>
        <span className={`grid size-10 place-items-center rounded-xl shadow-xs transition-transform duration-200 group-hover:scale-105 ${theme.badge}`}>
          <ClipboardList className="size-5" />
        </span>
      </div>
      <p className="mt-2 text-[22px] font-extrabold tracking-tight text-ink tabular">
        {hasActive ? t('managerMessages.activeCount', { count: activeMessages.length }) : t('managerMessages.allClear')}
      </p>
      <p className="mt-1 line-clamp-1 text-[13px] text-stone-600">
        {isManager ? t('managerMessages.tasksCardSubtitleManager') : t('managerMessages.tasksCardSubtitleStaff')}
      </p>
      <span className={`mt-3 inline-flex items-center gap-1 text-[14px] font-bold transition-transform group-hover:translate-x-0.5 ${theme.cta}`}>
        {t('managerMessages.openTasks')} <ArrowRight className="size-4" />
      </span>
    </button>
  )
}

export function DashboardUrgentTicker() {
  const { t } = useTranslation()
  const ctx = useContext(TasksCtx)
  if (!ctx || !ctx.urgentTickerTasks.length) return null

  const { urgentTickerTasks, now, openModal } = ctx

  const itemsText = urgentTickerTasks.map((m) => {
    const diff = new Date(m.dueAt).getTime() - now
    const timeTag = diff <= 0 ? t('managerMessages.overdueBy', { time: formatRemaining(diff) }) : t('managerMessages.dueIn', { time: formatRemaining(diff) })
    const content = m.title && m.body ? `${m.title}: ${m.body}` : m.title || m.body || t('managerMessages.voiceNote')
    return `${content} (${timeTag})`
  })

  const renderStrip = (prefix) => (
    <div className="flex shrink-0 items-center gap-6 pr-6">
      {itemsText.map((txt, idx) => (
        <span key={`${prefix}-${idx}`} className="inline-flex items-center gap-2 whitespace-nowrap text-[14px] font-bold text-rose-700">
          <AlertTriangle className="size-4 shrink-0 text-rose-600" />
          <span>{txt}</span>
        </span>
      ))}
    </div>
  )

  return (
    <button
      type="button"
      onClick={openModal}
      className="flex w-full items-center overflow-hidden rounded-2xl border-2 border-rose-500 bg-rose-50/95 py-2.5 text-left shadow-xs transition-colors hover:bg-rose-100/80"
      aria-label={t('managerMessages.urgentTickerLabel')}
    >
      <span className="z-10 ml-3 mr-2 shrink-0 rounded-lg bg-rose-600 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">
        {t('managerMessages.urgentTickerLabel')}
      </span>
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="animate-ticker">
          {renderStrip('a')}
          {renderStrip('b')}
        </div>
      </div>
    </button>
  )
}

export default DashboardTasksProvider
