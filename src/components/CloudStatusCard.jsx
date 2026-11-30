import { useState } from 'react'
import { Cloud, CheckCircle2, AlertTriangle, RefreshCw, Copy, Check, Database } from 'lucide-react'
import { cloudStatus, startCloudProbe, useCloudMode, SUPABASE_URL, SCHEMA_SQL, describeColumns, describeNumericColumns, lastWriteSkew } from '../hooks/useDelivery'

// بطاقة تشخيص الاتصال السحابي — تُظهر بصدق أي مصدر بيانات يعمل عليه التطبيق
// الآن: مشروع Supabase الخارجي أم القاعدة المُدارة، وهل الجداول جاهزة.
export default function CloudStatusCard() {
  const mode = useCloudMode()
  const status = cloudStatus()
  const probe = status.probe || {}
  const tables = probe.tables || {}
  const [copied, setCopied] = useState(false)
  const [checking, setChecking] = useState(false)
  const [columns, setColumns] = useState(null)
  const [columnsErr, setColumnsErr] = useState('')
  const [numericCols, setNumericCols] = useState(null)
  const [loadingCols, setLoadingCols] = useState(false)
  const connected = mode === 'external'
  const checkingNow = mode === 'checking' || checking

  async function recheck() {
    setChecking(true)
    try {
      await startCloudProbe(true)
    } finally {
      setChecking(false)
    }
  }

  // أعمدة جدول orders الحقيقية في مشروعك + ما حُذف من آخر إرسال
  async function loadColumns() {
    setLoadingCols(true)
    try {
      const cols = await describeColumns('orders', true)
      setColumns(cols || [])
      try {
        const nums = await describeNumericColumns('orders', true)
        setNumericCols(nums || [])
      } catch (e) {
        setNumericCols([])
      }
      setColumnsErr(cols ? '' : 'تعذّر قراءة مخطط الجدول من المشروع — تحقّق من RLS على جدول orders.')
    } catch (e) {
      setColumns([])
      setColumnsErr((e && e.message) || 'تعذّر قراءة الأعمدة')
    } finally {
      setLoadingCols(false)
    }
  }

  async function copySql() {
    try {
      await navigator.clipboard.writeText(SCHEMA_SQL)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      setCopied(false)
    }
  }

  const accent = connected ? '#4ade80' : '#ffb547'

  return (
    <section className="card p-4 md:p-5">
      <div className="flex items-start gap-3">
        <span
          className="w-9 h-9 rounded-xl grid place-items-center shrink-0"
          style={{ backgroundColor: `${accent}1c`, color: accent }}
        >
          <Cloud size={17} strokeWidth={2.1} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base md:text-lg font-bold text-[#f2efe6]">الاتصال السحابي</h2>
          <p className="text-[11px] text-[#ece9e2]/45 mt-0.5 leading-relaxed">
            مصدر البيانات الحالي للطلبات والمناديب وإعدادات الجرس.
          </p>
        </div>
        <button
          onClick={recheck}
          disabled={checkingNow}
          className="btn btn-ghost !px-2.5 !py-1.5 !min-h-0 !text-[11px] shrink-0 disabled:opacity-50"
        >
          <RefreshCw size={12} className={checkingNow ? 'animate-spin' : ''} />
          فحص
        </button>
      </div>

      <div
        className="mt-3 rounded-xl px-3 py-2.5 flex items-center gap-2 text-[11.5px] font-semibold"
        style={{ backgroundColor: `${accent}14`, border: `1px solid ${accent}44`, color: accent }}
      >
        {connected ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
        {checkingNow
          ? 'جارٍ فحص مشروع Supabase…'
          : connected
            ? 'متصل بمشروع Supabase — تحديث لحظي (Realtime) يعمل'
            : 'يعمل على القاعدة المُدارة — لم تُجهَّز جداول المشروع الخارجي بعد'}
      </div>

      <div className="mt-3 space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#ece9e2]/45">المشروع</span>
          <span dir="ltr" className="text-[#ece9e2]/75 font-mono text-[10.5px] truncate max-w-[62%]">
            {SUPABASE_URL || 'غير مضبوط'}
          </span>
        </div>
        {[
          ['orders', 'orders'],
          ['couriers', 'couriers'],
          ['settings', 'settings'],
          ['courier_locations', 'locations'],
        ].map(([label, key]) => {
          const ok = connected && tables[key]
          return (
            <div key={key} className="flex items-center justify-between gap-2">
              <span className="text-[#ece9e2]/45 flex items-center gap-1.5">
                <Database size={11} />
                <span dir="ltr" className="font-mono">
                  {label}
                </span>
              </span>
              <span style={{ color: ok ? '#4ade80' : '#ffb547' }}>{checkingNow ? '…' : ok ? 'متاح' : 'غير متاح'}</span>
            </div>
          )
        })}
      </div>

      {!checkingNow && !tables.locations ? (
        <p className="mt-2 text-[10.5px] text-[#ece9e2]/50 leading-relaxed">
          جدول courier_locations لا يستجيب للفحص — التطبيق يقرأ ويكتب فيه مباشرة رغم ذلك، والخريطة
          تعرض خطأ القاعدة الحقيقي إن كان هناك خطأ فعلي.
        </p>
      ) : null}

      {!connected && !checkingNow ? (
        <>
          {probe.message ? (
            <p className="mt-2.5 text-[10.5px] text-[#ffb547]/85 leading-relaxed break-words" dir="ltr">
              {probe.message}
            </p>
          ) : null}
          <p className="mt-2.5 text-[11px] text-[#ece9e2]/50 leading-relaxed">
            التطبيق يعمل كاملاً الآن على القاعدة المُدارة. لتفعيل المزامنة على مشروعك: افتح Supabase ← SQL
            Editor، الصق السكربت أدناه ثم اضغط «فحص».
          </p>
          <div className="flex gap-2 mt-2.5">
            <button onClick={copySql} className="btn btn-gold !px-3 !py-2 !min-h-0 !text-[11px]">
              {copied ? <Check size={12} /> : <Copy size={12} />}
              {copied ? 'تم النسخ' : 'نسخ سكربت الجداول'}
            </button>
          </div>
          <details className="mt-2.5">
            <summary className="text-[11px] text-[#d4af37]/80 cursor-pointer select-text">
              عرض سكربت الجداول
            </summary>
            <pre
              dir="ltr"
              className="mt-2 max-h-56 overflow-auto rounded-xl p-2.5 text-[10px] leading-relaxed text-[#ece9e2]/70 select-text"
              style={{ backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}
            >
              {SCHEMA_SQL}
            </pre>
          </details>
        </>
      ) : null}

      {/* ── تشخيص أعمدة جدول orders ── */}
      <div className="mt-3 pt-3 border-t border-white/7">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#ece9e2]/55">أعمدة جدول الطلبات الفعلية</span>
          <button
            onClick={loadColumns}
            disabled={loadingCols}
            className="btn btn-ghost !px-2.5 !py-1.5 !min-h-0 !text-[10.5px] disabled:opacity-50"
          >
            <RefreshCw size={11} className={loadingCols ? 'animate-spin' : ''} />
            قراءة الأعمدة
          </button>
        </div>
        {columns ? (
          columns.length > 0 ? (
            <p dir="ltr" className="mt-2 text-[10px] font-mono leading-relaxed text-[#ece9e2]/60 select-text break-words">
              {columns.join(', ')}
            </p>
          ) : (
            <p className="mt-2 text-[10.5px] text-[#ffb547]/85 leading-relaxed break-words" dir="ltr">
              {columnsErr}
            </p>
          )
        ) : null}
        {numericCols && numericCols.length > 0 ? (
          <p className="mt-1.5 text-[10px] text-[#d4af37]/80 leading-relaxed break-words" dir="ltr">
            numeric (تُرسل أرقاماً دائماً، لا ""): {numericCols.join(', ')}
          </p>
        ) : null}
        {lastWriteSkew('orders').dropped.length > 0 ? (
          <p className="mt-1.5 text-[10px] text-[#ece9e2]/40 leading-relaxed" dir="ltr">
            skipped: {lastWriteSkew('orders').dropped.join(', ')}
          </p>
        ) : null}
      </div>
    </section>
  )
}
