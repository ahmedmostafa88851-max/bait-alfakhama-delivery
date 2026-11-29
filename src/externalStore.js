// ═════════════════════════════════════════════════════════════
//  طبقة الاتصال المباشر بمشروع Supabase الخارجي  (External cloud store)
// ═════════════════════════════════════════════════════════════
//
//  كل ما يخص المشروع الخارجي في هذا الملف: المفتاحان، أسماء الجداول،
//  تحويل الأعمدة، القراءة والكتابة، والاشتراك اللحظي (Realtime).
//  إذا كانت القيم فارغة أو تعذّر الاتصال → يعمل التطبيق على القاعدة
//  المُدارة كما هو دون أي تعطّل (المنطق في hooks/useDelivery.js).
//
//  ⚠ ملاحظة أمنية: مفتاح anon/publishable مصمّم للعمل في المتصفح، لكنه
//  يصل إلى جهاز كل زائر للتطبيق المنشور. الحماية الحقيقية تأتي من سياسات
//  RLS على الجداول (انظر SCHEMA_SQL أدناه) — بدونه يستطيع من يقرأ المفتاح
//  قراءة أو تعديل الصفوف. لا يوضع مفتاح service_role هنا إطلاقاً.

import { createClient } from '@supabase/supabase-js'

// ⬇⬇ القيم المطلوبة — عدّلها من هنا فقط ⬇⬇
export const SUPABASE_URL = 'https://hgvdfxwryrgiltjeojiw.supabase.co'
export const SUPABASE_ANON_KEY = 'sb_publishable_22uvtFKPYNze_6kRmn-ilg_CL5FlJt8'

// أسماء الجداول في المشروع
export const TABLES = {
  orders: 'orders',
  couriers: 'couriers',
  settings: 'settings',
  locations: 'courier_locations',
}

// الحقول المتوقّعة لكل جدول (تُستخدم للتوثيق وكاحتياط عند تعذّر قراءة
// مخطط المشروع). القراءة نفسها تستخدم «*» حتى تعمل مع أي شكل للجدول.
const COLUMNS = {
  orders: [
    'id',
    'code',
    'courier_id',
    'courier_name',
    'customer',
    'phone',
    'area',
    'payment',
    'amount',
    'items',
    'status',
    'test',
    'assigned_at',
    'accepted_at',
    'picked_at',
    'delivered_at',
    'updated_at',
    'created_at',
  ],
  couriers: ['id', 'name', 'phone', 'created_at'],
  settings: ['id', 'kind', 'tone_id', 'audio_url', 'name', 'updated_at'],
  locations: [
    'id',
    'courier_id',
    'courier_name',
    'order_id',
    'order_code',
    'status',
    'lat',
    'lng',
    'accuracy',
    'location_updated_at',
    'updated_at',
  ],
}

// تحويل قاعدة البيانات → التطبيق (camelCase)
const FROM_DB = {
  orders: {
    courier_id: 'courierId',
    courier_name: 'courierName',
    assigned_at: 'assignedAt',
    accepted_at: 'acceptedAt',
    picked_at: 'pickedAt',
    delivered_at: 'deliveredAt',
    updated_at: 'updatedAt',
    created_at: 'createdAt',
  },
  couriers: { created_at: 'createdAt' },
  settings: { tone_id: 'toneId', audio_url: 'audioUrl', updated_at: 'updatedAt' },
  locations: {
    courier_id: 'courierId',
    courier_name: 'courierName',
    order_id: 'orderId',
    order_code: 'orderCode',
    location_updated_at: 'locationUpdatedAt',
    updated_at: 'locationUpdatedAt',
  },
}

// تحويل التطبيق → قاعدة البيانات (snake_case)
const TO_DB = {
  orders: {
    courierId: 'courier_id',
    courierName: 'courier_name',
    assignedAt: 'assigned_at',
    acceptedAt: 'accepted_at',
    pickedAt: 'picked_at',
    deliveredAt: 'delivered_at',
    updatedAt: 'updated_at',
    createdAt: 'created_at',
  },
  couriers: { createdAt: 'created_at' },
  settings: { toneId: 'tone_id', audioUrl: 'audio_url', updatedAt: 'updated_at' },
  locations: {
    courierId: 'courier_id',
    courierName: 'courier_name',
    orderId: 'order_id',
    orderCode: 'order_code',
    locationUpdatedAt: 'location_updated_at',
  },
}

// أسماء بديلة محتملة لكل حقل — تُستخدم إذا كان جدول المشروع يسمّي العمود
// بشكل مختلف (جدول قديم أو مُنشأ يدوياً). الأولوية للأسماء المعتادة أولاً.
const ALIASES = {
  orders: {
    id: ['id'],
    code: ['code', 'order_code', 'order_number', 'order_no', 'number'],
    courierId: ['courier_id', 'courierId', 'driver_id', 'delegate_id', 'courier'],
    courierName: ['courier_name', 'courierName', 'driver_name', 'delegate_name'],
    customer: ['customer', 'customer_name', 'client_name', 'name'],
    phone: ['phone', 'customer_phone', 'mobile', 'phone_number'],
    area: ['area', 'address', 'district', 'neighborhood', 'location'],
    payment: ['payment', 'payment_method', 'payment_type'],
    amount: ['amount', 'total', 'total_amount', 'price', 'order_total'],
    items: ['items', 'order_items', 'items_list', 'details'],
    status: ['status', 'order_status', 'state'],
    test: ['test', 'is_test', 'trial'],
    assignedAt: ['assigned_at', 'assignedAt'],
    acceptedAt: ['accepted_at', 'acceptedAt'],
    pickedAt: ['picked_at', 'pickedAt'],
    deliveredAt: ['delivered_at', 'deliveredAt'],
    updatedAt: ['updated_at', 'updatedAt'],
    createdAt: ['created_at', 'createdAt'],
  },
  couriers: {
    id: ['id'],
    name: ['name', 'full_name', 'courier_name'],
    phone: ['phone', 'mobile', 'phone_number'],
    createdAt: ['created_at', 'createdAt'],
  },
  settings: {
    id: ['id'],
    kind: ['kind', 'type'],
    toneId: ['tone_id', 'toneId', 'tone'],
    audioUrl: ['audio_url', 'audioUrl', 'url'],
    name: ['name', 'title'],
    updatedAt: ['updated_at', 'updatedAt'],
  },
  locations: {
    id: ['id'],
    courierId: ['courier_id', 'courierId', 'courier'],
    courierName: ['courier_name', 'courierName', 'driver_name', 'name'],
    orderId: ['order_id', 'orderId', 'order'],
    orderCode: ['order_code', 'orderCode', 'code', 'order_number'],
    status: ['status', 'order_status'],
    lat: ['lat', 'latitude'],
    lng: ['lng', 'lon', 'long', 'longitude'],
    accuracy: ['accuracy', 'acc'],
    locationUpdatedAt: ['location_updated_at', 'updated_at', 'updatedAt', 'at'],
  },
}

