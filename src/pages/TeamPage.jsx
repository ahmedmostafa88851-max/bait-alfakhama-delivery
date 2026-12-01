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
  Link2,
  UserCheck,
  Upload,
  Shield,
  Crown,
  X,
  Save,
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

const TEAM_PREFS_KEY = 'siraj_team_prefs_v1'
const ADMIN_PIN_STORAGE_KEY = 'siraj_admin_pin'
const DEFAULT_ADMIN_PIN = '1234'

const DEFAULT_TEAM_PREFS = {
  courierPermissions: {
    viewAllRecords: false,
    editAllRecords: false,
    managePeople: false,
  },
  allowJoinRequests: false,
  invites: [],
  joinRequests: [],
}

const normalizeDigits = (val) =>
  String(val ?? '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵٦۷٨٩'.indexOf(d)))

function readStoredAdminPin() {
  try {
    const saved = window.localStorage.getItem(ADMIN_PIN_STORAGE_KEY)
    if (saved !== null && String(saved).trim() !== '') {
      return normalizeDigits(saved)
    }
  } catch {
    /* ignore */
  }
  return normalizeDigits(DEFAULT_ADMIN_PIN)
}

function loadTeamPrefs() {
  try {
    const raw = window.localStorage.getItem(TEAM_PREFS_KEY)
    if (!raw) return DEFAULT_TEAM_PREFS
    const parsed = JSON.parse(raw)
    return {
      ...DEFAULT_TEAM_PREFS,
      ...parsed,
      courierPermissions: {
        ...DEFAULT_TEAM_PREFS.courierPermissions,
        ...(parsed?.courierPermissions || {}),
      },
      invites: Array.isArray(parsed?.invites) ? parsed.invites : [],
      joinRequests: Array.isArray(parsed?.joinRequests) ? parsed.joinRequests : [],
    }
  } catch {
    return DEFAULT_TEAM_PREFS
  }
}

