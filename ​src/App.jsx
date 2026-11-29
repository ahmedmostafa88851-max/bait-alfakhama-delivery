import { useEffect, useState } from 'react'
import {
  LayoutDashboard,
  Bike,
  UtensilsCrossed,
  Plus,
  CheckCircle2,
  Clock,
  Truck,
  Phone,
  MapPin,
} from 'lucide-react'

const INITIAL_ORDERS = [
  {
    id: 'ORD-101',
    customer: 'عميل حي الورود',
    phone: '0500000001',
    area: 'حي الورود • تبوك',
    items: '2 مندي لحم، 1 مقلوبة دجاج',
    total: '185 ر.س',
    courier: 'خالد',
    status: 'قيد التحضير',
  },
  {
    id: 'ORD-102',
    customer: 'عميل حي السليمانية',
    phone: '0500000002',
    area: 'حي السليمانية • تبوك',
    items: '1 مفطح فخامة، 3 مشروبات',
    total: '420 ر.س',
    courier: 'سعيد',
    status: 'خرج للتوصيل',
  },
  {
    id: 'ORD-103',
    customer: 'عميل حي الأخضر',
    phone: '0500000003',
    area: 'حي الأخضر • تبوك',
    items: '3 بوفيه فردي، 2 سلطة',
    total: '140 ر.س',
    courier: 'خالد',
    status: 'تم التسليم',
  },
]

const STATUSES = ['قيد التحضير', 'خرج للتوصيل', 'تم التسليم']

