import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell,
  BellOff,
  BellRing,
  Bike,
  Plus,
  Phone,
  MapPin,
  CheckCircle2,
  Wallet,
  CreditCard,
  ChefHat,
  Navigation,
  Truck,
  Package,
  User,
  Volume2,
  Music,
  LocateFixed,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react'
import {
  useCouriers,
  useOrders,
  createOrder,
  advanceOrder,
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
import { Money, StatusBadge, Stat, SectionHeading, Timeline } from '../components/ui'

const COURIER_KEY = 'siraj.courier'
const SOUND_SETUP_KEY = 'siraj_courier_sound_ready_v1'
const TEST_CUSTOMERS = ['فهد العنزي', 'نورة المطيري', 'سلطان الجهني', 'ريم العمري', 'تركي الشمري']
const TEST_AREAS = ['حي الورود - تبوك', 'حي المروج - تبوك', 'حي النهضة - تبوك', 'حي الفيصلية - تبوك', 'حي العليا - تبوك']
const TEST_ITEMS = [
  'مندي لحم ×1، سلطة ×2، مشروب ×2',
  'برجر فاخر ×2، بطاطس ×1، مشروب ×2',
  'كبسة دجاج ×1، حمص ×1، مشروب ×1',
  'مشاوي مشكلة ×1، خبز ×2',
]

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
const latinDigits = (v) => String(v || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

export default function CourierPage({ courierAccount = null }) {
  const { data: couriers } = useCouriers()
  const { data: orders, loading, stale } = useOrders()
  const { tone: officialTone } = useOfficialTone()

  const isLockedToAccount = !!courierAccount

  const [bellOn, setBellOn] = useState(() => readBellPrefs().enabled)
  const [muted, setMuted] = useState(() => readBellPrefs().muted)
  const [courierId, setCourierId] = useState(() => {
    if (courierAccount?.id) return courierAccount.id
    try {
      return localStorage.getItem(COURIER_KEY) || ''
    } catch {
      return ''
    }
  })
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [silenced, setSilenced] = useState(() => new Set())
  const [sendingNow, setSendingNow] = useState(false)

  // حالة القفل الإلزامي للجرس واختبار النغمة
  const [bellConfirmed, setBellConfirmed] = useState(() => readBellPrefs().enabled && !readBellPrefs().muted)
  const [toneTested, setToneTested] = useState(false)
  const [setupDismissed, setSetupDismissed] = useState(() => {
    try {
      const prefs = readBellPrefs()
      return window.localStorage.getItem(SOUND_SETUP_KEY) === '1' && prefs.enabled && !prefs.muted
    } catch {
      return false
    }
  })

  const mustCompleteSoundSetup = !setupDismissed && !(bellConfirmed && toneTested)

  useEffect(() => {
    if (courierAccount?.id) {
      setCourierId(courierAccount.id)
      try {
        localStorage.setItem(COURIER_KEY, courierAccount.id)
      } catch {
        /* ignore */
      }
      return
    }
    if (!couriers.length) return
    const exists = couriers.some((c) => c.id === courierId)
    if (!courierId || !exists) {
      setCourierId(couriers[0].id)
    }
  }, [couriers, courierId, courierAccount])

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
    if (courierAccount) {
      const fromList = couriers.find(
        (c) =>
          c.id === courierAccount.id ||
          (courierAccount.username &&
            String(c.username || '').toLowerCase() === String(courierAccount.username).toLowerCase()) ||
          (courierAccount.name && c.name === courierAccount.name)
      )
      return fromList || courierAccount
    }
    return couriers.find((c) => c.id === courierId) || couriers[0] || null
  }, [couriers, courierId, courierAccount])

  const mine = useMemo(
    () =>
      orders.filter((o) => {
        if (!courier) return false
        if (courier.id && o.courierId === courier.id) return true
        if (courier.name && o.courierName && o.courierName === courier.name) return true
        return false
      }),
    [orders, courier],
  )
  const active = mine.filter((o) => o.status !== 'delivered')
  const deliveredToday = mine.filter(isDeliveredToday)
  const pending = mine.filter((o) => o.status === 'assigned')

  const cash = deliveredToday.filter(isCash).reduce((s, o) => s + (Number(o.amount) || 0), 0)
  const digital = deliveredToday.filter((o) => !isCash(o)).reduce((s, o) => s + (Number(o.amount) || 0), 0)

  const shouldRing = !!courier && pending.some((o) => !silenced.has(o.id))
  const engine = useBellEngine({ armed: bellOn, shouldRing, muted, tone: officialTone })

  const [gpsState, setGpsState] = useState('idle')
  const [gpsNote, setGpsNote] = useState('')
  const [gpsRetry, setGpsRetry] = useState(0)
  const watchRef = useRef(null)
  const lastSentAtRef = useRef(0)
  const lastPointRef = useRef(null)
  const wakeLockRef = useRef(null)

  const trackingOrder =
    active.find((o) => o.status === 'on_the_way') ||
    active.find((o) => o.status === 'picked') ||
    active.find((o) => o.status === 'accepted') ||
    active[0] ||
    null
  const tracksNow = !!courier && !!trackingOrder
  const courierIdForTrack = courier ? courier.id || courier.name || '' : ''
  const trackingOrderId = trackingOrder ? trackingOrder.id : ''

  useEffect(() => {
    const shouldKeepAwake = tracksNow || shouldRing
    if (!shouldKeepAwake) {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {})
        wakeLockRef.current = null
      }
      return undefined
    }
    let alive = true
    const requestWake = async () => {
      try {
        if (typeof navigator !== 'undefined' && navigator.wakeLock && !wakeLockRef.current) {
          const wl = await navigator.wakeLock.request('screen')
          if (!alive) {
            wl.release().catch(() => {})
            return
          }
          wakeLockRef.current = wl
        }
      } catch {
        /* ignore */
      }
    }
    requestWake()
    const onVis = () => {
      if (typeof document !== 'undefined' && !document.hidden) requestWake()
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis)
    return () => {
      alive = false
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis)
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {})
        wakeLockRef.current = null
      }
    }
  }, [tracksNow, shouldRing])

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

    const send = (pos, force = false) => {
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
      if (!force && prev && now - lastSentAtRef.current < 4000 && moved < 10) return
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
            setGpsNote(`آخر بث: ${fmtTime(new Date().toISOString())}`)
            return
          }
          if (res && res.reason === 'bad-coords') {
            setGpsNote('إحداثيات غير صالحة من الجهاز — لم يُرسل الموقع.')
            return
          }
          if (res && res.error) setGpsNote(`تعذّر حفظ الموقع: ${res.error}`)
          else if (res && res.reason === 'no-courier') setGpsNote('تعذّر تحديد حساب المندوب.')
        })
        .catch(() => {
          /* ignore */
        })
    }

    const onOk = (pos) => {
      if (!alive) return
      setGpsState('active')
      send(pos, !lastPointRef.current)
    }
    const onErr = (err) => {
      if (!alive) return
      setGpsState(err && err.code === 1 ? 'denied' : 'error')
      stopWatch()
    }

    try {
      navigator.geolocation.getCurrentPosition(onOk, () => {}, {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      })
      watchRef.current = navigator.geolocation.watchPosition(onOk, onErr, {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 1000,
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

  async function sendLocationNow() {
    if (!courier) {
      return setNotice({ type: 'error', text: 'تعذّر تحديد حساب المندوب.' })
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return setNotice({ type: 'error', text: 'الموقع غير مدعوم على هذا الجهاز.' })
    }
    setSendingNow(true)
    try {
      const pos = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        })
      })
      const latitude = Number(pos.coords.latitude)
      const longitude = Number(pos.coords.longitude)
      lastSentAtRef.current = Date.now()
      lastPointRef.current = { lat: latitude, lng: longitude }
      const res = await publishLocation({
        courier,
        order: trackingOrder,
        lat: latitude,
        lng: longitude,
        accuracy: Number(pos.coords.accuracy),
      })
      if (res && res.ok) {
        setGpsState('active')
        setGpsNote(`تم بث الموقع الآن (${fmtTime(new Date().toISOString())})`)
        setNotice({ type: 'ok', text: `تم إرسال موقع ${courier.name} إلى الخريطة الحية.` })
      } else {
        setNotice({
          type: 'error',
          text: res && res.error ? `تعذّر إرسال الموقع: ${res.error}` : 'تعذّر حفظ الموقع في القاعدة.',
        })
      }
    } catch (err) {
      setGpsState(err && err.code === 1 ? 'denied' : 'error')
      setNotice({ type: 'error', text: 'تأكد من تفعيل GPS ومنح إذن الموقع للمتصفح.' })
    } finally {
      setSendingNow(false)
    }
  }

  const gpsChip = {
    idle: { text: 'الموقع: يُفعَّل مع الطلب النشط أو زر التحديث', color: '#ece9e2', bg: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.14)' },
    waiting: { text: 'الموقع: جارٍ تحديد موقعك…', color: '#ffb547', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)' },
    active: { text: 'الموقع: مباشر — الإدارة ترى تحركك', color: '#4ade80', bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.4)' },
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
    setBellConfirmed(true)
    saveBellPrefs({ enabled: true, muted: false })
    setNotice({ type: 'ok', text: 'جرس التنبيه مفعّل — سيرن تلقائياً عند وصول طلب جديد.' })
  }

  function toggleMute() {
    const next = !muted
    setMuted(next)
    if (next) {
      setBellConfirmed(false)
      setSetupDismissed(false)
      try {
        window.localStorage.setItem(SOUND_SETUP_KEY, '0')
      } catch {
        /* ignore */
      }
    }
    saveBellPrefs({ muted: next })
    setNotice({ type: 'ok', text: next ? 'تم كتم الجرس.' : 'تم إلغاء الكتم.' })
  }

  function handleMandatoryBellActivate() {
    enableBell()
  }

  function handleMandatoryToneTest() {
    try {
      engine.unlock(officialTone)
      engine.preview(officialTone)
    } catch {
      /* ignore */
    }
    setToneTested(true)
  }

  function handleFinishMandatorySetup() {
    if (!(bellConfirmed && toneTested)) return
    try {
      window.localStorage.setItem(SOUND_SETUP_KEY, '1')
    } catch {
      /* ignore */
    }
    setSetupDismissed(true)
    setNotice({ type: 'ok', text: 'تم تأكيد الجرس واختبار النغمة بنجاح.' })
  }

  function reopenMandatorySetup() {
    setToneTested(false)
    setSetupDismissed(false)
    try {
      window.localStorage.setItem(SOUND_SETUP_KEY, '0')
    } catch {
      /* ignore */
    }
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
    if (!courier) return setNotice({ type: 'error', text: 'تعذّر تحديد حساب المندوب.' })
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

  return (
    <div className="h-full overflow-y-auto pb-28 md:pb-10 relative">
      {mustCompleteSoundSetup && (
        <div className="fixed inset-0 z-50 bg-black/88 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#d4af37]/50 bg-[#14120d] p-5 text-right space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#d4af37]/18 border border-[#d4af37]/40 grid place-items-center text-[#e6cd7a] shrink-0">
                <BellRing size={19} className="bell-ring" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-[#f4f1e8]">تنبيه إلزامي لتفعيل الجرس والنغمة</h2>
                <p className="text-[11.5px] text-[#ece9e2]/65 mt-1 leading-relaxed">
                  لا يمكن إغلاق هذا التنبيه أو متابعة الطلبات إلا بعد تفعيل الجرس والأصوات ثم اختبار النغمة والتأكد من سماعها.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleMandatoryBellActivate}
                className={`w-full rounded-xl py-3 px-3.5 text-xs font-bold border transition flex items-center justify-between ${
                  bellConfirmed
                    ? 'bg-[#22c55e]/18 border-[#22c55e]/50 text-[#86efac]'
                    : 'bg-[#d4af37]/15 border-[#d4af37]/45 text-[#e6cd7a] hover:bg-[#d4af37]/25'
                }`}
              >
                <span>1. تفعيل الجرس والأصوات</span>
                <span>{bellConfirmed ? 'مفعّل ✓' : 'مطلوب'}</span>
              </button>

              <button
                type="button"
                onClick={handleMandatoryToneTest}
                className={`w-full rounded-xl py-3 px-3.5 text-xs font-bold border transition flex items-center justify-between ${
                  toneTested
                    ? 'bg-[#22c55e]/18 border-[#22c55e]/50 text-[#86efac]'
                    : 'bg-white/6 border-white/15 text-[#f4f1e8] hover:bg-white/12'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 size={14} />
                  2. اختبار النغمة
                </span>
                <span>{toneTested ? 'تم الاختبار ✓' : 'مطلوب'}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={!(bellConfirmed && toneTested)}
              onClick={handleFinishMandatorySetup}
              className={`w-full rounded-xl py-2.5 text-xs font-bold transition ${
                bellConfirmed && toneTested
                  ? 'bg-[#d4af37] text-[#17140a] hover:opacity-95 cursor-pointer'
                  : 'bg-white/10 text-[#ece9e2]/35 cursor-not-allowed'
              }`}
            >
              متابعة إلى الطلبات
            </button>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-20 border-b border-white/8 bg-[#0b0b0e]/93 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-4xl mx-auto w-full px-4 md:px-6 py-3 md:py-4">
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <div className="min-w-0">
              <h1 className="font-display text-[16px] leading-tight md:text-xl font-bold text-[#f4f1e8]">
                مطاعم ومطابخ بيت الفخامة — شاشة المندوب
              </h1>
              <p className="text-[10.5px] md:text-xs text-[#ece9e2]/45 mt-0.5">
                تبوك • متابعة طلباتك الخاصة والجرس والعهدة اليومية
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap mb-2.5">
            <div className="flex items-center gap-2 flex-wrap">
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

            <button
              type="button"
              onClick={reopenMandatorySetup}
              className="inline-flex items-center gap-1 rounded-full bg-white/5 border border-white/12 px-2.5 py-1 text-[10.5px] font-semibold text-[#e6cd7a] hover:bg-white/10 transition"
            >
              <RotateCcw size={11} />
              فحص الجرس والنغمة
            </button>
          </div>

          {isLockedToAccount ? (
            <div className="flex items-center justify-between gap-2 mb-2 rounded-xl bg-white/4 border border-white/10 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck size={16} className="text-[#4ade80] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] text-[#ece9e2]/45 leading-none mb-0.5">حساب المندوب النشط</div>
                  <div className="text-[13px] font-bold text-[#f4f1e8] truncate">
                    {courier ? courier.name : 'مندوب'}
                  </div>
                </div>
              </div>
              <span className="text-[10.5px] font-semibold text-[#e6cd7a] bg-[#d4af37]/12 border border-[#d4af37]/25 rounded-lg px-2.5 py-1 shrink-0">
                طلباتك فقط
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 mb-2">
              <select
                className="field !min-h-[42px] !py-1.5 !text-[13px] flex-1 min-w-0 font-semibold"
                value={courier ? courier.id : ''}
                onChange={(e) => setCourierId(e.target.value)}
                aria-label="اختيار المندوب"
              >
                {couriers.length === 0 ? <option value="">لا يوجد مناديب</option> : null}
                {couriers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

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
                <div className="text-[10px] text-[#ece9e2]/65 leading-snug mt-0.5">{gpsNote}</div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={sendLocationNow}
              disabled={sendingNow}
              className="btn btn-outline-gold !px-2.5 !min-h-[34px] !py-1 !text-[10.5px] shrink-0"
            >
              <LocateFixed size={12} className="shrink-0" />
              {sendingNow ? 'جارٍ البث…' : 'تحديث موقعي الآن'}
            </button>
            {gpsState === 'denied' || gpsState === 'error' ? (
              <button
                type="button"
                onClick={() => setGpsRetry((n) => n + 1)}
                className="btn btn-ghost !px-2 !min-h-[34px] !py-1 !text-[10.5px] shrink-0"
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
            hint={`${courier ? courier.name : '—'}`}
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
            subtitle={courier ? `المندوب: ${courier.name}` : 'حساب المندوب'}
            icon={Truck}
          />
          {loading ? (
            <div className="card p-8 text-center text-xs text-[#ece9e2]/40">جارٍ تحميل الطلبات…</div>
          ) : active.length === 0 ? (
            <div className="card p-9 text-center">
              <Bike size={28} className="text-[#d4af37]/45 mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#ece9e2]/70">لا توجد طلبات نشطة الآن</p>
              <p className="text-[11px] text-[#ece9e2]/40 mt-1">
                ستظهر الطلبات الخاصة بك هنا لحظة إسنادها من لوحة الإدارة.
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
