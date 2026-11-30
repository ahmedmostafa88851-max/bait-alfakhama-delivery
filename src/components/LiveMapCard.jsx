import { useEffect, useMemo, useState } from 'react'
import { MapPin, Navigation, RefreshCw, WifiOff, Radio } from 'lucide-react'
import CourierMap from './CourierMap'
import {
  useCourierLocations,
  useOrders,
  useCouriers,
  statusOf,
  fmtTime,
  supabaseErrorText,
} from '../hooks/useDelivery'
import { SectionHeading } from './ui'

// مركز تبوك — تُعرض الخريطة عليه دائماً
const TABUK = [28.3835, 36.5662]

// موقع المطعم/المطبخ الرئيسي — عدّله من هنا بحرّية
const RESTAURANT_LOCATION = {
  lat: 28.365349,
  lng: 36.499054,
  name: 'مطاعم ومطابخ بيت الفخامة',
}

function minutesAgo(iso) {
  if (!iso) return Infinity
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return Infinity
  return (Date.now() - t) / 60000
}

function ageText(mins) {
  if (!Number.isFinite(mins)) return 'بدون تحديث'
  if (mins < 1) return 'قبل لحظات'
  if (mins < 60) return `قبل ${Math.round(mins)} دقيقة`
  const h = Math.floor(mins / 60)
  if (h < 24) return `قبل ${h} ساعة`
  return `قبل ${Math.floor(h / 24)} يوم`
}

