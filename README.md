# Bait Al Fakhama — Delivery (Siraj)

منصة توصيل الطلبات لمطاعم ومطابخ **بيت الفخامة**. تطبيق ويب تقدّمي (PWA) مبني بـ **React 18 + Vite 5 + Tailwind CSS 3**، مع لوحة تحكم للطلبات وواجهة مندوب التوصيل، وخريطة لحظية، ومكتبة صور ومتجر ورسائل وإشعارات.

---

## البنية

```
bait-alfakhama-delivery/
├── index.html            ← نقطة الدخول (يحتوي <script type="module" src="/src/main.jsx">)
├── package.json
├── package-lock.json
├── vite.config.js
├── postcss.config.js
├── tailwind.config.js
├── vercel.json
├── .env.example
├── .gitignore
├── public/               ← ملفات ثابتة تُنسخ كما هي إلى dist/
│   ├── manifest.json
│   ├── apple-touch-icon.png
│   ├── favicon-32.png
│   ├── icon-192.png
│   ├── icon-512.png
│   ├── maskable-192.png
│   ├── maskable-512.png
│   └── icon-thumb-48.png
└── src/
    ├── main.jsx          ← نقطة الدخول (ReactDOM.createRoot)
    ├── App.jsx           ← التوجيه (HashRouter) والمسارات
    ├── index.css         ← Tailwind + نظام ألوان التطبيق
    ├── pwa-install.jsx
    ├── externalStore.js
    ├── components/       ← 19 مكوّناً (GateLock, TeamLogin, TeamAdmin, CourierMap …)
    ├── hooks/            ← useDelivery.js
    ├── pages/            ← AdminPage.jsx, CourierPage.jsx
    └── lib/              ← طبقة الخدمات: auth, db, realtime, push, payments, game …
```

## المسارات (HashRouter)

| المسار            | الشاشة          |
| ----------------- | --------------- |
| `/#/`             | لوحة الطلبات   |
| `/#/courier`      | واجهة المندوب  |

> التطبيق يستخدم **HashRouter**، لذلك لا حاجة إلى أي قاعدة إعادة توجيه (rewrite) على Vercel — المسارات كلها بعد `#`.

## التشغيل محلياً

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # ينتج dist/
npm run preview  # معاينة نسخة الإنتاج
```

**المتطلبات:** Node.js `22.x` (مضبوطة في `package.json` عبر `engines`).

## متغيرات البيئة

انسخ `.env.example` إلى `.env` محلياً،或在 Vercel من **Settings → Environment Variables**:

| المتغير                    | الغرض                                              |
| -------------------------- | -------------------------------------------------- |
| `VITE_PROJECT_ID`          | معرّف المشروع على الخادم                            |
| `VITE_API_BASE`            | عنوان الـ API الأساسي                               |
| `VITE_APP_URL`             | رابط التطبيق المنشور                               |
| `VITE_APP_OWNER_ID`        | معرّف صاحب التطبيق                                 |
| `VITE_SUPABASE_URL`        | عنوان مشروع Supabase                                |
| `VITE_SUPABASE_ANON_KEY`   | المفتاح العام (publishable) لـ Supabase             |

> التطبيق **لا يفشل في البناء** بدون هذه المتغيرات، لكنه يعرض رسالة خطأ واضحة عند التشغيل (`VITE_SUPABASE_URL not set`).

## النشر على Vercel

1. **استودع الملفات** في `ahmedmostafa88851-max/bait-alfakhama-delivery` على الفرع `main` — جذر المستودع هو جذر المشروع (لا `code/` ولا `src/` كجذر).
2. **Project Settings → General**: Root Directory = `/` (المستودع كله)، Framework Preset = Vite، Node.js = 22.x.
3. **Build & Output**: Build Command = `npm run build`، Output Directory = `dist` (أو دع `vercel.json` يتولّى ذلك).
4. **Environment Variables**: أضف المتغيرات الستة أعلاه (Production + Preview).
5. **Deploy** — أول بناء يستغرق ~١–٢ دقيقة (‏1826 وحدة)، وتظهر النتيجة `✓ built in …` مع `dist/index.html`.

### ⚠️ قاعدة ذهبية عند الرفع من متصفح GitHub

**لا تنشئ مجلدات بكتابة مساراتها يدوياً.** البصمة `U+200B` (مسافة صفرية العرض) لا تُرى في أي واجهة، وتكسر البناء على Linux:

```
[vite]: Rollup failed to resolve import "/src/main.jsx" from "/vercel/path0/index.html"
```

الحل: ارفع **مجلداً كاملاً** (Upload files → اختيار المجلد) من مستخرج الـZIP، أو نفّذ السكربت المرفق `check-hidden-chars.sh` قبل كل دفع للتحقق من الأسماء.

## الترخيص

`src/lib/_html-to-image/` نسخة مضمَّنة من [html-to-image](https://github.com/bubkoo/html-to-image) — راجع `src/lib/_html-to-image/LICENSE`.