// قيم افتراضية تُملأ فقط إذا كان العمود إلزامياً في المشروع وغير مرسل.
const REQUIRED_FILL = {
  orders: { status: 'assigned', created_at: () => new Date().toISOString() },
  couriers: { created_at: () => new Date().toISOString() },
  settings: { updated_at: () => new Date().toISOString() },
}

// ─────────────────────────────────────────────
// تنظيف القيم قبل الإرسال — لا يُرسل التطبيق أبداً نصاً فارغاً "" لعمود
// رقمي (وهو سبب خطأ Supabase: 22P02 · invalid input syntax for type
// numeric: ""). المعالجة: القيمة الفارغة على عمود رقمي تصبح 0، والنص الرقمي
// ("12.5" أو «١٢٥٠» أو "1,250.00") يصبح رقماً حقيقياً.
// ─────────────────────────────────────────────
const NUMERIC_NAMES = {
  orders: [
    'amount',
    'total',
    'total_amount',
    'price',
    'order_total',
    'subtotal',
    'delivery_fee',
    'fee',
    'discount',
    'tax',
    'quantity',
    'qty',
    'count',
    'rate',
    'vat',
    'net',
  ],
  couriers: ['fee', 'balance', 'total', 'amount'],
  settings: [],
}

const BOOLEAN_NAMES = {
  orders: ['test', 'is_test', 'trial', 'paid'],
  couriers: ['active'],
  settings: [],
}

const NUMERIC_TYPE_RE = /^(int|int2|int4|int8|integer|smallint|bigint|serial|bigserial|numeric|decimal|real|double|double precision|float|float4|float8|number|money)$/i
const BOOLEAN_TYPE_RE = /bool/i
const TIME_TYPE_RE = /(timestamp|date|time)/i
const UUID_TYPE_RE = /uuid/i

function typeOf(info, col) {
  return String((info && info.types && info.types[col]) || '')
}

function isEmptyValue(v) {
  return (
    v === '' ||
    v === null ||
    v === undefined ||
    (typeof v === 'number' && !Number.isFinite(v))
  )
}

function latinDigits(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
}

// أي قيمة → رقم صالح (0 عند التعذّر). لا تُرجع NaN ولا "" أبداً.
export function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (typeof value === 'boolean') return value ? 1 : 0
  const cleaned = latinDigits(value).replace(/[^0-9.+-]/g, '')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}

function isNumericColumn(table, col, info) {
  const t = typeOf(info, col)
  if (t) return NUMERIC_TYPE_RE.test(t)
  return (NUMERIC_NAMES[table] || []).includes(col)
}

// يحوّل كل قيمة إلى ما يقبله العمود فعلاً. تُطبَّق على كل كتابة.
function sanitizePayload(table, payload, info) {
  const out = {}
  const required = (info && Array.isArray(info.required) && info.required) || []
  for (const col of Object.keys(payload)) {
    const value = payload[col]
    const t = typeOf(info, col)

    if (isNumericColumn(table, col, info)) {
      if (isEmptyValue(value)) {
        // عمود رقمي إلزامي أو معروف كالمبلغ → 0. عمود اختياري آخر → يُحذف.
        if (required.includes(col) || (NUMERIC_NAMES[table] || []).includes(col)) {
          out[col] = 0
        }
        continue
      }
      out[col] = toNumber(value)
      continue
    }

    if (BOOLEAN_TYPE_RE.test(t) || (!t && (BOOLEAN_NAMES[table] || []).includes(col))) {
      if (isEmptyValue(value)) {
        out[col] = false
        continue
      }
      out[col] = value === true || value === 'true' || value === 1 || value === '1'
      continue
    }

    // "" على عمود uuid أو وقت يسبب أيضاً 22P02 → يُحذف بدل إرساله.
    if ((UUID_TYPE_RE.test(t) || TIME_TYPE_RE.test(t)) && isEmptyValue(value)) {
      continue
    }

    out[col] = value
  }
  return out
}

// محاولة إصلاح ثانية: تحويل كل الأعمدة الرقمية في الحمولة إلى أرقام.
function coerceNumericColumns(table, payload, info) {
  let changed = false
  for (const col of Object.keys(payload)) {
    if (!isNumericColumn(table, col, info)) continue
    if (typeof payload[col] !== 'number') {
      payload[col] = isEmptyValue(payload[col]) ? 0 : toNumber(payload[col])
      changed = true
    }
  }
  return changed
}

// آخر ملاذ: لا نرسل أي نص فارغ إطلاقاً (العمود يأخذ قيمته الافتراضية/null).
function dropEmptyStrings(payload) {
  let changed = false
  for (const col of Object.keys(payload)) {
    if (payload[col] === '') {
      delete payload[col]
      changed = true
    }
  }
  return changed
}

