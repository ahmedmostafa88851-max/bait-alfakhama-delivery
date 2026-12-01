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

export const supabaseErrorText = externalErrorText
export const describeColumns = describeExternalColumns
export const describeNumericColumns = describeExternalNumericColumns
export const lastWriteSkew = externalLastSkew

export const TABLES = {
  orders: 'orders',
  couriers: 'couriers',
  settings: 'settings',
}

export const CLOUD = {
  provider: 'supabase',
  realtime: true,
  isExternal: isCloudConfigured(),
  url: SUPABASE_URL,
  anonKey: SUPABASE_ANON_KEY,
  channels: [TABLES.orders, TABLES.couriers, TABLES.settings],
  cacheFallback: true,
}

export const FIELD_MAP = {
  orders: {
    courierId: 'courier_id',
    courierName: 'courier_name',
    assignedAt: 'assigned_at',
    acceptedAt: 'accepted_at',
    pickedAt: 'picked_at',
    onTheWayAt: 'on_the_way_at',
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
export const LOCATIONS = 'locations'

let ACTIVE_GROUP = null
export function setActiveGroupId(id) {
  ACTIVE_GROUP = id || null
}
export function hasActiveGroup() {
  return !!ACTIVE_GROUP
}

export function coordOf(value, limit) {
  if (value === '' || value === null || value === undefined) return null
  const n = Number(String(value).trim())
  if (!Number.isFinite(n)) return null
  if (Math.abs(n) > limit) return null
  return n
}

const CREDS_STORAGE_KEY = 'siraj.courier.creds.v1'
const RR_INDEX_KEY = 'bf.auto.assign.rr.idx.v1'
const ADMIN_TONE_KEY = 'bf.admin.custom.tone.v1'

function readSavedCreds() {
  try {
    return JSON.parse(localStorage.getItem(CREDS_STORAGE_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

function saveCredsLocal(id, { username, pin }) {
  try {
    const map = readSavedCreds()
    map[String(id)] = {
      ...(map[String(id)] || {}),
      ...(username !== undefined ? { username: String(username || '').trim() } : {}),
      ...(pin !== undefined ? { pin: String(pin || '').trim() } : {}),
    }
    localStorage.setItem(CREDS_STORAGE_KEY, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

function orderTimestampMs(o) {
  if (!o) return 0
  const candidates = [o.createdAt, o.created_at, o.assignedAt, o.assigned_at, o.updatedAt, o.updated_at]
  for (const val of candidates) {
    if (!val) continue
    const t = new Date(val).getTime()
    if (Number.isFinite(t) && t > 0) return t
  }
  return 0
}

function getNextActiveCourier(couriers, orders = []) {
  const activeList = (couriers || []).filter((c) => c && c.id && c.active !== false)
  if (!activeList.length) return null

  const activeOrderCounts = new Map()
  for (const c of activeList) activeOrderCounts.set(String(c.id), 0)
  for (const o of orders || []) {
    if (!o || o.status === 'delivered') continue
    const cid = String(o.courierId || o.courier_id || '')
    if (cid && activeOrderCounts.has(cid)) {
      activeOrderCounts.set(cid, activeOrderCounts.get(cid) + 1)
    }
  }

  const freeCouriers = activeList.filter((c) => (activeOrderCounts.get(String(c.id)) || 0) === 0)
  const pool = freeCouriers.length ? freeCouriers : activeList

  let idx = 0
  try {
    const raw = Number(localStorage.getItem(RR_INDEX_KEY) || '0')
    if (Number.isFinite(raw) && raw >= 0) idx = raw
  } catch {
    /* ignore */
  }
  const chosen = pool[idx % pool.length]
  try {
    localStorage.setItem(RR_INDEX_KEY, String((idx + 1) % pool.length))
  } catch {
    /* ignore */
  }
  return chosen
}

const autoAssignedOrderIds = new Set()

export async function assignOrderToCourier(order, courier) {
  if (!order || !order.id || !courier || !courier.id) return null
  const at = new Date().toISOString()
  const patch = {
    courierId: courier.id,
    courierName: courier.name || '',
    status: order.status || 'assigned',
    assignedAt: order.assignedAt || at,
    updatedAt: at,
  }
  patchOrderLocal(order.id, patch)
  await ensureMode()
  if (isExternal()) {
    try {
      await updateExternal(ORDERS, order.id, patch)
    } catch {
      await updateExternal(ORDERS, order.id, {
        courier_id: courier.id,
        courier_name: courier.name || '',
        status: patch.status,
        assigned_at: patch.assignedAt,
        updated_at: at,
      })
    }
    return { ...order, ...patch }
  }
  try {
    await db.updateShared(ORDERS, order.id, patch)
  } catch {
    /* ignore */
  }
  return { ...order, ...patch }
}

function normalizeRow(coll, row) {
  if (!row) return row
  const map = FIELD_MAP[coll]
  let out = row
  if (map && Object.keys(map).length > 0) {
    for (const key of Object.keys(map)) {
      const snake = map[key]
      if (row[key] === undefined && row[snake] !== undefined) {
        if (out === row) out = { ...row }
        out[key] = row[snake]
      }
    }
  }
  if (coll === ORDERS) {
    if (out === row) out = { ...row }
    out.amount = Number(out.amount) || 0
  }
  if (coll === COURIERS) {
    const localCreds = readSavedCreds()[String(out.id)]
    if (localCreds) {
      if (out === row) out = { ...row }
      if (!out.username && localCreds.username) out.username = localCreds.username
      if (!out.pin && localCreds.pin) out.pin = localCreds.pin
    }
  }
  if (coll === LOCATIONS) {
    if (out === row) out = { ...row }
    out.lat = coordOf(out.lat, 90)
    out.lng = coordOf(out.lng, 180)
  }
  return out
}

const normalizeRows = (coll, rows) => (rows || []).map((r) => normalizeRow(coll, r))

const COURIER_FIELDS = ['name', 'phone', 'username', 'pin', 'active']

const ORDER_WRITABLE = [
  'status',
  'courierId',
  'courierName',
  'assignedAt',
  'acceptedAt',
  'pickedAt',
  'onTheWayAt',
  'deliveredAt',
  'updatedAt',
]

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

function locationOpts() {
  if (!ACTIVE_GROUP) throw new Error('group-not-ready')
  return { groupId: ACTIVE_GROUP, visibleTo: 'group', writableBy: 'members' }
}

export const STATUS_FLOW = ['assigned', 'accepted', 'picked', 'on_the_way', 'delivered']

export const STATUS = {
  assigned: {
    label: 'بانتظار القبول',
    short: 'بانتظار',
    color: '#ff5f5f',
    bg: 'rgba(239,68,68,0.13)',
    border: 'rgba(239,68,68,0.5)',
  },
  accepted: {
    label: 'تم القبول',
    short: 'مقبول',
    color: '#6aa9ff',
    bg: 'rgba(59,130,246,0.13)',
    border: 'rgba(59,130,246,0.5)',
  },
  picked: {
    label: 'استلم من المطبخ',
    short: 'من المطبخ',
    color: '#ffb547',
    bg: 'rgba(245,158,11,0.13)',
    border: 'rgba(245,158,11,0.5)',
  },
  on_the_way: {
    label: 'في الطريق إلى العميل',
    short: 'في الطريق',
    color: '#38bdf8',
    bg: 'rgba(56,189,248,0.13)',
    border: 'rgba(56,189,248,0.5)',
  },
  delivered: {
    label: 'تم التسليم',
    short: 'مُسلّم',
    color: '#4ade80',
    bg: 'rgba(34,197,94,0.13)',
    border: 'rgba(34,197,94,0.45)',
  },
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
  picked: { status: 'on_the_way', label: 'في الطريق إلى العميل', field: 'onTheWayAt' },
  on_the_way: { status: 'delivered', label: 'تم التسليم', field: 'deliveredAt' },
}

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

let CLOUD_MODE = 'checking'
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
    /* private mode / quota */
  }
}

const EXT_REFRESH_DEBOUNCE = 180
const EXT_SWEEP_MS = 2500
const EXT_HEARTBEAT_MS = 8000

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
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        if (alive) run()
      }, EXT_REFRESH_DEBOUNCE)
    })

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

const OPTIMISTIC_TTL = 60000
const optimistic = new Map()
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

function useManagedCollection(coll, opts) {
  const live = useLiveShared(coll, opts)
  return { data: live.data, loading: live.loading, error: live.error, refetch: live.refetch }
}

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

const SEED_COURIERS = [
  { id: 'c-salem', name: 'سالم الحربي', phone: '0551234567', username: 'salem', pin: '1234' },
  { id: 'c-ahmad', name: 'أحمد العطوي', phone: '0553456789', username: 'ahmad', pin: '1234' },
  { id: 'c-mahmoud', name: 'محمود البلوي', phone: '0555678901', username: 'mahmoud', pin: '1234' },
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
          /* ignore */
        }
      }
    })()
    return () => {
      alive = false
    }
  }, [mode, live.loading, live.data.length])

  return live
}