export default function App() {
  const [tab, setTab] = useState('admin')
  const [orders, setOrders] = useState(INITIAL_ORDERS)
  const [customer, setCustomer] = useState('')
  const [area, setArea] = useState('حي الورود • تبوك')
  const [items, setItems] = useState('')
  const [total, setTotal] = useState('')
  const [courier, setCourier] = useState('خالد')

  useEffect(() => {
    document.documentElement.lang = 'ar'
    document.documentElement.dir = 'rtl'
  }, [])

  const addOrder = (e) => {
    e.preventDefault()
    if (!customer.trim() || !items.trim()) return
    const next = {
      id: `ORD-${100 + orders.length + 1}`,
      customer: customer.trim(),
      phone: '0550000000',
      area: area.trim() || 'تبوك',
      items: items.trim(),
      total: total.trim() ? `${total.trim()} ر.س` : '95 ر.س',
      courier,
      status: 'قيد التحضير',
    }
    setOrders([next, ...orders])
    setCustomer('')
    setItems('')
    setTotal('')
  }

  const updateStatus = (id, status) => {
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status } : o)))
  }

  const activeCount = orders.filter((o) => o.status !== 'تم التسليم').length
  const deliveredCount = orders.filter((o) => o.status === 'تم التسليم').length

  return (
    <div dir="rtl" className="min-h-dvh bg-[#0c0c0f] text-[#f4f1e8] pb-20 md:pb-8">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0b0b0e]/95 backdrop-blur px-4 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#d4af37] text-[#17140a] grid place-items-center shrink-0">
              <UtensilsCrossed size={20} />
            </span>
            <div>
              <h1 className="text-base font-bold leading-tight">سِراج — بيت الفخامة</h1>
              <p className="text-[11px] text-[#d4af37]/80">إدارة التوصيل • تبوك</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('admin')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                tab === 'admin'
                  ? 'bg-[#d4af37]/15 text-[#e6cd7a] border-[#d4af37]/40'
                  : 'bg-white/5 text-white/65 border-white/10'
              }`}
            >
              <LayoutDashboard size={15} />
              لوحة الإدارة
            </button>
            <button
              type="button"
              onClick={() => setTab('courier')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                tab === 'courier'
                  ? 'bg-[#d4af37]/15 text-[#e6cd7a] border-[#d4af37]/40'
                  : 'bg-white/5 text-white/65 border-white/10'
              }`}
            >
              <Bike size={15} />
              شاشة المندوب
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5">
            <div className="text-[11px] text-white/55">إجمالي الطلبات</div>
            <div className="text-xl font-bold mt-1 text-[#e6cd7a]">{orders.length}</div>
          </div>
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5">
            <div className="text-[11px] text-white/55">قيد التنفيذ</div>
            <div className="text-xl font-bold mt-1 text-amber-300">{activeCount}</div>
          </div>
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5">
            <div className="text-[11px] text-white/55">تم التسليم</div>
            <div className="text-xl font-bold mt-1 text-emerald-400">{deliveredCount}</div>
          </div>
        </div>

        {tab === 'admin' ? (
          <>
            <form
              onSubmit={addOrder}
              className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-3"
            >
              <div className="text-sm font-bold text-[#e6cd7a]">إضافة طلب توصيل جديد</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="اسم العميل أو الجهة"
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 text-sm outline-none focus:border-[#d4af37]"
                />
                <input
                  type="text"
                  placeholder="الحي / الموقع في تبوك"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 text-sm outline-none focus:border-[#d4af37]"
                />
                <input
                  type="text"
                  placeholder="تفاصيل الطلب (مثال: 2 مندي لحم)"
                  value={items}
                  onChange={(e) => setItems(e.target.value)}
                  className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 text-sm outline-none focus:border-[#d4af37]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="المبلغ (ر.س)"
                    value={total}
                    onChange={(e) => setTotal(e.target.value)}
                    className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 text-sm outline-none focus:border-[#d4af37]"
                  />
                  <select
                    value={courier}
                    onChange={(e) => setCourier(e.target.value)}
                    className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2.5 text-sm outline-none focus:border-[#d4af37]"
                  >
                    <option value="خالد">المندوب: خالد</option>
                    <option value="سعيد">المندوب: سعيد</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#d4af37] text-[#17140a] font-bold text-sm px-5 py-2.5"
              >
                <Plus size={16} />
                إضافة الطلب
              </button>
            </form>

            <div className="space-y-3">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#d4af37]">
                      <span>{order.id}</span>
                      <span>•</span>
                      <span>المندوب: {order.courier}</span>
                      <span>•</span>
                      <span className="font-bold">{order.total}</span>
                    </div>
                    <div className="font-bold text-sm">{order.customer}</div>
                    <div className="text-xs text-white/70">{order.items}</div>
                    <div className="text-[11px] text-white/50 flex items-center gap-1">
                      <MapPin size={12} />
                      {order.area}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateStatus(order.id, st)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                          order.status === st
                            ? 'bg-[#d4af37] text-[#17140a] border-[#d4af37]'
                            : 'bg-white/5 text-white/65 border-white/10'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <div
                key={order.id}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#e6cd7a]">
                    {order.id} • {order.courier}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-white/10">
                    {order.status === 'تم التسليم' ? (
                      <CheckCircle2 size={13} className="text-emerald-400" />
                    ) : order.status === 'خرج للتوصيل' ? (
                      <Truck size={13} className="text-amber-300" />
                    ) : (
                      <Clock size={13} className="text-white/70" />
                    )}
                    {order.status}
                  </span>
                </div>

                <div>
                  <div className="font-bold text-sm">{order.customer}</div>
                  <div className="text-xs text-white/75 mt-0.5">{order.items}</div>
                  <div className="text-xs text-white/55 mt-1 flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={12} />
                      {order.area}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Phone size={12} />
                      {order.phone}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => updateStatus(order.id, 'خرج للتوصيل')}
                    className="rounded-xl py-2.5 text-xs font-bold bg-amber-400/15 text-amber-200 border border-amber-400/30"
                  >
                    بدء التوصيل
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStatus(order.id, 'تم التسليم')}
                    className="rounded-xl py-2.5 text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                  >
                    تأكيد التسليم
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
 