// ─────────────────────────────────────────────
// الفحص النهائي الإلزامي — يمر عليه كل صف قبل .insert() مباشرة.
// القاعدة الصارمة: لا يغادر نص فارغ "" ولا null ولا undefined إلى القاعدة.
//   • عمود رقمي (بنوعه في المخطط أو باسمه المعروف) → رقم دائماً (…|| 0)
//   • total / amount → Number(val) || 0
//   • أي عمود آخر قيمته ""/null/undefined → يُحذف من الحمولة فتأخذ القاعدة
//     قيمتها الافتراضية بدل محاولة تحويل "" إلى numeric.
// ─────────────────────────────────────────────
const ALWAYS_NUMERIC = ['total', 'amount', 'total_amount', 'price', 'order_total', 'subtotal']

function finalSanitize(table, payload, info) {
  const out = {}
  const droppedEmpty = new Set()
  for (const [key, raw] of Object.entries(payload || {})) {
    const lower = String(key).toLowerCase()
    const numeric =
      isNumericColumn(table, key, info) ||
      (NUMERIC_NAMES[table] || []).includes(lower) ||
      ALWAYS_NUMERIC.includes(lower)

    if (numeric) {
      // رقم صالح دائماً: "" أو null أو NaN → 0
      const n = toNumber(raw)
      out[key] = Number.isFinite(n) ? n : 0
      continue
    }
    if (raw === '' || raw === null || raw === undefined) {
      droppedEmpty.add(key)
      continue
    }
    if (typeof raw === 'number' && !Number.isFinite(raw)) {
      droppedEmpty.add(key)
      continue
    }
    out[key] = raw
  }
  return { payload: out, droppedEmpty }
}

// القيمة التي رفضتها القاعدة، مأخوذة من نص الخطأ نفسه.
function offendingValueOf(error) {
  const text = `${(error && error.message) || ''} ${(error && error.details) || ''}`
  const m = text.match(/invalid input syntax for type ([A-Za-z0-9_ ]+?):\s*"([^"]*)"/i)
  if (!m) return null
  return { type: m[1].trim(), value: m[2] }
}

// مفاتيح الحمولة التي تحمل القيمة المرفوضة — بها نعرف العمود بالضبط
// حتى لو لم نستطع قراءة مخطط الجدول.
function offendingKeys(payload, error) {
  const hit = offendingValueOf(error)
  if (!hit) return null
  const keys = Object.keys(payload).filter((k) => {
    const v = payload[k]
    const s = v === null || v === undefined ? '' : String(v)
    return s === hit.value
  })
  return keys.length > 0 ? { type: hit.type, value: hit.value, keys } : { type: hit.type, value: hit.value, keys: [] }
}

// إصلاح مشترك لخطأ نوع القيمة (22P02) في أي كتابة — insert / upsert / update.
// يعيد حمولة مُصلَحة، أو null إذا لم يبق شيء للإصلاح.
function fixTypePayload(table, payload, info, error) {
  if (isNumericTypeError(error)) {
    const numFixed = { ...payload }
    if (coerceNumericColumns(table, numFixed, info)) return numFixed
    const trimmed = { ...payload }
    if (dropEmptyStrings(trimmed)) return trimmed
  }
  let next = null
  for (const col of Object.keys(payload)) {
    if (payload[col] !== '') continue
    const t = typeOf(info, col)
    if (UUID_TYPE_RE.test(t) || TIME_TYPE_RE.test(t)) {
      if (!next) next = { ...payload }
      delete next[col]
    }
  }
  return next
}

// هل خطأ 22P02 يخص عموداً رقمياً (لا uuid)؟
function isNumericTypeError(error) {
  const text = `${(error && error.message) || ''} ${(error && error.details) || ''}`
  if (!/22P02|invalid input syntax/i.test(`${text} ${(error && error.code) || ''}`)) return false
  return /numeric|double|real|integer|bigint|float|smallint|decimal/i.test(text)
}

function isUuidTypeError(error) {
  const text = `${(error && error.message) || ''} ${(error && error.details) || ''}`
  return /uuid/i.test(text)
}

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

function fromDb(table, row) {
  if (!row) return row
  const map = FROM_DB[table] || {}
  const out = {}
  for (const key of Object.keys(row)) {
    out[map[key] || key] = row[key]
  }
  if (table === TABLES.orders) {
    out.amount = Number(out.amount) || 0
    out.test = out.test === true || out.test === 'true'
  }
  return out
}

function toDb(table, row) {
  if (!isPlainObject(row)) return row
  const map = TO_DB[table] || {}
  const out = {}
  for (const key of Object.keys(row)) {
    if (key in map) out[map[key]] = row[key]
    else out[key] = row[key]
  }
  return out
}

function snakeOf(table, name) {
  const map = TO_DB[table] || {}
  return map[name] || name
}

// ─────────────────────────────────────────────
// العميل
// ─────────────────────────────────────────────
export function isConfigured() {
  return !!(SUPABASE_URL && SUPABASE_ANON_KEY)
}

let _client = null

export function getClient() {
  if (!isConfigured()) return null
  if (_client) return _client
  try {
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 10 } },
    })
  } catch (e) {
    _client = null
  }
  return _client
}

function withTimeout(thenable, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error('انتهت مهلة الاتصال بمشروع Supabase')
      err.code = 'TIMEOUT'
      reject(err)
    }, ms)
    Promise.resolve(thenable).then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

// ─────────────────────────────────────────────
// وصف الجداول — نقرأ مخطط المشروع الفعلي (PostgREST OpenAPI) لنعرف أسماء
// الأعمدة الحقيقية وأنواعها وأيها إلزامي. هذا ما يجعل الإرسال متوافقاً مع
// جدول public.orders أياً كان شكله، بدل تخمين أعمدة قد لا توجد.
// ─────────────────────────────────────────────
let _spec = null
let _specPromise = null
const _tableInfo = new Map()

