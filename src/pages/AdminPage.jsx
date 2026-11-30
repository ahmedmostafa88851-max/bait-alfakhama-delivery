import { useEffect, useMemo, useState } from 'react'
import {
  Plus,
  RefreshCw,
  RotateCcw,
  Bike,
  Package,
  Truck,
  CheckCircle2,
  Wallet,
  CreditCard,
  Send,
  Trash2,
  User,
  Phone,
  MapPin,
  Receipt,
  UserPlus,
  Pencil,
  Copy,
  Check,
  Users,
  Search,
  Power,
} from 'lucide-react'
import {
  useCouriers,
  useOrders,
  createOrder,
  clearOrders,
  removeOrder,
  toggleCourierActive,
  removeCourier,
  isDeliveredToday,
  isCash,
  paymentLabel,
  STATUS,
  statusOf,
  money,
  fmtDateTime,
  supabaseErrorText,
} from '../hooks/useDelivery'
import { Money, StatusBadge, Stat, SectionHeading, Timeline, ConfirmDialog } from '../components/ui'
import CourierEditor from '../components/CourierEditor'
import OfficialToneCard from '../components/OfficialToneCard'
import CloudStatusCard from '../components/CloudStatusCard'
import LiveMapCard from '../components/LiveMapCard'
import ScreenSwitch from '../components/ScreenSwitch'