export default function LiveMapCard() {
  const { data: locations, loading, error: locError, refetch: refetchLocations } = useCourierLocations()
  const { data: orders, refetch: refetchOrders } = useOrders()
  const { data: couriers } = useCouriers()
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  )
  const [fitSignal, setFitSignal] = useState(0)
  const [, setTick] = useState(0)

  // مؤشر تجديد «آخر تحديث» — عرض فقط، لا يقرأ البيانات
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const nameOf = (courierId) => {
    const c = couriers.find((x) => x.id === courierId)
    return c ? c.name : ''
  }

  // فهرس الطلبات الحيّة (كل الحالات) — الحالة تُقرأ من orders لا من courier_locations
  const orderIndex = useMemo(() => {
    const byId = new Map()
    const byCode = new Map()
    for (const o of orders || []) {
      if (o.id) byId.set(String(o.id), o)
      if (o.code) byCode.set(String(o.code), o)
    }
    return { byId, byCode }
  }, [orders])

  // اسم المندوب مفتاحاً ثانوياً — جدول المواقع قد يحمل courier_name بلا courier_id
  const courierByName = useMemo(() => {
    const m = new Map()
    for (const c of couriers || []) {
      if (c && c.name) m.set(String(c.name).trim(), c)
    }
    return m
  }, [couriers])

  const courierNameById = useMemo(() => {
    const m = new Map()
    for (const c of couriers || []) {
      if (c && c.id) m.set(String(c.id), c.name || '')
    }
    return m
  }, [couriers])

  const rows = useMemo(() => {
    const { byId, byCode } = orderIndex
    const all = orders || []
    const isDone = (o) => !!o && (o.status === 'delivered' || o.status === 'completed')
    const list = []
    const nameOfOrder = (o) =>
      o ? String(o.courierName || courierNameById.get(String(o.courierId)) || '').trim() : ''

    for (const l of locations || []) {
      if (!Number.isFinite(l.lat) || !Number.isFinite(l.lng)) continue
      const lname = String(l.courierName || '').trim()
      const byName = lname ? courierByName.get(lname) : null
      // مفتاح ثابت للمندوب: المعرّف إن وُجد، وإلا الاسم، وإلا معرّف صف الموقع
      const cid = l.courierId || (byName && byName.id) || (lname ? `name:${lname}` : '') || l.id

      // المطابقة مع الطلبات الحيّة: بالمعرّف ثم بكود الطلب ثم باسم المندوب
      const match =
        (l.orderId ? byId.get(String(l.orderId)) : null) ||
        (l.orderCode ? byCode.get(String(l.orderCode)) : null) ||
        all
          .filter(
            (o) =>
              !isDone(o) &&
              ((o.courierId && cid && String(o.courierId) === String(cid)) ||
                (lname && nameOfOrder(o) === lname)),
          )
          .sort((a, b) => new Date(b.assignedAt || 0) - new Date(a.assignedAt || 0))[0] ||
        null

      // طلب مُسلّم ⇒ يخرج من الخريطة الحية ويبقى في «الطلبات المسلمة اليوم»
      if (isDone(match)) continue
      // صف موقع يتيم يقول «مُسلّم» بينما لا يوجد طلب مطابق ⇒ لا يُعرض أيضاً
      if (!match && (l.status === 'delivered' || l.status === 'completed')) continue

      const st = match ? match.status : l.status || ''
      const mins = minutesAgo(l.locationUpdatedAt)
      list.push({
        id: cid || l.id,
        name: (byName && byName.name) || nameOf(cid) || l.courierName || 'مندوب',
        orderCode: match ? match.code || '' : l.orderCode || '',
        status: st,
        statusLabel: st ? statusOf(st).label : '—',
        live: !!match,
        at: l.locationUpdatedAt || '',
        mins,
        fresh: mins <= 3,
        lat: l.lat,
        lng: l.lng,
      })
    }

    // بديل: إذا حُفظت الإحداثيات على صف الطلب نفسه (لا يوجد جدول مواقع)
    const seen = new Set(list.map((r) => r.id))
    for (const o of all) {
      if (isDone(o)) continue
      const cid = o.courierId
      if (!cid || seen.has(cid)) continue
      const la = Number(o.lat)
      const ln = Number(o.lng)
      if (!Number.isFinite(la) || !Number.isFinite(ln)) continue
      if (la === 0 && ln === 0) continue
      if (Math.abs(la) > 90 || Math.abs(ln) > 180) continue
      const mins = minutesAgo(o.locationUpdatedAt)
      list.push({
        id: cid,
        name: nameOf(cid) || o.courierName || 'مندوب',
        orderCode: o.code || '',
        status: o.status,
        statusLabel: statusOf(o.status).label,
        live: true,
        at: o.locationUpdatedAt || '',
        mins,
        fresh: mins <= 3,
        lat: la,
        lng: ln,
      })
    }
    // صف واحد لكل مندوب — الأحدث موقعاً يفوز (يمنع تكرار العلامات)
    const byCourier = new Map()
    for (const r of list) {
      const prev = byCourier.get(r.id)
      if (!prev || r.mins < prev.mins) byCourier.set(r.id, r)
    }
    return [...byCourier.values()].sort((a, b) => a.mins - b.mins)
  }, [locations, orders, couriers, orderIndex, courierByName, courierNameById])

  const markers = useMemo(
    () =>
      rows
        .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng))
        .map((r) => ({
          id: r.id,
          lat: r.lat,
          lng: r.lng,
          name: r.name,
          orderCode: r.orderCode || '',
          statusLabel: r.statusLabel || '',
          fresh: r.fresh,
          ageText: ageText(r.mins),
          // وقت آخر تحديث موقع — يتيح للخريطة تمييز الوصول الجديد والتحرك معه
          at: r.at || '',
        })),
    [rows],
  )

  const liveCount = rows.filter((r) => r.fresh).length

  const shell = (children) => (
    <section className="card p-4 md:p-5">
      <SectionHeading
        title="الخريطة الحية للمناديب"
        subtitle={
          loading
            ? 'جارٍ التحميل…'
            : `${rows.length} موقع مسجّل • ${liveCount} مباشر الآن (تبوك)`
        }
        icon={MapPin}
        action={
          <button
            onClick={() => {
              refetchLocations()
              refetchOrders()
              setFitSignal((n) => n + 1)
            }}
            className="btn btn-ghost !px-2.5 !py-1.5 !min-h-0 !text-[11px]"
          >
            <RefreshCw size={12} />
            تحديث
          </button>
        }
      />
      {children}
    </section>
  )

  return shell(
    <>
      {locError ? (
        <div className="mb-3 rounded-xl border border-[#ff5f5f]/35 bg-[#ef4444]/8 px-3 py-2.5">
          <p className="text-[11.5px] font-semibold text-[#ff9b9b]">
            تعذّر قراءة جدول courier_locations — هذه رسالة القاعدة الحقيقية:
          </p>
          <p
            dir="ltr"
            className="text-[10px] text-[#ff9b9b]/80 mt-1 leading-relaxed break-words select-text"
          >
            {supabaseErrorText(locError)}
          </p>
        </div>
      ) : null}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3 md:gap-4">
        {/* ── الخريطة ── */}
        <div className="lg:col-span-3 relative rounded-xl overflow-hidden border border-white/8 bg-[#0d0d11] min-h-[260px]">
          {online ? (
            <CourierMap
              center={TABUK}
              zoom={12}
              markers={markers}
              restaurant={RESTAURANT_LOCATION}
              fitSignal={fitSignal}
              className="w-full"
              style={{ height: '300px', borderRadius: '0' }}
            />
          ) : (
            <div className="h-[300px] grid place-items-center px-4 text-center">
              <div>
                <WifiOff size={26} className="text-[#ffb547]/70 mx-auto mb-2" />
                <p className="text-[12px] font-semibold text-[#ffb547]">الاتصال مقطوع</p>
                <p className="text-[11px] text-[#ece9e2]/50 mt-1">
                  الخريطة تحتاج اتصالاً بالإنترنت — القائمة بجانبها تُظهر آخر المواقع المحفوظة.
                </p>
                <p className="text-[10.5px] text-[#e6cd7a]/80 mt-2">
                  {RESTAURANT_LOCATION.name} — المطبخ الرئيسي
                </p>
                <p dir="ltr" className="text-[10px] text-[#ece9e2]/40 tnum">
                  {RESTAURANT_LOCATION.lat.toFixed(6)}, {RESTAURANT_LOCATION.lng.toFixed(6)}
                </p>
              </div>
            </div>
          )}
          {rows.length === 0 && !loading && online ? (
            <div className="absolute inset-x-3 bottom-3 rounded-xl bg-[#0b0b0e]/92 border border-[#d4af37]/25 px-3 py-2 text-center">
              <p className="text-[11px] font-semibold text-[#e6cd7a]">لا توجد مواقع مناديب بعد</p>
              <p className="text-[10.5px] text-[#ece9e2]/50 mt-0.5">
                يبدأ الإرسال تلقائياً على جوال المندوب عند إسناد طلب نشط له.
              </p>
            </div>
          ) : null}
        </div>

        {/* ── قائمة المناديب ── */}
        <div className="lg:col-span-2 min-w-0">
          {rows.length === 0 ? (
            <div className="h-full min-h-[140px] rounded-xl border border-dashed border-white/10 grid place-items-center px-4 py-6 text-center">
              <div>
                <Navigation size={20} className="text-[#d4af37]/45 mx-auto mb-2" />
                <p className="text-[11.5px] text-[#ece9e2]/55">بانتظار أول تحديث موقع من المناديب</p>
              </div>
            </div>
          ) : (
            <div className="space-y-2 max-h-[300px] overflow-y-auto pl-0.5">
              {rows.map((r) => {
                const s = r.status ? statusOf(r.status) : null
                return (
                  <div
                    key={r.id}
                    className="rounded-xl border px-2.5 py-2"
                    style={{
                      backgroundColor: r.fresh ? 'rgba(212,175,55,0.06)' : 'rgba(255,255,255,0.03)',
                      borderColor: r.fresh ? 'rgba(212,175,55,0.28)' : 'rgba(255,255,255,0.08)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: r.fresh ? '#4ade80' : '#8b8b8b' }}
                        />
                        <span className="text-[12.5px] font-semibold text-[#f2efe6] truncate">
                          {r.name}
                        </span>
                      </div>
                      {s ? (
                        <span
                          className="shrink-0 text-[9.5px] font-bold rounded-full px-1.5 py-0.5 border"
                          style={{ color: s.color, backgroundColor: s.bg, borderColor: s.border }}
                        >
                          {s.label}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1 text-[10.5px] text-[#ece9e2]/50">
                      <span dir="ltr" className="tnum truncate">
                        {r.orderCode || 'بدون طلب'}
                      </span>
                      {!r.live ? (
                        <span className="shrink-0 text-[9px] text-[#ece9e2]/35">موقع فقط</span>
                      ) : null}
                      <span className="shrink-0 flex items-center gap-1">
                        <Radio size={9} className={r.fresh ? 'text-[#4ade80]' : 'text-[#8b8b8b]'} />
                        {ageText(r.mins)}
                        {r.at ? (
                          <span dir="ltr" className="tnum text-[#ece9e2]/35">
                            {fmtTime(r.at)}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mt-2.5 text-[10px] text-[#ece9e2]/55">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-[3px] border border-[#d4af37] bg-[#1b1811] shrink-0" />
          {RESTAURANT_LOCATION.name} — المطبخ الرئيسي
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#d4af37] shrink-0" />
          مندوب موقع حديث
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#5c5c66] shrink-0" />
          موقع قديم
        </span>
      </div>

      <p className="text-[10px] text-[#ece9e2]/35 mt-2 leading-relaxed">
        العلامات تتحرك لحظياً مع كل تحديث موقع، والحالة ووقت آخر تحديث يُقرآن من الطلبات الحيّة (orders)
        لا من آخر موقع محفوظ. تتبع الخريطة المندوب تلقائياً بلطف عندما يخرج عن الإطار، وتحريكك للخريطة
        يوقف التتبّع ١٢ ثانية، وزر «تحديث» يعيد التأطير. الطلبات المسلّمة تخرج من هذه الخريطة وتجدها
        في «الطلبات المسلمة اليوم». النقطة الخضراء = تحديث موقع خلال آخر ٣ دقائق.
      </p>    </>,
  )
}
