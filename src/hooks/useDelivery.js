import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { db } from '../lib/db'
import { useLiveShared } from '../lib/useLive'
import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  SCHEMA_SQL,
  probe as probeExternal,
  selectRows as selectExternal,
  insertRow as insertExternal,
  upsertRow as upsertExternal,
  writeLocationRow,
  updateRow as updateExternal,
  deleteRow as deleteExternal,
  subscribe as subscribeExternal,
  realtimeStatus as externalRealtimeStatus,
  isConfigured as isCloudConfigured,
  errorText as externalErrorText,
  describeColumns as describeExternalColumns,
  describeNumericColumns as describeExternalNumericColumns,
  lastSkew as externalLastSkew,
} from '../externalStore'

export { SUPABASE_URL, SUPABASE_ANON_KEY, SCHEMA_SQL }

// رسالة الخطأ الفعلية كما أعادها Supabase (code · message · details · hint)
export const supabaseErrorText = externalErrorText
// أعمدة الجدول الحقيقية في مشروعك (لعرضها في بطاقة التشخيص)
export const describeColumns = describeExternalColumns
// الأعمدة الرقمية في جدول الطلبات (اسم:نوع) — لا تُرسل لها قيمة فارغة
export const describeNumericColumns = describeExternalNumericColumns
export const lastWriteSkew = externalLastSkew

// ═════════════════════════════════════════════
// 1. إعدادات الاتصال بعـ Supabase (Cloud connection)
// ═════════════════════════════════════════════
// القيمتان SUPABASE_URL و SUPABASE_ANON_KEY معرّفتان في أعلى
// src/externalStore.js (طبقة الاتصال الخارجية) وتُعاد تصديرهما من هنا.
//
// • مضبوطتان  → اتصال مباشر بذلك المشروع: قراءة وكتابة على جداول
//               orders / couriers / settings + اشتراك لحظي (Realtime).
// • فارغتان   → الرجوع التلقائي إلى القاعدة المُدارة دون أي تغيير في الواجهة.
//
// ملاحظة أمنية: مفتاح publishable/anon مقصود أن يكون في المتصفح، والحماية
// الحقيقية تأتي من سياسات RLS على الجداول. لا يوضع مفتاح service_role هنا.

// أسماء الجداول في Supabase (تُستخدم في القراءة والكتابة والاشتراك اللحظي)
export const TABLES = {
  orders: 'orders',
  couriers: 'couriers',
  settings: 'settings',
}

export const CLOUD = {
  provider: 'supabase',
  realtime: true, // الاشتراك في تغييرات الجداول لحظياً (postgres_changes)
  isExternal: isCloudConfigured(), // هل أُدخلت مفاتيح خاصة؟
  url: SUPABASE_URL,
  anonKey: SUPABASE_ANON_KEY,
  // الجداول المشترَك فيها — أي تغيير فيها يصل للشاشتين دون إعادة تحميل
  channels: [TABLES.orders, TABLES.couriers, TABLES.settings],
  cacheFallback: true, // قراءة آخر نسخة محفوظة عند انقطاع الاتصال
}

// ─────────────────────────────────────────────
// 2. المجموعات وخريطة الأعمدة (Collections & columns)
// ─────────────────────────────────────────────
// couriers : { name, phone }
// orders   : { code, courierId, courierName, customer, phone, area,
//              payment, amount, items, status,
//              assigned_at, accepted_at, picked_at, delivered_at }
// settings : { kind, toneId, audioUrl, name, updatedAt }  — صف واحد للجرس
//
// خريطة الأعمدة: التطبيق يكتب الحقول بصيغة camelCase (الصيغة المخزَّنة الآن)،
// ويقرأ أسماء الأعمدة بصيغة snake_case أيضاً — فإذا رُبط الجدول بقاعدة Supabase
// بأعمدة (assigned_at, accepted_at, picked_at, delivered_at) يظهر كل شيء
// ويعمل دون تعديل أي شاشة.
export const FIELD_MAP = {
  orders: {
    courierId: 'courier_id',
    courierName: 'courier_name',
    assignedAt: 'assigned_at',
    acceptedAt: 'accepted_at',
    pickedAt: 'picked_at',
    deliveredAt: 'delivered_at',
    updatedAt: 'updated_at',
  },
  couriers: {},
  locations: {
    courierId: 'courier_id',
    courierName: 'courier_name',
    orderId: 'order_id',
    orderCode: 'order_code',
    locationUpdatedAt: 'location_updated_at',
  },
}

export const ORDERS = TABLES.orders
export const COURIERS = TABLES.couriers
export const SETTINGS = TABLES.settings
// مفاتيح طبقة الاتصال (تُترجَم إلى أسماء الجداول الحقيقية داخلها)
export const LOCATIONS = 'locations'

// The team group id is resolved once after sign-in (App.jsx) — every write is
// bound to it so the server only hands these rows to the team's own members.
let ACTIVE_GROUP = null
export function setActiveGroupId(id) {
  ACTIVE_GROUP = id || null
}
export function hasActiveGroup() {
  return !!ACTIVE_GROUP
}