export function useOrders(opts = {}) {
  const autoAssign = opts.autoAssign !== false
  const live = useCloudCollection(ORDERS, { order: '-createdAt' })
  const couriersLive = useCloudCollection(COURIERS, { order: 'createdAt' })
  const tick = useOptimisticTick()

  const data = useMemo(() => {
    const merged = mergeOptimistic(live.data)
    return [...merged].sort((a, b) => orderTimestampMs(b) - orderTimestampMs(a))
  }, [live.data, tick])

  useEffect(() => {
    if (!autoAssign) return
    const cachedCouriers = readCache(COURIERS, couriersLive.source || cloudMode()) || []
    const rawCouriers = couriersLive.data && couriersLive.data.length ? couriersLive.data : cachedCouriers
    const activeCouriers = rawCouriers.filter((c) => c && c.id && c.active !== false)
    if (!activeCouriers.length) return

    const unassigned = (data || []).filter((o) => {
      if (!o || !o.id) return false
      const st = o.status || 'assigned'
      const hasCourier = !!(o.courierId || o.courier_id)
      return st !== 'delivered' && !hasCourier && !autoAssignedOrderIds.has(String(o.id))
    })

    if (!unassigned.length) return

    for (const ord of unassigned) {
      const chosen = getNextActiveCourier(activeCouriers, data)
      if (!chosen) break
      autoAssignedOrderIds.add(String(ord.id))
      assignOrderToCourier(ord, chosen).catch(() => {
        autoAssignedOrderIds.delete(String(ord.id))
      })
    }
  }, [autoAssign, couriersLive.source, couriersLive.data, data])

  return { ...live, data }
}

