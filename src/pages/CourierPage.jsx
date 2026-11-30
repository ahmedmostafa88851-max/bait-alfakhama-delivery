import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell,
  BellOff,
  BellRing,
  Bike,
  Plus,
  UserPlus,
  Phone,
  MapPin,
  CheckCircle2,
  Wallet,
  CreditCard,
  ChefHat,
  Navigation,
  Truck,
  RotateCcw,
  Package,
  User,
  Pencil,
  Volume2,
  Music,
  KeyRound,
  LogOut,
  ShieldCheck,
} from 'lucide-react'
import {
  useCouriers,
  useOrders,
  createOrder,
  advanceOrder,
  clearOrders,
  isDeliveredToday,
  isCash,
  paymentLabel,
  readBellPrefs,
  saveBellPrefs,
  useOfficialTone,
  useBellEngine,
  fmtTime,
  money,
  supabaseErrorText,
  publishLocation,
} from '../hooks/useDelivery'
import { Money, StatusBadge, Stat, SectionHeading, Timeline, ConfirmDialog } from '../components/ui'
import CourierEditor from '../components/CourierEditor'
import ScreenSwitch from '../components/ScreenSwitch'

const COURIER_KEY = 'siraj.courier'
const COURIER_AUTH_KEY = 'siraj.courier.auth'
const TEST_CUSTOMERS = ['فهد العنزي', 'نورة المطيري', 'سلطان الجهني', 'ريم العمري', 'تركي الشمري']
const TEST_AREAS = ['حي الورود - تبوك', 'حي المروج - تبوك', 'حي النهضة - تبوك', 'حي الفيصلية - تبوك', 'حي العليا - تبوك']
const TEST_ITEMS = [
  'مندي لحم ×1، سلطة ×2، مشروب ×2',
  'برجر فاخر ×2، بطاطس ×1، مشروب ×2',
  'كبسة دجاج ×1، حمص ×1، مشروب ×1',
  'مشاوي مشكلة ×1، خبز ×2',
]

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
const latinDigits = (v) =>
  String(v || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

function readAuthCourierId() {
  try {
    return localStorage.getItem(COURIER_AUTH_KEY) || ''
  } catch {
    return ''
  }
}

function saveAuthCourierId(id) {
  try {
    if (id) localStorage.setItem(COURIER_AUTH_KEY, id)
    else localStorage.removeItem(COURIER_AUTH_KEY)
  } catch {
    /* ignore */
  }
}

export default function CourierPage() {
  const { data: couriers } = useCouriers()
  const { data: orders, loading, stale } = useOrders()
  const { tone: officialTone } = useOfficialTone()

  const [bellOn, setBellOn] = useState(() => readBellPrefs().enabled)
  const [muted, setMuted] = useState(() => readBellPrefs().muted)

  const [authedId, setAuthedId] = useState(() => readAuthCourierId())
  const [loginUser, setLoginUser] = useState('')
  const [loginPin, setLoginPin] = useState('')
  const [loginError, setLoginError] = useState('')

  const [courierId, setCourierId] = useState(() => {
    try {
      return readAuthCourierId() || localStorage.getItem(COURIER_KEY) || ''
    } catch {
      return ''
    }
  })

  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [silenced, setSilenced] = useState(() => new Set())
  const [editorCourier, setEditorCourier] = useState(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    if (authedId && couriers.length > 0) {
      const matched = couriers.find((c) => c.id === authedId)
      if (matched) {
        setCourierId(matched.id)
      }
    }
  }, [authedId, couriers])

  useEffect(() => {
    try {
      if (courierId) localStorage.setItem(COURIER_KEY, courierId)
    } catch {
      /* ignore */
    }
  }, [courierId])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), notice.detail ? 30000 : 3500)
    return () => clearTimeout(t)
  }, [notice])

  const courier = useMemo(() => {
    if (!authedId) return null
    return couriers.find((c) => c.id === authedId) || null
  }, [authedId, couriers])

  function handleCourierLogin(e) {
    e.preventDefault()
    setLoginError('')
    const u = latinDigits(loginUser).trim().toLowerCase()
    const p = latinDigits(loginPin).trim()
    if (!u || !p) {
      setLoginError('أدخل اسم الدخول (أو رقم الجوال) والرقم السري.')
      return
    }

    const found = couriers.find((c) => {
      const cUser = latinDigits(c.username || '').trim().toLowerCase()
      const cPhone = latinDigits(c.phone || '').replace(/\D/g, '')
      const inputDigits = u.replace(/\D/g, '')
      const userMatches = (cUser && cUser === u) || (inputDigits && cPhone && cPhone === inputDigits)
      const expectedPin = latinDigits(c.pin || '1234').trim() || '1234'
      return userMatches && expectedPin === p
    })

    if (!found) {
      setLoginError('بيانات الدخول أو الرقم السري غير صحيحة.')
      return
    }

    if (found.active === false) {
      setLoginError('هذا الحساب متوقف مؤقتاً من الإدارة.')
      return
    }

    setAuthedId(found.id)
    setCourierId(found.id)
    saveAuthCourierId(found.id)
    setLoginUser('')
    setLoginPin('')
    setNotice({ type: 'ok', text: `مرحباً ${found.name} — تم تسجيل دخولك بنجاح.` })
  }

  function handleLogout() {
    setAuthedId('')
    saveAuthCourierId('')
    setLoginError('')
  }

  const mine = useMemo(
    () => orders.filter((o) => courier && o.courierId === courier.id),
    [orders, courier],
  )
  const active = mine.filter((o) => o.status !== 'delivered')
  const deliveredToday = mine.filter(isDeliveredToday)
  const pending = mine.filter((o) => o.status === 'assigned')

  const cash = deliveredToday.filter(isCash).reduce((s, o) => s + (Number(o.amount) || 0), 0)
  const digital = deliveredToday.filter((o) => !isCash(o)).reduce((s, o) => s + (Number(o.amount) || 0), 0)

  const shouldRing = !!courier && pending.some((o) => !silenced.has(o.id))
  const engine = useBellEngine({ armed: bellOn, shouldRing, muted, tone: officialTone })

  // ── الموقع المباشر (GPS) ──
  const [gpsState, setGpsState] = useState('idle')
  const [gpsNote, setGpsNote] = useState('')
  const [gpsRetry, setGpsRetry] = useState(0)
  const watchRef = useRef(null)
  const lastSentAtRef = useRef(0)
  const lastPointRef = useRef(null)

  const trackingOrder =
    active.find((o) => o.status === 'on_the_way') ||
    active.find((o) => o.status === 'picked') ||
    active.find((o) => o.status === 'accepted') ||
    active[0] ||
    null
  const tracksNow = !!courier && !!trackingOrder
  const courierIdForTrack = courier ? courier.id : ''
  const trackingOrderId = trackingOrder ? trackingOrder.id : ''

  useEffect(() => {
    const stopWatch = () => {
      if (watchRef.current !== null && navigator.geolocation) {
        try {
          navigator.geolocation.clearWatch(watchRef.current)
        } catch {
          /* ignore */
        }
      }
      watchRef.current = null
    }

    if (!tracksNow) {
      stopWatch()
      setGpsState('idle')
      setGpsNote('')
      return undefined
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsState('unsupported')
      return undefined
    }

    let alive = true
    setGpsState((s) => (s === 'active' ? s : 'waiting'))

    const send = (pos) => {
      const latitude = Number(pos.coords.latitude)
      const longitude = Number(pos.coords.longitude)
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
      const now = Date.now()
      const prev = lastPointRef.current
      let moved = Infinity
      if (prev) {
        const dLat = (latitude - prev.lat) * 111320
        const dLng = (longitude - prev.lng) * 111320 * Math.cos((latitude * Math.PI) / 180)
        moved = Math.hypot(dLat, dLng)
      }
      if (prev && now - lastSentAtRef.current < 12000 && moved < 30) return
      lastSentAtRef.current = now
      lastPointRef.current = { lat: latitude, lng: longitude }
      publishLocation({
        courier,
        order: trackingOrder,
        lat: latitude,
        lng: longitude,
        accuracy: Number(pos.coords.accuracy),
      })
        .then((res) => {
          if (!alive) return
          if (res && res.ok) {
            setGpsNote('')
            return
          }
          if (res && res.reason === 'bad-coords') {
            setGpsNote('إحداثيات غير صالحة من الجهاز — لم يُرسل الموقع.')
            return
          }
          if (res && res.error) setGpsNote(`تعذّر حفظ الموقع: ${res.error}`)
          else if (res && res.reason === 'no-courier') setGpsNote('اختر مندوباً أولاً.')
        })
        .catch(() => {
          /* ignore */
        })
    }

    const onOk = (pos) => {
      if (!alive) return
      setGpsState('active')
      send(pos)
    }
    const onErr = (err) => {
      if (!alive) return
      setGpsState(err && err.code === 1 ? 'denied' : 'error')
      stopWatch()
    }

    try {
      watchRef.current = navigator.geolocation.watchPosition(onOk, onErr, {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 5000,
      })
    } catch {
      setGpsState('error')
    }

    return () => {
      alive = false
      stopWatch()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracksNow, courierIdForTrack, trackingOrderId, gpsRetry])

  const gpsChip = {
    idle: { text: 'الموقع: يُفعَّل مع الطلب النشط', color: '#ece9e2', bg: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.14)' },
    waiting: { text: 'الموقع: جارٍ تحديد موقعك…', color: '#ffb547', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)' },
    active: { text: 'الموقع: مباشر — الإدارة ترى موقعك', color: '#4ade80', bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.4)' },
    denied: { text: 'الموقع: يحتاج إذن الموقع', color: '#ff9b9b', bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.4)' },
    error: { text: 'الموقع: تعذّر التحديد — أعد المحاولة', color: '#ffb547', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)' },
    unsupported: { text: 'الموقع: غير مدعوم على هذا الجهاز', color: '#ece9e2', bg: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.14)' },
  }[gpsState] || { text: 'الموقع', color: '#ece9e2', bg: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.14)' }

  const bellState = !bellOn ? 'off' : muted ? 'muted' : 'active'
  const bellChip =
    bellState === 'active'
      ? { text: 'الجرس: نشط', color: '#4ade80', bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.4)' }
      : bellState === 'muted'
        ? { text: 'الجرس: مكتوم', color: '#ece9e2', bg: 'rgba(255,255,255,0.07)', border: 'rgba(255,255,255,0.16)' }
        : { text: 'الجرس: يحتاج تفعيل', color: '#ffb547', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.4)' }

  function enableBell() {
    engine.unlock(officialTone)
    setBellOn(true)
    setMuted(false)
    saveBellPrefs({ enabled: true, muted: false })
    setNotice({ type: 'ok', text: 'جرس التنبيه مفعّل — سيرن تلقائياً عند وصول طلب جديد.' })
  }

  function toggleMute() {
    const next = !muted
    setMuted(next)
    saveBellPrefs({ muted: next })
    setNotice({ type: 'ok', text: next ? 'تم كتم الجرس.' : 'تم إلغاء الكتم.' })
  }

  async function onAdvance(order) {
    setBusyId(order.id)
    if (order.status === 'assigned') {
      setSilenced((prev) => new Set(prev).add(order.id))
    }
    try {
      const nextStatus = order.status === 'picked' ? 'on_the_way' : undefined
      const row = await advanceOrder(order, nextStatus ? { nextStatus, status: nextStatus } : undefined)
      if (!row) setNotice({ type: 'error', text: 'تم تحديث الطلب من جهاز آخر — تحقق من الحالة.' })
    } catch (e) {
      setNotice({
        type: 'error',
        text: 'تعذّر تحديث حالة الطلب — رسالة الخطأ الفعلية:',
        detail: supabaseErrorText(e) || String(e),
      })
    } finally {
      setBusyId(null)
    }
  }

  async function sendTestOrder() {
    if (!courier) return setNotice({ type: 'error', text: 'سجّل دخول المندوب أولاً.' })
    try {
      const row = await createOrder({
        courier,
        customer: pick(TEST_CUSTOMERS),
        phone: `055${Math.floor(1000000 + Math.random() * 8999999)}`,
        area: pick(TEST_AREAS),
        payment: Math.random() > 0.45 ? 'cash' : 'network',
        amount: Math.floor(45 + Math.random() * 160),
        items: pick(TEST_ITEMS),
        test: true,
        orders,
      })
      setNotice({ type: 'ok', text: `طلب تجريبي ${row.code} وصل إلى ${courier.name}.` })
      if (!bellOn) setNotice({ type: 'ok', text: 'وصل طلب تجريبي — فعّل الجرس لسماع التنبيه.' })
    } catch (e) {
      setNotice({
        type: 'error',
        text: 'تعذّر إنشاء الطلب التجريبي — رسالة الخطأ الفعلية من Supabase:',
        detail: supabaseErrorText(e) || String(e),
      })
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
    } catch {
      setNotice({ type: 'error', text: 'تعذّر إعادة الضبط بالكامل.' })
    } finally {
      setResetting(false)
    }
  }

  // ── شاشة تسجيل دخول المندوب ──
  if (!courier) {
    return (
      <div className="h-full overflow-y-auto pb-28 md:pb-10">
        <header className="sticky top-0 z-20 border-b border-white/8 bg-[#0b0b0e]/93 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)]">
          <div className="max-w-4xl mx-auto w-full px-4 md:px-6 py-3 md:py-4 flex items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-[16px] leading-tight md:text-xl font-bold text-[#f4f1e8]">
                دخول المندوب — بيت الفخامة
              </h1>
              <p className="text-[10.5px] md:text-xs text-[#ece9e2]/45 mt-0.5">
                سجّل باسم الدخول أو رقم الجوال والرقم السري
              </p>
            </div>
            <div className="hidden md:block shrink-0">
              <ScreenSwitch />
            </div>
          </div>
          <div className="md:hidden px-4 pb-3">
            <ScreenSwitch full />
          </div>
        </header>

        <div className="max-w-md mx-auto w-full px-4 py-8">
          <div className="card p-5 md:p-6">
            <div className="flex items-center gap-3 mb-4">
              <span className="w-11 h-11 rounded-2xl grid place-items-center bg-[#d4af37]/15 border border-[#d4af37]/30 text-[#e6cd7a]">
                <KeyRound size={20} />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-[#f4f1e8]">تسجيل دخول المندوب</h2>
                <p className="text-[11px] text-[#ece9e2]/45">أدخل بيانات المندوب المحددة من صفحة الفريق</p>
              </div>
            </div>

            {loginError ? (
              <div className="mb-3 rounded-xl px-3 py-2 text-xs font-semibold bg-[#ef4444]/12 border border-[#ef4444]/35 text-[#ff9b9b]">
                {loginError}
              </div>
            ) : null}

            <form onSubmit={handleCourierLogin} className="space-y-3">
              <div>
                <label className="label">اسم الدخول أو رقم الجوال</label>
                <input
                  className="field tnum"
                  dir="ltr"
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  placeholder="مثال: khaled05 أو 05xxxxxxxx"
                  autoFocus
                />
              </div>

              <div>
                <label className="label">الرقم السري</label>
                <input
                  type="password"
                  className="field tnum"
                  dir="ltr"
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value)}
                  placeholder="••••"
                />
              </div>

              <button type="submit" className="btn btn-gold w-full">
                <ShieldCheck size={16} />
                دخول إلى شاشة المندوب
              </button>
            </form>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto pb-28 md:pb-10">
      <header className="sticky top-0 z-20 border-b border-white/8 bg-[#0b0b0e]/93 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-4xl mx-auto w-full px-4 md:px-6 py-3 md:py-4">
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="min-w-0">
              <h1 className="font-display text-[16px] leading-tight md:text-xl font-bold text-[#f4f1e8]">
                مطاعم ومطابخ بيت الفخامة — شاشة المندوب
              </h1>
              <p className="text-[10.5px] md:text-xs text-[#ece9e2]/45 mt-0.5">
                تبوك • المندوب: <strong className="text-[#e6cd7a]">{courier.name}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden md:block">
                <ScreenSwitch />
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-ghost !px-2.5 !min-h-[36px] !text-[11px]"
              >
                <LogOut size={13} />
                <span>خروج</span>
              </button>
            </div>
          </div>

          <div className="md:hidden mb-2.5">
            <ScreenSwitch full />
          </div>

          <div className="flex items-center gap-2 flex-wrap mb-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                shouldRing && bellOn && !muted ? 'glow-alert' : ''
              }`}
              style={{ color: bellChip.color, backgroundColor: bellChip.bg, borderColor: bellChip.border }}
            >
              {bellState === 'active' ? (
                <BellRing size={12} className={shouldRing ? 'bell-ring' : ''} />
              ) : bellState === 'muted' ? (
                <BellOff size={12} />
              ) : (
                <Bell size={12} />
              )}
              {bellChip.text}
            </span>
            {shouldRing ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ef4444]/15 border border-[#ef4444]/40 text-[#ff9b9b] px-2.5 py-1 text-[11px] font-bold pulse-alert">
                {pending.length} طلب بانتظار القبول
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 mb-2">
            <select
              className="field !min-h-[42px] !py-1.5 !text-[13px] flex-1 min-w-0 font-semibold"
              value={courier.id}
              onChange={(e) => {
                const nextId = e.target.value
                setCourierId(nextId)
                setAuthedId(nextId)
                saveAuthCourierId(nextId)
              }}
              aria-label="اختيار المندوب"
            >
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => setEditorCourier(courier)}
              className="btn btn-ghost !px-3 !min-h-[42px] !py-1.5 shrink-0"
              aria-label="تعديل بيانات المندوب"
            >
              <Pencil size={15} />
            </button>
            <button
              onClick={() => setEditorCourier({})}
              className="btn btn-ghost !px-3 !min-h-[42px] !py-1.5 shrink-0"
              aria-label="إضافة مندوب جديد"
            >
              <UserPlus size={16} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              onClick={enableBell}
              className={`btn !px-2 !min-h-[44px] !py-1.5 !text-[11px] md:!text-[11.5px] font-bold ${
                bellOn ? 'btn-ghost' : 'btn-outline-gold'
              }`}
            >
              <BellRing size={14} className="shrink-0" />
              <span className="truncate">تفعيل الجرس</span>
            </button>
            <button
              onClick={toggleMute}
              className={`btn !px-2 !min-h-[44px] !py-1.5 !text-[11px] md:!text-[11.5px] font-bold ${
                muted ? 'btn-outline-gold' : 'btn-ghost'
              }`}
            >
              {muted ? <Bell size={14} className="shrink-0" /> : <BellOff size={14} className="shrink-0" />}
              <span className="truncate">{muted ? 'إلغاء الكتم' : 'كتم الجرس'}</span>
            </button>
            <button
              onClick={sendTestOrder}
              className="btn btn-gold !px-2 !min-h-[44px] !py-1.5 !text-[11px] md:!text-[11.5px] font-bold"
            >
              <Plus size={14} className="shrink-0" />
              <span className="truncate">طلب تجريبي</span>
            </button>
          </div>

          <div className="flex items-center gap-2 mt-1.5 rounded-xl bg-[#d4af37]/8 border border-[#d4af37]/22 px-2.5 py-1.5">
            <Music size={13} className="text-[#e6cd7a] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[9.5px] text-[#ece9e2]/40 leading-none mb-0.5">النغمة الرسمية</div>
              <div className="text-[12px] font-semibold text-[#f2efe6] truncate">
                {officialTone.name}
                <span className="text-[10px] font-normal text-[#ece9e2]/40 mr-1">
                  {officialTone.kind === 'file' ? '• ملف المطعم' : '• نغمة مدمجة'}
                </span>
              </div>
            </div>
            <button
              onClick={() => engine.preview(officialTone)}
              className="btn btn-outline-gold !px-2.5 !min-h-[34px] !py-1 !text-[11px] shrink-0"
            >
              <Volume2 size={12} className="shrink-0" />
              تجربة النغمة
            </button>
          </div>

          <div
            className="flex items-center gap-2 mt-1.5 rounded-xl px-2.5 py-1.5 border"
            style={{ backgroundColor: gpsChip.bg, borderColor: gpsChip.border }}
          >
            <Navigation size={13} className="shrink-0" style={{ color: gpsChip.color }} />
            <div className="min-w-0 flex-1">
              <div className="text-[9.5px] text-[#ece9e2]/40 leading-none mb-0.5">الموقع المباشر</div>
              <div className="text-[11.5px] font-semibold truncate" style={{ color: gpsChip.color }}>
                {gpsChip.text}
              </div>
              {gpsNote ? (
                <div className="text-[10px] text-[#ffb547]/85 leading-snug mt-0.5">{gpsNote}</div>
              ) : null}
            </div>
            {gpsState === 'denied' || gpsState === 'error' ? (
              <button
                onClick={() => setGpsRetry((n) => n + 1)}
                className="btn btn-outline-gold !px-2 !min-h-[32px] !py-1 !text-[10.5px] shrink-0"
              >
                إعادة المحاولة
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto w-full px-4 md:px-6 py-3.5 md:py-5">
        {notice ? (
          <div
            className={`mb-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold border fade-up ${
              notice.type === 'error'
                ? 'bg-[#ef4444]/12 border-[#ef4444]/35 text-[#ff9b9b]'
                : 'bg-[#22c55e]/12 border-[#22c55e]/30 text-[#86efac]'
            }`}
          >
            {notice.text}
            {notice.detail ? (
              <pre
                dir="ltr"
                className="select-text mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg px-2.5 py-2 text-[10.5px] font-mono font-normal leading-relaxed text-[#ffd0d0]"
                style={{ backgroundColor: 'rgba(0,0,0,0.35)', border: '1px solid rgba(239,68,68,0.28)' }}
              >
                {notice.detail}
              </pre>
            ) : null}
          </div>
        ) : null}

        {stale ? (
          <div className="mb-3 rounded-xl px-3.5 py-2.5 text-[11px] font-semibold border bg-[#f59e0b]/10 border-[#f59e0b]/30 text-[#ffb547] leading-relaxed">
            تعذّر الوصول للسحابة — تُعرض آخر نسخة محفوظة على هذا الجهاز. أي إجراء (قبول/تسليم) يحتاج اتصالاً
            بالإنترنت ليُحفظ ويظهر في لوحة الإدارة.
          </div>
        ) : null}

        {shouldRing ? (
          <div className="mb-4 rounded-2xl p-3.5 md:p-4 border-2 border-[#ef4444]/55 bg-[#ef4444]/10 pulse-alert fade-up">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 shrink-0 rounded-2xl grid place-items-center bg-[#ef4444]/18 text-[#ff8b8b]">
                <BellRing size={20} className="bell-ring" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-display text-sm md:text-base font-bold text-[#ffd7d7]">
                  وصل طلب جديد — بانتظار قبولك
                </div>
                <p className="text-[11px] text-[#ffbdbd]/80 mt-0.5">
                  {pending.length === 1 ? pending[0].code : `${pending.length} طلبات`} • اضغط «قبول الطلب» لإيقاف الجرس
                </p>
              </div>
              {!bellOn || muted ? (
                <button onClick={enableBell} className="btn btn-gold !text-[11.5px] shrink-0">
                  <Bell size={14} />
                  تشغيل الصوت
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-3 gap-2 md:gap-3 mb-4">
          <Stat
            label="مسلّم اليوم"
            value={deliveredToday.length}
            hint={courier.name}
            icon={CheckCircle2}
            accent="#4ade80"
            delay={0}
          />
          <Stat
            label="عهدة كاش"
            value={<Money value={cash} size="text-lg md:text-2xl" />}
            icon={Wallet}
            accent="#ffb547"
            delay={60}
          />
          <Stat
            label="شبكة / مدفوع"
            value={<Money value={digital} size="text-lg md:text-2xl" />}
            icon={CreditCard}
            accent="#a78bfa"
            delay={120}
          />
        </div>

        <section className="mb-5">
          <SectionHeading
            title="الطلبات النشطة والحالية"
            subtitle={`المندوب: ${courier.name}`}
            icon={Truck}
            action={
              <button
                onClick={() => setConfirmReset(true)}
                className="btn btn-ghost !px-2.5 !py-1.5 !min-h-0 !text-[11px]"
              >
                <RotateCcw size={12} />
                إعادة ضبط
              </button>
            }
          />
          {loading ? (
            <div className="card p-8 text-center text-xs text-[#ece9e2]/40">جارٍ تحميل الطلبات…</div>
          ) : active.length === 0 ? (
            <div className="card p-9 text-center">
              <Bike size={28} className="text-[#d4af37]/45 mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#ece9e2]/70">لا توجد طلبات نشطة الآن</p>
              <p className="text-[11px] text-[#ece9e2]/40 mt-1">
                ستظهر الطلبات هنا لحظة إسنادها من لوحة الإدارة.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {active.map((o, i) => (
                <CourierOrderCard
                  key={o.id}
                  order={o}
                  index={i}
                  busy={busyId === o.id}
                  onAdvance={() => onAdvance(o)}
                />
              ))}
            </div>
          )}
        </section>

        <section>
          <SectionHeading
            title="الطلبات المسلّمة اليوم"
            subtitle={`${deliveredToday.length} طلب • إجمالي ${money(cash + digital)} ر.س`}
            icon={CheckCircle2}
          />
          {deliveredToday.length === 0 ? (
            <div className="card p-7 text-center text-[11px] text-[#ece9e2]/40">
              لم يتم تسليم أي طلب اليوم بعد.
            </div>
          ) : (
            <div className="space-y-2">
              {deliveredToday.map((o) => (
                <div key={o.id} className="card-soft p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span dir="ltr" className="text-[13px] font-bold text-[#f2efe6] tnum">
                        {o.code}
                      </span>
                      <StatusBadge status="delivered" className="!text-[9.5px] !px-1.5 !py-0.5" />
                    </div>
                    <div className="text-[11px] text-[#ece9e2]/50 truncate mt-0.5">
                      {o.customer} • {o.area}
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <Money value={o.amount} size="text-[13px]" className="text-[#4ade80]" />
                    <div className="text-[10px] text-[#ece9e2]/40 mt-0.5 flex items-center gap-1 justify-end">
                      <span>{paymentLabel(o.payment)}</span>
                      <span dir="ltr" className="tnum">
                        {fmtTime(o.deliveredAt)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <CourierEditor
        open={editorCourier !== null}
        onClose={() => setEditorCourier(null)}
        courier={editorCourier && editorCourier.id ? editorCourier : null}
        onSaved={(text) => setNotice({ type: 'ok', text })}
        onError={(text) => setNotice({ type: 'error', text })}
      />

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={doReset}
        busy={resetting}
        title="إعادة ضبط بيانات التجربة"
        message="سيتم حذف جميع الطلبات من قاعدة البيانات المشتركة (تظهر محذوفة في لوحة الإدارة أيضاً)."
        confirmLabel="حذف جميع الطلبات"
      />
    </div>
  )
}

const NEXT = {
  assigned: {
    label: 'قبول الطلب',
    color: 'linear-gradient(160deg,#e8ca62,#d4af37 55%,#b5902a)',
    text: '#17140a',
    icon: CheckCircle2,
  },
  accepted: {
    label: 'استلام من المطبخ',
    color: 'linear-gradient(160deg,#ffc46b,#f59e0b)',
    text: '#1a1206',
    icon: ChefHat,
  },
  picked: {
    label: 'في الطريق إلى العميل',
    color: 'linear-gradient(160deg,#7dd3fc,#38bdf8)',
    text: '#081b29',
    icon: Navigation,
  },
  on_the_way: {
    label: 'تم التسليم',
    color: 'linear-gradient(160deg,#6ee79a,#22c55e)',
    text: '#062012',
    icon: Truck,
  },
}

function CourierOrderCard({ order, index, busy, onAdvance }) {
  const step = NEXT[order.status]
  const isNew = order.status === 'assigned'
  const phone = latinDigits(order.phone || '')
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${order.area || ''} تبوك`,
  )}`

  return (
    <article
      className="card p-3.5 md:p-4 fade-up"
      style={{
        animationDelay: `${Math.min(index * 50, 250)}ms`,
        borderColor: isNew ? 'rgba(239,68,68,0.5)' : undefined,
        boxShadow: isNew ? '0 0 0 1px rgba(239,68,68,0.18), 0 20px 40px -30px rgba(239,68,68,0.7)' : undefined,
      }}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span dir="ltr" className="font-display text-lg font-bold text-[#f4f1e8] tnum">
              {order.code}
            </span>
            <StatusBadge status={order.status} />
          </div>
          <div className="text-[11px] text-[#ece9e2]/50 mt-1 flex items-center gap-1">
            <User size={11} className="shrink-0" />
            <span className="truncate">{order.customer}</span>
          </div>
        </div>
        <a
          href={`tel:${phone}`}
          className="w-10 h-10 shrink-0 grid place-items-center rounded-xl bg-[#d4af37]/12 border border-[#d4af37]/30 text-[#e6cd7a] active:scale-95 transition"
          aria-label="اتصال بالعميل"
        >
          <Phone size={16} />
        </a>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-3">
        <div className="rounded-xl bg-white/3 border border-white/7 px-2.5 py-2 min-w-0">
          <div className="text-[10px] text-[#ece9e2]/40 mb-0.5">الجوال</div>
          <div dir="ltr" className="text-[12.5px] text-[#ece9e2]/85 tnum truncate text-right">
            {order.phone || '—'}
          </div>
        </div>
        <div className="rounded-xl bg-white/3 border border-white/7 px-2.5 py-2 min-w-0">
          <div className="text-[10px] text-[#ece9e2]/40 mb-0.5">طريقة الدفع</div>
          <div
            className="text-[12.5px] font-semibold"
            style={{ color: isCash(order) ? '#ffb547' : '#a78bfa' }}
          >
            {paymentLabel(order.payment)}
          </div>
        </div>
        <div className="col-span-2 rounded-xl bg-white/3 border border-white/7 px-2.5 py-2">
          <div className="text-[10px] text-[#ece9e2]/40 mb-0.5">الحي / العنوان</div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] text-[#ece9e2]/85 truncate">{order.area || '—'}</span>
            <a
              href={mapUrl}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-[#e6cd7a] bg-[#d4af37]/12 border border-[#d4af37]/30 rounded-lg px-2 py-1"
            >
              <MapPin size={11} />
              الخريطة
            </a>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-white/3 border border-white/7 p-2.5 mb-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] text-[#ece9e2]/40">الأصناف والكميات</span>
          <Money value={order.amount} size="text-[14px]" className="text-[#f4f1e8]" />
        </div>
        <p className="text-[12.5px] text-[#ece9e2]/85 leading-relaxed">{order.items || '—'}</p>
      </div>

      <Timeline order={order} />

      <div className="flex gap-2 mt-3">
        {step ? (
          <button
            onClick={onAdvance}
            disabled={busy}
            className="btn flex-1 !min-h-[48px] !text-[13.5px] font-bold"
            style={{ backgroundImage: step.color, color: step.text }}
          >
            <step.icon size={17} />
            {busy ? 'جارٍ التسجيل…' : step.label}
          </button>
        ) : (
          <span className="btn btn-ghost flex-1 !min-h-[48px]">
            <Package size={15} />
            مكتمل
          </span>
        )}
        <a href={`tel:${phone}`} className="btn btn-ghost !min-h-[48px] shrink-0">
          <Phone size={15} />
          اتصال
        </a>
        <a href={mapUrl} target="_blank" rel="noreferrer" className="btn btn-outline-gold !min-h-[48px] shrink-0">
          <MapPin size={15} />
          <span className="hidden sm:inline">الخريطة</span>
        </a>
      </div>
    </article>
  )
}
 