function loadSpec(force = false) {
  if (!isConfigured()) return Promise.resolve(null)
  if (_spec && !force) return Promise.resolve(_spec)
  if (_specPromise && !force) return _specPromise
  _specPromise = (async () => {
    try {
      const res = await withTimeout(
        fetch(`${SUPABASE_URL}/rest/v1/`, {
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            Accept: 'application/openapi+json',
          },
        }),
        9000,
      )
      if (!res || !res.ok) return null
      const json = await res.json()
      _spec = json || null
      return _spec
    } catch (e) {
      return null
    }
  })()
  return _specPromise
}

// يعيد { columnSet, types, required } أو null إذا تعذّر الوصف.
export async function describeTable(table, force = false) {
  const name = TABLES[table]
  if (!name) return null
  if (!force && _tableInfo.has(name)) return _tableInfo.get(name)
  const spec = await loadSpec(force)
  const def =
    spec &&
    ((spec.definitions && spec.definitions[name]) ||
      (spec.components && spec.components.schemas && spec.components.schemas[name]))
  if (!def) {
    _tableInfo.set(name, null)
    return null
  }
  const props = def.properties || {}
  const columns = Object.keys(props)
  const types = {}
  for (const key of columns) {
    const p = props[key] || {}
    types[key] = String(p.format || p.type || '')
  }
  const required = Array.isArray(def.required) ? def.required.slice() : []
  const enums = {}
  for (const key of columns) {
    const p = props[key] || {}
    if (Array.isArray(p.enum) && p.enum.length > 0) enums[key] = p.enum.slice()
  }
  const info = {
    name,
    columns,
    types,
    enums,
    required,
    columnSet: new Set(columns),
    idIsGenerated:
      types.id === 'uuid' ||
      (props.id && (props.id.default !== undefined || props.id.format === 'uuid')),
  }
  _tableInfo.set(name, info)
  return info
}

// أعمدة orders كما هي في مشروعك — تُعرض في بطاقة التشخيص.
export async function describeColumns(table, force = false) {
  const info = await describeTable(table, force)
  return info ? info.columns.slice() : null
}

// الأعمدة الرقمية فقط (اسم:نوع) — هذه هي الأعمدة التي يستقبلها الحمولة كأرقام،
// ولا يُرسل لها نص فارغ "" إطلاقاً. تُعرض في بطاقة التشخيص.
export async function describeNumericColumns(table, force = false) {
  const info = await describeTable(table, force)
  if (!info) return null
  return info.columns
    .filter((c) => isNumericColumn(table, c, info) || NUMERIC_TYPE_RE.test(typeOf(info, c)))
    .map((c) => `${c}:${typeOf(info, c) || 'numeric'}`)
}

// ─────────────────────────────────────────────
// نصوص الأخطاء — نطبع رسالة Supabase الفعلية كما هي
// ─────────────────────────────────────────────
export function errorText(error) {
  if (!error) return ''
  if (typeof error === 'string') return error
  const parts = []
  if (error.code) parts.push(`code=${error.code}`)
  if (error.message) parts.push(String(error.message))
  if (error.details) parts.push(`details=${error.details}`)
  if (error.hint) parts.push(`hint=${error.hint}`)
  // العمود الذي رفضته القاعدة (إذا عرفناه) — أوضح من نص الخطأ وحده
  if (error.culprit) parts.push(`العمود المشكوك فيه: ${error.culprit}`)
  // الحمولة الكاملة كما أُرسلت — أهم سطر للتشخيص
  if (error.payload) {
    let json = ''
    try {
      json = JSON.stringify(error.payload)
    } catch (e) {
      json = String(error.payload)
    }
    parts.push(`payload=${json}`)
    const empties = Object.keys(error.payload).filter((k) => error.payload[k] === '')
    if (empties.length > 0) parts.push(`مفاتيح بنص فارغ: ${empties.join(', ')}`)
  }
  if (parts.length === 0) return String(error)
  return parts.join(' · ')
}

function enrichError(error, table) {
  const e = new Error(error && error.message ? String(error.message) : 'write-failed')
  e.code = (error && error.code) || 'WRITE_FAILED'
  e.details = (error && error.details) || ''
  e.hint = (error && error.hint) || ''
  e.table = TABLES[table] || String(table)
  e.supabase = true
  e.raw = errorText(error)
  return e
}

function missingColumnOf(error) {
  if (!error) return null
  const text = `${error.message || ''} ${error.details || ''}`.trim()
  let m = text.match(/Could not find the '([^']+)' column/i)
  if (m) return m[1]
  m = text.match(/column "([^"]+)" of relation "[^"]+" does not exist/i)
  if (m) return m[1]
  m = text.match(/column "([^"]+)" does not exist/i)
  if (m) return m[1]
  m = text.match(/column ([A-Za-z0-9_]+) does not exist/i)
  if (m) return m[1]
  if (error.code === 'PGRST204') {
    m = text.match(/'([^']+)'/)
    if (m) return m[1]
  }
  return null
}

function notNullColumnOf(error) {
  if (!error) return null
  const text = `${error.message || ''} ${error.details || ''}`
  const m = text.match(/null value in column "([^"]+)" (?:of relation "[^"]+" )?violates not-null/i)
  return m ? m[1] : null
}

