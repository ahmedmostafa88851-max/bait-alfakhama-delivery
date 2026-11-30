import { useEffect, useRef, useState } from 'react'

/**
 * CourierMap — خريطة مناديب مخصّصة (Leaflet + OpenStreetMap)
 * علامات ذهبية عالية الوضوح، تحديث ناعم للمواقع بدون وميض،
 * وملاءمة تلقائية للإطار عند وصول مندوب جديد أو عند طلب التحديث.
 */

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
const STYLE_ID = 'bf-courier-map-styles'

let cssLoaded = false
function ensureLeafletCSS() {
  if (cssLoaded) return
  if (document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
    cssLoaded = true
    return
  }
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = LEAFLET_CSS
  document.head.appendChild(link)
  cssLoaded = true
}

function ensureMapStyles() {
  if (typeof document === 'undefined') return
  if (document.getElementById(STYLE_ID)) return
  const el = document.createElement('style')
  el.id = STYLE_ID
  el.textContent = `
.bf-pin-wrap{background:none !important;border:0 !important}
.bf-pin{position:relative;width:40px;height:48px;display:block;filter:drop-shadow(0 6px 10px rgba(0,0,0,.5))}
.bf-pin__head{position:absolute;left:20px;top:19px;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:999px;display:grid;place-items:center;border:2px solid rgba(12,12,15,.92);background:linear-gradient(150deg,var(--pin-a),var(--pin-b));z-index:2}
.bf-pin__tail{position:absolute;left:20px;top:30px;width:13px;height:13px;margin-left:-6.5px;transform:rotate(45deg);border-radius:2px;background:linear-gradient(150deg,var(--pin-a),var(--pin-b));z-index:1}
.bf-pin__pulse{position:absolute;left:20px;top:19px;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:999px;background:rgba(74,222,128,.30);animation:bfPinPulse 2.2s ease-out infinite;z-index:0}
@keyframes bfPinPulse{0%{transform:scale(.55);opacity:.9}100%{transform:scale(1.75);opacity:0}}
.bf-map-popup .leaflet-popup-content-wrapper{background:#141419;color:#ece9e2;border:1px solid rgba(212,175,55,.32);border-radius:14px;box-shadow:0 14px 34px rgba(0,0,0,.6)}
.bf-map-popup .leaflet-popup-content{margin:10px 12px;font-family:inherit;line-height:1.5}
.bf-map-popup .leaflet-popup-tip{background:#141419;border:1px solid rgba(212,175,55,.32);box-shadow:none}
.bf-map-popup .leaflet-popup-close-button{color:#8f8b80 !important}
.bf-map-tip{background:#141419 !important;color:#ece9e2 !important;border:1px solid rgba(212,175,55,.3) !important;font-size:11px !important;border-radius:8px !important;box-shadow:0 8px 20px rgba(0,0,0,.5) !important;padding:5px 8px !important}
.bf-map-tip:before{display:none !important}

/* علامة المطعم/المطبخ — ثابتة، ذهبية ببنية داكنة، مميّزة عن علامات المناديب */
.bf-rest-wrap{background:none !important;border:0 !important}
.bf-rest{position:relative;width:46px;height:56px;display:block;filter:drop-shadow(0 7px 13px rgba(0,0,0,.58))}
.bf-rest__head{position:absolute;left:23px;top:23px;width:42px;height:42px;margin:-21px 0 0 -21px;border-radius:13px;display:grid;place-items:center;border:2.5px solid #d4af37;background:linear-gradient(150deg,#2a2519,#0c0c0f);z-index:2}
.bf-rest__tail{position:absolute;left:23px;top:34px;width:14px;height:14px;margin-left:-7px;transform:rotate(45deg);border-radius:2px;border-right:2.5px solid #d4af37;border-bottom:2.5px solid #d4af37;background:#12100b;z-index:1}
.bf-rest__ring{position:absolute;left:23px;top:23px;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:999px;border:1.5px solid rgba(212,175,55,.42);background:radial-gradient(circle,rgba(212,175,55,.20),rgba(212,175,55,0) 70%);z-index:0}
`
  document.head.appendChild(el)
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  })
}

function isValidLatLng(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false
  if (lat === 0 && lng === 0) return false
  return true
}

// مدة توقّف التتبّع التلقائي بعد أن يحرّك المستخدم الخريطة بنفسه
const MANUAL_HOLD_MS = 12000

function sameLatLng(a, b) {
  if (!a || !b) return false
  return Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7
}

