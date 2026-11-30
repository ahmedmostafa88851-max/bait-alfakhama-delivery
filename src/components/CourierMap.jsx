import { useEffect, useRef, useState } from 'react'

/**
 * CourierMap — خريطة مناديب مخصّصة (Leaflet + OpenStreetMap)
 * علامات سيارات للمناديب، ضغط مباشر على السيارة لفتح بيانات المندوب،
 * وتحديث ناعم للمواقع بدون وميض.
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
.bf-car-wrap{background:none !important;border:0 !important}
.bf-car{position:relative;width:44px;height:44px;display:grid;place-items:center;cursor:pointer;filter:drop-shadow(0 6px 12px rgba(0,0,0,.55));transition:transform .16s ease}
.bf-car:hover{transform:scale(1.08)}
.bf-car__body{position:relative;width:36px;height:36px;border-radius:12px;display:grid;place-items:center;border:2px solid rgba(12,12,15,.92);background:linear-gradient(155deg,var(--car-a),var(--car-b));z-index:2}
.bf-car__pulse{position:absolute;inset:0;border-radius:14px;background:rgba(74,222,128,.28);animation:bfCarPulse 2.1s ease-out infinite;z-index:1}
@keyframes bfCarPulse{0%{transform:scale(.82);opacity:.9}100%{transform:scale(1.45);opacity:0}}
.bf-map-popup .leaflet-popup-content-wrapper{background:#141419;color:#ece9e2;border:1px solid rgba(212,175,55,.32);border-radius:14px;box-shadow:0 14px 34px rgba(0,0,0,.6)}
.bf-map-popup .leaflet-popup-content{margin:10px 12px;font-family:inherit;line-height:1.5}
.bf-map-popup .leaflet-popup-tip{background:#141419;border:1px solid rgba(212,175,55,.32);box-shadow:none}
.bf-map-popup .leaflet-popup-close-button{color:#8f8b80 !important}
.bf-map-tip{background:#141419 !important;color:#ece9e2 !important;border:1px solid rgba(212,175,55,.3) !important;font-size:11px !important;border-radius:8px !important;box-shadow:0 8px 20px rgba(0,0,0,.5) !important;padding:5px 8px !important}
.bf-map-tip:before{display:none !important}

/* علامة المطعم/المطبخ — ثابتة ومميّزة */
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

const MANUAL_HOLD_MS = 12000

function sameLatLng(a, b) {
  if (!a || !b) return false
  return Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7
}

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

function buildCarIcon(L, m) {
  const fresh = !!m.fresh
  const a = fresh ? '#86efac' : '#f2d06b'
  const b = fresh ? '#22c55e' : '#c59b27'
  const pulse = fresh ? '<span class="bf-car__pulse"></span>' : ''
  const html = `
    <div class="bf-car" style="--car-a:${a};--car-b:${b}">
      ${pulse}
      <span class="bf-car__body">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#0c0c0f" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/>
          <circle cx="7" cy="17" r="2"/>
          <path d="M9 17h6"/>
          <circle cx="17" cy="17" r="2"/>
        </svg>
      </span>
    </div>
  `
  return L.divIcon({
    html,
    className: 'bf-car-wrap',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [0, -20],
    tooltipAnchor: [0, -18],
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
  const phoneLine = m.phone && m.phone !== '—'
    ? `<div style="font-size:11px;color:#e6cd7a;margin-top:4px" dir="ltr">${esc(m.phone)}</div>`
    : ''
  const code = m.orderCode
    ? `<div style="font-size:11px;color:#b9b3a5;margin-top:3px">الطلب <span dir="ltr" style="color:#e6cd7a;font-weight:700">${esc(
        m.orderCode,
      )}</span></div>`
    : '<div style="font-size:11px;color:#8f8b80;margin-top:3px">بدون طلب مرتبط</div>'
  const age = m.ageText
    ? `<div style="font-size:10px;color:#8f8b80;margin-top:6px">الحالة: ${esc(m.ageText)}</div>`
    : ''
  return `<div style="direction:rtl;text-align:right;min-width:175px"><div style="font-weight:700;font-size:13px;color:#f4f1e8">${esc(
    m.name || 'مندوب',
  )}</div>${phoneLine}${code}${badge}${age}</div>`
}

export default function CourierMap({
  markers = [],
  restaurant = null,
  center = [28.3835, 36.5662],
  zoom = 12,
  fitSignal = 0,
  onSelectMarker = null,
  className = '',
  style = {},
}) {
  const holderRef = useRef(null)
  const mapRef = useRef(null)
  const layerRef = useRef(null)
  const pinsRef = useRef(new Map())
  const restRef = useRef(null)
  const holdUntilRef = useRef(0)
  const selectCbRef = useRef(onSelectMarker)
  const [L, setL] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    selectCbRef.current = onSelectMarker
  }, [onSelectMarker])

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
    if (!pts.length) {
      const r = restRef.current
      const rl = r ? Number(r.lat) : NaN
      const rg = r ? Number(r.lng) : NaN
      if (isValidLatLng(rl, rg)) {
        try {
          map.setView([rl, rg], 14, { animate: true })
        } catch {
          /* ignore */
        }
      }
      return
    }
    try {
      if (pts.length === 1) {
        map.setView(pts[0], 14, { animate: true })
      } else {
        map.fitBounds(L.latLngBounds(pts).pad(0.28), { maxZoom: 14, animate: true })
      }
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (!L || !ready || !mapRef.current || !layerRef.current) return

    const layer = layerRef.current
    const pins = pinsRef.current
    const map = mapRef.current
    const wanted = new Set()
    let addedNew = false
    let followTo = null

    const mayFollow = () => Date.now() > holdUntilRef.current

    markers.forEach((m) => {
      const lat = Number(m.lat)
      const lng = Number(m.lng)
      if (!isValidLatLng(lat, lng)) return

      const key = String(m.id != null ? m.id : `${lat.toFixed(5)},${lng.toFixed(5)}`)
      wanted.add(key)

      const existing = pins.get(key)
      if (existing) {
        existing.setLatLng([lat, lng])
        existing.setPopupContent(popupHtml(m))
        existing.setTooltipContent(tooltipText(m))
        existing.setZIndexOffset(m.fresh ? 900 : 200)
        if (existing._bfFresh !== !!m.fresh) {
          existing.setIcon(buildCarIcon(L, m))
          existing._bfFresh = !!m.fresh
        }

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
          icon: buildCarIcon(L, m),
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
          offset: [0, -18],
          opacity: 0.96,
        })
        pin.on('click', () => {
          if (typeof selectCbRef.current === 'function') {
            selectCbRef.current(m)
          }
        })
        pin.addTo(layer)
        pin._bfAt = String(m.at || '')
        pin._bfLatLng = [lat, lng]
        pin.setZIndexOffset(m.fresh ? 900 : 200)
        pins.set(key, pin)
        addedNew = true
      }
    })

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
    marker.setZIndexOffset(-500)
    marker.addTo(layer)
    restRef.current = marker

    if (pinsRef.current.size === 0) {
      try {
        map.setView([lat, lng], 14, { animate: true })
      } catch {
        /* ignore */
      }
    }
  }, [L, ready, restaurant && restaurant.lat, restaurant && restaurant.lng, restaurant && restaurant.name]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready || !fitSignal) return
    holdUntilRef.current = 0
    const t = setTimeout(fitToPins, 80)
    return () => clearTimeout(t)
  }, [fitSignal, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  const mapStyle = {
    width: '100%',
    height: '310px',
    ...style,
  }

  return <div ref={holderRef} className={className} style={mapStyle} />
}
 