// إذا كان أحد الأعمدة من نوع enum ورفضت القاعدة القيمة، نضيف القيم
// المسموحة إلى نص الخطأ حتى تعرف بالضبط ما يجب أن يُرسل.
function enumHintOf(info, error) {
  const text = `${(error && error.message) || ''} ${(error && error.details) || ''}`
  if (!/invalid input value for enum/i.test(text)) return ''
  if (!info || !info.enums) return ''
  const parts = []
  for (const col of Object.keys(info.enums)) {
    const vals = info.enums[col]
    if (Array.isArray(vals) && vals.length > 0) parts.push(`${col} ∈ {${vals.join(', ')}}`)
  }
  return parts.length > 0 ? `القيم المسموحة: ${parts.join(' | ')}` : ''
}

function withEnumHint(info, error) {
  const hint = enumHintOf(info, error)
  if (!hint) return error
  return {
    code: error.code,
    message: error.message,
    details: [error.details, hint].filter(Boolean).join(' · '),
    hint: error.hint,
  }
}

// ─────────────────────────────────────────────
// بناء الحمولة المتوافقة مع أعمدة الجدول الفعلي
// ─────────────────────────────────────────────
const _skew = new Map() // table -> { dropped:Set, aliased:Map }

function skewFor(table) {
  let s = _skew.get(table)
  if (!s) {
    s = { dropped: new Set(), aliased: new Map(), coerced: new Set() }
    _skew.set(table, s)
  }
  if (!s.coerced) s.coerced = new Set()
  return s
}

// ماذا تغيّر في آخر كتابة (للتعريف في بطاقة التشخيص)
export function lastSkew(table) {
  const s = _skew.get(table)
  if (!s) return { dropped: [], aliased: [], coerced: [] }
  return {
    dropped: [...(s.dropped || [])],
    aliased: [...(s.aliased || new Map()).entries()],
    coerced: [...(s.coerced || [])],
  }
}

function resolveKey(table, key, info) {
  const candidates = (ALIASES[table] && ALIASES[table][key]) || [snakeOf(table, key), key]
  if (!info) return candidates[0]
  for (const c of candidates) {
    if (info.columnSet.has(c)) return c
  }
  return null
}

function buildPayload(table, row, info) {
  const skew = skewFor(table)
  const out = {}
  const source = isPlainObject(row) ? row : {}
  for (const key of Object.keys(source)) {
    const value = source[key]
    if (!info) {
      const name = snakeOf(table, key)
      out[name] = value
      continue
    }
    const target = resolveKey(table, key, info)
    if (!target) {
      skew.dropped.add(snakeOf(table, key))
      continue
    }
    if (target !== snakeOf(table, key)) skew.aliased.set(snakeOf(table, key), target)
    out[target] = value
  }
  if (info) {
    // id مُولَّد في المشروع (uuid/identity) → لا نرسله إطلاقاً.
    if (info.idIsGenerated && info.types.id === 'uuid') {
      delete out.id
      skew.dropped.add('id')
    }
    // أعمدة إلزامية غير مرسلة → قيمة افتراضية معقولة إن كانت معروفة.
    const fill = REQUIRED_FILL[table] || {}
    for (const col of info.required) {
      if (out[col] !== undefined) continue
      const fn = fill[col]
      if (typeof fn === 'function') out[col] = fn()
      else if (fill[col] !== undefined) out[col] = fill[col]
    }
  }
  // كل كتابة تمر من هنا: أرقام صحيحة دائماً، ولا "" على عمود رقمي.
  return sanitizePayload(table, out, info)
}

// ─────────────────────────────────────────────
// فحص الجاهزية — هل الجداول موجودة ومتاحة؟
// ─────────────────────────────────────────────
let _probe = null

export function probe(force = false) {
  if (!force && _probe) return _probe
  if (!isConfigured()) {
    _probe = Promise.resolve({
      ok: false,
      reason: 'no-config',
      message: 'لم تُدخل بيانات الاتصال',
      tables: { orders: false, couriers: false, settings: false },
    })
    return _probe
  }
  _probe = (async () => {
    const c = getClient()
    if (!c) {
      return {
        ok: false,
        reason: 'no-client',
        message: 'تعذّر إنشاء عميل الاتصال',
        tables: { orders: false, couriers: false, settings: false },
      }
    }
    const check = async (table) => {
      try {
        const res = await withTimeout(c.from(TABLES[table]).select('*').limit(1), 8000)
        if (res && !res.error) return { ok: true, message: '' }
        const msg = res && res.error ? errorText(res.error) : ''
        return { ok: false, message: msg }
      } catch (e) {
        return {
          ok: false,
          message: e && e.code === 'TIMEOUT' ? 'انتهت مهلة الاتصال بالمشروع' : (e && e.message) || 'network',
        }
      }
    }
    const [orders, couriers, settings, locations] = await Promise.all([
      check('orders'),
      check('couriers'),
      check('settings'),
      check('locations'),
    ])
    const ok = orders.ok && couriers.ok
    return {
      ok,
      reason: ok ? 'ready' : 'tables',
      message: orders.message || couriers.message || '',
      tables: {
        orders: orders.ok,
        couriers: couriers.ok,
        settings: settings.ok,
        locations: locations.ok,
      },
    }
  })()
  return _probe
}

// ─────────────────────────────────────────────
// القراءة
// ─────────────────────────────────────────────
function orderClause(table, order) {
  if (order) {
    const desc = String(order).startsWith('-')
    const name = desc ? String(order).slice(1) : String(order)
    return { column: snakeOf(table, name), ascending: !desc }
  }
  if (table === TABLES.orders) return { column: 'created_at', ascending: false }
  if (table === TABLES.settings) return { column: 'updated_at', ascending: true }
  return { column: 'created_at', ascending: true }
}

export async function selectRows(table, opts = {}) {
  const c = getClient()
  if (!c) throw new Error('no-client')
  const info = await describeTable(table)
  const want = info ? orderClause(table, opts.order) : null
  const column = want && info.columnSet.has(want.column) ? want.column : (info ? info.columns[0] : null)
  const ascending = want ? want.ascending : true
  let q = c.from(TABLES[table]).select('*')
  if (column) q = q.order(column, { ascending })
  const { data, error } = await withTimeout(q, 12000)
  if (error) throw enrichError(error, table)
  return (data || []).map((r) => fromDb(table, r))
}