const toLatinDigits = (v) =>
  String(v || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

const DEFAULT_AREA = 'حي الورود - تبوك'
const DEFAULT_ITEMS = 'برجر فاخر ×2، بطاطس مقرمشة ×1، مشروب غازي ×2'

export default function AdminPage() {
  const { data: orders, loading: ordersLoading, refetch: refetchOrders, error: ordersError, stale } = useOrders()
  const { data: couriers, loading: couriersLoading, refetch: refetchCouriers } = useCouriers()

  const activeCouriers = useMemo(() => couriers.filter((c) => c.active !== false), [couriers])

  const [form, setForm] = useState({
    courierId: '',
    customer: '',
    phone: '',
    area: DEFAULT_AREA,
    payment: 'cash',
    amount: '',
    items: DEFAULT_ITEMS,
  })
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [courierFilter, setCourierFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [editorCourier, setEditorCourier] = useState(null)

  const [teamSearch, setTeamSearch] = useState('')
  const [teamFilter, setTeamFilter] = useState('all')
  const [teamBusyId, setTeamBusyId] = useState(null)

  useEffect(() => {
    if (activeCouriers.length === 0) {
      if (form.courierId) setForm((f) => ({ ...f, courierId: '' }))
      return
    }
    const existsInActive = activeCouriers.some((c) => c.id === form.courierId)
    if (!form.courierId || !existsInActive) {
      setForm((f) => ({ ...f, courierId: activeCouriers[0].id }))
    }
  }, [activeCouriers, form.courierId])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), notice.detail ? 30000 : 3500)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => {
    refetchOrders()
    refetchCouriers()
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.hidden) return
      refetchOrders()
      refetchCouriers()
    }
    const onFocus = () => onVisible()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
    if (typeof window !== 'undefined') window.addEventListener('focus', onFocus)
    return () => {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
      if (typeof window !== 'undefined') window.removeEventListener('focus', onFocus)
    }
  }, [refetchOrders, refetchCouriers])

  const stats = useMemo(() => {
    const total = orders.length
    const inProgress = orders.filter((o) => ['assigned', 'accepted', 'picked', 'on_the_way'].includes(o.status)).length
    const delivered = orders.filter((o) => o.status === 'delivered').length
    const deliveredToday = orders.filter(isDeliveredToday)
    const cash = deliveredToday.filter(isCash).reduce((s, o) => s + (Number(o.amount) || 0), 0)
    const digital = deliveredToday.filter((o) => !isCash(o)).reduce((s, o) => s + (Number(o.amount) || 0), 0)
    return { total, inProgress, delivered, deliveredToday, cash, digital }
  }, [orders])

  const ledger = useMemo(() => {
    const today = orders.filter(isDeliveredToday)
    return couriers.map((c) => {
      const rows = today.filter((o) => o.courierId === c.id)
      const activeCount = orders.filter(
        (o) => o.courierId === c.id && ['assigned', 'accepted', 'picked', 'on_the_way'].includes(o.status),
      ).length
      const cash = rows.filter(isCash).reduce((s, o) => s + (Number(o.amount) || 0), 0)
      const digital = rows.filter((o) => !isCash(o)).reduce((s, o) => s + (Number(o.amount) || 0), 0)
      return {
        courier: c,
        active: c.active !== false,
        activeCount,
        count: rows.length,
        cash,
        digital,
        total: cash + digital,
      }
    })
  }, [orders, couriers])

  const filteredTeam = useMemo(() => {
    const q = teamSearch.trim().toLowerCase()
    return ledger.filter((item) => {
      if (teamFilter === 'active' && !item.active) return false
      if (teamFilter === 'inactive' && item.active) return false
      if (!q) return true
      const nameMatch = String(item.courier.name || '').toLowerCase().includes(q)
      const phoneMatch = String(item.courier.phone || '').toLowerCase().includes(q)
      return nameMatch || phoneMatch
    })
  }, [ledger, teamSearch, teamFilter])

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (courierFilter !== 'all' && o.courierId !== courierFilter) return false
      if (statusFilter !== 'all' && o.status !== statusFilter) return false
      return true
    })
  }, [orders, courierFilter, statusFilter])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    const courier = activeCouriers.find((c) => c.id === form.courierId)
    const customer = form.customer.trim()
    const phone = toLatinDigits(form.phone).replace(/[^\d+]/g, '')
    const amount = Number(toLatinDigits(form.amount))
    if (!courier) return setNotice({ type: 'error', text: 'اختر مندوباً نشطاً أولاً.' })
    if (!customer) return setNotice({ type: 'error', text: 'اكتب اسم العميل.' })
    if (!phone) return setNotice({ type: 'error', text: 'اكتب رقم جوال العميل.' })
    if (!Number.isFinite(amount) || amount <= 0) return setNotice({ type: 'error', text: 'أدخل مبلغاً صحيحاً.' })

    setSaving(true)
    try {
      const row = await createOrder({
        courier,
        customer,
        phone,
        area: form.area.trim() || DEFAULT_AREA,
        payment: form.payment,
        amount: Number(amount) || 0,
        items: form.items.trim(),
        orders,
      })
      setNotice({ type: 'ok', text: `تم إسناد الطلب ${row.code} إلى ${courier.name}.` })
      setForm((f) => ({ ...f, customer: '', phone: '', amount: '', area: DEFAULT_AREA, items: DEFAULT_ITEMS }))
    } catch (err) {
      const raw = supabaseErrorText(err)
      setNotice({
        type: 'error',
        text: 'تعذّر إرسال الطلب — رسالة الخطأ الفعلية من Supabase:',
        detail: raw || String(err),
      })
    } finally {
      setSaving(false)
    }
  }

  async function onToggleCourier(item) {
    setTeamBusyId(item.courier.id)
    try {
      const nextActive = await toggleCourierActive(item.courier)
      await refetchCouriers()
      setNotice({
        type: 'ok',
        text: nextActive
          ? `تم تفعيل المندوب ${item.courier.name} وإتاحته للإسناد.`
          : `تم إيقاف المندوب ${item.courier.name} مؤقتاً.`,
      })
    } catch (err) {
      setNotice({
        type: 'error',
        text: 'تعذّر تغيير حالة المندوب — رسالة الخطأ الفعلية:',
        detail: supabaseErrorText(err) || String(err),
      })
    } finally {
      setTeamBusyId(null)
    }
  }

  async function onDeleteCourier(item) {
    if (item.activeCount > 0) {
      return setNotice({
        type: 'error',
        text: `لا يمكن حذف ${item.courier.name} لوجود ${item.activeCount} طلب نشط مسند إليه حالياً.`,
      })
    }
    setTeamBusyId(item.courier.id)
    try {
      await removeCourier(item.courier.id)
      if (courierFilter === item.courier.id) setCourierFilter('all')
      await refetchCouriers()
      setNotice({ type: 'ok', text: `تم حذف المندوب ${item.courier.name}.` })
    } catch (err) {
      setNotice({
        type: 'error',
        text: 'تعذّر حذف المندوب — رسالة الخطأ الفعلية:',
        detail: supabaseErrorText(err) || String(err),
      })
    } finally {
      setTeamBusyId(null)
    }
  }

  async function doReset() {
    setResetting(true)
    try {
      const res = await clearOrders()
      setNotice({
        type: res.failed > 0 ? 'error' : 'ok',
        text:
          res.failed > 0
            ? `تم حذف ${res.removed} طلب، وتعذّر حذف ${res.failed} طلب (تحتاج صلاحية مشرف).`
            : `تم حذف ${res.removed} طلب من بيانات التجربة.`,
      })
      setConfirmReset(false)
    } catch (err) {
      setNotice({ type: 'error', text: 'تعذّر إعادة الضبط بالكامل.' })
    } finally {
      setResetting(false)
    }
  }

  async function onDelete(order) {
    try {
      await removeOrder(order.id)
      setNotice({ type: 'ok', text: `تم حذف الطلب ${order.code}.` })
    } catch (err) {
      setNotice({ type: 'error', text: 'لا تملك صلاحية حذف هذا الطلب — الحذف متاح لمنشئ الطلب أو المشرف.' })
    }
  }

  const loading = ordersLoading || couriersLoading

  return (
    <div className="h-full overflow-y-auto pb-28 md:pb-10">
      <header className="sticky top-0 z-20 border-b border-white/8 bg-[#0b0b0e]/92 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-6xl mx-auto w-full px-4 md:px-8 py-3.5 md:py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-semibold tracking-wide text-[#d4af37] bg-[#d4af37]/12 border border-[#d4af37]/25 rounded-full px-2 py-0.5">
                  لوحة الإدارة
                </span>
                {stale ? (
                  <span className="text-[10px] text-[#ffb547] flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#ffb547]" />
                    نسخة محفوظة
                  </span>
                ) : (
                  <span className="text-[10px] text-[#4ade80] flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80] animate-pulse" />
                    مزامنة لحظية
                  </span>
                )}
              </div>
              <h1 className="font-display text-[17px] leading-tight md:text-2xl font-bold text-[#f4f1e8]">
                مطاعم ومطابخ بيت الفخامة
              </h1>
              <p className="text-[10.5px] md:text-xs text-[#ece9e2]/45 mt-0.5">
                إسناد الطلبات • إدارة الفريق والمناديب • تصفية العهدة (تبوك)
              </p>
            </div>
            <div className="hidden md:flex items-center gap-2 shrink-0">
              <ScreenSwitch />
              <button
                onClick={() => {
                  refetchOrders()
                  refetchCouriers()
                }}
                className="btn btn-ghost !px-3"
                aria-label="تحديث البيانات"
              >
                <RefreshCw size={16} />
                <span className="hidden lg:inline">تحديث البيانات</span>
              </button>
              <button
                onClick={() => setConfirmReset(true)}
                className="btn btn-ghost !px-3"
                aria-label="إعادة ضبط التجربة"
              >
                <RotateCcw size={16} />
                <span className="hidden xl:inline">إعادة ضبط</span>
              </button>
            </div>
            <div className="md:hidden flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => {
                  refetchOrders()
                  refetchCouriers()
                }}
                className="btn btn-ghost !px-2.5 !min-h-[38px]"
                aria-label="تحديث البيانات"
              >
                <RefreshCw size={15} />
              </button>
              <button
                onClick={() => setConfirmReset(true)}
                className="btn btn-ghost !px-2.5 !min-h-[38px]"
                aria-label="إعادة ضبط التجربة"
              >
                <RotateCcw size={15} />
              </button>
            </div>
          </div>

          <div className="md:hidden mt-2.5">
            <ScreenSwitch full />
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto w-full px-4 md:px-8 py-4 md:py-6">
        {notice ? (
          <div
            className={`mb-4 rounded-xl px-3.5 py-2.5 text-xs font-semibold border fade-up ${
              notice.type === 'error'
                ? 'bg-[#ef4444]/12 border-[#ef4444]/35 text-[#ff9b9b]'
                : 'bg-[#22c55e]/12 border-[#22c55e]/30 text-[#86efac]'
            }`}
          >
            {notice.text}
            {notice.detail ? (
              <div className="mt-2">
                <pre
                  dir="ltr"
                  className="select-text max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg px-2.5 py-2 text-[10.5px] font-mono font-normal leading-relaxed text-[#ffd0d0]"
                  style={{ backgroundColor: 'rgba(0,0,0,0.35)', border: '1px solid rgba(239,68,68,0.28)' }}
                >
                  {notice.detail}
                </pre>
                <CopyDetail text={notice.detail} />
              </div>
            ) : null}
          </div>
        ) : null}

        {ordersError && stale ? (
          <div className="mb-4 rounded-xl px-3.5 py-2.5 text-[11px] leading-relaxed bg-[#f59e0b]/10 border border-[#f59e0b]/30 text-[#ffb547]">
            تعذّر الوصول للسحابة — تُعرض آخر نسخة محفوظة على هذا الجهاز. الإرسال والتعديل والحذف تحتاج اتصالاً
            بالإنترنت.
          </div>
        ) : ordersError ? (
          <div className="mb-4 rounded-xl px-3.5 py-2.5 text-xs bg-[#ef4444]/10 border border-[#ef4444]/30 text-[#ff9b9b]">
            تعذّر تحميل بعض البيانات، تحقق من اتصالك ثم اضغط «تحديث البيانات».
          </div>
        ) : null}

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 md:gap-3.5 mb-5">
          <Stat label="إجمالي الطلبات" value={stats.total} icon={Package} accent="#e8ca62" delay={0} />
          <Stat label="قيد التنفيذ الآن" value={stats.inProgress} icon={Truck} accent="#6aa9ff" delay={50} />
          <Stat label="تم التسليم" value={stats.delivered} icon={CheckCircle2} accent="#4ade80" delay={100} />
          <Stat
            label="عهدة كاش مسلّمة اليوم"
            value={<Money value={stats.cash} size="text-lg md:text-xl" />}
            icon={Wallet}
            accent="#ffb547"
            delay={150}
          />
          <Stat
            label="شبكة / مدفوع اليوم"
            value={<Money value={stats.digital} size="text-lg md:text-xl" />}
            icon={CreditCard}
            accent="#a78bfa"
            delay={200}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-5">
          <section className="card p-4 md:p-5 lg:col-span-2">
            <SectionHeading
              title="إضافة وإسناد طلب جديد"
              subtitle="يظهر فوراً في شاشة المندوب المختار مع جرس التنبيه"
              icon={Plus}
            />
            <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="label">المندوب النشط</label>
                <select className="field" value={form.courierId} onChange={set('courierId')}>
                  {activeCouriers.length === 0 ? <option value="">لا يوجد مناديب نشطون حالياً</option> : null}
                  {activeCouriers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
                {activeCouriers.length === 0 ? (
                  <p className="text-[10.5px] text-[#ffb547]/80 mt-1 leading-relaxed">
                    لا يوجد مناديب نشطون — أضف مندوباً أو فعّل مندوباً متوقفاً من قسم «إدارة الفريق والمناديب».
                  </p>
                ) : null}
              </div>

              <div>
                <label className="label">اسم العميل</label>
                <input className="field" value={form.customer} onChange={set('customer')} placeholder="مثال: عبدالله الشمري" />
              </div>

              <div>
                <label className="label">رقم جوال العميل</label>
                <input
                  className="field tnum"
                  dir="ltr"
                  inputMode="tel"
                  value={form.phone}
                  onChange={set('phone')}
                  placeholder="05xxxxxxxx"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label">الحي / العنوان في تبوك</label>
                <input className="field" value={form.area} onChange={set('area')} placeholder={DEFAULT_AREA} />
              </div>

              <div>
                <label className="label">طريقة الدفع</label>
                <select className="field" value={form.payment} onChange={set('payment')}>
                  <option value="cash">كاش</option>
                  <option value="network">شبكة</option>
                  <option value="transfer">تحويل</option>
                </select>
              </div>

              <div>
                <label className="label">المبلغ الإجمالي (ر.س)</label>
                <input
                  className="field tnum"
                  dir="ltr"
                  inputMode="decimal"
                  value={form.amount}
                  onChange={set('amount')}
                  placeholder="0.00"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label">الأصناف والكميات</label>
                <textarea
                  className="field resize-none"
                  rows={2}
                  value={form.items}
                  onChange={set('items')}
                  placeholder={DEFAULT_ITEMS}
                />
              </div>

              <div className="sm:col-span-2 pt-0.5">
                <button type="submit" className="btn btn-gold w-full" disabled={saving || activeCouriers.length === 0}>
                  <Send size={16} />
                  {saving ? 'جارٍ الإرسال…' : 'إرسال وإسناد الطلب للمندوب'}
                </button>
              </div>
            </form>
          </section>

          <section className="card p-4 md:p-5">
            <SectionHeading
              title="عهدة المناديب اليومية"
              subtitle="من الطلبات المسلّمة اليوم فقط"
              icon={Wallet}
              action={
                <button
                  onClick={() => setEditorCourier({})}
                  className="btn btn-ghost !px-2.5 !py-1.5 !min-h-0 !text-[11px]"
                >
                  <UserPlus size={13} />
                  إضافة مندوب
                </button>
              }
            />
            {ledger.length === 0 ? (
              <p className="text-xs text-[#ece9e2]/40 py-6 text-center">لا يوجد مناديب بعد.</p>
            ) : (
              <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
                {ledger.map((row) => (
                  <div key={row.courier.id} className="card-soft p-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-7 h-7 rounded-lg grid place-items-center bg-[#d4af37]/12 text-[#e6cd7a] shrink-0">
                          <User size={14} />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#f2efe6] truncate">{row.courier.name}</div>
                          <div className="text-[9.5px] text-[#ece9e2]/45">
                            {row.active ? 'نشط' : 'متوقف مؤقتاً'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-[#ece9e2]/45 whitespace-nowrap tnum">
                          {row.count} طلب
                        </span>
                        <button
                          onClick={() => setEditorCourier(row.courier)}
                          className="w-7 h-7 grid place-items-center rounded-lg bg-white/5 border border-white/10 text-[#e6cd7a] active:scale-95 transition"
                          aria-label={`تعديل ${row.courier.name}`}
                        >
                          <Pencil size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="rounded-lg bg-[#ffb547]/8 border border-[#ffb547]/20 py-1.5">
                        <div className="text-[9px] text-[#ece9e2]/45 mb-0.5">كاش</div>
                        <div className="text-[11px] font-semibold text-[#ffb547] tnum" dir="ltr">
                          {money(row.cash)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#a78bfa]/8 border border-[#a78bfa]/20 py-1.5">
                        <div className="text-[9px] text-[#ece9e2]/45 mb-0.5">شبكة</div>
                        <div className="text-[11px] font-semibold text-[#a78bfa] tnum" dir="ltr">
                          {money(row.digital)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#d4af37]/10 border border-[#d4af37]/25 py-1.5">
                        <div className="text-[9px] text-[#ece9e2]/45 mb-0.5">إجمالي</div>
                        <div className="text-[11px] font-semibold text-[#e6cd7a] tnum" dir="ltr">
                          {money(row.total)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="gold-line my-4" />
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#ece9e2]/50">إجمالي مسلّم اليوم</span>
              <Money value={stats.cash + stats.digital} className="text-[#e6cd7a]" />
            </div>
          </section>
        </div>

        <section className="card p-4 md:p-5 mt-4 md:mt-5">
          <SectionHeading
            title="إدارة الفريق والمناديب"
            subtitle={`إجمالي ${couriers.length} • نشط ${activeCouriers.length} • متوقف ${
              couriers.length - activeCouriers.length
            }`}
            icon={Users}
            action={
              <button
                onClick={() => setEditorCourier({})}
                className="btn btn-gold !px-3 !py-1.5 !min-h-0 !text-[11.5px]"
              >
                <UserPlus size={14} />
                إضافة مندوب
              </button>
            }
          />

          <div className="flex flex-col sm:flex-row gap-2.5 mb-4">
            <div className="relative flex-1">
              <Search
                size={14}
                className="text-[#ece9e2]/40 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                className="field !pr-9 !min-h-[40px] !py-1.5 !text-[12.5px]"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="ابحث باسم المندوب أو رقم الجوال…"
              />
            </div>
            <div className="flex gap-1.5 shrink-0">
              <FilterChip active={teamFilter === 'all'} onClick={() => setTeamFilter('all')}>
                الكل ({couriers.length})
              </FilterChip>
              <FilterChip active={teamFilter === 'active'} onClick={() => setTeamFilter('active')}>
                نشط ({activeCouriers.length})
              </FilterChip>
              <FilterChip active={teamFilter === 'inactive'} onClick={() => setTeamFilter('inactive')}>
                متوقف ({couriers.length - activeCouriers.length})
              </FilterChip>
            </div>
          </div>

          {filteredTeam.length === 0 ? (
            <div className="card-soft p-7 text-center text-xs text-[#ece9e2]/45">
              لا يوجد مناديب مطابقون للبحث أو الفلتر الحالي.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredTeam.map((item) => {
                const busy = teamBusyId === item.courier.id
                return (
                  <div key={item.courier.id} className="card-soft p-3.5 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[14px] font-bold text-[#f4f1e8] truncate">
                              {item.courier.name}
                            </span>
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border"
                              style={
                                item.active
                                  ? {
                                      color: '#4ade80',
                                      backgroundColor: 'rgba(34,197,94,0.12)',
                                      borderColor: 'rgba(34,197,94,0.35)',
                                    }
                                  : {
                                      color: '#ffb547',
                                      backgroundColor: 'rgba(245,158,11,0.12)',
                                      borderColor: 'rgba(245,158,11,0.35)',
                                    }
                              }
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: item.active ? '#4ade80' : '#ffb547' }}
                              />
                              {item.active ? 'نشط' : 'متوقف'}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#ece9e2]/50 mt-1 tnum" dir="ltr">
                            {item.courier.phone || 'بدون رقم جوال'}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => setEditorCourier(item.courier)}
                            disabled={busy}
                            className="w-8 h-8 grid place-items-center rounded-lg bg-white/5 border border-white/10 text-[#e6cd7a] hover:bg-white/10"
                            aria-label={`تعديل ${item.courier.name}`}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => onDeleteCourier(item)}
                            disabled={busy}
                            className="w-8 h-8 grid place-items-center rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/25 text-[#ff8b8b] hover:bg-[#ef4444]/20"
                            aria-label={`حذف ${item.courier.name}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 mt-3 text-center">
                        <div className="rounded-lg bg-white/3 border border-white/8 py-1.5 px-1">
                          <div className="text-[9.5px] text-[#ece9e2]/45">نشط الآن</div>
                          <div className="text-[12px] font-bold text-[#6aa9ff] tnum mt-0.5">{item.activeCount}</div>
                        </div>
                        <div className="rounded-lg bg-white/3 border border-white/8 py-1.5 px-1">
                          <div className="text-[9.5px] text-[#ece9e2]/45">مسلّم اليوم</div>
                          <div className="text-[12px] font-bold text-[#4ade80] tnum mt-0.5">{item.count}</div>
                        </div>
                        <div className="rounded-lg bg-white/3 border border-white/8 py-1.5 px-1">
                          <div className="text-[9.5px] text-[#ece9e2]/45">عهدة اليوم</div>
                          <div className="text-[11px] font-bold text-[#e6cd7a] tnum mt-0.5" dir="ltr">
                            {money(item.total)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleCourier(item)}
                      disabled={busy}
                      className={`btn w-full !min-h-[38px] !py-1.5 !text-[11.5px] font-semibold ${
                        item.active ? 'btn-ghost' : 'btn-outline-gold'
                      }`}
                    >
                      <Power size={13} />
                      {busy ? 'جارٍ التحديث…' : item.active ? 'إيقاف مؤقت' : 'تفعيل المندوب'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <div className="mt-4 md:mt-5">
          <LiveMapCard />
        </div>

        <div className="mt-4 md:mt-5 max-w-3xl space-y-4">
          <OfficialToneCard onNotice={setNotice} />
          <CloudStatusCard />
        </div>

        <section className="mt-5 md:mt-6">
          <SectionHeading
            title="سجل الطلبات والمتابعة اللحظية"
            subtitle={loading ? 'جارٍ التحميل…' : `${filtered.length} طلب معروض`}
            icon={Receipt}
            action={
              <button onClick={() => setConfirmReset(true)} className="btn btn-danger !px-2.5 !py-1.5 !min-h-0 !text-[11px]">
                <RotateCcw size={13} />
                إعادة ضبط التجربة
              </button>
            }
          />

          <div className="space-y-2.5 mb-4">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              <FilterChip active={courierFilter === 'all'} onClick={() => setCourierFilter('all')}>
                كل المناديب
              </FilterChip>
              {couriers.map((c) => (
                <FilterChip key={c.id} active={courierFilter === c.id} onClick={() => setCourierFilter(c.id)}>
                  {c.name}
                </FilterChip>
              ))}
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              <FilterChip active={statusFilter === 'all'} onClick={() => setStatusFilter('all')}>
                كل الحالات
              </FilterChip>
              {Object.entries(STATUS).map(([key, s]) => (
                <FilterChip key={key} active={statusFilter === key} onClick={() => setStatusFilter(key)} color={s.color}>
                  {s.label}
                </FilterChip>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="card p-8 text-center text-xs text-[#ece9e2]/40">جارٍ تحميل الطلبات…</div>
          ) : filtered.length === 0 ? (
            <div className="card p-10 text-center">
              <Package size={30} className="text-[#d4af37]/45 mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#ece9e2]/70">لا توجد طلبات مطابقة</p>
              <p className="text-[11px] text-[#ece9e2]/40 mt-1">أضف طلباً جديداً من النموذج بالأعلى ليظهر هنا فوراً.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {filtered.map((o, i) => (
                <AdminOrderCard
                  key={o.id}
                  order={o}
                  courierName={couriers.find((c) => c.id === o.courierId)?.name}
                  onDelete={onDelete}
                  index={i}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={doReset}
        busy={resetting}
        title="إعادة ضبط بيانات التجربة"
        message="سيتم حذف جميع الطلبات من قاعدة البيانات المشتركة (لوحة الإدارة وشاشة المندوب). لا يمكن التراجع عن هذه الخطوة."
        confirmLabel="حذف جميع الطلبات"
      />

      <CourierEditor
        open={editorCourier !== null}
        onClose={() => setEditorCourier(null)}
        courier={editorCourier && editorCourier.id ? editorCourier : null}
        onSaved={(text) => setNotice({ type: 'ok', text })}
        onError={(text) => setNotice({ type: 'error', text })}
      />
    </div>
  )
}

function FilterChip({ active, onClick, children, color }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold border transition ${
        active
          ? 'bg-[#d4af37]/14 border-[#d4af37]/45 text-[#e6cd7a]'
          : 'bg-white/4 border-white/8 text-[#ece9e2]/55 hover:bg-white/8'
      }`}
      style={active && color ? { color, borderColor: `${color}66`, backgroundColor: `${color}1f` } : undefined}
    >
      {children}
    </button>
  )
}

function AdminOrderCard({ order, courierName, onDelete, index }) {
  const s = statusOf(order.status)
  const newOrder = order.status === 'assigned'
  return (
    <article
      className="card p-3.5 md:p-4 fade-up"
      style={{
        animationDelay: `${Math.min(index * 40, 240)}ms`,
        borderColor: newOrder ? 'rgba(239,68,68,0.42)' : undefined,
      }}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span dir="ltr" className="font-display text-base font-bold text-[#f4f1e8] tnum">
              {order.code}
            </span>
            <StatusBadge status={order.status} />
            {order.test ? (
              <span className="text-[9px] font-semibold text-[#ece9e2]/45 border border-white/12 rounded-full px-1.5 py-0.5">
                تجريبي
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5 mt-1 text-[11px] text-[#ece9e2]/55">
            <Bike size={12} className="text-[#d4af37]/70" />
            {courierName || order.courierName || '—'}
          </div>
        </div>
        <button
          onClick={() => onDelete(order)}
          className="w-9 h-9 shrink-0 grid place-items-center rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/25 text-[#ff8b8b] hover:bg-[#ef4444]/20"
          aria-label="حذف الطلب"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2.5 mb-3">
        <div className="min-w-0">
          <div className="text-[10px] text-[#ece9e2]/40 mb-0.5">العميل</div>
          <div className="flex items-center gap-1 text-[13px] text-[#ece9e2]/90 truncate">
            <User size={11} className="text-[#ece9e2]/35 shrink-0" />
            <span className="truncate">{order.customer || '—'}</span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[10px] text-[#ece9e2]/40 mb-0.5">الجوال</div>
          <a
            href={`tel:${order.phone || ''}`}
            dir="ltr"
            className="flex items-center gap-1 text-[13px] text-[#e6cd7a] tnum hover:underline justify-end"
          >
            <Phone size={11} className="shrink-0" />
            {order.phone || '—'}
          </a>
        </div>
        <div className="col-span-2 min-w-0">
          <div className="text-[10px] text-[#ece9e2]/40 mb-0.5">العنوان</div>
          <div className="flex items-center gap-1 text-[12.5px] text-[#ece9e2]/80">
            <MapPin size={11} className="text-[#ece9e2]/35 shrink-0" />
            <span className="truncate">{order.area || '—'}</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-white/3 border border-white/7 p-2.5 mb-3">
        <div className="text-[10px] text-[#ece9e2]/40 mb-1">الأصناف</div>
        <p className="text-[12px] text-[#ece9e2]/85 leading-relaxed">{order.items || '—'}</p>
      </div>

      <div className="flex items-center justify-between gap-2 mb-3">
        <span
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold"
          style={{
            color: isCash(order) ? '#ffb547' : '#a78bfa',
            backgroundColor: isCash(order) ? 'rgba(245,158,11,0.12)' : 'rgba(167,139,250,0.12)',
          }}
        >
          {isCash(order) ? <Wallet size={12} /> : <CreditCard size={12} />}
          {paymentLabel(order.payment)}
        </span>
        <Money value={order.amount} size="text-[15px]" className="text-[#f4f1e8]" />
      </div>

      <Timeline order={order} compact />
      <div className="mt-2 text-[10px] text-[#ece9e2]/35 tnum" dir="ltr">
        {fmtDateTime(order.assignedAt)}
      </div>
    </article>
  )
}

function CopyDetail({ text }) {
  const [done, setDone] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setDone(true)
      setTimeout(() => setDone(false), 1800)
    } catch (e) {
      setDone(false)
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="mt-1.5 inline-flex items-center gap-1.5 text-[10.5px] font-normal text-[#ff9b9b]/85 hover:text-[#ff9b9b]"
    >
      {done ? <Check size={11} /> : <Copy size={11} />}
      {done ? 'تم النسخ' : 'نسخ رسالة الخطأ'}
    </button>
  )
}
 
