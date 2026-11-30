import { useEffect, useState } from 'react'
import { UserPlus, Save, KeyRound, Eye, EyeOff } from 'lucide-react'
import { Modal } from './ui'
import { addCourier, updateCourier } from '../hooks/useDelivery'

const toLatinDigits = (v) =>
  String(v || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

function suggestUsername(name, phone) {
  const cleanPhone = toLatinDigits(phone || '').replace(/\D/g, '')
  if (cleanPhone.length >= 4) return `d_${cleanPhone.slice(-6)}`
  const slug = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_\u0600-\u06ff]/g, '')
  return slug ? `d_${slug.slice(0, 14)}` : ''
}

export default function CourierEditor({ open, onClose, courier = null, onSaved, onError }) {
  const editing = !!courier
  const [form, setForm] = useState({
    name: '',
    phone: '',
    username: '',
    pin: '',
    active: true,
  })
  const [showPin, setShowPin] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm({
      name: courier?.name || '',
      phone: courier?.phone || '',
      username: courier?.username || '',
      pin: courier?.pin || '',
      active: courier?.active !== false,
    })
    setShowPin(false)
  }, [open, courier])

  async function submit(e) {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) return onError && onError('اكتب اسم المندوب أولاً.')
    setSaving(true)
    try {
      const phone = toLatinDigits(form.phone).trim()
      const username =
        toLatinDigits(form.username).trim() || suggestUsername(name, phone)
      const pin = toLatinDigits(form.pin).trim() || '1234'
      const active = !!form.active

      if (editing) {
        await updateCourier(courier.id, { name, phone, username, pin, active })
      } else {
        await addCourier({ name, phone, username, pin, active })
      }

      onSaved &&
        onSaved(
          editing
            ? `تم تحديث بيانات ${name} (الدخول: ${username} / السري: ${pin}).`
            : `تمت إضافة ${name} — اسم الدخول: ${username} | الرقم السري: ${pin}`,
        )
      onClose()
    } catch (err) {
      onError && onError(editing ? 'تعذّر تحديث بيانات المندوب.' : 'تعذّر إضافة المندوب.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'تعديل بيانات المندوب' : 'إضافة مندوب جديد'}>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="label">اسم المندوب</label>
          <input
            className="field"
            value={form.name}
            onChange={(e) => setForm((n) => ({ ...n, name: e.target.value }))}
            placeholder="مثال: خالد العنزي"
            autoFocus
          />
        </div>

        <div>
          <label className="label">رقم الجوال</label>
          <input
            className="field tnum"
            dir="ltr"
            inputMode="tel"
            value={form.phone}
            onChange={(e) => setForm((n) => ({ ...n, phone: e.target.value }))}
            placeholder="05xxxxxxxx"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="label">اسم الدخول للتطبيق</label>
            <input
              className="field tnum"
              dir="ltr"
              value={form.username}
              onChange={(e) => setForm((n) => ({ ...n, username: e.target.value }))}
              placeholder="مثال: khaled05"
            />
          </div>
          <div>
            <label className="label">الرقم السري (كلمة المرور)</label>
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                className="field tnum !pl-9"
                dir="ltr"
                value={form.pin}
                onChange={(e) => setForm((n) => ({ ...n, pin: e.target.value }))}
                placeholder="مثال: 1234"
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="w-7 h-7 grid place-items-center text-[#ece9e2]/55 hover:text-[#e6cd7a] absolute left-1.5 top-1/2 -translate-y-1/2"
                aria-label="إظهار أو إخفاء الرقم السري"
              >
                {showPin ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 rounded-xl bg-white/4 border border-white/10 px-3 py-2.5 cursor-pointer">
          <div>
            <div className="text-[12.5px] font-semibold text-[#f2efe6]">حالة المندوب في التشغيل</div>
            <div className="text-[10.5px] text-[#ece9e2]/45">
              {form.active ? 'نشط — متاح للإسناد والدخول' : 'متوقف مؤقتاً — مستبعد من الإسناد الجديد'}
            </div>
          </div>
          <input
            type="checkbox"
            checked={!!form.active}
            onChange={(e) => setForm((n) => ({ ...n, active: e.target.checked }))}
            className="w-4 h-4 accent-[#d4af37]"
          />
        </label>

        <div className="flex items-start gap-2 rounded-xl bg-[#d4af37]/8 border border-[#d4af37]/20 px-3 py-2 text-[10.5px] text-[#ece9e2]/65 leading-relaxed">
          <KeyRound size={14} className="text-[#d4af37] shrink-0 mt-0.5" />
          <span>
            إذا تركت اسم الدخول أو الرقم السري فارغاً يتم ضبطهما تلقائياً (الرقم السري الافتراضي{' '}
            <strong className="text-[#e6cd7a] tnum">1234</strong>) ويمكن تعديلهما في أي وقت.
          </span>
        </div>

        <button type="submit" className="btn btn-gold w-full" disabled={saving}>
          {editing ? <Save size={15} /> : <UserPlus size={15} />}
          {saving ? 'جارٍ الحفظ…' : editing ? 'حفظ التعديلات' : 'إضافة المندوب'}
        </button>
      </form>
    </Modal>
  )
}