// ─────────────────────────────────────────────
// الكتابة — تتكيّف مع أعمدة الجدول عند الفشل
// ─────────────────────────────────────────────
export async function insertRow(table, row) {
  const c = getClient()
  if (!c) throw new Error('no-client')
  const info = await describeTable(table)
  let payload = buildPayload(table, row, info)
  let lastError = null
  let returnRow = true
  let droppedEmpty = new Set()

  for (let attempt = 0; attempt < 10; attempt++) {
    // ── الفحص النهائي قبل كل محاولة إدراج: لا "" ولا null ولا NaN ──
    const clean = finalSanitize(table, payload, info)
    payload = clean.payload
    clean.droppedEmpty.forEach((k) => droppedEmpty.add(k))

    let q = c.from(TABLES[table]).insert(payload)
    if (returnRow) q = q.select('*')
    const { data, error } = await withTimeout(q, 12000)
    if (!error) {
      const saved = Array.isArray(data) && data[0] ? fromDb(table, data[0]) : null
      return { ok: true, row: saved, sent: payload }
    }
    lastError = error

    // لا صلاحية قراءة بعد الإدراج → نكتب بدون إرجاع الصف بدل فشل العملية
    if (returnRow && (error.code === '42501' || /permission denied/i.test(error.message || ''))) {
      returnRow = false
      continue
    }

    // عمود غير موجود في المشروع → نحذفه ونعيد المحاولة
    const missing = missingColumnOf(error)
    if (missing && Object.prototype.hasOwnProperty.call(payload, missing)) {
      delete payload[missing]
      skewFor(table).dropped.add(missing)
      continue
    }
    // عمود إلزامي لم نرسله → نملأ قيمة افتراضية إن عرفناها
    const missingNull = notNullColumnOf(error)
    if (missingNull && payload[missingNull] === undefined) {
      // كان نصاً فارغاً فأُسقط في الفحص النهائي → نص فارغ مقبول لعمود نصي
      if (droppedEmpty.has(missingNull)) {
        payload = { ...payload, [missingNull]: '' }
        continue
      }
      const fill = REQUIRED_FILL[table] || {}
      if (typeof fill[missingNull] === 'function') {
        payload = { ...payload, [missingNull]: fill[missingNull]() }
        continue
      }
      if (fill[missingNull] !== undefined) {
        payload = { ...payload, [missingNull]: fill[missingNull] }
        continue
      }
    }
    // 22P02 — القيمة لا تطابق نوع العمود (رقم / uuid / وقت)
    if (
      error.code === '22P02' ||
      /invalid input syntax/i.test(`${error.message || ''} ${error.details || ''}`)
    ) {
      // (أ) عمود رقمي ← نحوّل كل الأعمدة الرقمية إلى أرقام، ثم نُسقط أي ""
      if (isNumericTypeError(error)) {
        if (coerceNumericColumns(table, payload, info)) continue
        if (dropEmptyStrings(payload)) {
          skewFor(table).dropped.add('""')
          continue
        }
        // العمود الذي رفضته القاعدة لم نعرف اسمه من المخطط → نجده من نص
        // الخطأ نفسه ونحوّله إلى رقم 0 (أو رقم صالح) ونعيد المحاولة.
        const off = offendingKeys(payload, error)
        if (off && off.keys.length > 0) {
          for (const k of off.keys) {
            payload[k] = toNumber(payload[k])
            skewFor(table).coerced.add(k)
          }
          continue
        }
        if (off && off.value === '' && Object.keys(payload).every((k) => String(payload[k]) !== '')) {
          // لا يوجد أي نص فارغ في الحمولة — فالسبب عمود افتراضي في الجدول.
          skewFor(table).dropped.add('نص فارغ في القيمة الافتراضية للعمود')
        }
      }
      // (ب) عمود uuid/timestamp بقيمة فارغة ← نحذف القيمة بدل إرسال ""
      let emptied = false
      for (const col of Object.keys(payload)) {
        if (payload[col] === '' && (UUID_TYPE_RE.test(typeOf(info, col)) || TIME_TYPE_RE.test(typeOf(info, col)))) {
          delete payload[col]
          emptied = true
        }
      }
      if (emptied) continue
      // (ج) معرّف نصّي في مشروع يتوقّع uuid ← نحذفه ونترك القاعدة تولّده
      if (payload.id !== undefined) {
        delete payload.id
        skewFor(table).dropped.add('id')
        continue
      }
    }
    lastError = withEnumHint(info, error)
    break
  }

  // نرفق الحمولة المرسلة فعلاً بنص الخطأ حتى نرى أي مفتاح سبّب الرفض.
  const err = enrichError(lastError, table)
  err.payload = { ...payload }
  const off = offendingKeys(payload, lastError)
  if (off && off.keys.length > 0) err.culprit = off.keys.join(', ')
  throw err
}

