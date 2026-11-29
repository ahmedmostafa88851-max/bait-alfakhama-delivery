import { useCallback, useEffect, useState } from 'react'
import { HashRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom'
import { LayoutDashboard, Bike, UtensilsCrossed, Radio, Users, ShieldCheck, LogOut, RefreshCw } from 'lucide-react'
import AdminPage from './pages/AdminPage'
import CourierPage from './pages/CourierPage'
import TeamLogin from './components/TeamLogin'
import { team } from './lib/team'
import { auth } from './lib/auth'
import { setActiveGroupId } from './hooks/useDelivery'

// Arabic / RTL must be set before any platform surface mounts (sign-in screen included).
if (typeof document !== 'undefined') {
  document.documentElement.lang = 'ar'
  document.documentElement.dir = 'rtl'
}

const TABS = [
  { to: '/', label: 'لوحة الإدارة', short: 'الإدارة', icon: LayoutDashboard },
  { to: '/courier', label: 'شاشة المندوب', short: 'المندوب', icon: Bike },
]

// Roles the owner hands out from the roster screen.
const ROLES = [
  { name: 'dispatcher', label: 'مشرف طلبات', admin: true },
  { name: 'courier', label: 'مندوب', powers: ['read', 'write'] },
]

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

function NavItems() {
  return (
    <nav className="flex flex-col gap-1.5">
      {TABS.map((t) => (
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

function MobileNav({ canManage }) {
  const { pathname } = useLocation()
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-white/8 bg-[#0b0b0e]/95 backdrop-blur-lg pb-[env(safe-area-inset-bottom,0px)]">
      <div className="flex items-stretch">
        {TABS.map((t) => {
          const active = t.to === '/' ? pathname === '/' : pathname.startsWith(t.to)
          return (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              className="flex-1 flex flex-col items-center justify-center gap-1 py-2.5 min-h-[56px] active:bg-white/5"
            >
              <t.icon size={20} strokeWidth={active ? 2.4 : 1.9} style={{ color: active ? '#d4af37' : 'rgba(236,233,226,0.5)' }} />
              <span
                className="text-[10.5px] font-semibold"
                style={{ color: active ? '#e6cd7a' : 'rgba(236,233,226,0.5)' }}
              >
                {t.short}
              </span>
            </NavLink>
          )
        })}
        {canManage ? (
          <button
            onClick={() => team.openAdmin({ roles: ROLES })}
            className="flex-1 flex flex-col items-center justify-center gap-1 py-2.5 min-h-[56px] active:bg-white/5"
          >
            <Users size={20} strokeWidth={1.9} style={{ color: 'rgba(236,233,226,0.5)' }} />
            <span className="text-[10.5px] font-semibold" style={{ color: 'rgba(236,233,226,0.5)' }}>
              الفريق
            </span>
          </button>
        ) : null}
      </div>
    </nav>
  )
}

function Shell({ canManage, onSignOut }) {
  return (
    <div className="h-full flex atmosphere" style={{ backgroundColor: '#0c0c0f' }}>
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-l border-white/8 bg-[#0a0a0d]/85 backdrop-blur-xl">
        <div className="px-5 pt-6 pb-5 border-b border-white/6">
          <Brand />
        </div>
        <div className="p-3 flex-1">
          <NavItems />
          {canManage ? (
            <button
              onClick={() => team.openAdmin({ roles: ROLES })}
              className="mt-4 w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#ece9e2]/60 border border-white/8 hover:bg-white/5 hover:text-[#ece9e2] transition"
            >
              <Users size={17} strokeWidth={2.1} />
              إدارة الفريق
            </button>
          ) : null}
        </div>
        <div className="px-5 py-4 border-t border-white/6">
          <div className="flex items-center gap-2 text-[11px] text-[#4ade80]">
            <Radio size={13} className="animate-pulse" />
            مزامنة لحظية مُتصلة
          </div>
          <p className="text-[10px] text-[#ece9e2]/35 mt-1 leading-relaxed">
            لوحة الإدارة وشاشة المندوب على نفس مصدر البيانات، ولا يراها إلا فريقك.
          </p>
          <button
            onClick={onSignOut}
            className="mt-3 flex items-center gap-2 text-[11px] text-[#ece9e2]/45 hover:text-[#ff9b9b] transition"
          >
            <LogOut size={13} />
            تسجيل الخروج
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 h-full overflow-hidden">
        <Routes>
          <Route path="/" element={<AdminPage />} />
          <Route path="/courier" element={<CourierPage />} />
          <Route path="*" element={<AdminPage />} />
        </Routes>
      </div>

      <MobileNav canManage={canManage} />
    </div>
  )
}

function CenterCard({ icon: Icon = ShieldCheck, title, message, children }) {
  return (
    <div className="h-full grid place-items-center px-6" style={{ backgroundColor: '#0c0c0f' }}>
      <div className="card p-6 max-w-sm w-full text-center">
        <Icon size={26} className="text-[#d4af37] mx-auto mb-3" />
        <h2 className="font-display text-lg font-bold text-[#f4f1e8] mb-1.5">{title}</h2>
        <p className="text-xs text-[#ece9e2]/50 leading-relaxed mb-4">{message}</p>
        {children}
      </div>
    </div>
  )
}

export default function App() {
  // 'out' | 'checking' | 'in' | 'denied' | 'error'
  const [status, setStatus] = useState('checking')
  const [gid, setGid] = useState(null)
  const [canManage, setCanManage] = useState(false)

  const resolve = useCallback(async () => {
    if (!auth.isAuthenticated()) {
      setActiveGroupId(null)
      setGid(null)
      setCanManage(false)
      setStatus('out')
      return
    }
    setStatus('checking')
    let member = null
    try {
      member = await team.currentMember()
    } catch (e) {
      member = null
    }
    const owner = auth.isAppOwner()
    if (!member && !owner) {
      // A signed-in Whacka account that is neither the app owner nor a staff seat.
      setStatus('denied')
      return
    }
    try {
      const id = await team.groupId()
      setActiveGroupId(id)
      setGid(id)
      setStatus('in')
      try {
        setCanManage((await team.canManage()) === true)
      } catch (e) {
        setCanManage(owner)
      }
    } catch (e) {
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    // onAuthChange fires immediately with the current session, then on every change.
    return auth.onAuthChange(() => {
      resolve()
    })
  }, [resolve])

  const signOut = useCallback(async () => {
    try {
      team.logout()
    } catch (e) {
      /* ignore */
    }
    setStatus('out')
  }, [])

  if (status === 'out' || status === 'denied') {
    return (
      <div style={{ backgroundColor: '#0c0c0f' }} className="h-full relative">
        <TeamLogin
          fullScreen
          appName="سِراج — بيت الفخامة"
          bgClassName="bg-[#0c0c0f]"
          brand={
            <div>
              <Brand block />
              {status === 'denied' ? (
                <div className="max-w-sm mx-auto mb-3 rounded-xl px-3 py-2 text-[11px] leading-relaxed text-[#ffb547] bg-[#f59e0b]/10 border border-[#f59e0b]/30">
                  الحساب المسجّل حالياً ليس عضواً في فريق التطبيق. سجّل الخروج ثم ادخل باسم المستخدم وكلمة المرور
                  التي سلّمها لك صاحب المطعم.
                </div>
              ) : null}
            </div>
          }
          onSignedIn={() => resolve()}
        />
        {status === 'denied' ? (
          <button
            onClick={signOut}
            className="absolute top-4 left-4 btn btn-ghost !text-[11px]"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
          >
            <LogOut size={13} />
            تسجيل الخروج
          </button>
        ) : null}
      </div>
    )
  }

  if (status === 'error') {
    return (
      <CenterCard
        title="تعذّر فتح مساحة العمل"
        message="تحقّق من اتصالك بالإنترنت ثم أعد المحاولة. إن استمرت المشكلة فاطلب من صاحب المطعم التأكد من عضويتك في فريق التطبيق."
      >
        <button onClick={resolve} className="btn btn-gold w-full">
          <RefreshCw size={15} />
          إعادة المحاولة
        </button>
        <button onClick={signOut} className="btn btn-ghost w-full mt-2">
          تسجيل الخروج
        </button>
      </CenterCard>
    )
  }

  if (status !== 'in' || !gid) {
    return (
      <div className="h-full grid place-items-center" style={{ backgroundColor: '#0c0c0f' }}>
        <div className="text-center">
          <Brand block />
          <div className="text-[11px] text-[#ece9e2]/45">جارٍ تجهيز مساحة العمل…</div>
        </div>
      </div>
    )
  }

  return (
    <HashRouter>
      <Shell canManage={canManage} onSignOut={signOut} />
    </HashRouter>
  )
}
