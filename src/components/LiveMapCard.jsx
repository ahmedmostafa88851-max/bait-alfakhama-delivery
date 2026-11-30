import { useEffect, useMemo, useState } from 'react'
import { MapPin, Navigation, RefreshCw, WifiOff, Radio, Phone, Car, User, Package, Wallet, X } from 'lucide-react'
import CourierMap from './CourierMap'
import {
  useCourierLocations,
  useOrders,
  useCouriers,
  isDeliveredToday,
  isCash,
  statusOf,
  fmtTime,
  money,
  supabaseErrorText,
} from '../hooks/useDelivery'
import { SectionHeading } from './ui'

const TABUK = [28.3835, 36.5662]

const RESTAURANT_LOCATION = {
  lat: 28.365349,
  lng: 36.499054,
  name: 'مطاعم ومطابخ بيت الفخامة',
}

function fallbackCoordsForIndex(index) {
  const angle = (index * 62 * Math.PI) / 180
  const radius = 0.008 + (index % 3) * 0.0045
  return {
    lat: Number((RESTAURANT_LOCATION.lat + Math.cos(angle) * radius).toFixed(6)),
    lng: Number((RESTAURANT_LOCATION.lng + Math.sin(angle) * radius).toFixed(6)),
  }
}

function minutesAgo(iso) {
  if (!iso) return Infinity
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return Infinity
  return (Date.now() - t) / 60000
}