export async function upsertRow(table, row) {
  const c = getClient()
  if (!c) throw new Error('no-client')
  const info = await describeTable(table)
  let payload = buildPayload(table, row, info)
  let lastError = null

  for (let attempt = 0; attempt < 8; attempt++) {
    // لا "" ولا null ولا NaN قبل أي كتابة
    payload = finalSanitize(table, payload, info).payload
    const { data, error } = await withTimeout(
      c.from(TABLES[table]).upsert(payload, { onConflict: 'id' }).select('*'),
      12000,
    )
    if (!error) {
      const saved = Array.isArray(data) && data[0] ? fromDb(table, data[0]) : null
      return { ok: true, row: saved, sent: payload }
    }
    lastError = error
    const missing = missingColumnOf(error)
    if (missing && Object.prototype.hasOwnProperty.call(payload, missing)) {
      delete payload[missing]
      skewFor(table).dropped.add(missing)
      continue
    }
    const missingNull = notNullColumnOf(error)
    if (missingNull && payload[missingNull] === undefined) {
      const fill = REQUIRED_FILL[table] || {}
      if (typeof fill[missingNull] === 'function') {
        payload = { ...payload, [missingNull]: fill[missingNull]() }
        continue
      }
    }
    const typeFixed = fixTypePayload(table, payload, info, error)
    if (typeFixed) {
      payload = typeFixed
      continue
    }
    lastError = withEnumHint(info, error)
    break
  }

  const err = enrichError(lastError, table)
  err.payload = { ...payload }
  const off = offendingKeys(payload, lastError)
  if (off && off.keys.length > 0) err.culprit = off.keys.join(', ')
  throw err
}

// يعيد true إذا تغيّر صف واحد على الأقل — تمرير expect يجعل التحديث
// مشروطاً بالحالة القديمة (نفس سلوك «اعتماد الشرط» في القاعدة المُدارة).
export async function updateRow(table, id, patch, expect) {
  const c = getClient()
  if (!c) throw new Error('no-client')
  const info = await describeTable(table)
  let payload = buildPayload(table, patch, info)
  let lastError = null

  for (let attempt = 0; attempt < 6; attempt++) {
    // لا "" ولا null ولا NaN قبل أي تحديث (مثال: accepted_at فارغ)
    payload = finalSanitize(table, payload, info).payload
    let q = c.from(TABLES[table]).update(payload).eq('id', id)
    if (expect) {
      for (const key of Object.keys(expect)) {
        const col = resolveKey(table, key, info) || snakeOf(table, key)
        q = q.eq(col, expect[key])
      }
    }
    const { data, error } = await withTimeout(q.select('id'), 12000)
    if (!error) return (data || []).length > 0
    lastError = error
    const missing = missingColumnOf(error)
    if (missing && Object.prototype.hasOwnProperty.call(payload, missing)) {
      delete payload[missing]
      skewFor(table).dropped.add(missing)
      continue
    }
    const typeFixed = fixTypePayload(table, payload, info, error)
    if (typeFixed) {
      payload = typeFixed
      continue
    }
    lastError = withEnumHint(info, error)
    break
  }

  const err = enrichError(lastError, table)
  err.payload = { ...payload }
  const off = offendingKeys(payload, lastError)
  if (off && off.keys.length > 0) err.culprit = off.keys.join(', ')
  throw err
}

// ─────────────────────────────────────────────
// كتابة موقع مندوب في courier_locations مباشرة — بغضّ النظر عن نتيجة فحص
// الإقلاع. لا نُرسل أبداً "" أو null أو NaN لعمود lat/lng: الإحداثيات تمر
// عبر Number()، وأي قيمة غير صالحة ترفض العملية بدل إرسالها.
// لا يوجد مفتاح أساسي معروف مسبقاً (قد يكون uuid تولّده القاعدة)، لذلك:
//   تحديث الصف الموجود (بمعرّفه بعد أول إدراج، ثم courier_id، ثم id)
//   وإن لم يوجد صف → إدراج صف جديد. صف واحد لكل مندوب.
// ─────────────────────────────────────────────
const _locRowIds = new Map() // courierId → معرّف الصف في courier_locations

export function forgetLocationRow(courierId) {
  _locRowIds.delete(courierId)
}

export async function writeLocationRow(courierId, rowIn) {
  const c = getClient()
  if (!c) throw new Error('no-client')
  if (!courierId) {
    const e = new Error('no courier id')
    e.code = 'NO_COURIER'
    throw e
  }
  const info = await describeTable('locations')
  const cleaned = buildPayload('locations', rowIn, info)
  delete cleaned.id

  // lat/lng: أرقام فقط — لا نص فارغ ولا NaN.
  for (const col of ['lat', 'lng']) {
    const n = Number(cleaned[col])
    if (!Number.isFinite(n) || (col === 'lat' && Math.abs(n) > 90) || (col === 'lng' && Math.abs(n) > 180)) {
      const e = new Error('إحداثيات غير صالحة')
      e.code = 'BAD_COORDS'
      throw e
    }
    cleaned[col] = n
  }
  // تعذّر قراءة المخطط → نُرسل الاسمين الشائعين لعمود الوقت؛ محاولة إعادة
  // واحدة تُسقط غير الموجود منهما.
  if (!info && cleaned.location_updated_at && cleaned.updated_at === undefined) {
    cleaned.updated_at = cleaned.location_updated_at
  }

  // تنفيذ عملية مع تنظيف الأعمدة غير الموجودة في الجدول فعلاً.
  const run = async (make) => {
    let last = null
    for (let i = 0; i < 5; i++) {
      const res = await withTimeout(make({ ...cleaned }), 14000)
      if (!res.error) return res
      last = res
      const missing = missingColumnOf(res.error)
      if (missing && Object.prototype.hasOwnProperty.call(cleaned, missing)) {
        delete cleaned[missing]
        skewFor('locations').dropped.add(missing)
        continue
      }
      return res
    }
    return last
  }

  const knownId = _locRowIds.get(courierId)
  const keys = []
  if (knownId) keys.push({ column: 'id', value: knownId })
  const courierIdCol = info && info.columnSet.has('courier_id') ? 'courier_id' : resolveKey('locations', 'courierId', info)
  if (courierIdCol && cleaned[courierIdCol] !== undefined) {
    keys.push({ column: courierIdCol, value: cleaned[courierIdCol] })
  }
  if (cleaned.courier_name) keys.push({ column: 'courier_name', value: cleaned.courier_name })
  if (keys.length === 0) keys.push({ column: 'id', value: courierId })

  let lastError = null
  for (const key of keys) {
    const res = await run((payload) =>
      c.from(TABLES.locations).update(payload).eq(key.column, key.value).select('*'),
    )
    if (res && res.error) {
      lastError = res.error
      continue
    }
    const rows = (res && res.data) || []
    if (rows.length > 0) {
      const saved = fromDb('locations', rows[0])
      if (saved && saved.id) _locRowIds.set(courierId, saved.id)
      return { ok: true, row: saved, created: false }
    }
    break // لا صف بهذا المفتاح → نُنشئ صفاً جديداً
  }

  const ins = await run((payload) => c.from(TABLES.locations).insert(payload).select('*'))
  if (ins && !ins.error) {
    const saved = Array.isArray(ins.data) && ins.data[0] ? fromDb('locations', ins.data[0]) : null
    if (saved && saved.id) _locRowIds.set(courierId, saved.id)
    return { ok: true, row: saved, created: true }
  }
  throw enrichError((ins && ins.error) || lastError, 'locations')
}

