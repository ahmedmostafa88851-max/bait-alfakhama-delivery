import { Link, useLocation } from 'react-router-dom'
import { LayoutDashboard, Bike, Users } from 'lucide-react'

const SCREENS = [
  { to: '/', label: 'لوحة الإدارة', short: 'الإدارة', icon: LayoutDashboard },
  { to: '/team', label: 'إدارة الفريق', short: 'الفريق', icon: Users },
  { to: '/courier', label: 'شاشة المندوب', short: 'المندوب', icon: Bike },
]

export default function ScreenSwitch({ full = false, className = '' }) {
  const { pathname } = useLocation()
  return (
    <div
      role="tablist"
      aria-label="التبديل بين لوحة الإدارة وصفحة الفريق وشاشة المندوب"
      className={`inline-flex items-center gap-1 rounded-full p-1 bg-white/[0.05] border border-white/10 ${
        full ? 'w-full' : ''
      } ${className}`}
    >
      {SCREENS.map(({ to, label, short, icon: Icon }) => {
        const active = to === '/' ? pathname === '/' : pathname.startsWith(to)
        return (
          <Link
            key={to}
            to={to}
            role="tab"
            aria-selected={active}
            aria-label={label}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-bold transition ${
              full ? 'flex-1' : ''
            } ${active ? 'text-[#17140a]' : 'text-[#ece9e2]/55 hover:text-[#ece9e2] hover:bg-white/5'}`}
            style={
              active
                ? {
                    backgroundImage: 'linear-gradient(160deg,#e8ca62,#d4af37 55%,#b5902a)',
                    boxShadow: '0 8px 20px -14px rgba(212,175,55,0.95)',
                  }
                : undefined
            }
          >
            <Icon size={13.5} strokeWidth={2.3} />
            <span>{short}</span>
          </Link>
        )
      })}
    </div>
  )
}
