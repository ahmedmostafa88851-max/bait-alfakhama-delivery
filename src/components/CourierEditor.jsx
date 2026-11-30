import { useEffect, useState } from 'react'
import { UserPlus, Save } from 'lucide-react'
import { Modal } from './ui'
import { addCourier, updateCourier } from '../hooks/useDelivery'

const toLatinDigits = (v) =>
  String(v || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

export default function CourierEditor({ open, onClose, courier = null, onSaved, onError }) {
  const editing = !!courier
  const [form, setForm] = useState({ name: '', phone: '', active: true })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm({
      name: courier?.name || '',
      phone: courier?.phone || '',
      active: courier?.active !== false,
    })
  }, [open, courier])

  async function submit(e) {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) return onError && onError('اكتب اسم المندوب أولاً.')
    setSaving(true)
    try {
      const phone = toLatinDigits(form.phone).trim()
      const active = !!form.active
      if (editing) await updateCourier(courier.id, { name, phone, active })
      else await addCourier({ name, phone, active })
      onSaved &&
        onSaved(editing ? 'تم تحديث بيانات المندوب.' : `تمت إضافة ${name} إلى قائمة المناديب.`)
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
          <label className="label">رقم الجوال (اختياري)</label>
          <input
            className="field tnum"
            dir="ltr"
            inputMode="tel"
            value={form.phone}
            onChange={(e) => setForm((n) => ({ ...n, phone: e.target.value }))}
            placeholder="05xxxxxxxx"
          />
        </div>
        <label className="flex items-center justify-between gap-3 rounded-xl bg-white/4 border border-white/10 px-3 py-2.5 cursor-pointer">
          <div>
            <div className="text-[12.5px] font-semibold text-[#f2efe6]">حالة المندوب في التشغيل</div>
            <div className="text-[10.5px] text-[#ece9e2]/45">
              {form.active ? 'نشط — متاح لاستلام وإسناد الطلبات' : 'متوقف مؤقتاً — مستبعد من الإسناد الجديد'}
            </div>
          </div>
          <input
            type="checkbox"
            checked={!!form.active}
            onChange={(e) => setForm((n) => ({ ...n, active: e.target.checked }))}
            className="w-4 h-4 accent-[#d4af37]"
          />
        </label>
        <p className="text-[11px] text-[#ece9e2]/45 leading-relaxed">
          {editing
            ? 'تعديلات الاسم والجوال والحالة تُحدّث فوراً في لوحة الإدارة وشاشة المندوب.'
            : 'يُضاف المندوب مباشرة إلى قائمة المناديب ويمكن إسناد الطلبات له وتفعيل حسابه على جواله.'}
        </p>
        <button type="submit" className="btn btn-gold w-full" disabled={saving}>
          {editing ? <Save size={15} /> : <UserPlus size={15} />}
          {saving ? 'جارٍ الحفظ…' : editing ? 'حفظ التعديلات' : 'إضافة المندوب'}
        </button>
      </form>
    </Modal>
  )
}
