import { useCallback, useEffect, useState } from 'react'
import { HashRouter, Routes, Route, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Bike,
  Users,
  UtensilsCrossed,
  Radio,
  LogOut,
  BellRing,
  Volume2,
  X,
  Lock,
  KeyRound,
  UserCheck,
} from 'lucide-react'
import AdminPage from './pages/AdminPage'
import CourierPage from './pages/CourierPage'
import TeamPage from './pages/TeamPage'
import {
  setActiveGroupId,
  useCouriers,
  useOrders,
  useOfficialTone,
  useNewOrderAlert,
  unlockAdminAlert,
  previewToneNow,
} from './hooks/useDelivery'

const ADMIN_PIN = '1234'
const ADMIN_PIN_STORAGE_KEY = 'siraj_admin_pin'
const CREDS_STORAGE_KEY = 'siraj.courier.creds.v1'

const FALLBACK_COURIER_ACCOUNTS = [
  {
    id: 'courier-1',
    username: 'mandob1',
    password: '111',
    name: 'مندوب 1',
  },
  {
    id: 'courier-2',
    username: 'mandob2',
    password: '222',
    name: 'مندوب 2',
  },
]

const ROLE_STORAGE_KEY = 'siraj_portal_role'
const ADMIN_UNLOCK_KEY = 'siraj_admin_unlocked'
const COURIER_SESSION_KEY = 'siraj_courier_session'

if (typeof document !== 'undefined') {
  document.documentElement.lang = 'ar'
  document.documentElement.dir = 'rtl'
}

try {
  setActiveGroupId('bait-alfakhama-tabuk')
} catch {
  /* ignore */
}

const normalizeDigits = (val) =>
  String(val ?? '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵٦۷٨٩'.indexOf(d)))

function readStoredAdminPin() {
  try {
    const saved = window.localStorage.getItem(ADMIN_PIN_STORAGE_KEY)
    if (saved && String(saved).trim()) return normalizeDigits(saved)
  } catch {
    /* ignore */
  }
  return normalizeDigits(ADMIN_PIN)
}

function readSavedCredsMap() {
  try {
    const raw = window.localStorage.getItem(CREDS_STORAGE_KEY)
    return raw ? JSON.parse(raw) || {} : {}
  } catch {
    return {}
  }
}

function buildAllCourierCandidates(couriers = []) {
  const credsMap = readSavedCredsMap()
  const candidates = []

  for (const c of Array.isArray(couriers) ? couriers : []) {
    if (!c) continue
    const saved = credsMap[String(c.id)] || {}
    const username = String(saved.username || c.username || c.user || c.login || '').trim()
    const password = normalizeDigits(saved.pin ?? c.pin ?? c.password ?? c.pass ?? '')
    candidates.push({
      id: c.id,
      username,
      name: String(c.name || '').trim(),
      password,
      active: c.active !== false,
      raw: { ...c, username: username || c.username, pin: password || c.pin },
    })
  }

  for (const [id, cred] of Object.entries(credsMap)) {
    if (!cred || (!cred.username && !cred.pin)) continue
    const alreadyIn = candidates.some((item) => String(item.id) === String(id))
    if (!alreadyIn) {
      candidates.push({
        id,
        username: String(cred.username || '').trim(),
        name: String(cred.username || id).trim(),
        password: normalizeDigits(cred.pin || ''),
        active: true,
        raw: { id, name: String(cred.username || id).trim(), username: cred.username, pin: cred.pin },
      })
    }
  }

  for (const f of FALLBACK_COURIER_ACCOUNTS) {
    candidates.push({ ...f, active: true, raw: f })
  }

  return candidates
}

function matchCourierCredentials(inputUser, inputPass, couriers = []) {
  const cleanUser = String(inputUser || '').trim().toLowerCase()
  const cleanPass = normalizeDigits(inputPass)
  if (!cleanUser || !cleanPass) return null

  const candidates = buildAllCourierCandidates(couriers)

  return (
    candidates.find((acc) => {
      if (acc.active === false) return false
      const u = String(acc.username || '').trim().toLowerCase()
      const n = String(acc.name || '').trim().toLowerCase()
      const p = normalizeDigits(acc.password)
      const userMatches = (u && u === cleanUser) || (n && n === cleanUser)
      return userMatches && p && p === cleanPass
    }) || null
  )
}

