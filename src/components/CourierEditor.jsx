import { useEffect, useState } from 'react'
import { UserPlus, Save } from 'lucide-react'
import { Modal } from './ui'
import { addCourier, updateCourier } from '../hooks/useDelivery'

const toLatinDigits = (v) =>
  String(v || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

// إضافة مندوب جديد أو تعديل بيانات مندوب موجود.
// البيانات تُحفظ في المجموعة المشتركة، فتظهر في اللوحة وشاشة المندوب معاً.
export default function CourierEditor({ open, onClose, courier = null, onSaved, onError }) {
  const editing = !!courier
  const [form, setForm] = useState({ name: '', phone: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm({
      name: courier?.name || '',
      phone: courier?.phone || '',
    })
  }, [open, courier])

  async function submit(e) {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) return onError && onError('اكتب اسم المندوب أولاً.')
    setSaving(true)
    try {
      const phone = toLatinDigits(form.phone).trim()
      if (editing) await updateCourier(courier.id, { name, phone })
      else await addCourier({ name, phone })
      onSaved && onSaved(editing ? 'تم تحديث بيانات المندوب.' : `تمت إضافة ${name} إلى قائمة المناديب.`)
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
        <p className="text-[11px] text-[#ece9e2]/45 leading-relaxed">
          {editing
            ? 'تغيير الاسم يظهر فوراً في قائمة الاختيار وفي عهدة المناديب اليومية على الشاشتين.'
            : 'لإتاحة الدخول للمندوب على جواله، أضِفه كذلك كعضو في الفريق من زر «إدارة الفريق» في قائمة التطبيق، وسلّمه اسم المستخدم وكلمة المرور.'}
        </p>
        <button type="submit" className="btn btn-gold w-full" disabled={saving}>
          {editing ? <Save size={15} /> : <UserPlus size={15} />}
          {saving ? 'جارٍ الحفظ…' : editing ? 'حفظ التعديلات' : 'إضافة المندوب'}
        </button>
      </form>
    </Modal>
  )
}