function SwitchToggle({ checked, onChange, ariaLabel }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
        checked
          ? 'bg-[#e6cd7a] border-[#d4af37]'
          : 'bg-white/15 border-white/15'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full shadow transition-transform mt-0.5 ${
          checked ? '-translate-x-5 bg-[#17140a]' : '-translate-x-0.5 bg-white'
        }`}
      />
    </button>
  )
}

export default function TeamPage() {
  const { data: couriers, loading: couriersLoading, refetch: refetchCouriers } = useCouriers()
  const { data: orders, loading: ordersLoading, refetch: refetchOrders } = useOrders()

  const [prefs, setPrefs] = useState(loadTeamPrefs)
  const [activeTab, setActiveTab] = useState('members') // 'members' | 'add' | 'requests'
  const [addMode, setAddMode] = useState('invite') // 'invite' | 'account' | 'upload'

  const [adminPinInput, setAdminPinInput] = useState(() => readStoredAdminPin())
  const [showAdminPin, setShowAdminPin] = useState(false)

  const [inviteUsername, setInviteUsername] = useState('')
  const [inviteRole, setInviteRole] = useState('مندوب')
  const [inviteExpiry, setInviteExpiry] = useState('تنتهي خلال 30 يومًا')
  const [copiedInviteId, setCopiedInviteId] = useState('')

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all') // 'all' | 'active' | 'inactive'
  const [editorCourier, setEditorCourier] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [visiblePins, setVisiblePins] = useState({})
  const [copiedId, setCopiedId] = useState('')

  useEffect(() => {
    const syncPin = () => {
      setAdminPinInput(readStoredAdminPin())
    }
    syncPin()
    window.addEventListener('focus', syncPin)
    window.addEventListener('storage', syncPin)
    document.addEventListener('visibilitychange', syncPin)
    return () => {
      window.removeEventListener('focus', syncPin)
      window.removeEventListener('storage', syncPin)
      document.removeEventListener('visibilitychange', syncPin)
    }
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(TEAM_PREFS_KEY, JSON.stringify(prefs))
    } catch {
      /* ignore */
    }
  }, [prefs])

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

  function handleSaveAdminPin(e) {
    e.preventDefault()
    const cleanPin = normalizeDigits(adminPinInput)
    if (!cleanPin) {
      return setNotice({ type: 'error', text: 'اكتب كلمة سر أو رمز دخول للإدارة أولاً.' })
    }
    try {
      window.localStorage.setItem(ADMIN_PIN_STORAGE_KEY, cleanPin)
    } catch {
      /* ignore */
    }
    setAdminPinInput(cleanPin)
    setNotice({ type: 'ok', text: `تم تحديث كلمة سر دخول الإدارة بنجاح (${cleanPin}).` })
  }

  function updateCourierPermission(key, value) {
    setPrefs((prev) => ({
      ...prev,
      courierPermissions: {
        ...prev.courierPermissions,
        [key]: value,
      },
    }))
    setNotice({
      type: 'ok',
      text: 'تم تحديث صلاحيات دور المندوب.',
    })
  }

  function handleCreateInvite(e) {
    e.preventDefault()
    const cleanUser = inviteUsername.trim()
    if (!cleanUser) {
      return setNotice({ type: 'error', text: 'أدخل اسم المستخدم أولاً لإنشاء الدعوة.' })
    }
    const token = `${cleanUser.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'user'}-${Math.random()
      .toString(36)
      .slice(2, 7)}`
    const baseUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}#/courier?invite=${encodeURIComponent(token)}`
        : `#/courier?invite=${encodeURIComponent(token)}`

    const newInvite = {
      id: `${Date.now()}-${token}`,
      username: cleanUser,
      role: inviteRole,
      expiry: inviteExpiry,
      link: baseUrl,
      createdAt: new Date().toISOString(),
    }

    setPrefs((prev) => ({
      ...prev,
      invites: [newInvite, ...prev.invites],
    }))
    setInviteUsername('')
    setNotice({ type: 'ok', text: `تم إنشاء دعوة للمستخدم «${cleanUser}».` })
  }

  function handleDeleteInvite(id) {
    setPrefs((prev) => ({
      ...prev,
      invites: prev.invites.filter((inv) => inv.id !== id),
    }))
  }

  async function handleCopyInvite(inv) {
    try {
      await navigator.clipboard.writeText(inv.link)
      setCopiedInviteId(inv.id)
      setTimeout(() => setCopiedInviteId(''), 1800)
    } catch {
      /* ignore */
    }
  }

  function handleToggleJoinRequests(enabled) {
    setPrefs((prev) => ({
      ...prev,
      allowJoinRequests: enabled,
    }))
    setNotice({
      type: 'ok',
      text: enabled ? 'تم تفعيل استقبال طلبات الانضمام.' : 'تم إيقاف استقبال طلبات الانضمام.',
    })
  }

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
                  الفريق
                </span>
                <span className="text-[10px] text-[#4ade80] flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80] animate-pulse" />
                  مزامنة لحظية
                </span>
              </div>
              <h1 className="font-display text-[17px] leading-tight md:text-2xl font-bold text-[#f4f1e8]">
                إدارة الفريق والصلاحيات
              </h1>
              <p className="text-[10.5px] md:text-xs text-[#ece9e2]/45 mt-0.5">
                إدارة من يمكنه تسجيل الدخول وما يمكنه فعله.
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
                onClick={() => {
                  setActiveTab('add')
                  setAddMode('account')
                  setEditorCourier({})
                }}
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

        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white/4 border border-white/10 p-1.5 mb-5">
          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-bold transition ${
              activeTab === 'members'
                ? 'bg-[#d4af37] text-[#17140a] shadow'
                : 'text-[#ece9e2]/70 hover:bg-white/5'
            }`}
          >
            <Users size={14} />
            <span>الأعضاء</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('add')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-bold transition ${
              activeTab === 'add'
                ? 'bg-[#d4af37] text-[#17140a] shadow'
                : 'text-[#ece9e2]/70 hover:bg-white/5'
            }`}
          >
            <UserPlus size={14} />
            <span>إضافة أشخاص</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-bold transition ${
              activeTab === 'requests'
                ? 'bg-[#d4af37] text-[#17140a] shadow'
                : 'text-[#ece9e2]/70 hover:bg-white/5'
            }`}
          >
            <UserCheck size={14} />
            <span>الطلبات</span>
          </button>
        </div>

        {activeTab === 'members' && (
          <div className="space-y-5">
            <section className="card p-4 md:p-5">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-2">
                  <Shield size={16} className="text-[#e6cd7a]" />
                  <h2 className="text-sm md:text-base font-bold text-[#f4f1e8]">صلاحيات كل دور</h2>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#e6cd7a]">
                  <span>مندوب</span>
                  <span className="rounded-full bg-[#d4af37]/15 border border-[#d4af37]/30 px-2 py-0.5 text-[11px] tnum">
                    {couriers.length}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-white/8 rounded-xl border border-white/8 bg-white/2 px-3.5">
                <div className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="text-xs md:text-sm font-semibold text-[#f4f1e8]">رؤية كل السجلات</div>
                    <div className="text-[11px] text-[#ece9e2]/45">
                      عند الإيقاف يرى المندوب طلباته وعهدته الخاصة فقط
                    </div>
                  </div>
                  <SwitchToggle
                    checked={prefs.courierPermissions.viewAllRecords}
                    onChange={(val) => updateCourierPermission('viewAllRecords', val)}
                    ariaLabel="رؤية كل السجلات"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="text-xs md:text-sm font-semibold text-[#f4f1e8]">تعديل كل السجلات</div>
                    <div className="text-[11px] text-[#ece9e2]/45">
                      السماح للمندوب بتعديل سجلات خارج طلباته المسندة
                    </div>
                  </div>
                  <SwitchToggle
                    checked={prefs.courierPermissions.editAllRecords}
                    onChange={(val) => updateCourierPermission('editAllRecords', val)}
                    ariaLabel="تعديل كل السجلات"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="text-xs md:text-sm font-semibold text-[#f4f1e8]">إدارة الأشخاص</div>
                    <div className="text-[11px] text-[#ece9e2]/45">
                      السماح بإضافة أو تعديل أو حذف أعضاء الفريق
                    </div>
                  </div>
                  <SwitchToggle
                    checked={prefs.courierPermissions.managePeople}
                    onChange={(val) => updateCourierPermission('managePeople', val)}
                    ariaLabel="إدارة الأشخاص"
                  />
                </div>
              </div>
            </section>

            <section className="card p-4 md:p-5">
              <SectionHeading
                title="الأعضاء والمناديب"
                subtitle={loading ? 'جارٍ التحميل…' : `${filtered.length} مندوب معروض`}
                icon={Users}
              />

              <div className="card-soft p-3.5 mb-4 border-[#d4af37]/30 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl bg-[#d4af37]/15 border border-[#d4af37]/35 grid place-items-center text-[#e6cd7a]">
                      <Crown size={16} />
                    </span>
                    <div>
                      <div className="text-sm font-bold text-[#f4f1e8]">Ahmed Sife</div>
                      <div className="text-[11px] text-[#ece9e2]/50">الأدمن • إدارة النظام والمناديب</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#d4af37]/20 border border-[#d4af37]/40 px-3 py-1 text-[11px] font-bold text-[#e6cd7a]">
                    المالك
                  </span>
                </div>

                <form
                  onSubmit={handleSaveAdminPin}
                  className="rounded-xl bg-black/30 border border-white/10 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#e6cd7a] flex items-center gap-1.5">
                      <KeyRound size={13} />
                      كلمة سر دخول الإدارة (الأدمن)
                    </span>
                    <span className="text-[10px] text-[#ece9e2]/45">تطبق فوراً عند دخول الإدارة</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showAdminPin ? 'text' : 'password'}
                        value={adminPinInput}
                        onChange={(e) => setAdminPinInput(e.target.value)}
                        placeholder="أدخل كلمة السر الجديدة للإدارة"
                        className="field !min-h-[38px] !py-1.5 !pl-9 !text-xs tnum"
                        dir="ltr"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPin((v) => !v)}
                        className="w-7 h-7 grid place-items-center text-[#ece9e2]/55 hover:text-[#e6cd7a] absolute left-1.5 top-1/2 -translate-y-1/2"
                        aria-label="إظهار أو إخفاء كلمة سر الإدارة"
                      >
                        {showAdminPin ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                    </div>

                    <button
                      type="submit"
                      className="btn btn-gold !px-3 !min-h-[38px] !py-1.5 !text-xs shrink-0"
                    >
                      <Save size={13} />
                      <span>حفظ الرمز</span>
                    </button>
                  </div>
                </form>
              </div>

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
                  لا يوجد أعضاء مطابقون للبحث أو الفلتر الحالي.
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
                                <span className="rounded-full bg-[#d4af37]/12 border border-[#d4af37]/25 px-2 py-0.5 text-[10px] font-bold text-[#e6cd7a]">
                                  مندوب
                                </span>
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
        )}

        {activeTab === 'add' && (
          <section className="card p-4 md:p-5 space-y-4">
            <SectionHeading
              title="إضافة أشخاص"
              subtitle="اختر طريقة إضافة العضو أو إنشاء حساب الدخول"
              icon={UserPlus}
            />

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAddMode('invite')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-bold border transition ${
                  addMode === 'invite'
                    ? 'bg-[#d4af37]/15 border-[#d4af37] text-[#e6cd7a]'
                    : 'bg-white/3 border-white/10 text-[#ece9e2]/65 hover:bg-white/6'
                }`}
              >
                <Link2 size={14} />
                <span>دعوة برابط</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAddMode('account')
                  setEditorCourier({})
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-bold border transition ${
                  addMode === 'account'
                    ? 'bg-[#d4af37]/15 border-[#d4af37] text-[#e6cd7a]'
                    : 'bg-white/3 border-white/10 text-[#ece9e2]/65 hover:bg-white/6'
                }`}
              >
                <KeyRound size={14} />
                <span>إنشاء حساب دخول</span>
              </button>

              <button
                type="button"
                onClick={() => setAddMode('upload')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-bold border transition ${
                  addMode === 'upload'
                    ? 'bg-[#d4af37]/15 border-[#d4af37] text-[#e6cd7a]'
                    : 'bg-white/3 border-white/10 text-[#ece9e2]/65 hover:bg-white/6'
                }`}
              >
                <Upload size={14} />
                <span>رفع ملف…</span>
              </button>
            </div>

            {addMode === 'invite' && (
              <div className="space-y-4">
                <form onSubmit={handleCreateInvite} className="card-soft p-4 space-y-3.5">
                  <p className="text-xs text-[#ece9e2]/65">
                    اختر اسم المستخدم والدور ثم أرسل الرابط – وسيعيّن هو كلمة مروره.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#ece9e2]/75 mb-1">
                        اسم المستخدم
                      </label>
                      <input
                        className="field !min-h-[42px] !text-xs"
                        value={inviteUsername}
                        onChange={(e) => setInviteUsername(e.target.value)}
                        placeholder="مثال: sara"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#ece9e2]/75 mb-1">
                        الدور
                      </label>
                      <select
                        className="field !min-h-[42px] !text-xs font-semibold"
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value)}
                      >
                        <option value="مندوب">مندوب</option>
                        <option value="مشرف">مشرف</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#ece9e2]/75 mb-1">
                      الصلاحية
                    </label>
                    <select
                      className="field !min-h-[42px] !text-xs font-semibold"
                      value={inviteExpiry}
                      onChange={(e) => setInviteExpiry(e.target.value)}
                    >
                      <option value="تنتهي خلال 30 يومًا">تنتهي خلال 30 يومًا</option>
                      <option value="تنتهي خلال 7 أيام">تنتهي خلال 7 أيام</option>
                      <option value="تنتهي خلال 24 ساعة">تنتهي خلال 24 ساعة</option>
                    </select>
                  </div>

                  <button type="submit" className="btn btn-gold !min-h-[42px] !text-xs font-bold">
                    <Link2 size={14} />
                    <span>إنشاء دعوة</span>
                  </button>
                </form>

                {prefs.invites.length === 0 ? (
                  <div className="card-soft p-6 text-center text-xs text-[#ece9e2]/45">
                    لا توجد دعوات بعد.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {prefs.invites.map((inv) => (
                      <div
                        key={inv.id}
                        className="card-soft p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-[#f4f1e8]" dir="ltr">
                              @{inv.username}
                            </span>
                            <span className="rounded-full bg-[#d4af37]/15 px-2 py-0.5 text-[10px] font-bold text-[#e6cd7a]">
                              {inv.role}
                            </span>
                            <span className="text-[10px] text-[#ece9e2]/45">{inv.expiry}</span>
                          </div>
                          <div className="text-[11px] text-[#ece9e2]/55 truncate mt-1" dir="ltr">
                            {inv.link}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyInvite(inv)}
                            className="btn btn-outline-gold !px-2.5 !py-1.5 !min-h-0 !text-[11px]"
                          >
                            {copiedInviteId === inv.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedInviteId === inv.id ? 'تم النسخ' : 'نسخ'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteInvite(inv.id)}
                            className="w-8 h-8 grid place-items-center rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/25 text-[#ff8b8b]"
                            aria-label="حذف الدعوة"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {addMode === 'account' && (
              <div className="card-soft p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#f4f1e8]">إنشاء حساب دخول مباشر للمندوب</div>
                  <p className="text-xs text-[#ece9e2]/55 mt-0.5">
                    حدد اسم المندوب، رقم الجوال، اسم المستخدم، والرقم السري ليبدأ العمل فوراً.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorCourier({})}
                  className="btn btn-gold !text-xs shrink-0"
                >
                  <UserPlus size={14} />
                  <span>فتح نموذج الحساب</span>
                </button>
              </div>
            )}

            {addMode === 'upload' && (
              <div className="card-soft p-5 text-center space-y-2">
                <Upload size={22} className="text-[#e6cd7a] mx-auto" />
                <div className="text-xs font-bold text-[#f4f1e8]">استيراد قائمة أعضاء</div>
                <p className="text-[11px] text-[#ece9e2]/50">
                  يمكنك إضافة المناديب فردياً عبر «إنشاء حساب دخول» أو إرسال روابط دعوة سريعة من «دعوة برابط».
                </p>
              </div>
            )}
          </section>
        )}

        {activeTab === 'requests' && (
          <section className="card p-4 md:p-5 space-y-4">
            <SectionHeading
              title="طلبات الانضمام"
              subtitle="إدارة طلبات الدخول الجديدة للتطبيق"
              icon={UserCheck}
            />

            <div className="card-soft p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs md:text-sm font-bold text-[#f4f1e8]">السماح بطلبات الانضمام</div>
                <p className="text-[11px] text-[#ece9e2]/55 mt-0.5 leading-relaxed">
                  عند التفعيل، يمكن لأي شخص لديه رابط التطبيق طلب حساب – وتوافق أنت على كل طلب أدناه.
                </p>
              </div>
              <SwitchToggle
                checked={prefs.allowJoinRequests}
                onChange={handleToggleJoinRequests}
                ariaLabel="السماح بطلبات الانضمام"
              />
            </div>

            <div className="card-soft p-7 text-center text-xs text-[#ece9e2]/50">
              {prefs.allowJoinRequests
                ? 'لا توجد طلبات انضمام معلقة حالياً.'
                : 'فعّل «طلبات الانضمام» أعلاه للسماح للناس بطلب حساب.'}
            </div>
          </section>
        )}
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