function getInitialRole() {
  try {
    const hash = window.location.hash || ''
    if (hash.includes('role=admin')) {
      window.localStorage.setItem(ROLE_STORAGE_KEY, 'admin')
      return 'admin'
    }
    if (hash.includes('role=courier')) {
      window.localStorage.setItem(ROLE_STORAGE_KEY, 'courier')
      return 'courier'
    }
    const saved = window.localStorage.getItem(ROLE_STORAGE_KEY)
    if (saved === 'courier' || saved === 'admin') return saved
  } catch {
    /* ignore */
  }
  return 'admin'
}

function getSavedCourierSession(couriers = []) {
  try {
    const raw = window.sessionStorage.getItem(COURIER_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.username || !parsed?.password) return null
    return matchCourierCredentials(parsed.username, parsed.password, couriers)
  } catch {
    return null
  }
}

function Brand({ block = false }) {
  return (
    <div className={`flex items-center gap-3 ${block ? 'justify-center mb-4' : ''}`}>
      <span
        className="w-11 h-11 rounded-2xl grid place-items-center shrink-0"
        style={{
          backgroundImage: 'linear-gradient(155deg,#e8ca62,#d4af37 55%,#a8862a)',
          boxShadow: '0 10px 26px -14px rgba(212,175,55,0.85)',
        }}
      >
        <UtensilsCrossed size={20} className="text-[#17140a]" strokeWidth={2.3} />
      </span>
      <div className="min-w-0 text-right">
        <div className="font-display text-lg font-bold text-[#f4f1e8] leading-tight">سِراج</div>
        <div className="text-[10px] text-[#d4af37]/75 tracking-wide">بيت الفخامة • تبوك</div>
      </div>
    </div>
  )
}