// هل النقطة داخل الجزء المرئي من الخريطة؟ (يُستخدم لتحريك ناعم دون إزعاج)
function isInView(map, lat, lng, ratio = 0.75) {
  try {
    const size = map.getSize()
    const p = map.latLngToContainerPoint([lat, lng])
    const mx = (size.x * (1 - ratio)) / 2
    const my = (size.y * (1 - ratio)) / 2
    return p.x >= mx && p.x <= size.x - mx && p.y >= my && p.y <= size.y - my
  } catch {
    return true
  }
}

function buildIcon(L, m) {
  const fresh = !!m.fresh
  const a = fresh ? '#f9e7ab' : '#a5a5ad'
  const b = fresh ? '#d4af37' : '#5c5c66'
  const pulse = fresh ? '<span class="bf-pin__pulse"></span>' : ''
  const html = `<div class="bf-pin" style="--pin-a:${a};--pin-b:${b}">${pulse}<span class="bf-pin__tail"></span><span class="bf-pin__head"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#0c0c0f" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17h2"/><path d="M19 17h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M9 17h6"/><path d="M5 17H3V9l3-4h8l4 6h3v6h-2"/></svg></span></div>`
  return L.divIcon({
    html,
    className: 'bf-pin-wrap',
    iconSize: [40, 48],
    iconAnchor: [20, 42],
    popupAnchor: [0, -40],
    tooltipAnchor: [0, -38],
  })
}

function buildRestaurantIcon(L) {
  const html = `<div class="bf-rest"><span class="bf-rest__ring"></span><span class="bf-rest__tail"></span><span class="bf-rest__head"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="#f0d488" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16"/><path d="M5 10V7l2-2h10l2 2v3"/><path d="M6 10v8"/><path d="M18 10v8"/><path d="M4 21h16"/><path d="M9 14h6"/></svg></span></div>`
  return L.divIcon({
    html,
    className: 'bf-rest-wrap',
    iconSize: [46, 56],
    iconAnchor: [23, 49],
    popupAnchor: [0, -46],
    tooltipAnchor: [0, -44],
  })
}

function restaurantPopupHtml(name) {
  return `<div style="direction:rtl;text-align:right;min-width:172px"><div style="font-weight:800;font-size:13px;color:#f4f1e8">${esc(
    name || 'مطاعم ومطابخ بيت الفخامة',
  )}</div><div style="display:inline-block;margin-top:7px;font-size:10.5px;font-weight:700;padding:2.5px 9px;border-radius:999px;background:rgba(212,175,55,.16);border:1px solid rgba(212,175,55,.45);color:#e9d494">المطبخ الرئيسي</div></div>`
}

function tooltipText(m) {
  return [m.name, m.orderCode ? `#${m.orderCode}` : '', m.statusLabel]
    .filter(Boolean)
    .map(esc)
    .join(' • ')
}

function popupHtml(m) {
  const badge = m.statusLabel
    ? `<div style="margin-top:7px;display:inline-block;font-size:10.5px;font-weight:700;padding:2.5px 9px;border-radius:999px;background:rgba(212,175,55,.15);border:1px solid rgba(212,175,55,.42);color:#e9d494">${esc(
        m.statusLabel,
      )}</div>`
    : ''
  const code = m.orderCode
    ? `<div style="font-size:11px;color:#b9b3a5;margin-top:3px">الطلب <span dir="ltr" style="color:#e6cd7a;font-weight:700">${esc(
        m.orderCode,
      )}</span></div>`
    : '<div style="font-size:11px;color:#8f8b80;margin-top:3px">بدون طلب مرتبط</div>'
  const age = m.ageText
    ? `<div style="font-size:10px;color:#8f8b80;margin-top:7px">آخر تحديث موقع: ${esc(m.ageText)}</div>`
    : ''
  return `<div style="direction:rtl;text-align:right;min-width:168px"><div style="font-weight:700;font-size:13px;color:#f4f1e8">${esc(
    m.name || 'مندوب',
  )}</div>${code}${badge}${age}</div>`
}

