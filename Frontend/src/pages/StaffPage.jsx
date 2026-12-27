import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Plus, Trash2, Users } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { HeaderTabAction } from '../components/Navbar'
import { del, get, post, put } from '../lib/api'
import { useFetch, useSaveState } from '../lib/hooks'
import { Container, Field, Page, PageHeader, SaveButton, Sheet, SkeletonList } from '../components/ui'

const ROLES = ['cook', 'storekeeper', 'manager']
const COLORS = ['#dd2a27', '#ea580c', '#0891b2', '#7c3aed', '#db2777', '#16a34a', '#2563eb', '#ca8a04']

export default function StaffPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const [saveState, runSave] = useSaveState()

  const { data: staff, loading, reload } = useFetch(() => get('/users'), [])

  const [editing, setEditing] = useState(null) // null | 'new' | User
  const [form, setForm] = useState({ name: '', role: 'cook', pin: '', color: COLORS[0], lang: 'ta' })
  const [err, setErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const openNew = () => {
    setEditing('new')
    setForm({ name: '', role: 'cook', pin: '', color: COLORS[0], lang: 'ta' })
    setErr('')
    setConfirmDel(false)
  }

  const openEdit = (u) => {
    setEditing(u)
    setForm({ name: u.name, role: u.role, pin: '', color: u.color || COLORS[0], lang: u.lang || 'ta' })
    setErr('')
    setConfirmDel(false)
  }

  const saveStaff = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) return setErr(t('errors.required'))
    if (editing === 'new' && !/^\d{4}$/.test(form.pin)) return setErr(t('staff.pinRequired'))
    if (form.pin && !/^\d{4}$/.test(form.pin)) return setErr(t('staff.pinRequired'))

    const payload = {
      name: form.name.trim(),
      role: form.role,
      color: form.color,
      lang: form.lang,
      ...(form.pin ? { pin: form.pin } : {}),
    }

    await runSave(async () => {
      if (editing === 'new') await post('/users', payload)
      else await put(`/users/${editing._id}`, payload)
      setEditing(null)
      reload()
      toast.success(t('staff.saved'))
    }).catch((ex) => toast.error(ex?.message || t('errors.generic')))
  }

  const removeStaff = async () => {
    if (!confirmDel) return setConfirmDel(true)
    try {
      await del(`/users/${editing._id}`)
      setEditing(null)
      reload()
      toast.success(t('staff.removed'))
    } catch (ex) {
      toast.error(ex?.message || t('errors.generic'))
    }
  }

  const activeStaff = (staff || []).filter((u) => u.active !== false && u.name !== 'Cooks')

  return (
    <Page accent="core">
      <HeaderTabAction>
        <button type="button" onClick={openNew} className="btn-accent min-h-9 px-3.5 text-[14px]">
          <Plus className="size-4" />
          {t('staff.addStaff')}
        </button>
      </HeaderTabAction>

      <PageHeader
        icon={Users}
        title={t('staff.title')}
        subtitle={t('staff.subtitle')}
        actions={
          <button type="button" onClick={openNew} className="btn-accent lg:hidden">
            <Plus className="size-5" />
            {t('staff.addStaff')}
          </button>
        }
      />

      <Container>
        {loading && !staff ? (
          <SkeletonList rows={4} />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {activeStaff.map((u) => (
              <div key={u._id} className="card flex items-center gap-4 p-4">
                <span
                  className="grid size-14 shrink-0 place-items-center rounded-2xl text-[22px] font-extrabold text-white shadow-sm"
                  style={{ backgroundColor: u.color || '#dd2a27' }}
                >
                  {u.name?.[0]?.toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[19px] font-bold text-ink">{u.name}</p>
                  <p className="text-[14px] text-stone-500">
                    {t(`roles.${u.role}`)} · {u.lang === 'ta' ? 'தமிழ்' : 'English'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(u)}
                  className="grid size-11 shrink-0 place-items-center rounded-xl text-stone-500 hover:bg-stone-100"
                  aria-label={t('common.edit')}
                >
                  <Pencil className="size-5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Container>

      <Sheet
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? t('staff.addStaff') : t('staff.editStaff')}
      >
        <form onSubmit={saveStaff} className="space-y-4">
          <Field label={t('common.name')}>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t('common.category')}>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="input">
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {t(`roles.${r}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('staff.defaultLang')}>
              <select value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value })} className="input">
                <option value="ta">தமிழ்</option>
                <option value="en">English</option>
              </select>
            </Field>
          </div>

          <Field label={t('staff.pin')} hint={editing !== 'new' ? t('staff.pinKeep') : undefined}>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={form.pin}
              onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              className="input tracking-[0.4em]"
              placeholder="••••"
            />
          </Field>

          <div>
            <span className="label">{t('staff.color')}</span>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm({ ...form, color: c })}
                  className={`size-11 rounded-xl transition ${form.color === c ? 'scale-110 ring-3 ring-stone-900 ring-offset-2' : ''}`}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>

          {err && <p className="text-[15px] font-semibold text-brand-600">⚠ {err}</p>}

          <SaveButton state={saveState}>{t('common.save')}</SaveButton>

          {editing && editing !== 'new' && (
            <button type="button" onClick={removeStaff} className="btn-ghost w-full text-rose-700 hover:bg-rose-50">
              <Trash2 className="size-4" />
              {confirmDel ? t('stock.removeConfirm') : t('common.delete')}
            </button>
          )}
        </form>
      </Sheet>
    </Page>
  )
}
