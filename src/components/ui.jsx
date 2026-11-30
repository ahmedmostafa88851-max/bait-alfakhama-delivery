import { createPortal } from 'react-dom'
import { X, AlertTriangle } from 'lucide-react'
import { money, statusOf, fmtTime } from '../hooks/useDelivery'

function portalTarget() {
  return document.getElementById('app-shell') || document.body
}

export function Money({ value, className = '', size = 'text-base' }) {
  return (
    <span className={`inline-flex items-baseline gap-1 tnum ${className}`}>
      <span dir="ltr" className={`${size} font-semibold`}>
        {money(value)}
      </span>
      <span className="text-[0.7em] font-medium text-[#d4af37]/80">ر.س</span>
    </span>
  )
}

export function StatusBadge({ status, className = '' }) {
  const s = statusOf(status)
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${className}`}
      style={{ color: s.color, backgroundColor: s.bg, border: `1px solid ${s.border}` }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: s.color }} />
      {s.label}
    </span>
  )
}

export function Stat({ label, value, hint, accent = '#d4af37', icon: Icon, delay = 0 }) {
  return (
    <div className="card p-3.5 md:p-4 fade-up" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[11px] md:text-xs text-[#ece9e2]/55 font-medium leading-tight">{label}</span>
        {Icon ? (
          <span
            className="w-6 h-6 rounded-lg grid place-items-center shrink-0"
            style={{ backgroundColor: `${accent}1f`, color: accent }}
          >
            <Icon size={13} strokeWidth={2.2} />
          </span>
        ) : null}
      </div>
      <div className="font-display text-xl md:text-2xl font-bold tnum" style={{ color: accent }}>
        {value}
      </div>
      {hint ? <div className="text-[10px] text-[#ece9e2]/40 mt-0.5">{hint}</div> : null}
    </div>
  )
}

export function SectionHeading({ title, subtitle, action, icon: Icon }) {
  return (
    <div className="flex items-end justify-between gap-3 mb-3">
      <div className="min-w-0">
        <h2 className="font-display text-lg md:text-xl font-bold text-[#f2efe6] flex items-center gap-2">
          {Icon ? <Icon size={17} className="text-[#d4af37]" /> : null}
          {title}
        </h2>
        {subtitle ? <p className="text-[11px] md:text-xs text-[#ece9e2]/45 mt-0.5">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function Modal({ open, onClose, title, children, maxWidth = 'max-w-md' }) {
  if (!open) return null
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end md:items-center justify-center p-0 md:p-6"
      style={{ height: 'var(--visual-height, 100dvh)' }}
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`relative w-full ${maxWidth} bg-[#15151b] border border-[#d4af37]/20 rounded-t-3xl md:rounded-3xl p-5 overflow-y-auto sheet-in`}
        style={{ maxHeight: 'calc(var(--visual-height, 100dvh) - 2rem)' }}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <h3 className="font-display text-lg font-bold text-[#f2efe6]">{title}</h3>
          <button
            onClick={onClose}
            className="w-9 h-9 shrink-0 grid place-items-center rounded-full bg-white/5 text-[#ece9e2]/70 hover:bg-white/10"
            aria-label="إغلاق"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    portalTarget(),
  )
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'تأكيد', busy }) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="flex gap-3 mb-5">
        <span className="w-10 h-10 shrink-0 rounded-xl grid place-items-center bg-[#ef4444]/12 text-[#ff8b8b]">
          <AlertTriangle size={18} />
        </span>
        <p className="text-sm text-[#ece9e2]/75 leading-relaxed">{message}</p>
      </div>
      <div className="flex gap-2.5">
        <button className="btn btn-danger flex-1" onClick={onConfirm} disabled={busy}>
          {busy ? 'جارٍ التنفيذ…' : confirmLabel}
        </button>
        <button className="btn btn-ghost flex-1" onClick={onClose} disabled={busy}>
          إلغاء
        </button>
      </div>
    </Modal>
  )
}

const STEPS = [
  { key: 'assignedAt', label: 'إسناد' },
  { key: 'acceptedAt', label: 'قبول' },
  { key: 'pickedAt', label: 'استلام' },
  { key: 'onTheWayAt', label: 'في الطريق' },
  { key: 'deliveredAt', label: 'تسليم' },
]

export function Timeline({ order, compact = false }) {
  return (
    <div className="grid grid-cols-5 gap-1" dir="rtl">
      {STEPS.map((step, i) => {
        const at = order[step.key]
        const done = !!at
        const active = !done && i === STEPS.findIndex((s) => !order[s.key])
        return (
          <div
            key={step.key}
            className="rounded-xl px-1 py-2 text-center border"
            style={{
              borderColor: done ? 'rgba(212,175,55,0.35)' : active ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)',
              backgroundColor: done ? 'rgba(212,175,55,0.09)' : 'rgba(255,255,255,0.025)',
            }}
          >
            <div
              className={`text-[9.5px] font-semibold mb-0.5 truncate ${done ? 'text-[#e6cd7a]' : 'text-[#ece9e2]/40'}`}
            >
              {step.label}
            </div>
            <div
              dir="ltr"
              className={`tnum ${compact ? 'text-[9.5px]' : 'text-[10.5px]'} font-semibold ${
                done ? 'text-[#f2efe6]' : 'text-[#ece9e2]/30'
              }`}
            >
              {done ? fmtTime(at) : '—'}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function InfoRow({ label, children, mono = false }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] text-[#ece9e2]/40 font-medium mb-0.5">{label}</div>
      <div className={`text-[13px] text-[#ece9e2]/90 truncate ${mono ? 'tnum' : ''}`}>{children}</div>
    </div>
  )
}