export async function deleteRow(table, id) {
  const c = getClient()
  if (!c) throw new Error('no-client')
  const { error } = await withTimeout(c.from(TABLES[table]).delete().eq('id', id), 12000)
  if (error) throw enrichError(error, table)
}

// ─────────────────────────────────────────────
// الاشتراك اللحظي (Realtime) — قناة واحدة لكل جدول، مشتركة بين الشاشات
// ─────────────────────────────────────────────
const subscriptions = new Map()
// حالة القناة لكل جدول: 'idle' | 'connecting' | 'joined' | 'error'
const _rtState = new Map()
let _rtSeq = 0

export function realtimeStatus(table) {
  return _rtState.get(table) || 'idle'
}

export function subscribe(table, onChange) {
  const c = getClient()
  if (!c || typeof onChange !== 'function') return () => {}
  let entry = subscriptions.get(table)
  if (!entry) {
    const listeners = new Set()
    let channel = null
    // اسم قناة فريد لكل جلسة — يمنع تعارض القنوات القديمة بعد إعادة الاتصال
    // (Supabase يرفض إضافة postgres_changes لقناة مشتركة مسبقاً).
    const name = `bayt-fakhama-${table}-rt-${Date.now()}-${++_rtSeq}`
    try {
      channel = c.channel(name)
      for (const event of ['INSERT', 'UPDATE', 'DELETE']) {
        channel = channel.on(
          'postgres_changes',
          { event, schema: 'public', table: TABLES[table] },
          (payload) => {
            for (const fn of listeners) {
              try {
                fn(payload)
              } catch (e) {
                /* a listener must never break the channel */
              }
            }
          },
        )
      }
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') _rtState.set(table, 'joined')
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED')
          _rtState.set(table, 'error')
        else _rtState.set(table, 'connecting')
      })
    } catch (e) {
      channel = null
      _rtState.set(table, 'error')
    }
    entry = { channel, listeners }
    subscriptions.set(table, entry)
  }
  entry.listeners.add(onChange)
  return () => {
    const current = subscriptions.get(table)
    if (!current) return
    current.listeners.delete(onChange)
    if (current.listeners.size === 0) {
      try {
        if (current.channel) c.removeChannel(current.channel)
      } catch (e) {
        /* ignore */
      }
      subscriptions.delete(table)
      _rtState.delete(table)
    }
  }
}

// ─────────────────────────────────────────────
// مخطط الجداول المطلوب في مشروع Supabase (يُنسخ من بطاقة «الاتصال السحابي»)
// ─────────────────────────────────────────────
export const SCHEMA_SQL = `-- جداول نظام سِراج — تُنفَّذ مرة واحدة في SQL Editor
create table if not exists couriers (
  id text primary key,
  name text not null,
  phone text,
  created_at timestamptz default now()
);

create table if not exists orders (
  id text primary key,
  code text,
  courier_id text,
  courier_name text,
  customer text,
  phone text,
  area text,
  payment text,
  amount numeric default 0,
  items text,
  status text default 'assigned',
  test boolean default false,
  assigned_at timestamptz,
  accepted_at timestamptz,
  picked_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists settings (
  id text primary key,
  kind text,
  tone_id text,
  audio_url text,
  name text,
  updated_at timestamptz default now()
);

-- سياسات الوصول (RLS) — التطبيق يعمل بمفتاح publishable فقط
alter table couriers enable row level security;
alter table orders enable row level security;
alter table settings enable row level security;

drop policy if exists "siraj all" on couriers;
drop policy if exists "siraj all" on orders;
drop policy if exists "siraj all" on settings;

create policy "siraj all" on couriers for all using (true) with check (true);
create policy "siraj all" on orders for all using (true) with check (true);
create policy "siraj all" on settings for all using (true) with check (true);

-- جدول المواقع الحيّة للمناديب (خريطة لوحة الإدارة)
create table if not exists courier_locations (
  id uuid primary key default gen_random_uuid(),
  courier_id text,
  courier_name text,
  order_id text,
  order_code text,
  status text,
  lat double precision,
  lng double precision,
  accuracy double precision,
  updated_at timestamptz default now()
);

-- إن كان الجدول منشأً مسبقاً بشكل مختلف تُضاف الأعمدة الناقصة فقط
alter table courier_locations add column if not exists order_id text;
alter table courier_locations add column if not exists updated_at timestamptz default now();

alter table courier_locations enable row level security;
drop policy if exists "siraj all" on courier_locations;
create policy "siraj all" on courier_locations for all using (true) with check (true);

-- تفعيل التحديث اللحظي على الجداول الثلاثة
alter publication supabase_realtime add table couriers;
alter publication supabase_realtime add table orders;
alter publication supabase_realtime add table settings;
alter publication supabase_realtime add table courier_locations;`