// إحداثيات صالحة فقط — لا يُرسل "" ولا null ولا NaN لعمود lat/lng أبداً.
export function coordOf(value, limit) {
  if (value === '' || value === null || value === undefined) return null
  const n = Number(String(value).trim())
  if (!Number.isFinite(n)) return null
  if (Math.abs(n) > limit) return null
  return n
}

// توحيد شكل الصف القادم من القاعدة: يقبل camelCase أو snake_case.
function normalizeRow(coll, row) {
  if (!row) return row
  const map = FIELD_MAP[coll]
  if (!map || Object.keys(map).length === 0) return row
  let out = row
  for (const key of Object.keys(map)) {
    const snake = map[key]
    if (row[key] === undefined && row[snake] !== undefined) {
      if (out === row) out = { ...row }
      out[key] = row[snake]
    }
  }
  if (coll === ORDERS) {
    if (out === row) out = { ...row }
    out.amount = Number(out.amount) || 0
  }
  if (coll === LOCATIONS) {
    if (out === row) out = { ...row }
    out.lat = coordOf(out.lat, 90)
    out.lng = coordOf(out.lng, 180)
  }
  return out
}

const normalizeRows = (coll, rows) => (rows || []).map((r) => normalizeRow(coll, r))

const COURIER_FIELDS = ['name', 'phone']

// Status fields a courier may change on someone else's order — nothing else.
const ORDER_WRITABLE = ['status', 'acceptedAt', 'pickedAt', 'deliveredAt']

function orderOpts() {
  if (!ACTIVE_GROUP) throw new Error('group-not-ready')
  return {
    groupId: ACTIVE_GROUP,
    visibleTo: 'group',
    writableBy: 'members',
    writableFields: ORDER_WRITABLE,
  }
}

function courierOpts() {
  if (!ACTIVE_GROUP) throw new Error('group-not-ready')
  return {
    groupId: ACTIVE_GROUP,
    visibleTo: 'group',
    writableBy: 'members',
    writableFields: COURIER_FIELDS,
  }
}

// مواقع المناديب: كل مندوب يكتب صفّه هو (id = معرّف المندوب).
function locationOpts() {
  if (!ACTIVE_GROUP) throw new Error('group-not-ready')
  return { groupId: ACTIVE_GROUP, visibleTo: 'group', writableBy: 'members' }
}

export const STATUS_FLOW = ['assigned', 'accepted', 'picked', 'delivered']

export const STATUS = {
  assigned: { label: 'بانتظار القبول', short: 'بانتظار', color: '#ff5f5f', bg: 'rgba(239,68,68,0.13)', border: 'rgba(239,68,68,0.5)' },
  accepted: { label: 'تم القبول', short: 'مقبول', color: '#6aa9ff', bg: 'rgba(59,130,246,0.13)', border: 'rgba(59,130,246,0.5)' },
  picked: { label: 'استلم من المطبخ', short: 'من المطبخ', color: '#ffb547', bg: 'rgba(245,158,11,0.13)', border: 'rgba(245,158,11,0.5)' },
  delivered: { label: 'تم التسليم', short: 'مُسلّم', color: '#4ade80', bg: 'rgba(34,197,94,0.13)', border: 'rgba(34,197,94,0.45)' },
}

export const statusOf = (s) => STATUS[s] || STATUS.assigned

export const PAYMENTS = {
  cash: 'كاش',
  network: 'شبكة',
  transfer: 'تحويل',
}

export const paymentLabel = (p) => PAYMENTS[p] || 'كاش'

export const NEXT_STEP = {
  assigned: { status: 'accepted', label: 'قبول الطلب', field: 'acceptedAt' },
  accepted: { status: 'picked', label: 'استلام من المطبخ', field: 'pickedAt' },
  picked: { status: 'delivered', label: 'تم التسليم', field: 'deliveredAt' },
}

