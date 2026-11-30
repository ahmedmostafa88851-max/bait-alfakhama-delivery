
import { useEffect, useMemo, useState } from 'react'
import {
  Users,
  UserPlus,
  Pencil,
  Trash2,
  Search,
  Power,
  RefreshCw,
  KeyRound,
  Copy,
  Check,
  Eye,
  EyeOff,
} from 'lucide-react'
import {
  useCouriers,
  useOrders,
  toggleCourierActive,
  removeCourier,
  isDeliveredToday,
  isCash,
  money,
  supabaseErrorText,
} from '../hooks/useDelivery'
import { Stat, SectionHeading, ConfirmDialog } from '../components/ui'
import CourierEditor from '../components/CourierEditor'
import ScreenSwitch from '../components/ScreenSwitch'

export default function TeamPage() {
  const { data: couriers, loading: couriersLoading, refetch: refetchCouriers } = useCouriers()
  const { data: orders, loading: ordersLoading, refetch: refetchOrders } = useOrders()

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all') // 'all' | 'active' | 'inactive'
  const [editorCourier, setEditorCourier] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [visiblePins, setVisiblePins] = useState({})
  const [copiedId, setCopiedId] = useState('')

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => {
    refetchCouriers()
    refetchOrders()
  }, [refetchCouriers, refetchOrders])

  const activeCouriers = useMemo(() => couriers.filter((c) => c.active !== false), [couriers])

  const teamRows = useMemo(() => {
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
        deliveredTodayCount: rows.length,
        totalToday: cash + digital,
      }
    })
  }, [couriers, orders])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return teamRows.filter((row) => {
      if (filter === 'active' && !row.active) return false
      if (filter === 'inactive' && row.active) return false
      if (!q) return true
      const name = String(row.courier.name || '').toLowerCase()
      const phone = String(row.courier.phone || '').toLowerCase()
      const user = String(row.courier.username || '').toLowerCase()
      return name.includes(q) || phone.includes(q) || user.includes(q)
    })
  }, [teamRows, search, filter])

  async function handleToggle(row) {
    setBusyId(row.courier.id)
    try {
      const nextActive = await toggleCourierActive(row.courier)
      await refetchCouriers()
      setNotice({
        type: 'ok',
        text: nextActive
          ? `تم تفعيل المندوب ${row.courier.name}.`
          : `تم إيقاف المندوب ${row.courier.name} مؤقتاً.`,
      })
    } catch (err) {
      setNotice({
        type: 'error',
        text: supabaseErrorText(err) || 'تعذّر تحديث حالة المندوب.',
      })
    } finally {
      setBusyId(null)
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return
    const item = confirmDelete
    if (item.activeCount > 0) {
      setConfirmDelete(null)
      return setNotice({
        type: 'error',
        text: `لا يمكن حذف ${item.courier.name} لوجود ${item.activeCount} طلب نشط مسند إليه حالياً.`,
      })
    }
    setBusyId(item.courier.id)
    try {
      await removeCourier(item.courier.id)
      await refetchCouriers()
      setConfirmDelete(null)
      setNotice({ type: 'ok', text: `تم حذف المندوب ${item.courier.name}.` })
    } catch (err) {
      setNotice({
        type: 'error',
        text: supabaseErrorText(err) || 'تعذّر حذف المندوب.',
      })
    } finally {
      setBusyId(null)
    }
  }

  function togglePin(id) {
    setVisiblePins((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  async function copyCredentials(c) {
    const text = `المندوب: ${c.name}\nاسم الدخول: ${c.username || '—'}\nالرقم السري: ${c.pin || '1234'}`
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(c.id)
      setTimeout(() => setCopiedId(''), 1800)
    } catch {
      /* ignore */
    }
  }

  const loading = couriersLoading || ordersLoading

  return (
    <div className="h-full overflow-y-auto pb-28 md:pb-10">
      <header className="sticky top-0 z-20 border-b border-white/8 bg-[#0b0b0e]/92 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-6xl mx-auto w-full px-4 md:px-8 py-3.5 md:py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-semibold tracking-wide text-[#d4af37] bg-[#d4af37]/12 border border-[#d4af37]/25 rounded-full px-2 py-0.5">
                  صفحة الفريق
                </span>
                <span className="text-[10px] text-[#4ade80] flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80] animate-pulse" />
                  مزامنة لحظية
                </span>
              </div>
              <h1 className="font-display text-[17px] leading-tight md:text-2xl font-bold text-[#f4f1e8]">
                إدارة الفريق والمناديب
              </h1>
              <p className="text-[10.5px] md:text-xs text-[#ece9e2]/45 mt-0.5">
                إضافة المناديب • بيانات الدخول والرقم السري • التحكم بالحالة والعهدة
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden md:block">
                <ScreenSwitch />
              </div>
              <button
                onClick={() => {
                  refetchCouriers()
                  refetchOrders()
                }}
                className="btn btn-ghost !px-2.5 md:!px-3 !min-h-[38px]"
                aria-label="تحديث"
              >
                <RefreshCw size={15} />
              </button>
              <button
                onClick={() => setEditorCourier({})}
                className="btn btn-gold !px-3 !min-h-[38px] !text-xs"
              >
                <UserPlus size={15} />
                <span>إضافة مندوب</span>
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
          </div>
        ) : null}

        <div className="grid grid-cols-3 gap-2.5 md:gap-4 mb-5">
          <Stat label="إجمالي الفريق" value={couriers.length} icon={Users} accent="#e8ca62" delay={0} />
          <Stat label="مناديب نشطون" value={activeCouriers.length} icon={Power} accent="#4ade80" delay={60} />
          <Stat
            label="متوقفون مؤقتاً"
            value={couriers.length - activeCouriers.length}
            icon={KeyRound}
            accent="#ffb547"
            delay={120}
          />
        </div>

        <section className="card p-4 md:p-5">
          <SectionHeading
            title="قائمة المناديب وبيانات الدخول"
            subtitle={loading ? 'جارٍ التحميل…' : `${filtered.length} مندوب معروض`}
            icon={Users}
          />

          <div className="flex flex-col sm:flex-row gap-2.5 mb-4">
            <div className="relative flex-1">
              <Search
                size={14}
                className="text-[#ece9e2]/40 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                className="field !pr-9 !min-h-[40px] !py-1.5 !text-[12.5px]"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالاسم أو الجوال أو اسم الدخول…"
              />
            </div>
            <div className="flex gap-1.5 shrink-0">
              <FilterChip active={filter === 'all'} onClick={() => setFilter('all')}>
                الكل ({couriers.length})
              </FilterChip>
              <FilterChip active={filter === 'active'} onClick={() => setFilter('active')}>
                نشط ({activeCouriers.length})
              </FilterChip>
              <FilterChip active={filter === 'inactive'} onClick={() => setFilter('inactive')}>
                متوقف ({couriers.length - activeCouriers.length})
              </FilterChip>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="card-soft p-8 text-center text-xs text-[#ece9e2]/45">
              لا يوجد مناديب مطابقون للبحث أو الفلتر الحالي.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filtered.map((row) => {
                const c = row.courier
                const busy = busyId === c.id
                const pinShown = !!visiblePins[c.id]
                const copied = copiedId === c.id
                return (
                  <div key={c.id} className="card-soft p-3.5 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[14px] font-bold text-[#f4f1e8] truncate">{c.name}</span>
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border"
                              style={
                                row.active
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
                                style={{ backgroundColor: row.active ? '#4ade80' : '#ffb547' }}
                              />
                              {row.active ? 'نشط' : 'متوقف'}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#ece9e2]/50 mt-1 tnum" dir="ltr">
                            {c.phone || 'بدون رقم جوال'}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => setEditorCourier(c)}
                            disabled={busy}
                            className="w-8 h-8 grid place-items-center rounded-lg bg-white/5 border border-white/10 text-[#e6cd7a] hover:bg-white/10"
                            aria-label={`تعديل ${c.name}`}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => setConfirmDelete(row)}
                            disabled={busy}
                            className="w-8 h-8 grid place-items-center rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/25 text-[#ff8b8b] hover:bg-[#ef4444]/20"
                            aria-label={`حذف ${c.name}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl bg-white/3 border border-white/8 p-2.5 mt-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#ece9e2]/45">اسم الدخول</span>
                          <span className="font-semibold text-[#e6cd7a] tnum" dir="ltr">
                            {c.username || '—'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#ece9e2]/45">الرقم السري</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[#f4f1e8] tnum" dir="ltr">
                              {pinShown ? c.pin || '1234' : '••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => togglePin(c.id)}
                              className="text-[#ece9e2]/50 hover:text-[#e6cd7a]"
                              aria-label="إظهار أو إخفاء الرقم السري"
                            >
                              {pinShown ? <EyeOff size={12} /> : <Eye size={12} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyCredentials(c)}
                              className="text-[#ece9e2]/50 hover:text-[#e6cd7a]"
                              aria-label="نسخ بيانات الدخول"
                            >
                              {copied ? <Check size={12} className="text-[#4ade80]" /> : <Copy size={12} />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-center">
                        <div className="rounded-lg bg-white/3 border border-white/8 py-1.5 px-1">
                          <div className="text-[9.5px] text-[#ece9e2]/45">نشط الآن</div>
                          <div className="text-[12px] font-bold text-[#6aa9ff] tnum mt-0.5">{row.activeCount}</div>
                        </div>
                        <div className="rounded-lg bg-white/3 border border-white/8 py-1.5 px-1">
                          <div className="text-[9.5px] text-[#ece9e2]/45">مسلّم اليوم</div>
                          <div className="text-[12px] font-bold text-[#4ade80] tnum mt-0.5">
                            {row.deliveredTodayCount}
                          </div>
                        </div>
                        <div className="rounded-lg bg-white/3 border border-white/8 py-1.5 px-1">
                          <div className="text-[9.5px] text-[#ece9e2]/45">عهدة اليوم</div>
                          <div className="text-[11px] font-bold text-[#e6cd7a] tnum mt-0.5" dir="ltr">
                            {money(row.totalToday)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggle(row)}
                      disabled={busy}
                      className={`btn w-full !min-h-[38px] !py-1.5 !text-[11.5px] font-semibold ${
                        row.active ? 'btn-ghost' : 'btn-outline-gold'
                      }`}
                    >
                      <Power size={13} />
                      {busy ? 'جارٍ التحديث…' : row.active ? 'إيقاف مؤقت' : 'تفعيل المندوب'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
        busy={!!busyId}
        title="حذف مندوب"
        message={
          confirmDelete
            ? `هل أنت متأكد من حذف المندوب «${confirmDelete.courier.name}»؟`
            : ''
        }
        confirmLabel="حذف المندوب"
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

function FilterChip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold border transition ${
        active
          ? 'bg-[#d4af37]/14 border-[#d4af37]/45 text-[#e6cd7a]'
          : 'bg-white/4 border-white/8 text-[#ece9e2]/55 hover:bg-white/8'
      }`}
    >
      {children}
    </button>
  )
}