export function locationsAvailable() {
  return true
}

export function useCourierLocations() {
  return useCloudCollection(LOCATIONS, { order: '-locationUpdatedAt' })
}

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

export function nextOrderCode(orders) {
  const max = (orders || []).reduce((m, o) => {
    const n = parseInt(String(o.code || '').replace(/[^0-9]/g, ''), 10)
    return Number.isFinite(n) && n > m ? n : m
  }, 200)
  return `#BF-${max + 1}`
}

export async function createOrder({ courier, couriers, customer, phone, area, payment, amount, items, test, orders }) {
  const now = new Date()
  const id = `ord-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`
  const chosenCourier =
    courier && courier.id ? courier : getNextActiveCourier(couriers || [], orders || [])

  const row = {
    code: nextOrderCode(orders),
    courierId: chosenCourier ? chosenCourier.id : '',
    courierName: chosenCourier ? chosenCourier.name : '',
    customer: String(customer || '').trim(),
    phone: String(phone || '').trim(),
    area: String(area || '').trim(),
    payment: payment || 'cash',
    amount: Number(amount) || 0,
    items: String(items || '').trim(),
    status: 'assigned',
    assignedAt: chosenCourier ? now.toISOString() : null,
    updatedAt: now.toISOString(),
    acceptedAt: null,
    pickedAt: null,
    onTheWayAt: null,
    deliveredAt: null,
    test: !!test,
  }
  await saveOrderRow(id, row)
  return row
}