// ── formatting helpers (Latin digits, no mirrored symbols) ──
export function money(n) {
  const v = Number(n) || 0
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function fmtTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const p = (x) => String(x).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}`
}

export function fmtDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const p = (x) => String(x).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function todayKey(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export const isDeliveredToday = (o) =>
  o.status === 'delivered' && !!o.deliveredAt && todayKey(new Date(o.deliveredAt)) === todayKey()

export const isCash = (o) => (o.payment || 'cash') === 'cash'

// ─────────────────────────────────────────────
// 3. مصدر البيانات: مشروع Supabase الخارجي ← ثم القاعدة المُدارة
// ─────────────────────────────────────────────
// عند الإقلاع يُفحص المشروع الخارجي مرة واحدة (probe): إن كانت جداوله
// الثلاثة موجودة بالشكل المطلوب انتقل التطبيق بالكامل إليه — قراءةً وكتابةً
// واشتراكاً لحظياً (postgres_changes). وإن لم يكن مضبوطاً أو تعذّر الوصول
// بقي العمل على القاعدة المُدارة كما هو، دون أي تعطّل في الواجهة.
let CLOUD_MODE = 'checking' // 'checking' | 'external' | 'managed'
let PROBE_RESULT = null
const modeSubs = new Set()

function setCloudMode(next) {
  if (CLOUD_MODE === next) return
  CLOUD_MODE = next
  for (const fn of modeSubs) {
    try {
      fn(next)
    } catch (e) {
      /* ignore */
    }
  }
}

let probeStarted = false

export function startCloudProbe(force = false) {
  if (probeStarted && !force) return Promise.resolve(PROBE_RESULT)
  probeStarted = true
  return probeExternal(force)
    .then((res) => {
      PROBE_RESULT = res || null
      setCloudMode(res && res.ok ? 'external' : 'managed')
    })
    .catch((e) => {
      PROBE_RESULT = { ok: false, reason: 'error', message: (e && e.message) || 'network' }
      setCloudMode('managed')
    })
}

export function cloudStatus() {
  return {
    mode: CLOUD_MODE,
    probe: PROBE_RESULT,
    configured: isCloudConfigured(),
    url: SUPABASE_URL,
  }
}

export function cloudMode() {
  return CLOUD_MODE
}

// قبل أي كتابة: تأكد من حسم المصدر (حتى لا يُكتب الطلب في مصدر ثم يُقرأ من آخر).
async function ensureMode() {
  if (CLOUD_MODE === 'checking') {
    try {
      await startCloudProbe()
    } catch (e) {
      /* يبقى على القاعدة المُدارة */
    }
  }
}

const isExternal = () => CLOUD_MODE === 'external'

export function useCloudMode() {
  const [mode, setMode] = useState(CLOUD_MODE)
  useEffect(() => {
    modeSubs.add(setMode)
    setMode(CLOUD_MODE)
    return () => {
      modeSubs.delete(setMode)
    }
  }, [])
  return mode
}

// ── ذاكرة القراءة المحلية (احتياطي العرض عند انقطاع الاتصال) ──
// نسخة من آخر قراءة ناجحة، مقيّدة بالمصدر ومساحة الفريق حتى لا تظهر بيانات
// فريق آخر أو مصدر آخر على نفس الجهاز.
const CACHE_PREFIX = 'siraj.cache.v2'

function cacheKey(coll, source) {
  return `${CACHE_PREFIX}.${source || CLOUD_MODE}.${ACTIVE_GROUP || 'nogroup'}.${coll}`
}

export function readCache(coll, source) {
  try {
    const raw = localStorage.getItem(cacheKey(coll, source))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch (e) {
    return null
  }
}

export function writeCache(coll, source, rows) {
  try {
    localStorage.setItem(cacheKey(coll, source), JSON.stringify(rows || []))
  } catch (e) {
    /* private mode / quota — the cache is a convenience, never required */
  }
}

// ── مصدر المشروع الخارجي: قراءة + اشتراك لحظي + مزامنة احتياطية ──
const EXT_REFRESH_DEBOUNCE = 220
// مسح احتياطي كل ٤ ثوانٍ عندما لا يكون الاشتراك اللحظي متصلاً (سقطت القناة
// أو المتصفح لم يُكمل الاشتراك)، ونبضة أبطأ بكثير عندما يكون متصلاً وعاملاً —
// الاشتراك اللحظي هو المصدر الأساسي، والمسح شبكة أمان لا مصدر تحديث.
const EXT_SWEEP_MS = 4000
const EXT_HEARTBEAT_MS = 15000

function useExternalCollection(coll, opts, enabled) {
  const order = (opts && opts.order) || ''
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const runRef = useRef(() => Promise.resolve())
  const refetch = useCallback(() => runRef.current(), [])

  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    let timer = null
    let inFlight = false
    const lastEventRef = { at: 0 }

    const run = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const rows = await selectExternal(coll, { order })
        if (!alive) return
        setData(rows)
        setError(null)
      } catch (e) {
        if (alive) setError(e)
      } finally {
        inFlight = false
        if (alive) setLoading(false)
      }
    }
    runRef.current = run
    setLoading(true)
    run()

    // ── تطبيق فوري لصف واحد من الاشتراك اللحظي، بلا انتظار إعادة القراءة ──
    const applyRealtime = (payload) => {
      const type = payload && payload.eventType
      if (type === 'DELETE') {
        const id = payload.old && payload.old.id
        if (!id) return false
        setData((prev) => prev.filter((r) => String(r.id) !== String(id)))
        return true
      }
      const raw = payload && payload.new
      if (!raw || raw.id === undefined) return false
      const row = normalizeRow(coll, raw)
      setData((prev) => {
        const id = String(row.id)
        const idx = prev.findIndex((r) => String(r.id) === id)
        if (idx === -1) return [row, ...prev]
        const next = prev.slice()
        next[idx] = { ...next[idx], ...row }
        return next
      })
      return true
    }

    const off = subscribeExternal(coll, (payload) => {
      lastEventRef.at = Date.now()
      applyRealtime(payload)
      // ثم تأكيد خفيف من القاعدة (يرتّب القائمة ويجلب أي صف فات)
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        if (alive) run()
      }, EXT_REFRESH_DEBOUNCE)
    })

    // ── المزامنة الاحتياطية الدورية (متوقفة عندما تكون الصفحة في الخلفية) ──
    const tick = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      const joined = externalRealtimeStatus(coll) === 'joined'
      const silentFor = Date.now() - lastEventRef.at
      if (!joined) {
        run()
        return
      }
      if (silentFor > EXT_HEARTBEAT_MS) {
        lastEventRef.at = Date.now()
        run()
      }
    }, EXT_SWEEP_MS)

    // ── تحديث فوري عند العودة إلى التطبيق أو تبديل التبويب ──
    const onVisible = () => {
      if (typeof document === 'undefined' || document.hidden) return
      run()
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
    if (typeof window !== 'undefined') window.addEventListener('focus', onVisible)

    return () => {
      alive = false
      if (timer) clearTimeout(timer)
      clearInterval(tick)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
      if (typeof window !== 'undefined') window.removeEventListener('focus', onVisible)
      try {
        off()
      } catch (e) {
        /* ignore */
      }
    }
  }, [coll, order, enabled])

  return { data, loading, error, refetch }
}

// ── التعديل الفوري على الحالة المحلية (Optimistic) ──
// عند تغيير حالة طلب من شاشة المندوب تنقلب الواجهة في نفس اللحظة بلا انتظار
// الشبكة، ثم يثبّتها الاشتراك اللحظي. يُلغى التعديل إذا رفضت القاعدة الكتابة.
const OPTIMISTIC_TTL = 60000
const optimistic = new Map() // id → { patch, at }
const optimisticSubs = new Set()

export function patchOrderLocal(id, patch) {
  if (!id || !patch || typeof patch !== 'object') return
  const key = String(id)
  const prev = optimistic.get(key)
  optimistic.set(key, { patch: { ...(prev ? prev.patch : {}), ...patch }, at: Date.now() })
  for (const fn of optimisticSubs) {
    try {
      fn()
    } catch (e) {
      /* ignore */
    }
  }
}

function mergeOptimistic(rows) {
  if (!optimistic.size || !Array.isArray(rows)) return rows
  const now = Date.now()
  return rows.map((r) => {
    const entry = optimistic.get(String(r.id))
    if (!entry) return r
    if (now - entry.at > OPTIMISTIC_TTL) {
      optimistic.delete(String(r.id))
      return r
    }
    return { ...r, ...entry.patch }
  })
}

function useOptimisticTick() {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const fn = () => setTick((n) => n + 1)
    optimisticSubs.add(fn)
    return () => {
      optimisticSubs.delete(fn)
    }
  }, [])
  return tick
}

// ── مصدر القاعدة المُدارة (الخطة البديلة) ──
function useManagedCollection(coll, opts) {
  const live = useLiveShared(coll, opts)
  return { data: live.data, loading: live.loading, error: live.error, refetch: live.refetch }
}

// القراءة الموحّدة: تختار المصدر النشط، وتحفظ آخر نسخة للعرض عند الانقطاع.
function useCloudCollection(coll, opts) {
  const mode = useCloudMode()
  useEffect(() => {
    startCloudProbe()
  }, [])

  const externalDisabled = !!(opts && opts.disableExternal)
  const externalActive = mode === 'external' && !externalDisabled
  const external = useExternalCollection(coll, opts, externalActive)
  const managed = useManagedCollection(coll, opts)

  const source = externalActive ? 'external' : 'managed'
  const active = externalActive ? external : managed

  const normalized = useMemo(() => normalizeRows(coll, active.data), [coll, active.data])
  const [cached, setCached] = useState(() => readCache(coll, source) || [])

  useEffect(() => {
    setCached(readCache(coll, source) || [])
  }, [coll, source])

  useEffect(() => {
    if (mode === 'checking') return
    if (active.loading || active.error) return
    writeCache(coll, source, normalized)
    setCached(normalized)
  }, [coll, source, mode, active.loading, active.error, normalized])

  // الجدول غير الموجود في المشروع لا يُقرأ — الشاشة تعرض «يحتاج إعداداً» بدل خطأ متكرر.
  if (mode === 'external' && externalDisabled) {
    return {
      data: [],
      loading: false,
      error: null,
      refetch: active.refetch,
      stale: false,
      mode,
      source,
      unavailable: true,
    }
  }

  const failedRead = !!active.error && normalized.length === 0
  const stale = failedRead && cached.length > 0
  const cachedWhileChecking = mode === 'checking' && normalized.length === 0 && cached.length > 0

  return {
    data: stale || cachedWhileChecking ? cached : normalized,
    loading: mode === 'checking' ? !cachedWhileChecking : active.loading && !stale,
    error: active.error,
    refetch: active.refetch,
    stale,
    mode,
    source,
  }
}

// ── seed couriers (idempotent, fixed ids) ──
const SEED_COURIERS = [
  { id: 'c-salem', name: 'سالم الحربي', phone: '0551234567' },
  { id: 'c-ahmad', name: 'أحمد العطوي', phone: '0553456789' },
  { id: 'c-mahmoud', name: 'محمود البلوي', phone: '0555678901' },
]

let seedStarted = false

export function useCouriers() {
  const live = useCloudCollection(COURIERS, { order: 'createdAt' })
  const mode = live.mode

  useEffect(() => {
    if (mode === 'checking' || live.loading || seedStarted) return
    if (live.data.length > 0) {
      seedStarted = true
      return
    }
    seedStarted = true
    let alive = true
    ;(async () => {
      for (const c of SEED_COURIERS) {
        if (!alive) return
        try {
          if (mode === 'external') {
            await insertExternal(COURIERS, { id: c.id, name: c.name, phone: c.phone })
          } else {
            if (!ACTIVE_GROUP) return
            await db.upsertShared(COURIERS, { name: c.name, phone: c.phone }, c.id, courierOpts())
          }
        } catch (e) {
          /* a refused seed just leaves that courier out */
        }
      }
    })()
    return () => {
      alive = false
    }
  }, [mode, live.loading, live.data.length])

  return live
}

export function useOrders() {
  const live = useCloudCollection(ORDERS, { order: '-createdAt' })
  const tick = useOptimisticTick()
  const data = useMemo(() => mergeOptimistic(live.data), [live.data, tick])
  return { ...live, data }
}

// هل جدول المواقع متاح؟ نتيجة الفحص إخبارية فقط — لا تحجب المحاولة.
// إن أظهر الفحص «غير متاح» يظل التطبيق يحاول القراءة/الكتابة مباشرة،
// ويعرض خطأ القاعدة الحقيقي إن كان هناك خطأ فعلي.
export function locationsAvailable() {
  return true
}

// مواقع المناديب الحيّة — تتحرك على الخريطة لحظياً دون تحديث الصفحة.
// لا يُشترط نجاح فحص الإقلاع: القراءة والاشتراك يُحاولان دائماً.
export function useCourierLocations() {
  return useCloudCollection(LOCATIONS, { order: '-locationUpdatedAt' })
}

// هل يقبل جدول الطلبات عمودي lat/lng؟ يُفحص مرة واحدة ويُحفظ — البديل
// عندما لا يوجد جدول مواقع في المشروع.
let _orderLocSupport = null
async function orderSupportsLocation() {
  if (_orderLocSupport !== null) return _orderLocSupport
  try {
    const cols = await describeExternalColumns(ORDERS)
    _orderLocSupport = !!(cols && cols.includes('lat') && cols.includes('lng'))
  } catch (e) {
    _orderLocSupport = false
  }
  return _orderLocSupport
}

// ─────────────────────────────────────────────
// 4. الكتابة (writes)
// ─────────────────────────────────────────────

export function nextOrderCode(orders) {
  const max = (orders || []).reduce((m, o) => {
    const n = parseInt(String(o.code || '').replace(/[^0-9]/g, ''), 10)
    return Number.isFinite(n) && n > m ? n : m
  }, 200)
  return `#BF-${max + 1}`
}