function CourierLoginScreen({ couriers, onLoginSuccess, onBackToAdmin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    const cleanUser = username.trim()
    const cleanPass = normalizeDigits(password)

    const matchedAccount = matchCourierCredentials(cleanUser, cleanPass, couriers)

    if (!matchedAccount) {
      setError('اسم المستخدم أو كلمة المرور غير صحيحة')
      return
    }

    setError('')
    try {
      window.sessionStorage.setItem(
        COURIER_SESSION_KEY,
        JSON.stringify({
          username: cleanUser,
          password: cleanPass,
        })
      )
    } catch {
      /* ignore */
    }
    onLoginSuccess(matchedAccount.raw || matchedAccount)
  }

  return (
    <div className="h-full flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-[#d4af37]/30 bg-[#12110e]/95 p-6 shadow-2xl text-right space-y-4"
      >
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#d4af37]/15 border border-[#d4af37]/35 grid place-items-center text-[#e6cd7a]">
            <KeyRound size={18} />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#f4f1e8]">تسجيل دخول المندوب</h2>
            <p className="text-xs text-[#ece9e2]/60">أدخل الحساب المخصص لك من الإدارة</p>
          </div>
        </div>

        <div className="space-y-2.5">
          <input
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="اسم المستخدم (Username)"
            className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-[#f4f1e8] outline-none focus:border-[#d4af37]"
          />

          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="كلمة المرور / الرقم السري"
            className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-[#f4f1e8] outline-none focus:border-[#d4af37]"
          />
        </div>

        {error && <p className="text-xs text-[#ff9b9b] font-semibold">{error}</p>}

        <button
          type="submit"
          className="w-full rounded-xl bg-[#d4af37] py-2.5 text-sm font-bold text-[#17140a] hover:opacity-95 transition"
        >
          دخول المندوب
        </button>

        <button
          type="button"
          onClick={onBackToAdmin}
          className="w-full rounded-xl border border-white/10 py-2 text-xs text-[#ece9e2]/75 hover:bg-white/5 transition"
        >
          العودة إلى دخول الإدارة
        </button>
      </form>
    </div>
  )
}

function AdminLockScreen({ onUnlock, onSwitchToCourier }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    const activePin = readStoredAdminPin()
    if (normalizeDigits(pin) === activePin) {
      setError('')
      try {
        window.sessionStorage.setItem(ADMIN_UNLOCK_KEY, '1')
      } catch {
        /* ignore */
      }
      onUnlock()
    } else {
      setError('رمز الدخول غير صحيح')
    }
  }

  return (
    <div className="h-full flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-[#d4af37]/30 bg-[#12110e]/95 p-6 shadow-2xl text-right space-y-4"
      >
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#d4af37]/15 border border-[#d4af37]/35 grid place-items-center text-[#e6cd7a]">
            <Lock size={18} />
          </span>
          <div>
            <h2 className="text-base font-bold text-[#f4f1e8]">دخول الإدارة والفريق</h2>
            <p className="text-xs text-[#ece9e2]/60">أدخل رمز المرور لفتح لوحة التحكم</p>
          </div>
        </div>

        <input
          type="password"
          inputMode="numeric"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="أدخل رمز الإدارة"
          className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-[#f4f1e8] outline-none focus:border-[#d4af37]"
        />

        {error && <p className="text-xs text-[#ff9b9b] font-semibold">{error}</p>}

        <button
          type="submit"
          className="w-full rounded-xl bg-[#d4af37] py-2.5 text-sm font-bold text-[#17140a] hover:opacity-95 transition"
        >
          فتح لوحة الإدارة
        </button>

        <button
          type="button"
          onClick={onSwitchToCourier}
          className="w-full rounded-xl border border-white/10 py-2 text-xs text-[#ece9e2]/75 hover:bg-white/5 transition"
        >
          الانتقال إلى دخول المندوب
        </button>
      </form>
    </div>
  )
}

function NavItems({ role, onUserInteract }) {
  const tabs =
    role === 'courier'
      ? [{ to: '/courier', label: 'شاشة المندوب', short: 'المندوب', icon: Bike }]
      : [
          { to: '/', label: 'لوحة الإدارة', short: 'الإدارة', icon: LayoutDashboard },
          { to: '/courier', label: 'شاشة المندوب', short: 'المندوب', icon: Bike },
          { to: '/team', label: 'إدارة الفريق', short: 'الفريق', icon: Users },
        ]

  return (
    <nav className="flex flex-col gap-1.5" onClick={onUserInteract}>
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.to === '/'}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
              isActive
                ? 'bg-[#d4af37]/12 text-[#e6cd7a] border border-[#d4af37]/30'
                : 'text-[#ece9e2]/60 border border-transparent hover:bg-white/5 hover:text-[#ece9e2]'
            }`
          }
        >
          <t.icon size={17} strokeWidth={2.1} />
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}

function MobileNav({ role, onUserInteract }) {
  const { pathname } = useLocation()
  const tabs =
    role === 'courier'
      ? [{ to: '/courier', label: 'شاشة المندوب', short: 'المندوب', icon: Bike }]
      : [
          { to: '/', label: 'لوحة الإدارة', short: 'الإدارة', icon: LayoutDashboard },
          { to: '/courier', label: 'شاشة المندوب', short: 'المندوب', icon: Bike },
          { to: '/team', label: 'إدارة الفريق', short: 'الفريق', icon: Users },
        ]

  return (
    <nav
      onClick={onUserInteract}
      className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-white/8 bg-[#0b0b0e]/95 backdrop-blur-lg pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="flex items-stretch">
        {tabs.map((t) => {
          const active = t.to === '/' ? pathname === '/' : pathname.startsWith(t.to)
          return (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              className="flex-1 flex flex-col items-center justify-center gap-1 py-2.5 min-h-[56px] active:bg-white/5"
            >
              <t.icon
                size={20}
                strokeWidth={active ? 2.4 : 1.9}
                style={{ color: active ? '#d4af37' : 'rgba(236,233,226,0.5)' }}
              />
              <span
                className="text-[10.5px] font-semibold"
                style={{ color: active ? '#e6cd7a' : 'rgba(236,233,226,0.5)' }}
              >
                {t.short}
              </span>
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}

function Shell({ onResetSession }) {
  const navigate = useNavigate()
  const { data: couriers } = useCouriers()
  const [role, setRole] = useState(getInitialRole)
  const [courierAccount, setCourierAccount] = useState(() => getSavedCourierSession([]))
  const [adminUnlocked, setAdminUnlocked] = useState(() => {
    try {
      return window.sessionStorage.getItem(ADMIN_UNLOCK_KEY) === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    if (!courierAccount && couriers?.length) {
      const restored = getSavedCourierSession(couriers)
      if (restored) setCourierAccount(restored)
    }
  }, [couriers, courierAccount])

  const { data: orders } = useOrders({ autoAssign: true })
  const { tone } = useOfficialTone()
  const [soundUnlocked, setSoundUnlocked] = useState(false)

  const handleSwitchToAdmin = useCallback(() => {
    try {
      window.localStorage.setItem(ROLE_STORAGE_KEY, 'admin')
      window.sessionStorage.removeItem(COURIER_SESSION_KEY)
    } catch {
      /* ignore */
    }
    setCourierAccount(null)
    setRole('admin')
    navigate('/', { replace: true })
  }, [navigate])

  const handleSwitchToCourier = useCallback(() => {
    try {
      window.localStorage.setItem(ROLE_STORAGE_KEY, 'courier')
      window.sessionStorage.removeItem(ADMIN_UNLOCK_KEY)
      window.sessionStorage.removeItem(COURIER_SESSION_KEY)
    } catch {
      /* ignore */
    }
    setAdminUnlocked(false)
    setCourierAccount(null)
    setRole('courier')
    navigate('/courier', { replace: true })
  }, [navigate])

  const handleLogoutCourier = useCallback(() => {
    try {
      window.sessionStorage.removeItem(COURIER_SESSION_KEY)
    } catch {
      /* ignore */
    }
    setCourierAccount(null)
  }, [])

  const handleUnlockSound = useCallback(() => {
    unlockAdminAlert(tone)
    setSoundUnlocked(true)
  }, [tone])

  useEffect(() => {
    const onFirstTouch = () => {
      if (soundUnlocked) return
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
      setSoundUnlocked(true)
    }
    window.addEventListener('pointerdown', onFirstTouch, { once: true })
    return () => window.removeEventListener('pointerdown', onFirstTouch)
  }, [soundUnlocked])

  const { lastAlertOrder, clearAlert } = useNewOrderAlert(orders, {
    enabled: role !== 'courier',
    tone,
  })

  const requiresAdminPin = role !== 'courier' && !adminUnlocked
  const requiresCourierLogin = role === 'courier' && !courierAccount

  return (
    <div
      onClick={() => {
        if (!soundUnlocked) handleUnlockSound()
      }}
      className="h-full flex atmosphere relative"
      style={{ backgroundColor: '#0c0c0f' }}
    >
      {lastAlertOrder && role !== 'courier' && (
        <div className="fixed top-3 left-3 right-3 z-50 mx-auto max-w-xl rounded-2xl border border-[#d4af37]/50 bg-[#15130d]/95 px-4 py-3 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 text-right">
            <span className="w-10 h-10 rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/40 grid place-items-center shrink-0">
              <BellRing size={19} className="text-[#e6cd7a] animate-bounce" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#f4f1e8] truncate">
                طلب جديد وصل: {lastAlertOrder.code || ''}
              </div>
              <div className="text-[11px] text-[#ece9e2]/75 truncate">
                {lastAlertOrder.customer || 'عميل'} • {lastAlertOrder.area || ''} •{' '}
                {lastAlertOrder.courierName ? `المندوب: ${lastAlertOrder.courierName}` : 'جاري الإسناد'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                try {
                  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                    navigator.vibrate([320, 140, 320])
                  }
                } catch {
                  /* ignore */
                }
                previewToneNow(tone)
              }}
              aria-label="تشغيل الرنة"
              className="rounded-xl border border-[#d4af37]/45 bg-[#d4af37]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#e6cd7a] hover:bg-[#d4af37]/25 transition inline-flex items-center gap-1"
            >
              <Volume2 size={14} />
              رنة
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                clearAlert()
                navigate('/')
              }}
              className="rounded-xl bg-[#d4af37] px-3 py-1.5 text-[11px] font-bold text-[#17140a] hover:opacity-95 transition"
            >
              متابعة الطلب
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                clearAlert()
              }}
              aria-label="إغلاق التنبيه"
              className="rounded-lg p-1.5 text-[#ece9e2]/60 hover:bg-white/10 hover:text-white transition"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      <aside className="hidden md:flex w-64 shrink-0 flex-col border-l border-white/8 bg-[#0a0a0d]/85 backdrop-blur-xl">
        <div className="px-5 pt-6 pb-5 border-b border-white/6">
          <Brand />
        </div>
        <div className="p-3 flex-1">
          <NavItems role={role} onUserInteract={handleUnlockSound} />
        </div>
        <div className="px-5 py-4 border-t border-white/6">
          <div className="flex items-center gap-2 text-[11px] text-[#4ade80]">
            <Radio size={13} className="animate-pulse" />
            مزامنة لحظية مُتصلة
          </div>
          {role === 'courier' && courierAccount && (
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#e6cd7a]">
              <UserCheck size={13} />
              <span>{courierAccount.name}</span>
            </div>
          )}
          <p className="text-[10px] text-[#ece9e2]/35 mt-1 leading-relaxed">
            {role === 'courier'
              ? 'دخول المندوب مقيد بحسابه المعتمد فقط.'
              : 'لوحة الإدارة وصفحة الفريق وشاشة المندوب على نفس مصدر البيانات المباشر.'}
          </p>
          {role === 'courier' && (
            <button
              type="button"
              onClick={handleSwitchToAdmin}
              className="mt-2.5 flex items-center gap-2 text-[11px] text-[#e6cd7a] hover:opacity-85 transition"
            >
              <Lock size={13} />
              الدخول إلى الإدارة
            </button>
          )}
          {role === 'courier' && courierAccount && (
            <button
              type="button"
              onClick={handleLogoutCourier}
              className="mt-2 flex items-center gap-2 text-[11px] text-[#ece9e2]/60 hover:text-[#ff9b9b] transition"
            >
              <LogOut size={13} />
              تسجيل خروج المندوب
            </button>
          )}
          <button
            type="button"
            onClick={onResetSession}
            className="mt-2 flex items-center gap-2 text-[11px] text-[#ece9e2]/45 hover:text-[#ff9b9b] transition"
          >
            <LogOut size={13} />
            تحديث الجلسة
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 h-full overflow-hidden">
        {requiresAdminPin ? (
          <AdminLockScreen
            onUnlock={() => setAdminUnlocked(true)}
            onSwitchToCourier={handleSwitchToCourier}
          />
        ) : requiresCourierLogin ? (
          <CourierLoginScreen
            couriers={couriers}
            onLoginSuccess={(acc) => setCourierAccount(acc)}
            onBackToAdmin={handleSwitchToAdmin}
          />
        ) : role === 'courier' ? (
          <Routes>
            <Route path="/courier" element={<CourierPage courierAccount={courierAccount} />} />
            <Route path="*" element={<CourierPage courierAccount={courierAccount} />} />
          </Routes>
        ) : (
          <Routes>
            <Route path="/" element={<AdminPage />} />
            <Route path="/courier" element={<CourierPage />} />
            <Route path="/team" element={<TeamPage />} />
            <Route path="*" element={<AdminPage />} />
          </Routes>
        )}
      </div>

      <MobileNav role={role} onUserInteract={handleUnlockSound} />
    </div>
  )
}

export default function App() {
  const handleResetSession = useCallback(() => {
    try {
      window.localStorage.clear()
      window.sessionStorage.clear()
    } catch {
      /* ignore */
    }
    window.location.reload()
  }, [])

  return (
    <HashRouter>
      <Shell onResetSession={handleResetSession} />
    </HashRouter>
  )
}