async function saveOrderRow(id, row) {
  await ensureMode()
  if (isExternal()) {
    await insertExternal(ORDERS, { id, ...row, createdAt: new Date().toISOString() })
    return
  }
  await db.insertShared(ORDERS, row, id, orderOpts())
}

export async function advanceOrder(order, override) {
  const baseStep = NEXT_STEP[order.status]
  const customStatus = override && (override.nextStatus || override.status)
  const step = customStatus
    ? {
        status: customStatus,
        label: override.label || (NEXT_STEP[order.status] && NEXT_STEP[order.status].label) || customStatus,
        field:
          override.field ||
          (customStatus === 'accepted'
            ? 'acceptedAt'
            : customStatus === 'picked'
              ? 'pickedAt'
              : customStatus === 'on_the_way'
                ? 'onTheWayAt'
                : customStatus === 'delivered'
                  ? 'deliveredAt'
                  : 'updatedAt'),
      }
    : baseStep
  if (!step) return null
  const at = new Date().toISOString()
  const patch = { status: step.status, [step.field]: at, updatedAt: at }
  const rollback = {
    status: order.status,
    [step.field]: order[step.field] || null,
    updatedAt: order.updatedAt || null,
  }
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

export async function addCourier({ name, phone, username = '', pin = '1234', active = true }) {
  const clean = String(name || '').trim()
  if (!clean) throw new Error('empty')
  const id = `courier-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const cleanPhone = String(phone || '').trim()
  const cleanUser = String(username || '').trim()
  const cleanPin = String(pin || '1234').trim() || '1234'
  const payload = {
    name: clean,
    phone: cleanPhone,
    username: cleanUser,
    pin: cleanPin,
    active: active !== false,
  }
  saveCredsLocal(id, { username: cleanUser, pin: cleanPin })
  await ensureMode()
  if (isExternal()) {
    try {
      await insertExternal(COURIERS, { id, ...payload })
    } catch {
      try {
        await insertExternal(COURIERS, { id, name: clean, phone: cleanPhone, active: payload.active })
      } catch {
        await insertExternal(COURIERS, { id, name: clean, phone: cleanPhone })
      }
    }
    return id
  }
  await db.insertShared(COURIERS, payload, id, courierOpts())
  return id
}

export async function updateCourier(id, { name, phone, username, pin, active }) {
  const clean = String(name || '').trim()
  if (!clean) throw new Error('empty')
  const patch = { name: clean }
  if (typeof phone === 'string') patch.phone = phone.trim()
  if (typeof username === 'string') patch.username = username.trim()
  if (typeof pin === 'string') patch.pin = pin.trim()
  if (typeof active === 'boolean') patch.active = active
  saveCredsLocal(id, { username: patch.username, pin: patch.pin })
  await ensureMode()
  if (isExternal()) {
    try {
      await updateExternal(COURIERS, id, patch)
    } catch {
      const safePatch = { name: clean }
      if (typeof phone === 'string') safePatch.phone = phone.trim()
      if (typeof active === 'boolean') safePatch.active = active
      try {
        await updateExternal(COURIERS, id, safePatch)
      } catch {
        await updateExternal(COURIERS, id, { name: clean, phone: typeof phone === 'string' ? phone.trim() : '' })
      }
    }
    return
  }
  await db.updateShared(COURIERS, id, patch, courierOpts())
}

export async function toggleCourierActive(courier) {
  if (!courier || !courier.id) return
  const nextActive = courier.active === false
  await updateCourier(courier.id, {
    name: courier.name,
    phone: courier.phone || '',
    username: courier.username || '',
    pin: courier.pin || '1234',
    active: nextActive,
  })
  return nextActive
}

export async function removeCourier(id) {
  if (!id) return
  await ensureMode()
  if (isExternal()) {
    await deleteExternal(COURIERS, id)
    return
  }
  await db.deleteShared(COURIERS, id)
}

export async function publishLocation({ courier, order, lat, lng, accuracy }) {
  if (!courier || !courier.id) return { ok: false, reason: 'no-courier' }
  const la = coordOf(lat, 90)
  const ln = coordOf(lng, 180)
  if (la === null || ln === null) return { ok: false, reason: 'bad-coords' }
  const at = new Date().toISOString()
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
    let tableError = null
    let tableOk = false
    try {
      const res = await writeLocationRow(courier.id, payload)
      tableOk = !!(res && res.ok)
    } catch (e) {
      tableError = e
    }
    if (order && order.id && (await orderSupportsLocation())) {
      try {
        await updateExternal(ORDERS, order.id, { lat: la, lng: ln, locationUpdatedAt: at })
      } catch {
        /* ignore */
      }
    }
    if (tableOk) return { ok: true, via: 'table' }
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

export const OFFICIAL_TONE_ROW = 'bell'

export const BELL_TONES = [
  { id: 'classic', label: 'كلاسيكية متقطعة', hint: 'ثلاث نغمات صاعدة متكررة' },
  { id: 'double', label: 'مزدوجة سريعة', hint: 'نغمتان قصيرتان متتاليتان' },
  { id: 'calm', label: 'هادئة', hint: 'نغمة واحدة ناعمة' },
]

const TONE_IDS = BELL_TONES.map((t) => t.id)

export const DEFAULT_TONE_NAME = 'بيت الفخامة'

export const DEFAULT_OFFICIAL_TONE = {
  kind: 'builtin',
  toneId: 'classic',
  url: '',
  name: DEFAULT_TONE_NAME,
}

export function readAdminCustomTone() {
  try {
    const raw = localStorage.getItem(ADMIN_TONE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.kind === 'file' && parsed.url) {
      return {
        kind: 'file',
        toneId: '',
        url: String(parsed.url),
        name: String(parsed.name || 'نغمة الإدارة').trim() || 'نغمة الإدارة',
      }
    }
    const id = TONE_IDS.includes(parsed.toneId) ? parsed.toneId : 'classic'
    return {
      kind: 'builtin',
      toneId: id,
      url: '',
      name: String(parsed.name || 'نغمة الإدارة').trim() || 'نغمة الإدارة',
    }
  } catch {
    return null
  }
}

export function saveAdminCustomTone(nextTone) {
  try {
    if (!nextTone) {
      localStorage.removeItem(ADMIN_TONE_KEY)
      return null
    }
    const payload =
      nextTone.kind === 'file' && nextTone.url
        ? {
            kind: 'file',
            toneId: '',
            url: String(nextTone.url),
            name: String(nextTone.name || 'نغمة الإدارة').trim() || 'نغمة الإدارة',
          }
        : {
            kind: 'builtin',
            toneId: TONE_IDS.includes(nextTone.toneId) ? nextTone.toneId : 'classic',
            url: '',
            name: String(nextTone.name || 'نغمة الإدارة').trim() || 'نغمة الإدارة',
          }
    localStorage.setItem(ADMIN_TONE_KEY, JSON.stringify(payload))
    return payload
  } catch {
    return nextTone
  }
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

export function useOfficialTone() {
  const live = useCloudCollection(SETTINGS, { order: 'updatedAt' })
  const row = (live.data || []).find((r) => r.id === OFFICIAL_TONE_ROW) || null
  return { ...live, row, tone: toneFromRow(row) }
}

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
    /* private mode */
  }
}

function beep(ctx, { freq, at, dur = 0.55, gain = 0.24, type = 'sine', attack = 0.03 }) {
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

export function playTone(ctx, toneId = 'classic') {
  if (!ctx) return
  try {
    if (toneId === 'double') {
      beep(ctx, { freq: 1318.5, at: 0, dur: 0.18, gain: 0.26, type: 'triangle' })
      beep(ctx, { freq: 1568, at: 0.2, dur: 0.24, gain: 0.26, type: 'triangle' })
      return
    }
    if (toneId === 'calm') {
      beep(ctx, { freq: 660, at: 0, dur: 1.1, gain: 0.16, type: 'sine', attack: 0.09 })
      beep(ctx, { freq: 990, at: 0.02, dur: 0.9, gain: 0.08, type: 'sine', attack: 0.12 })
      return
    }
    beep(ctx, { freq: 880, at: 0, dur: 0.55 })
    beep(ctx, { freq: 1174.7, at: 0.16, dur: 0.55 })
    beep(ctx, { freq: 1568, at: 0.32, dur: 0.55 })
  } catch (e) {
    /* ignore */
  }
}

function triggerAlertVibration() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([320, 140, 320, 140, 450])
    }
  } catch {
    /* ignore */
  }
}

function showBrowserAlertNotification(title, body) {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    if (Notification.permission === 'granted') {
      new Notification(title || 'بيت الفخامة — طلب جديد بانتظار القبول', {
        body: body || 'تم إسناد طلب جديد لك، افتح شاشة المندوب لقبول الطلب.',
        tag: 'bf-new-order-alert',
        renotify: true,
      })
    }
  } catch {
    /* ignore */
  }
}

export function unlockAdminAlert(tone) {
  try {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      Notification.requestPermission().catch(() => {})
    }
  } catch {
    /* ignore */
  }
  previewToneNow(tone || readAdminCustomTone() || DEFAULT_OFFICIAL_TONE)
}

export function useNewOrderAlert(orders, { enabled = true, tone } = {}) {
  const seenIdsRef = useRef(null)
  const [lastAlertOrder, setLastAlertOrder] = useState(null)

  useEffect(() => {
    const list = Array.isArray(orders) ? orders : []
    if (seenIdsRef.current === null) {
      seenIdsRef.current = new Set(list.map((o) => String(o.id)))
      return
    }

    const freshOrders = list.filter((o) => o && o.id && !seenIdsRef.current.has(String(o.id)))
    for (const o of list) {
      if (o && o.id) seenIdsRef.current.add(String(o.id))
    }

    if (!freshOrders.length || !enabled) return

    const latest = freshOrders[0]
    setLastAlertOrder(latest)
    triggerAlertVibration()
    previewToneNow(readAdminCustomTone() || tone || DEFAULT_OFFICIAL_TONE)
    showBrowserAlertNotification(
      `بيت الفخامة — طلب جديد ${latest.code || ''}`.trim(),
      `العميل: ${latest.customer || 'عميل'} • ${latest.area || ''}`,
    )
  }, [orders, enabled, tone])

  return {
    lastAlertOrder,
    clearAlert: () => setLastAlertOrder(null),
  }
}

const isFileTone = (t) => !!t && t.kind === 'file' && !!t.url

export function previewToneNow(tone) {
  const t = tone || DEFAULT_OFFICIAL_TONE
  if (isFileTone(t)) {
    try {
      const a = new Audio(t.url)
      a.play().catch(() => {})
    } catch (e) {
      /* ignore */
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
  const alertedRef = useRef(false)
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
      /* ignore */
    }
    return ctxRef.current
  }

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

    if (!shouldRing) {
      alertedRef.current = false
    }

    if (!armed || muted || !shouldRing) {
      stop()
      return stop
    }

    if (!alertedRef.current) {
      alertedRef.current = true
      triggerAlertVibration()
      showBrowserAlertNotification()
    }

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
    const ctx = ensureCtx()
    playTone(ctx, toneId || 'classic')
    timerRef.current = setInterval(() => {
      if (ctxRef.current && ctxRef.current.state === 'suspended') ctxRef.current.resume()
      playTone(ctxRef.current, toneId || 'classic')
      triggerAlertVibration()
    }, 3500)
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
    unlock: (t) => {
      try {
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'default'
        ) {
          Notification.requestPermission().catch(() => {})
        }
      } catch {
        /* ignore */
      }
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
    preview: (t) => previewToneNow(t || toneRef.current),
  }
}