export async function createOrder({ courier, customer, phone, area, payment, amount, items, test, orders }) {
  const now = new Date()
  const id = `ord-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`
  const row = {
    code: nextOrderCode(orders),
    courierId: courier.id,
    courierName: courier.name,
    customer: String(customer || '').trim(),
    phone: String(phone || '').trim(),
    area: String(area || '').trim(),
    payment: payment || 'cash',
    amount: Number(amount) || 0,
    items: String(items || '').trim(),
    status: 'assigned',
    assignedAt: now.toISOString(),
    updatedAt: now.toISOString(),
    acceptedAt: null,
    pickedAt: null,
    deliveredAt: null,
    test: !!test,
  }
  await saveOrderRow(id, row)
  return row
}

// إنشاء صف الطلب في المصدر النشط (المشروع الخارجي أو القاعدة المُدارة).
async function saveOrderRow(id, row) {
  await ensureMode()
  if (isExternal()) {
    await insertExternal(ORDERS, { id, ...row, createdAt: new Date().toISOString() })
    return
  }
  await db.insertShared(ORDERS, row, id, orderOpts())
}

export async function advanceOrder(order) {
  const step = NEXT_STEP[order.status]
  if (!step) return null
  const at = new Date().toISOString()
  // الحالة ووقت التنفيذ ووقت التحديث — تُكتب معاً في صف الطلب.
  const patch = { status: step.status, [step.field]: at, updatedAt: at }
  const rollback = {
    status: order.status,
    [step.field]: order[step.field] || null,
    updatedAt: order.updatedAt || null,
  }
  // انقلاب فوري في الواجهة (لوحة الإدارة والخريطة) قبل رحلة الشبكة.
  patchOrderLocal(order.id, patch)
  await ensureMode()
  if (isExternal()) {
    try {
      const changed = await updateExternal(ORDERS, order.id, patch, { status: order.status })
      if (!changed) {
        patchOrderLocal(order.id, rollback)
        return null
      }
      return { ...order, ...patch }
    } catch (e) {
      patchOrderLocal(order.id, rollback)
      throw e
    }
  }
  try {
    const row = await db.updateShared(ORDERS, order.id, patch, { expect: { status: order.status } })
    return row
  } catch (e) {
    patchOrderLocal(order.id, rollback)
    if (e && e.code === 'EXPECT_FAILED') return null
    throw e
  }
}

