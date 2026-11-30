import { useCallback } from 'react'
import { HashRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom'
import { LayoutDashboard, Bike, Users, UtensilsCrossed, Radio, LogOut } from 'lucide-react'
import AdminPage from './pages/AdminPage'
import CourierPage from './pages/CourierPage'
import TeamPage from './pages/TeamPage'
import { setActiveGroupId } from './hooks/useDelivery'

if (typeof document !== 'undefined') {
  document.documentElement.lang = 'ar'
  document.documentElement.dir = 'rtl'
}

try {
  setActiveGroupId('bait-alfakhama-tabuk')
} catch {
  /* ignore */
}

const TABS = [
  { to: '/', label: 'لوحة الإدارة', short: 'الإدارة', icon: LayoutDashboard },
  { to: '/courier', label: 'شاشة المندوب', short: 'المندوب', icon: Bike },
  { to: '/team', label: 'إدارة الفريق', short: 'الفريق', icon: Users },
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

function MobileNav() {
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
  return (
    <div className="h-full flex atmosphere" style={{ backgroundColor: '#0c0c0f' }}>
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-l border-white/8 bg-[#0a0a0d]/85 backdrop-blur-xl">
        <div className="px-5 pt-6 pb-5 border-b border-white/6">
          <Brand />
        </div>
        <div className="p-3 flex-1">
          <NavItems />
        </div>
        <div className="px-5 py-4 border-t border-white/6">
          <div className="flex items-center gap-2 text-[11px] text-[#4ade80]">
            <Radio size={13} className="animate-pulse" />
            مزامنة لحظية مُتصلة
          </div>
          <p className="text-[10px] text-[#ece9e2]/35 mt-1 leading-relaxed">
            لوحة الإدارة وصفحة الفريق وشاشة المندوب على نفس مصدر البيانات المباشر.
          </p>
          <button
            type="button"
            onClick={onResetSession}
            className="mt-3 flex items-center gap-2 text-[11px] text-[#ece9e2]/45 hover:text-[#ff9b9b] transition"
          >
            <LogOut size={13} />
            تحديث الجلسة
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 h-full overflow-hidden">
        <Routes>
          <Route path="/" element={<AdminPage />} />
          <Route path="/courier" element={<CourierPage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="*" element={<AdminPage />} />
        </Routes>
      </div>

      <MobileNav />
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