export default function CourierMap({
  markers = [],
  restaurant = null,
  center = [28.3835, 36.5662],
  zoom = 12,
  fitSignal = 0,
  className = '',
  style = {},
}) {
  const holderRef = useRef(null)
  const mapRef = useRef(null)
  const layerRef = useRef(null)
  const pinsRef = useRef(new Map())
  const restRef = useRef(null)
  const holdUntilRef = useRef(0)
  const [L, setL] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    ensureLeafletCSS()
    ensureMapStyles()
    let alive = true
    import('leaflet')
      .then((mod) => {
        if (alive) setL(mod.default || mod)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  // تهيئة الخريطة مرة واحدة
  useEffect(() => {
    if (!L || !holderRef.current || mapRef.current) return

    const map = L.map(holderRef.current, {
      zoomControl: true,
      scrollWheelZoom: true,
      attributionControl: true,
    }).setView(center, zoom)

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map)

    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    setReady(true)

    // تفاعل يدوي (سحب/تكبير) ⇒ إيقاف التتبّع التلقائي مؤقتاً كي لا تُنتزع الخريطة
    const holdView = () => {
      holdUntilRef.current = Date.now() + MANUAL_HOLD_MS
    }
    map.on('dragstart', holdView)
    map.on('zoomstart', holdView)
    map.on('mousedown', holdView)

    const t = setTimeout(() => {
      try {
        map.invalidateSize()
      } catch {
        /* ignore */
      }
    }, 220)

    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        try {
          map.invalidateSize()
        } catch {
          /* ignore */
        }
      })
      ro.observe(holderRef.current)
    }

    return () => {
      clearTimeout(t)
      if (ro) ro.disconnect()
      try {
        map.remove()
      } catch {
        /* ignore */
      }
      mapRef.current = null
      layerRef.current = null
      pinsRef.current.clear()
      restRef.current = null
      setReady(false)
    }
  }, [L]) // eslint-disable-line react-hooks/exhaustive-deps

  // ملاءمة الإطار على العلامات النشطة — يدوية فقط عند الطلب أو وصول مندوب جديد
  function fitToPins() {
    const map = mapRef.current
    if (!map || !L) return
    const pts = []
    pinsRef.current.forEach((pin) => {
      try {
        const ll = pin.getLatLng()
        if (ll && isValidLatLng(ll.lat, ll.lng)) pts.push(ll)
      } catch {
        /* ignore */
      }
    })
    // لا يوجد مندوب نشط ⇒ يُؤطَّر على المطعم ليبقى مرجعاً مرئياً دائماً
    if (!pts.length) {
      const r = restRef.current
      const rl = r ? Number(r.lat) : NaN
      const rg = r ? Number(r.lng) : NaN
      if (isValidLatLng(rl, rg)) {
        try {
          map.setView([rl, rg], 15, { animate: true })
        } catch {
          /* ignore */
        }
      }
      return
    }
    try {
      if (pts.length === 1) {
        map.setView(pts[0], 15, { animate: true })
      } else {
        map.fitBounds(L.latLngBounds(pts).pad(0.3), { maxZoom: 15, animate: true })
      }
    } catch {
      /* ignore */
    }
  }

  // إنشاء/تحريك العلامات بدون مسح الطبقة (حركة ناعمة بلا وميض)
  useEffect(() => {
    if (!L || !ready || !mapRef.current || !layerRef.current) return

    const layer = layerRef.current
    const pins = pinsRef.current
    const map = mapRef.current
    const wanted = new Set()
    let addedNew = false
    let followTo = null

    // منطقة قريبة من مركز الخريطة لا تستدعي تحريكاً — المندوب يتحرك داخلها بسلاسة
    const mayFollow = () => Date.now() > holdUntilRef.current

    markers.forEach((m) => {
      const lat = Number(m.lat)
      const lng = Number(m.lng)
      if (!isValidLatLng(lat, lng)) return

      const key = String(m.id != null ? m.id : `${lat.toFixed(5)},${lng.toFixed(5)}`)
      wanted.add(key)

      const existing = pins.get(key)
      if (existing) {
        // ١) تحديث الإحداثيات فوراً (حركة ناعمة بلا وميض وبلا إعادة رسم الطبقة)
        existing.setLatLng([lat, lng])
        // ٢) تحديث البطاقة والنص المصاحب (الحالة من orders + وقت آخر تحديث) فوراً
        existing.setPopupContent(popupHtml(m))
        existing.setTooltipContent(tooltipText(m))
        existing.setZIndexOffset(m.fresh ? 900 : 0)
        if (existing._bfFresh !== !!m.fresh) {
          existing.setIcon(buildIcon(L, m))
          existing._bfFresh = !!m.fresh
        }

        // ٣) وصول تحديث موقع جديد لطلب نشط ⇒ تحريك ناعم للخريطة عند الحاجة
        const at = String(m.at || '')
        const moved = !sameLatLng(existing._bfLatLng, [lat, lng])
        const isNewReading = !!at && at !== existing._bfAt
        existing._bfAt = at
        existing._bfLatLng = [lat, lng]
        if (isNewReading && moved && m.fresh && map && mayFollow()) {
          if (pins.size <= 1 || !isInView(map, lat, lng, 0.7)) {
            followTo = [lat, lng]
          }
        }
      } else {
        const pin = L.marker([lat, lng], {
          icon: buildIcon(L, m),
          riseOnHover: true,
          keyboard: false,
          title: `${m.name || 'مندوب'}${m.orderCode ? ` — ${m.orderCode}` : ''}`,
        })
        pin._bfFresh = !!m.fresh
        pin.bindPopup(popupHtml(m), {
          className: 'bf-map-popup',
          direction: 'rtl',
          autoPan: true,
          maxWidth: 240,
        })
        pin.bindTooltip(tooltipText(m), {
          className: 'bf-map-tip',
          direction: 'rtl',
          offset: [0, -34],
          opacity: 0.96,
        })
        pin.addTo(layer)
        pin._bfAt = String(m.at || '')
        pin._bfLatLng = [lat, lng]
        pin.setZIndexOffset(m.fresh ? 900 : 0)
        pins.set(key, pin)
        addedNew = true
      }
    })

    // إزالة العلامات التي لم تعد نشطة (طلب مُسلّم أو موقع انقطاع)
    pins.forEach((pin, key) => {
      if (!wanted.has(key)) {
        try {
          pin.remove()
        } catch {
          /* ignore */
        }
        pins.delete(key)
      }
    })

    if (followTo && map) {
      // panTo لا يغيّر التكبير — يبقى تحكّم المستخدم بالتكبير كما هو
      try {
        map.panTo(followTo, { animate: true, duration: 0.75 })
      } catch {
        /* ignore */
      }
    }

    if (addedNew) {
      const t = setTimeout(fitToPins, 140)
      return () => clearTimeout(t)
    }
  }, [L, ready, markers]) // eslint-disable-line react-hooks/exhaustive-deps

  // علامة المطعم/المطبخ — ثابتة لا تختفي مع تحديثات المواقع ولا تُحسب في عدّاد المناديب
  useEffect(() => {
    if (!L || !ready || !mapRef.current || !layerRef.current) return
    const map = mapRef.current
    const layer = layerRef.current
    const lat = restaurant ? Number(restaurant.lat) : NaN
    const lng = restaurant ? Number(restaurant.lng) : NaN
    const valid = isValidLatLng(lat, lng)
    const name = (restaurant && restaurant.name) || 'مطاعم ومطابخ بيت الفخامة'

    if (!valid) {
      if (restRef.current) {
        try {
          restRef.current.remove()
        } catch {
          /* ignore */
        }
        restRef.current = null
      }
      return
    }

    const existing = restRef.current
    if (existing) {
      try {
        existing.setLatLng([lat, lng])
        existing.setPopupContent(restaurantPopupHtml(name))
        existing.setTooltipContent(esc(name))
        return
      } catch {
        /* fall through and rebuild */
      }
    }

    const marker = L.marker([lat, lng], {
      icon: buildRestaurantIcon(L),
      keyboard: false,
      title: name,
      riseOnHover: true,
    })
    marker.bindPopup(restaurantPopupHtml(name), {
      className: 'bf-map-popup',
      direction: 'rtl',
      autoPan: true,
      maxWidth: 240,
    })
    marker.bindTooltip(`${esc(name)} — المطبخ الرئيسي`, {
      className: 'bf-map-tip',
      direction: 'rtl',
      offset: [0, -40],
      opacity: 0.96,
    })
    // يبقى أسفل علامات المناديب الحيّة كي لا يحجبها
    marker.setZIndexOffset(-500)
    marker.addTo(layer)
    restRef.current = marker

    // عند أول ظهور وبلا مناديب نشطين ⇒ اجعل المطعم هو مركز الخريطة
    if (pinsRef.current.size === 0) {
      try {
        map.setView([lat, lng], 15, { animate: true })
      } catch {
        /* ignore */
      }
    }
  }, [L, ready, restaurant && restaurant.lat, restaurant && restaurant.lng, restaurant && restaurant.name]) // eslint-disable-line react-hooks/exhaustive-deps

  // زر «تحديث» ⇒ إعادة ملاءمة الإطار فوراً (مع إلغاء توقّف التتبّع)
  useEffect(() => {
    if (!ready || !fitSignal) return
    holdUntilRef.current = 0
    const t = setTimeout(fitToPins, 80)
    return () => clearTimeout(t)
  }, [fitSignal, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  const mapStyle = {
    width: '100%',
    height: '300px',
    ...style,
  }

  return <div ref={holderRef} className={className} style={mapStyle} />
}