export async function removeOrder(id) {
  await ensureMode()
  if (isExternal()) {
    await deleteExternal(ORDERS, id)
    return
  }
  await db.deleteShared(ORDERS, id)
}

export async function addCourier({ name, phone }) {
  const clean = String(name || '').trim()
  if (!clean) throw new Error('empty')
  const id = `courier-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  await ensureMode()
  if (isExternal()) {
    await insertExternal(COURIERS, { id, name: clean, phone: String(phone || '').trim() })
    return id
  }
  await db.insertShared(COURIERS, { name: clean, phone: String(phone || '').trim() }, id, courierOpts())
  return id
}

// تعديل اسم/جوال مندوب — يُحدَّث في القوائم وفي بطاقات العهدة فوراً.
export async function updateCourier(id, { name, phone }) {
  const clean = String(name || '').trim()
  if (!clean) throw new Error('empty')
  const patch = { name: clean }
  if (typeof phone === 'string') patch.phone = phone.trim()
  await ensureMode()
  if (isExternal()) {
    await updateExternal(COURIERS, id, patch)
    return
  }
  await db.updateShared(COURIERS, id, patch, courierOpts())
}

// ─────────────────────────────────────────────
// مواقع المناديب الحيّة (GPS)
// ─────────────────────────────────────────────
// تُكتب في جدول courier_locations، وإن لم يكن موجوداً في المشروع نحاول حفظ
// الإحداثيات على صف الطلب، وإلا نُرجع سبباً واضحاً تعرضه الشاشة — تحديث
// الطلب نفسه لا يتأثر بذلك إطلاقاً (الكتابتان منفصلتان تماماً).
// lat/lng دائماً عبر Number()، وإن كانت القيمة غير صالحة لا تُرسل أبداً.
export async function publishLocation({ courier, order, lat, lng, accuracy }) {
  if (!courier || !courier.id) return { ok: false, reason: 'no-courier' }
  const la = coordOf(lat, 90)
  const ln = coordOf(lng, 180)
  if (la === null || ln === null) return { ok: false, reason: 'bad-coords' }
  const at = new Date().toISOString()
  // الأعمدة كما هي في public.courier_locations:
  // courier_name · order_id · order_code · status · lat · lng · updated_at
  const payload = {
    courierId: courier.id,
    courierName: String(courier.name || ''),
    orderId: order && order.id ? String(order.id) : '',
    orderCode: order ? String(order.code || '') : '',
    status: order ? String(order.status || '') : '',
    lat: la,
    lng: ln,
    locationUpdatedAt: at,
  }
  const acc = coordOf(accuracy, 100000)
  if (acc !== null) payload.accuracy = acc

  await ensureMode()

  if (isExternal()) {
    // نحاول الكتابة في courier_locations دائماً — حتى لو قال الفحص «غير متاح»،
    // لأن الفحص قد يفشل لأسباب مؤقتة أو لسياسة قراءة فقط. أي خطأ حقيقي من
    // القاعدة يعود نصّه للشاشة.
    let tableError = null
    try {
      const res = await writeLocationRow(courier.id, payload)
      if (res && res.ok) return { ok: true, via: 'table' }
    } catch (e) {
      tableError = e
    }
    // بديل: إن كان جدول الطلبات يحمل عمودي lat/lng نحفظ الإحداثيات عليه
    // حتى تظهر على الخريطة — دون أن يتأثر تدفّق الطلب إطلاقاً.
    if (order && order.id && (await orderSupportsLocation())) {
      try {
        await updateExternal(ORDERS, order.id, { lat: la, lng: ln, locationUpdatedAt: at })
        if (!tableError) return { ok: true, via: 'order' }
      } catch (e) {
        /* لا يؤثر على تدفّق الطلب */
      }
    }
    return {
      ok: false,
      reason: 'write-failed',
      error: tableError ? externalErrorText(tableError) : '',
    }
  }

  if (!ACTIVE_GROUP) return { ok: false, reason: 'no-group' }
  await db.upsertShared(LOCATIONS, payload, courier.id, locationOpts())
  return { ok: true, via: 'managed' }
}

export async function clearOrders() {
  await ensureMode()
  let rows = []
  if (isExternal()) {
    rows = await selectExternal(ORDERS, {})
  } else {
    rows = await db.selectShared(ORDERS)
  }
  const results = await Promise.allSettled(
    rows.map((r) => (isExternal() ? deleteExternal(ORDERS, r.id) : db.deleteShared(ORDERS, r.id))),
  )
  const failed = results.filter((r) => r.status === 'rejected').length
  return { removed: rows.length - failed, failed }
}

// ─────────────────────────────────────────────
// 5. نغمة التنبيه الرسمية (settings — مشتركة، تُعتمد من لوحة الإدارة فقط)
// ─────────────────────────────────────────────
// صف واحد في مجموعة settings المشتركة يحمل النغمة الرسمية. الكتابة عليه
// محصورة بمشرفي الفريق (writableBy: 'admins') — أي مندوب يقرأ النغمة ولا
// يستطيع تغييرها، وهو المطلوب: نغمة موحّدة يفرضها المطعم على كل المناديب.
export const OFFICIAL_TONE_ROW = 'bell'

export const BELL_TONES = [
  { id: 'classic', label: 'كلاسيكية متقطعة', hint: 'ثلاث نغمات صاعدة متكررة' },
  { id: 'double', label: 'مزدوجة سريعة', hint: 'نغمتان قصيرتان متتاليتان' },
  { id: 'calm', label: 'هادئة', hint: 'نغمة واحدة ناعمة' },
]

const TONE_IDS = BELL_TONES.map((t) => t.id)

export const DEFAULT_TONE_NAME = 'بيت الفخامة'

// الشكل الموحّد للنغمة في الواجهات ومحرك الجرس:
// { kind: 'builtin', toneId, name } أو { kind: 'file', url, name }
export const DEFAULT_OFFICIAL_TONE = {
  kind: 'builtin',
  toneId: 'classic',
  url: '',
  name: DEFAULT_TONE_NAME,
}

function officialToneOpts() {
  if (!ACTIVE_GROUP) throw new Error('group-not-ready')
  return { groupId: ACTIVE_GROUP, visibleTo: 'group', writableBy: 'admins' }
}

export function toneFromRow(row) {
  if (!row) return { ...DEFAULT_OFFICIAL_TONE }
  const name = String(row.name || '').trim() || DEFAULT_TONE_NAME
  if (row.kind === 'file' && row.audioUrl) {
    return { kind: 'file', toneId: '', url: String(row.audioUrl), name }
  }
  const id = TONE_IDS.includes(row.toneId) ? row.toneId : 'classic'
  return { kind: 'builtin', toneId: id, url: '', name }
}

// النغمة الرسمية المعتمدة — لحظية، تُحدَّث على جوال كل مندوب فور اعتمادها.
export function useOfficialTone() {
  const live = useCloudCollection(SETTINGS, { order: 'updatedAt' })
  const row = (live.data || []).find((r) => r.id === OFFICIAL_TONE_ROW) || null
  return { ...live, row, tone: toneFromRow(row) }
}

// اعتماد وحفظ النغمة لجميع المناديب (مشرفو الفريق فقط).
export async function saveOfficialTone({ kind, toneId, audioUrl, name }) {
  const isFile = kind === 'file' && !!audioUrl
  const payload = {
    kind: isFile ? 'file' : 'builtin',
    toneId: TONE_IDS.includes(toneId) ? toneId : 'classic',
    audioUrl: isFile ? String(audioUrl) : '',
    name: String(name || '').trim() || DEFAULT_TONE_NAME,
    updatedAt: new Date().toISOString(),
  }
  await ensureMode()
  if (isExternal()) {
    await upsertExternal(SETTINGS, { id: OFFICIAL_TONE_ROW, ...payload })
    return payload
  }
  await db.upsertShared(SETTINGS, payload, OFFICIAL_TONE_ROW, officialToneOpts())
  return payload
}

// ─────────────────────────────────────────────
// 6. الجرس: تفضيلات الجهاز + تشغيل الصوت (Web Audio API)
// ─────────────────────────────────────────────
const BELL_KEY = 'siraj.bell'
const MUTE_KEY = 'siraj.mute'

export function readBellPrefs() {
  try {
    return {
      enabled: localStorage.getItem(BELL_KEY) === 'on',
      muted: localStorage.getItem(MUTE_KEY) === 'yes',
    }
  } catch (e) {
    return { enabled: false, muted: false }
  }
}

export function saveBellPrefs({ enabled, muted }) {
  try {
    if (typeof enabled === 'boolean') localStorage.setItem(BELL_KEY, enabled ? 'on' : 'off')
    if (typeof muted === 'boolean') localStorage.setItem(MUTE_KEY, muted ? 'yes' : 'no')
  } catch (e) {
    /* private mode — preferences just do not persist */
  }
}

function beep(ctx, { freq, at, dur = 0.55, gain = 0.22, type = 'sine', attack = 0.03 }) {
  const now = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, now)
  g.gain.setValueAtTime(0.0001, now)
  g.gain.exponentialRampToValueAtTime(gain, now + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  osc.connect(g)
  g.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + dur + 0.05)
}

// نغمة مدمجة — تُعزف مرة واحدة في كل دورة تنبيه.
export function playTone(ctx, toneId = 'classic') {
  if (!ctx) return
  try {
    if (toneId === 'double') {
      beep(ctx, { freq: 1318.5, at: 0, dur: 0.16, gain: 0.24, type: 'triangle' })
      beep(ctx, { freq: 1568, at: 0.19, dur: 0.22, gain: 0.24, type: 'triangle' })
      return
    }
    if (toneId === 'calm') {
      beep(ctx, { freq: 660, at: 0, dur: 1.1, gain: 0.14, type: 'sine', attack: 0.09 })
      beep(ctx, { freq: 990, at: 0.02, dur: 0.9, gain: 0.06, type: 'sine', attack: 0.12 })
      return
    }
    // classic — three rising notes
    beep(ctx, { freq: 880, at: 0, dur: 0.55 })
    beep(ctx, { freq: 1174.7, at: 0.16, dur: 0.55 })
    beep(ctx, { freq: 1568, at: 0.32, dur: 0.55 })
  } catch (e) {
    /* audio unavailable — the visual banner still shows */
  }
}

const isFileTone = (t) => !!t && t.kind === 'file' && !!t.url

// معاينة فورية لأي نغمة (مدمجة أو ملف مرفوع) — زر «معاينة النغمة».
export function previewToneNow(tone) {
  const t = tone || DEFAULT_OFFICIAL_TONE
  if (isFileTone(t)) {
    try {
      const a = new Audio(t.url)
      a.play().catch(() => {})
    } catch (e) {
      /* the file may need a tap first on iOS */
    }
    return
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    playTone(ctx, t.toneId || 'classic')
    setTimeout(() => {
      try {
        ctx.close()
      } catch (e) {
        /* ignore */
      }
    }, 2500)
  } catch (e) {
    /* ignore */
  }
}

export function useBellEngine({ armed, shouldRing, muted, tone }) {
  const ctxRef = useRef(null)
  const timerRef = useRef(null)
  const audioRef = useRef(null)
  const audioUrlRef = useRef('')
  const toneRef = useRef(tone)
  toneRef.current = tone

  const ensureCtx = () => {
    try {
      if (!ctxRef.current) {
        const AC = window.AudioContext || window.webkitAudioContext
        if (AC) ctxRef.current = new AC()
      }
      if (ctxRef.current && ctxRef.current.state === 'suspended') ctxRef.current.resume()
    } catch (e) {
      /* no audio available */
    }
    return ctxRef.current
  }

  // عنصر صوت واحد مُعاد استخدامه للملف الرسمي — يُشغَّل تكرارياً (loop)
  // طالما يوجد طلب غير مقبول.
  const ensureAudio = (url) => {
    if (audioUrlRef.current !== url) {
      if (audioRef.current) {
        try {
          audioRef.current.pause()
        } catch (e) {
          /* ignore */
        }
      }
      try {
        const a = new Audio(url)
        a.preload = 'auto'
        a.loop = true
        audioRef.current = a
        audioUrlRef.current = url
      } catch (e) {
        audioRef.current = null
      }
    }
    return audioRef.current
  }

  const toneKind = tone && tone.kind
  const toneId = (tone && tone.toneId) || ''
  const toneUrl = (tone && tone.url) || ''

  useEffect(() => {
    const stop = () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
      if (audioRef.current) {
        try {
          audioRef.current.pause()
          audioRef.current.currentTime = 0
        } catch (e) {
          /* ignore */
        }
      }
    }
    if (!armed || muted || !shouldRing) {
      stop()
      return stop
    }
    // ملف صوتي رفعته الإدارة → يُدار الصوت منه مباشرة (تكرار مستمر).
    if (toneKind === 'file' && toneUrl) {
      const a = ensureAudio(toneUrl)
      if (a) {
        try {
          a.currentTime = 0
        } catch (e) {
          /* ignore */
        }
        a.play().catch(() => {})
      }
      return stop
    }
    // نغمة مدمجة → Web Audio API كل ٤ ثوانٍ.
    const ctx = ensureCtx()
    playTone(ctx, toneId || 'classic')
    timerRef.current = setInterval(() => {
      if (ctxRef.current && ctxRef.current.state === 'suspended') ctxRef.current.resume()
      playTone(ctxRef.current, toneId || 'classic')
    }, 4000)
    return stop
  }, [armed, muted, shouldRing, toneKind, toneId, toneUrl])

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (audioRef.current) {
        try {
          audioRef.current.pause()
        } catch (e) {
          /* ignore */
        }
      }
      try {
        if (ctxRef.current && ctxRef.current.close) ctxRef.current.close()
      } catch (e) {
        /* ignore */
      }
    },
    [],
  )

  return {
    // تشغيل/فتح الصوت — زر «تفعيل الجرس». يفتح مكبّر الصوت ويُجهّز الملف
    // الرسمي داخل نفس لمسة المستخدم (شرط iOS لتشغيل الصوت لاحقاً).
    unlock: (t) => {
      const tt = t || toneRef.current
      if (isFileTone(tt)) {
        const a = ensureAudio(tt.url)
        if (a) {
          a.play()
            .then(() => {
              try {
                a.pause()
                a.currentTime = 0
              } catch (e) {
                /* ignore */
              }
            })
            .catch(() => {})
        }
        return
      }
      const ctx = ensureCtx()
      playTone(ctx, (tt && tt.toneId) || 'classic')
    },
    // معاينة النغمة الرسمية الحالية.
    preview: (t) => previewToneNow(t || toneRef.current),
  }
}
