import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, CheckCheck, Clock3, MessageSquareText, Send, Trash2, X } from 'lucide-react'
import { toast as reactToast } from 'react-toastify'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { del, get, patch, post } from '../lib/api'
import { fmtDate } from '../lib/format'
import { useSaveState } from '../lib/hooks'
import { Empty, Field, SaveButton, SectionTitle } from './ui'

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

const summaryBorderStyles = {
  pending: 'border-amber-400',
  in_progress: 'border-sky-500',
  done: 'border-emerald-500',
}

export default function DashboardMessages() {
  const { t, i18n } = useTranslation()
  const { isManager } = useAuth()
  const toast = useToast()
  const [saveState, runSave] = useSaveState()
  const [messages, setMessages] = useState([])
  const [staff, setStaff] = useState([])
  const [recipientId, setRecipientId] = useState('')
  const [category, setCategory] = useState('general')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [updatingId, setUpdatingId] = useState('')
  const [deleteConfirmId, setDeleteConfirmId] = useState('')
  const dismissedPopupIds = useRef(new Set())

  const loadMessages = useCallback(async (quiet = false) => {
    try {
      const [rows, users] = await Promise.all([
        get('/messages'),
        isManager ? get('/users') : Promise.resolve([]),
      ])
      setMessages(rows)
      const availableStaff = users.filter((person) => person.active !== false && person.role !== 'manager')
      setStaff(availableStaff)
      setRecipientId((current) => current || availableStaff[0]?._id || '')
      setLoadError('')
    } catch (error) {
      if (!quiet) setLoadError(error?.message || t('errors.generic'))
    } finally {
      setLoading(false)
    }
  }, [isManager, t])

  useEffect(() => {
    const initialFetch = setTimeout(() => loadMessages(), 0)
    const timer = setInterval(() => loadMessages(true), 30_000)
    return () => {
      clearTimeout(initialFetch)
      clearInterval(timer)
    }
  }, [loadMessages])

  const counts = useMemo(
    () => ({
      pending: messages.filter((message) => message.status === 'pending').length,
      in_progress: messages.filter((message) => message.status === 'in_progress').length,
      done: messages.filter((message) => message.status === 'done').length,
    }),
    [messages],
  )

  const pendingMessage = !isManager ? messages.find((message) => message.status === 'pending') : null

  const sendMessage = async (event) => {
    event.preventDefault()
    if (!recipientId || !body.trim()) return
    await runSave(async () => {
      const message = await post('/messages', { recipientId, category, title: title.trim(), body: body.trim() })
      setMessages((current) => [message, ...current])
      setCategory('general')
      setTitle('')
      setBody('')
      toast.success(t('managerMessages.sent'))
    }).catch((error) => toast.error(error?.message || t('errors.generic')))
  }

  const updateStatus = useCallback(async (message, status, toastId) => {
    setUpdatingId(message._id)
    try {
      const updated = await patch(`/messages/${message._id}/status`, { status })
      setMessages((current) => current.map((entry) => (entry._id === updated._id ? updated : entry)))
      if (toastId) reactToast.dismiss(toastId)
    } catch (error) {
      toast.error(error?.message || t('errors.generic'))
    } finally {
      setUpdatingId('')
    }
  }, [toast, t])

  useEffect(() => {
    if (!pendingMessage) return
    const toastId = `manager-message-${pendingMessage._id}`
    if (dismissedPopupIds.current.has(toastId) || reactToast.isActive(toastId)) return

    reactToast.warning(
      <div className="min-w-0 pr-2">
        <p className="text-[13px] font-bold">{t('managerMessages.popupTitle', { name: pendingMessage.sender?.name || t('roles.manager') })}</p>
        <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${categoryStyles[pendingMessage.category || 'general']}`}>
          {t(`managerMessages.category.${pendingMessage.category || 'general'}`)}
        </span>
        {pendingMessage.title && <p className="mt-0.5 text-[15px] font-bold text-stone-900">{pendingMessage.title}</p>}
        <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-stone-700">{pendingMessage.body}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              void updateStatus(pendingMessage, 'in_progress', toastId)
            }}
            disabled={updatingId === pendingMessage._id}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-white px-3 text-[13px] font-bold text-sky-800 ring-1 ring-sky-200 hover:bg-sky-50"
          >
            <Check className="size-4" /> {t('managerMessages.markViewed')}
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              void updateStatus(pendingMessage, 'done', toastId)
            }}
            disabled={updatingId === pendingMessage._id}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-[13px] font-bold text-white hover:bg-emerald-800"
          >
            <CheckCheck className="size-4" /> {t('managerMessages.markDone')}
          </button>
        </div>
      </div>,
      {
        toastId,
        autoClose: false,
        closeOnClick: false,
        onClose: () => dismissedPopupIds.current.add(toastId),
      },
    )
  }, [pendingMessage, t, updateStatus, updatingId])

  const deleteMessage = async (message) => {
    if (deleteConfirmId !== message._id) {
      setDeleteConfirmId(message._id)
      return
    }
    setUpdatingId(message._id)
    try {
      await del(`/messages/${message._id}`)
      setMessages((current) => current.filter((entry) => entry._id !== message._id))
      setDeleteConfirmId('')
      toast.success(t('managerMessages.deleted'))
    } catch (error) {
      toast.error(error?.message || t('errors.generic'))
    } finally {
      setUpdatingId('')
    }
  }

  const statusLabel = (status) => t(`managerMessages.status.${status}`)
  const formatDate = (date) => fmtDate(date, i18n.language)
  const statusSummary = (
    <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
      {['pending', 'in_progress', 'done'].map((status) => (
        <div key={status} className={`rounded-xl border border-stone-200 border-l-4 ${summaryBorderStyles[status]} bg-white px-3 py-2.5 sm:px-4`}>
          <p className="text-[22px] font-extrabold leading-none text-ink tabular">{counts[status]}</p>
          <p className="mt-1.5 text-[12px] font-semibold text-stone-500">{statusLabel(status)}</p>
        </div>
      ))}
    </div>
  )

  return (
    <>
      <section className="space-y-3">
        <SectionTitle>{t(isManager ? 'managerMessages.managerTitle' : 'managerMessages.inboxTitle')}</SectionTitle>
        {isManager ? (
          <div className="space-y-4">
            {statusSummary}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              <form onSubmit={sendMessage} className="card space-y-4 border-emerald-200 p-4 sm:p-5 xl:col-span-2">
                <div className="flex items-center gap-3 border-b border-stone-100 pb-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-emerald-100 text-emerald-800">
                    <Send className="size-5" />
                  </span>
                  <div>
                    <h3 className="text-[17px] font-bold text-ink">{t('managerMessages.newMessage')}</h3>
                    <p className="mt-0.5 text-[13px] text-stone-500">{t('managerMessages.managerTitle')}</p>
                  </div>
                </div>
                {staff.length === 0 ? (
                  <p className="text-[14px] text-stone-500">{t('managerMessages.noStaff')}</p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label={t('managerMessages.recipient')}>
                        <select value={recipientId} onChange={(event) => setRecipientId(event.target.value)} className="input" required>
                          <option value="">{t('managerMessages.chooseRecipient')}</option>
                          {staff.map((person) => <option key={person._id} value={person._id}>{person.name} · {t(`roles.${person.role}`)}</option>)}
                        </select>
                      </Field>
                      <Field label={t('managerMessages.categoryLabel')}>
                        <select value={category} onChange={(event) => setCategory(event.target.value)} className="input" required>
                          {['general', 'task', 'reminder', 'urgent'].map((type) => (
                            <option key={type} value={type}>{t(`managerMessages.category.${type}`)}</option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    <Field label={t('managerMessages.title')} hint={t('common.optional')}>
                      <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} className="input" />
                    </Field>
                    <Field label={t('managerMessages.instruction')}>
                      <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} maxLength={2000} className="input min-h-28 resize-y" required />
                    </Field>
                    <SaveButton state={saveState} disabled={!staff.length || !body.trim()}>{t('managerMessages.send')}</SaveButton>
                  </>
                )}
              </form>

              <div className="card overflow-hidden xl:col-span-3">
                <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-3.5 sm:px-5">
                  <div className="flex items-center gap-2.5">
                    <Clock3 className="size-4 text-stone-500" />
                    <h3 className="text-[15px] font-bold text-ink">{t('managerMessages.sentMessages')}</h3>
                  </div>
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[12px] font-bold text-stone-600 tabular">{messages.length}</span>
                </div>
                {loading ? (
                  <p className="p-5 text-[14px] text-stone-500">{t('managerMessages.loading')}</p>
                ) : messages.length === 0 ? (
                  <div className="p-4"><Empty icon={MessageSquareText}>{t('managerMessages.noMessages')}</Empty></div>
                ) : (
                  <div className="max-h-[38rem] divide-y divide-stone-100 overflow-y-auto">
                    {messages.map((message) => (
                      <article key={message._id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:px-5">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-stone-100 text-[15px] font-bold text-stone-600">
                          {message.recipient?.name?.[0]?.toUpperCase() || '?'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[14px] font-bold text-ink">{message.recipient?.name}</p>
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${categoryStyles[message.category || 'general']}`}>
                              {t(`managerMessages.category.${message.category || 'general'}`)}
                            </span>
                            <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${statusStyles[message.status]}`}>
                              {statusLabel(message.status)}
                            </span>
                          </div>
                          {message.title && <h4 className="mt-1 text-[15px] font-bold text-ink">{message.title}</h4>}
                          <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-stone-700">{message.body}</p>
                          <p className="mt-2 text-[12px] text-stone-500">{formatDate(message.createdAt)}</p>
                        </div>
                        {deleteConfirmId === message._id ? (
                          <span className="flex shrink-0 items-center gap-2">
                            <button type="button" onClick={() => deleteMessage(message)} disabled={updatingId === message._id} className="text-[13px] font-bold text-rose-700 hover:underline">
                              {t('managerMessages.confirmDelete')}
                            </button>
                            <button type="button" onClick={() => setDeleteConfirmId('')} className="grid size-9 place-items-center rounded-lg text-stone-500 hover:bg-stone-100" aria-label={t('common.cancel')}>
                              <X className="size-4" />
                            </button>
                          </span>
                        ) : (
                          <button type="button" onClick={() => deleteMessage(message)} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-stone-500 hover:bg-rose-50 hover:text-rose-700" aria-label={t('managerMessages.deleteMessage')}>
                            <Trash2 className="size-4" /> <span className="sr-only">{t('managerMessages.deleteMessage')}</span>
                          </button>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {statusSummary}
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-3.5 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <MessageSquareText className="size-4 text-stone-500" />
                  <h3 className="text-[15px] font-bold text-ink">{t('managerMessages.inbox')}</h3>
                </div>
                <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[12px] font-bold text-stone-600 tabular">{messages.length}</span>
              </div>
              {loading ? (
                <p className="p-5 text-[14px] text-stone-500">{t('managerMessages.loading')}</p>
              ) : loadError ? (
                <p className="p-5 text-[14px] text-rose-700">{loadError}</p>
              ) : messages.length === 0 ? (
                <div className="p-4"><Empty icon={MessageSquareText}>{t('managerMessages.noMessages')}</Empty></div>
              ) : (
                <div className="divide-y divide-stone-100">
                  {messages.map((message) => (
                    <article key={message._id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:px-5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                        <MessageSquareText className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[13px] font-semibold text-stone-500">
                            {t('managerMessages.senderName', { name: message.sender?.name || t('roles.manager') })}
                          </p>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${categoryStyles[message.category || 'general']}`}>
                            {t(`managerMessages.category.${message.category || 'general'}`)}
                          </span>
                          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${statusStyles[message.status]}`}>
                            {statusLabel(message.status)}
                          </span>
                        </div>
                        {message.title && <h3 className="mt-1 text-[16px] font-bold text-ink">{message.title}</h3>}
                        <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-stone-700">{message.body}</p>
                        <p className="mt-2 text-[12px] text-stone-500">{formatDate(message.createdAt)}</p>
                      </div>
                      {message.status !== 'done' && (
                        <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                          {message.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(message, 'in_progress')}
                              disabled={updatingId === message._id}
                              className="btn-soft min-h-10 px-3 text-[13px]"
                            >
                              <Check className="size-4" /> {t('managerMessages.markViewed')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => updateStatus(message, 'done')}
                            disabled={updatingId === message._id}
                            className="btn min-h-10 bg-emerald-700 px-3 text-[13px] text-white hover:bg-emerald-800"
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
          </div>
        )}
      </section>
    </>
  )
}
