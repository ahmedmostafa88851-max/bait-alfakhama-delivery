import { useEffect, useRef, useState } from 'react'
import { Music, Upload, Volume2, Check, Loader2, FileAudio, X, ShieldCheck } from 'lucide-react'
import { SectionHeading } from './ui'
import { storage } from '../lib/storage'
import {
  BELL_TONES,
  DEFAULT_TONE_NAME,
  saveOfficialTone,
  useOfficialTone,
  previewToneNow,
} from '../hooks/useDelivery'

// بطاقة «نغمة التنبيه الرسمية للمناديب» — لوحة الإدارة وحدها تعتمدها،
// وكل مندوب يستقبلها فوراً من الإعدادات المشتركة.
export default function OfficialToneCard({ onNotice }) {
  const { row, tone, loading } = useOfficialTone()

  const [mode, setMode] = useState('builtin')
  const [toneId, setToneId] = useState('classic')
  const [audioUrl, setAudioUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [name, setName] = useState(DEFAULT_TONE_NAME)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)

  // مزامنة النموذج مع النغمة المعتمدة (تُحدَّث لحظياً لو اعتمدها مشرف آخر).
  const syncKey = row ? `${row.updatedAt || ''}|${row.kind || ''}|${row.audioUrl || ''}` : 'none'
  useEffect(() => {
    if (!row) return
    setMode(row.kind === 'file' ? 'file' : 'builtin')
    setToneId(row.toneId || 'classic')
    setAudioUrl(row.audioUrl || '')
    setName(row.name || DEFAULT_TONE_NAME)
    setFileName(row.kind === 'file' && row.audioUrl ? 'ملف صوتي مرفوع' : '')
  }, [syncKey])

  const pendingTone =
    mode === 'file' && audioUrl
      ? { kind: 'file', url: audioUrl, toneId: '' }
      : { kind: 'builtin', toneId, url: '' }

  const builtinLabel = (BELL_TONES.find((t) => t.id === toneId) || BELL_TONES[0]).label
  const pendingLabel = mode === 'file' && audioUrl ? 'ملف صوتي مخصص' : builtinLabel

  const savedIsCurrent =
    !!row &&
    ((row.kind === 'file' && mode === 'file' && row.audioUrl === audioUrl) ||
      (row.kind !== 'file' && mode === 'builtin' && (row.toneId || 'classic') === toneId)) &&
    (row.name || DEFAULT_TONE_NAME) === (name.trim() || DEFAULT_TONE_NAME)

  async function onPickFile(e) {
    const f = e.target.files && e.target.files[0]
    if (fileRef.current) fileRef.current.value = ''
    if (!f) return
    if (!/^audio\//.test(f.type || '')) {
      onNotice({ type: 'error', text: 'اختر ملفاً صوتياً بصيغة MP3 أو WAV أو M4A.' })
      return
    }
    setUploading(true)
    try {
      const { url } = await storage.upload(f, f.name || 'official-bell.mp3')
      setAudioUrl(url)
      setFileName(f.name || 'ملف صوتي مرفوع')
      setMode('file')
      onNotice({ type: 'ok', text: 'تم رفع الملف — اضغط «معاينة النغمة» ثم «اعتماد وحفظ النغمة».' })
    } catch (err) {
      const code = err && err.code
      onNotice({
        type: 'error',
        text:
          code === 'PAYLOAD_TOO_LARGE'
            ? 'حجم الملف يتجاوز الحد المسموح — استخدم ملفاً أصغر.'
            : code === 'QUOTA_EXCEEDED'
              ? 'مساحة التخزين ممتلئة — احذف ملفات قديمة ثم أعد المحاولة.'
              : 'تعذّر رفع الملف الصوتي، حاول مرة أخرى.',
      })
    } finally {
      setUploading(false)
    }
  }

  async function approve() {
    if (mode === 'file' && !audioUrl) {
      onNotice({ type: 'error', text: 'ارفع ملفاً صوتياً أولاً أو اختر نغمة مدمجة.' })
      return
    }
    setSaving(true)
    try {
      await saveOfficialTone({ kind: mode, toneId, audioUrl, name })
      onNotice({ type: 'ok', text: 'تم اعتماد النغمة الرسمية وحفظها لجميع المناديب.' })
    } catch (err) {
      onNotice({
        type: 'error',
        text: 'تعذّر اعتماد النغمة — الاعتماد متاح لمشرفي الفريق فقط.',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card p-4 md:p-5">
      <SectionHeading
        title="نغمة التنبيه الرسمية للمناديب"
        subtitle="نغمة واحدة موحّدة يفرضها المطعم على جميع المناديب"
        icon={Music}
        action={
          <span className="inline-flex items-center gap-1 rounded-full bg-[#d4af37]/12 border border-[#d4af37]/30 text-[#e6cd7a] px-2.5 py-1 text-[10.5px] font-semibold">
            <ShieldCheck size={12} />
            تُعتمد من الإدارة فقط
          </span>
        }
      />

      <div className="flex items-center gap-2 mb-3 rounded-xl bg-[#22c55e]/8 border border-[#22c55e]/25 px-3 py-2">
        <Check size={14} className="text-[#4ade80] shrink-0" />
        <div className="min-w-0 text-[11.5px] leading-relaxed">
          <span className="text-[#ece9e2]/55">المعتمدة الآن: </span>
          <span className="font-semibold text-[#f2efe6]">
            {loading && !row ? 'جارٍ التحميل…' : `${tone.name} — ${tone.kind === 'file' ? 'ملف مخصص' : 'نغمة مدمجة'}`}
          </span>
        </div>
      </div>

      {/* ── اختيار المصدر ── */}
      <div className="grid grid-cols-2 gap-1.5 mb-3">
        <button
          type="button"
          onClick={() => setMode('builtin')}
          className={`rounded-xl border px-3 py-2 text-[12px] font-semibold transition ${
            mode === 'builtin'
              ? 'bg-[#d4af37]/14 border-[#d4af37]/45 text-[#e6cd7a]'
              : 'bg-white/4 border-white/8 text-[#ece9e2]/55'
          }`}
        >
          نغمة مدمجة
        </button>
        <button
          type="button"
          onClick={() => setMode('file')}
          className={`rounded-xl border px-3 py-2 text-[12px] font-semibold transition ${
            mode === 'file'
              ? 'bg-[#d4af37]/14 border-[#d4af37]/45 text-[#e6cd7a]'
              : 'bg-white/4 border-white/8 text-[#ece9e2]/55'
          }`}
        >
          ملف صوتي مخصص
        </button>
      </div>

      {mode === 'builtin' ? (
        <div className="mb-3">
          <label className="label">النغمة المدمجة</label>
          <select className="field" value={toneId} onChange={(e) => setToneId(e.target.value)}>
            {BELL_TONES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} — {t.hint}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="mb-3">
          <label className="label">ملف النغمة (MP3 / WAV / M4A)</label>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            onChange={onPickFile}
            className="hidden"
            id="official-tone-file"
          />
          <div className="flex items-center gap-2">
            <label
              htmlFor="official-tone-file"
              className={`btn btn-outline-gold flex-1 !min-h-[44px] cursor-pointer ${
                uploading ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
              <span className="truncate">{uploading ? 'جارٍ الرفع…' : 'رفع ملف من الجهاز'}</span>
            </label>
            {audioUrl ? (
              <button
                type="button"
                onClick={() => {
                  setAudioUrl('')
                  setFileName('')
                }}
                className="btn btn-ghost !px-3 !min-h-[44px] shrink-0"
                aria-label="إزالة الملف"
              >
                <X size={15} />
              </button>
            ) : null}
          </div>
          {audioUrl ? (
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-white/3 border border-white/8 px-2.5 py-2">
              <FileAudio size={14} className="text-[#e6cd7a] shrink-0" />
              <span className="text-[11.5px] text-[#ece9e2]/70 truncate">{fileName || 'ملف صوتي مرفوع'}</span>
            </div>
          ) : (
            <p className="text-[10.5px] text-[#ece9e2]/40 mt-1.5 leading-relaxed">
              ارفع نغمة المطعم الخاصة — ستُشغَّل عند كل طلب جديد لكل المناديب.
            </p>
          )}
        </div>
      )}

      <div className="mb-3">
        <label className="label">اسم النغمة المعروض للمناديب</label>
        <input
          className="field"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={DEFAULT_TONE_NAME}
        />
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={() => previewToneNow(pendingTone)}
          className="btn btn-ghost flex-1 !min-h-[44px]"
        >
          <Volume2 size={15} />
          معاينة النغمة
        </button>
        <button
          type="button"
          onClick={approve}
          disabled={saving || (mode === 'file' && !audioUrl)}
          className="btn btn-gold flex-1 !min-h-[44px]"
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
          {saving ? 'جارٍ الاعتماد…' : savedIsCurrent ? 'النغمة معتمدة ✓' : 'اعتماد وحفظ النغمة لجميع المناديب'}
        </button>
      </div>

      <p className="text-[10.5px] text-[#ece9e2]/35 mt-2.5 leading-relaxed">
        النغمة المعتمدة تُطبَّق فوراً على كل الأجهزة: شاشة المندوب لا تستطيع تغييرها، وتتوقف عند قبول الطلب أو
        كتم الجرس. الحجم المرفوع: {pendingLabel}.
      </p>
    </section>
  )
}