function ageText(mins) {
  if (!Number.isFinite(mins)) return 'بدون تحديث GPS'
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
  const [selectedId, setSelectedId] = useState('')
  const [, setTick] = useState(0)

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

  const orderIndex = useMemo(() => {
    const byId = new Map()
    const byCode = new Map()
    for (const o of orders || []) {
      if (o.id) byId.set(String(o.id), o)
      if (o.code) byCode.set(String(o.code), o)
    }
    return { byId, byCode }
  }, [orders])

  const courierByName = useMemo(() => {
    const m = new Map()
    for (const c of couriers || []) {
      if (c && c.name) m.set(String(c.name).trim(), c)
    }
    return m
  }, [couriers])

  const rows = useMemo(() => {
    const { byId, byCode } = orderIndex
    const allOrders = orders || []
    const isDone = (o) => !!o && (o.status === 'delivered' || o.status === 'completed')

    // أحدث سجل موقع لكل مندوب
    const locMap = new Map()
    for (const l of locations || []) {
      if (!Number.isFinite(l.lat) || !Number.isFinite(l.lng)) continue
      if (l.lat === 0 && l.lng === 0) continue
      const lname = String(l.courierName || '').trim()
      const byName = lname ? courierByName.get(lname) : null
      const cid = String(l.courierId || (byName && byName.id) || (lname ? `name:${lname}` : l.id))
      const mins = minutesAgo(l.locationUpdatedAt)
      const prev = locMap.get(cid)
      if (!prev || mins < prev.mins) {
        locMap.set(cid, {
          cid,
          lat: l.lat,
          lng: l.lng,
          at: l.locationUpdatedAt || '',
          mins,
          orderId: l.orderId || '',
          orderCode: l.orderCode || '',
          status: l.status || '',
          courierName: lname,
        })
      }
    }

    // بديل إحداثيات من صف الطلب الحي إذا وُجد
    for (const o of allOrders) {
      if (isDone(o) || !o.courierId) continue
      const la = Number(o.lat)
      const ln = Number(o.lng)
      if (!Number.isFinite(la) || !Number.isFinite(ln) || (la === 0 && ln === 0)) continue
      if (Math.abs(la) > 90 || Math.abs(ln) > 180) continue
      const cid = String(o.courierId)
      const mins = minutesAgo(o.locationUpdatedAt)
      const prev = locMap.get(cid)
      if (!prev || mins < prev.mins) {
        locMap.set(cid, {
          cid,
          lat: la,
          lng: ln,
          at: o.locationUpdatedAt || '',
          mins,
          orderId: o.id || '',
          orderCode: o.code || '',
          status: o.status || '',
          courierName: o.courierName || '',
        })
      }
    }

    const baseList = couriers && couriers.length > 0 ? couriers : []
    const built = baseList.map((c, idx) => {
      const cid = String(c.id)
      const loc = locMap.get(cid)
      const activeOrder =
        allOrders
          .filter((o) => !isDone(o) && String(o.courierId) === cid)
          .sort((a, b) => new Date(b.assignedAt || 0) - new Date(a.assignedAt || 0))[0] || null

      const matchedFromLoc =
        (loc && loc.orderId ? byId.get(String(loc.orderId)) : null) ||
        (loc && loc.orderCode ? byCode.get(String(loc.orderCode)) : null) ||
        null

      const currentOrder = activeOrder || (!isDone(matchedFromLoc) ? matchedFromLoc : null)
      const st = currentOrder ? currentOrder.status : ''
      const mins = loc ? loc.mins : Infinity
      const hasGps = !!loc
      const coords = hasGps ? { lat: loc.lat, lng: loc.lng } : fallbackCoordsForIndex(idx)

      const todayDelivered = allOrders.filter((o) => String(o.courierId) === cid && isDeliveredToday(o))
      const cashToday = todayDelivered.filter(isCash).reduce((s, o) => s + (Number(o.amount) || 0), 0)
      const digitalToday = todayDelivered.filter((o) => !isCash(o)).reduce((s, o) => s + (Number(o.amount) || 0), 0)

      return {
        id: cid,
        name: c.name || 'مندوب',
        phone: c.phone || '—',
        username: c.username || '—',
        active: c.active !== false,
        orderCode: currentOrder ? currentOrder.code || '' : '',
        customer: currentOrder ? currentOrder.customer || '' : '',
        area: currentOrder ? currentOrder.area || '' : '',
        amount: currentOrder ? Number(currentOrder.amount) || 0 : 0,
        status: st,
        statusLabel: st ? statusOf(st).label : c.active === false ? 'متوقف' : 'متاح',
        at: loc ? loc.at : '',
        mins,
        fresh: hasGps && mins <= 3,
        hasGps,
        lat: coords.lat,
        lng: coords.lng,
        deliveredCount: todayDelivered.length,
        cashToday,
        digitalToday,
        totalToday: cashToday + digitalToday,
      }
    })

    // إضافة أي سجل موقع لمندوب غير موجود في قائمة المناديب بعد
    for (const [cid, loc] of locMap.entries()) {
      if (built.some((r) => r.id === cid)) continue
      const st = loc.status && loc.status !== 'delivered' ? loc.status : ''
      built.push({
        id: cid,
        name: loc.courierName || 'مندوب',
        phone: '—',
        username: '—',
        active: true,
        orderCode: loc.orderCode || '',
        customer: '',
        area: '',
        amount: 0,
        status: st,
        statusLabel: st ? statusOf(st).label : 'متاح',
        at: loc.at,
        mins: loc.mins,
        fresh: loc.mins <= 3,
        hasGps: true,
        lat: loc.lat,
        lng: loc.lng,
        deliveredCount: 0,
        cashToday: 0,
        digitalToday: 0,
        totalToday: 0,
      })
    }

    return built
  }, [couriers, locations, orders, orderIndex, courierByName])

  const selectedCourier = useMemo(
    () => rows.find((r) => String(r.id) === String(selectedId)) || null,
    [rows, selectedId],
  )

  const markers = useMemo(
    () =>
      rows
        .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng))
        .map((r) => ({
          id: r.id,
          lat: r.lat,
          lng: r.lng,
          name: r.name,
          phone: r.phone,
          orderCode: r.orderCode || '',
          statusLabel: r.statusLabel || '',
          fresh: r.fresh,
          hasGps: r.hasGps,
          ageText: ageText(r.mins),
          at: r.at || '',
          onSelect: () => setSelectedId(r.id),
        })),
    [rows],
  )

  const liveCount = rows.filter((r) => r.fresh).length

  return (
    <section className="card p-4 md:p-5">
      <SectionHeading
        title="الخريطة الحية للمناديب"
        subtitle={
          loading
            ? 'جارٍ التحميل…'
            : `${rows.length} مندوب على الخريطة • ${liveCount} مباشر الآن (تبوك)`
        }
        icon={MapPin}
        action={
          <button
            type="button"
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

      {locError ? (
        <div className="mb-3 rounded-xl border border-[#ff5f5f]/35 bg-[#ef4444]/8 px-3 py-2.5">
          <p className="text-[11.5px] font-semibold text-[#ff9b9b]">
            تعذّر قراءة جدول المواقع — هذه رسالة القاعدة الحقيقية:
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
        <div className="lg:col-span-3 relative rounded-xl overflow-hidden border border-white/8 bg-[#0d0d11] min-h-[280px]">
          {online ? (
            <CourierMap
              center={TABUK}
              zoom={12}
              markers={markers}
              restaurant={RESTAURANT_LOCATION}
              fitSignal={fitSignal}
              onSelectMarker={(m) => m && m.id && setSelectedId(String(m.id))}
              className="w-full"
              style={{ height: '310px', borderRadius: '0' }}
            />
          ) : (
            <div className="h-[310px] grid place-items-center px-4 text-center">
              <div>
                <WifiOff size={26} className="text-[#ffb547]/70 mx-auto mb-2" />
                <p className="text-[12px] font-semibold text-[#ffb547]">الاتصال مقطوع</p>
                <p className="text-[11px] text-[#ece9e2]/50 mt-1">
                  الخريطة تحتاج اتصالاً بالإنترنت — القائمة بجانبها تُظهر بيانات المناديب.
                </p>
              </div>
            </div>
          )}

          {rows.length === 0 && !loading && online ? (
            <div className="absolute inset-x-3 bottom-3 rounded-xl bg-[#0b0b0e]/92 border border-[#d4af37]/25 px-3 py-2 text-center">
              <p className="text-[11px] font-semibold text-[#e6cd7a]">لا يوجد مناديب مضافون بعد</p>
              <p className="text-[10.5px] text-[#ece9e2]/50 mt-0.5">
                أضف مناديب من صفحة الفريق ليظهروا على الخريطة فوراً.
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
                <p className="text-[11.5px] text-[#ece9e2]/55">بانتظار إضافة المناديب</p>
              </div>
            </div>
          ) : (
            <div className="space-y-2 max-h-[310px] overflow-y-auto pl-0.5">
              {rows.map((r) => {
                const s = r.status ? statusOf(r.status) : null
                const isSelected = selectedCourier && String(selectedCourier.id) === String(r.id)
                return (
                  <button
                    type="button"
                    key={r.id}
                    onClick={() => setSelectedId(r.id)}
                    className="w-full text-right rounded-xl border px-2.5 py-2 transition active:scale-[0.99]"
                    style={{
                      backgroundColor: isSelected
                        ? 'rgba(212,175,55,0.14)'
                        : r.fresh
                          ? 'rgba(212,175,55,0.06)'
                          : 'rgba(255,255,255,0.03)',
                      borderColor: isSelected
                        ? 'rgba(212,175,55,0.55)'
                        : r.fresh
                          ? 'rgba(212,175,55,0.28)'
                          : 'rgba(255,255,255,0.08)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Car
                          size={14}
                          className="shrink-0"
                          style={{ color: r.fresh ? '#4ade80' : r.active ? '#e6cd7a' : '#8b8b8b' }}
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
                      ) : (
                        <span
                          className="shrink-0 text-[9.5px] font-bold rounded-full px-1.5 py-0.5 border"
                          style={
                            r.active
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
                          {r.statusLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1 text-[10.5px] text-[#ece9e2]/50">
                      <span dir="ltr" className="tnum truncate">
                        {r.orderCode || r.phone}
                      </span>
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
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── بطاقة بيانات المندوب عند الضغط على سيارته أو اسمه ── */}
      {selectedCourier ? (
        <div className="mt-3.5 rounded-2xl border border-[#d4af37]/35 bg-[#121217] p-3.5 md:p-4 fade-up">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-10 h-10 rounded-xl grid place-items-center bg-[#d4af37]/15 border border-[#d4af37]/35 text-[#e6cd7a] shrink-0">
                <Car size={18} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display text-sm md:text-base font-bold text-[#f4f1e8] truncate">
                    {selectedCourier.name}
                  </h3>
                  <span className="text-[10px] font-bold rounded-full px-2 py-0.5 bg-[#d4af37]/12 border border-[#d4af37]/30 text-[#e6cd7a]">
                    {selectedCourier.statusLabel}
                  </span>
                </div>
                <p className="text-[11px] text-[#ece9e2]/50 mt-0.5">
                  {selectedCourier.hasGps
                    ? `آخر تحديث موقع: ${ageText(selectedCourier.mins)}`
                    : 'موقع افتراضي حول المطعم لحين بث GPS من جهاز المندوب'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedId('')}
              className="w-8 h-8 rounded-lg grid place-items-center bg-white/5 border border-white/10 text-[#ece9e2]/60 hover:text-white shrink-0"
              aria-label="إغلاق بيانات المندوب"
            >
              <X size={14} />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
              <div className="text-[10px] text-[#ece9e2]/45 flex items-center gap-1 mb-0.5">
                <Phone size={11} />
                الجوال
              </div>
              <div dir="ltr" className="font-semibold text-[#e6cd7a] tnum truncate">
                {selectedCourier.phone}
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
              <div className="text-[10px] text-[#ece9e2]/45 flex items-center gap-1 mb-0.5">
                <User size={11} />
                اسم الدخول
              </div>
              <div dir="ltr" className="font-semibold text-[#f2efe6] tnum truncate">
                {selectedCourier.username}
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
              <div className="text-[10px] text-[#ece9e2]/45 flex items-center gap-1 mb-0.5">
                <Package size={11} />
                الطلب الحالي
              </div>
              <div className="font-semibold text-[#6aa9ff] truncate">
                {selectedCourier.orderCode || 'لا يوجد طلب نشط'}
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
              <div className="text-[10px] text-[#ece9e2]/45 flex items-center gap-1 mb-0.5">
                <Wallet size={11} />
                عهدة اليوم
              </div>
              <div dir="ltr" className="font-bold text-[#4ade80] tnum">
                {money(selectedCourier.totalToday)} ر.س
              </div>
            </div>
          </div>

          {selectedCourier.customer || selectedCourier.area ? (
            <div className="mt-2.5 rounded-xl bg-white/[0.02] border border-white/7 px-3 py-2 text-[11px] text-[#ece9e2]/75 flex flex-wrap items-center justify-between gap-2">
              <span>
                العميل: <strong className="text-[#f4f1e8]">{selectedCourier.customer || '—'}</strong>
              </span>
              <span>
                العنوان: <strong className="text-[#e6cd7a]">{selectedCourier.area || '—'}</strong>
              </span>
              {selectedCourier.amount > 0 ? (
                <span dir="ltr" className="tnum font-semibold text-[#ffb547]">
                  {money(selectedCourier.amount)} ر.س
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 mt-2.5 text-[10px] text-[#ece9e2]/55">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-[3px] border border-[#d4af37] bg-[#1b1811] shrink-0" />
          {RESTAURANT_LOCATION.name} — المطبخ الرئيسي
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#4ade80] shrink-0" />
          موقع GPS مباشر
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#d4af37] shrink-0" />
          مندوب ضمن النطاق
        </span>
      </div>

      <p className="text-[10px] text-[#ece9e2]/35 mt-2 leading-relaxed">
        يظهر جميع مناديب الفريق على الخريطة، وعند الضغط على اسم المندوب أو سيارته تظهر بطاقة بياناته
        وحالته وعهدته والطلب الحالي.
      </p>

      > **«اعمل Commit & Push على فرع `main` عشان التعديلات تترفع وتظهر على Vercel.»**
    </section>
  )
}
