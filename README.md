# وصلة — Wasla

نظام إدارة شركات التوصيل — يشمل إدارة الموظفين، الطلبات اليومية، الرواتب، السلف، المركبات، الحضور، والتنبيهات.

> الاسم السابق: «مهمات التوصيل / MuhimmatAltawseel». اسم المجلد والمستودع لم يتغيّر؛ التغيير على الاسم الظاهر (البراند) فقط.

**Stack:** React 18 · TypeScript · Vite · Supabase · Express (Node.js) · FastAPI (Python) · TanStack Query · Tailwind CSS · shadcn/ui


---

## 📊 Business Logic
- Salary calculation is centralized
- Based on platform rules

---

## 🚀 التشغيل المحلي

### المتطلبات
- Node.js ≥ 18
- npm أو pnpm

### الخطوات

```bash
# 1. Clone
git clone <repo-url>
cd MuhimmatAltawseel/frontend

# 2. Install
npm install

# 3. Environment variables
cp .env.example .env.local
# عدّل VITE_SUPABASE_URL و VITE_SUPABASE_PUBLISHABLE_KEY

# 4. Run
npm run dev
```

يفتح على `http://localhost:5173`

---

## 📁 هيكل المشروع

```
MuhimmatAltawseel/
├── frontend/                  ← React SPA (Vite · port 5000)
├── server/                    ← Express Backend (Salary Engine & Auth handlers)
├── api/                       ← Vercel Serverless Functions wrapper
├── ai-backend/                ← Python FastAPI (ML Predictions)
├── supabase/                  ← DB Migrations (180+ files), RLS, and Types
│   ├── app/                   ← Routing, providers, config
│   │   ├── App.tsx            ← Route definitions
│   │   ├── routesManifest.ts  ← Sidebar navigation config
│   │   └── providers/         ← Auth, Settings, Temporal contexts
│   ├── modules/               ← Feature modules (كل feature منفصلة)
│   │   ├── employees/         ← الموظفين
│   │   ├── orders/            ← الطلبات اليومية
│   │   ├── salaries/          ← الرواتب
│   │   ├── advances/          ← السلف
│   │   ├── finance/           ← الإدارة المالية
│   │   ├── dashboard/         ← لوحة التحكم
│   │   ├── apps/              ← إدارة المنصات (أمازون، هنقرستيشن...)
│   │   ├── fuel/              ← استهلاك الوقود
│   │   ├── maintenance/       ← الصيانة والمخزون
│   │   ├── platform-accounts/ ← حسابات المنصات
│   │   ├── violations/        ← المخالفات
│   │   ├── leaves/            ← إدارة الإجازات
│   │   ├── performance/       ← تقييم الأداء
│   │   └── pages/             ← صفحات متنوعة (تنبيهات، مركبات، إلخ)
│   ├── services/              ← Supabase API layer
│   ├── shared/                ← مكونات وأدوات مشتركة
│   │   ├── components/        ← UI components مشتركة
│   │   ├── hooks/             ← Custom hooks مشتركة
│   │   ├── lib/               ← Utility functions (validation, formatting…)
│   │   ├── constants/         ← ثوابت النظام
│   │   └── types/             ← Types مشتركة
│   └── docs/                  ← توثيق داخلي
│
├── server/                    ← Express API server (Node.js · port 3001)
│   ├── index.js               ← نقطة الدخول — CORS، routes، Groq proxy
│   └── lib/
│       └── validation.js      ← دوال التحقق المشتركة (isUuid، isValidMonth…)
│
├── ai-backend/                ← FastAPI AI analytics server (Python · port 8000)
│   ├── main.py                ← نقطة الدخول — rate limiter، auth، endpoints
│   ├── model.py               ← ML model functions (LinearRegression)
│   └── requirements.txt       ← Python dependencies
│
├── api/                       ← Vercel Serverless Functions (Node.js · CommonJS)
│   └── _lib.js                ← مساعدات مشتركة للـ API functions
│
├── scripts/                   ← أدوات المطوّر والصيانة
│   ├── github-cleanup.sh      ← تنظيف فروع GitHub القديمة
│   ├── system-audit.mjs       ← فحص سلامة الكود والهيكل
│   ├── system-audit.ps1       ← نفس الفحص (Windows PowerShell)
│   └── validate-supabase-assets.mjs ← التحقق من وجود migrations و Edge Functions
│
└── supabase/                  ← Database only
    └── migrations/            ← SQL migrations (مرتّبة بالتاريخ · 240 ملفًا)
```

> **ملاحظة:** لا توجد Supabase Edge Functions في هذا المشروع. المنطق الخلفي كله في `server/lib/handlers.js`، ويُشغَّل في بيئتين:
> - **محليًا:** `server/index.js` (Express · port 3001) — يضيف helmet وexpress-rate-limit وCORS
> - **الإنتاج:** `api/functions/*.js` (Vercel Serverless) — أغلفة رقيقة تستورد نفس ملف المنطق
>
> للتأكد في أي وقت: `node scripts/validate-supabase-assets.mjs` يطبع عدد الـ Edge Functions الفعلي.

---

## 🧩 بنية الـ Module

كل module يتبع نفس النمط:

```
modules/[feature]/
├── pages/          ← صفحة/صفحات الـ feature (يُربط بالـ router)
├── components/     ← UI components خاصة بالـ feature
├── hooks/          ← Business logic + state management
├── model/ أو lib/  ← Pure functions, calculations, utils
└── types.ts        ← Type definitions
```

**تدفق البيانات:**
```
Page → Hook → Service → Supabase
                ↓
            TanStack Query (cache)
```

---

## 🗃️ Supabase Backend

### الجداول الرئيسية
| الجدول | الوصف |
|--------|-------|
| `employees` | بيانات الموظفين الأساسية |
| `daily_orders` | الطلبات اليومية لكل موظف/منصة |
| `daily_shifts` | ساعات الدوام اليومية |
| `salary_records` | سجلات الرواتب الشهرية |
| `advances` + `advance_installments` | السلف وأقساطها |
| `attendance` | الحضور والانصراف |
| `apps` | المنصات (أمازون، هنقرستيشن...) |
| `employee_apps` | ربط موظف ↔ منصة |
| `vehicles` | المركبات |
| `alerts` | التنبيهات المحفوظة |
| `user_roles` + `user_permissions` | الأدوار والصلاحيات |
| `profiles` | ملفات المستخدمين |
| `system_settings` | إعدادات النظام |

### نقاط الـ API الخلفية

خمس نقاط، كلها `POST /api/functions/<name>` ومنطقها في `server/lib/handlers.js`:

| النقطة | الغرض | التخويل |
|---|---|---|
| `salary-engine` | حساب الرواتب (employee / month / month_preview) | `admin` أو `finance` |
| `admin-update-user` | إنشاء/تعديل/حذف مستخدم · إبطال جلسة | `admin` أو صلاحية `settings.can_edit` مُفوَّضة |
| `groq-chat` | وسيط Groq LLM | `admin` أو `operations` |
| `ai-chat` | مساعد ذكي مع ١٢ أداة قراءة فقط | مستخدم مصادَق |
| `ai-analytics` | وسيط إلى FastAPI | `has_permission('ai_analytics','view')` |

كلها تمرّ بـ `requireAuth` (تحقّق JWT + فحص أن الحساب نشط) ثم `enforce_rate_limit` في قاعدة البيانات.

### Security
- **RLS** مُفعّل على كل الجداول الـ ٦٠ — لكن **تفعيل RLS ليس دليلًا على صحة السياسات**؛ راجِع `docs/system-audit/04_SUPABASE_RLS_AUDIT_AR.md`
- **Role-based access**: admin, hr, finance, operations, viewer
- **Rate limiting**: `enforce_rate_limit` RPC لكل مستخدم (٣٠/٦٠ث للرواتب · ١٥/٦٠ث للذكاء الاصطناعي) — fail-closed
- **Audit logging**: triggers على مستوى قاعدة البيانات · السجل غير قابل للتعديل أو الحذف من العميل
- **الجلسة**: `sessionStorage` + PKCE
- **رؤوس أمنية**: CSP كاملة + HSTS في `vercel.json`

---

## 🔧 الأوامر المتاحة

| الأمر | الوصف |
|-------|-------|
| `npm run dev` | تشغيل محلي |
| `npm run build` | بناء للإنتاج |
| `npm run test` | تشغيل الاختبارات |
| `npm run test:watch` | اختبارات مستمرة |
| `npm run test:coverage` | تغطية الاختبارات |
| `npm run lint` | فحص ESLint |
| `npm run lint:fix` | إصلاح ESLint تلقائي |
| `npm run verify` | lint + test + build |
| `npm run gen:types` | توليد Types من Supabase |

---

## 🚢 Deploy

### Frontend (Vercel)
- مربوط بـ GitHub — push = auto deploy
- Environment variables مضبوطة في Vercel Dashboard

### النقاط الخلفية
تُنشر تلقائيًا مع الواجهة — `api/functions/*.js` هي Vercel Serverless Functions، لا تحتاج أمر نشر منفصلًا.

**متغيرات بيئة مطلوبة على Vercel:**

| المتغيّر | ملاحظة |
|---|---|
| `SUPABASE_URL` · `SUPABASE_ANON_KEY` | قيم عامة (يمكن إعادة استخدام قيم `VITE_*`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **سرّ** — تحتاجه RPCs الرواتب. لا تضعه أبدًا ببادئة `VITE_` |
| `ALLOWED_ORIGINS` | **إلزامي في الإنتاج** — بدونه ترفض النقاط الطلبات بـ 503 |
| `GROQ_API_KEY` | **على Vercel** لا في Supabase — يُقرأ من `process.env` في `api/_lib.js` |
| `AI_BACKEND_URL` · `AI_INTERNAL_KEY` | لتحليلات FastAPI (اختياري) |

### AI backend (FastAPI)
يحتاج `AI_INTERNAL_KEY` — **ترفض الخدمة الإقلاع بدونه**. للتطوير المحلي فقط يمكن `AI_ALLOW_INSECURE=true` (يعطّل المصادقة ويكشف `/docs` — لا تستخدمه في بيئة منشورة).

### Database Migrations
```bash
npx supabase db push
```

> ⚠️ **قبل أي migration تمسّ بيانات:** خُذ نسخة احتياطية. لا يوجد في المشروع مسار تراجع لأي من الـ ٢٤٠ migration، ولا سكربت استعادة مُجرَّب. راجِع `docs/system-audit/13_DEVOPS_AUDIT_AR.md`.

---

## 📝 ملاحظات للصيانة

1. **نظام الصلاحيات**: الأدوار والصلاحيات مُعرّفة في `shared/hooks/usePermissions.ts` و `shared/constants/permissionPages.ts`
2. **الشهر المحدد**: يُدار مركزياً عبر `TemporalContext` — كل الصفحات تتزامن
3. **Employee visibility**: موظفين الهروب/إنهاء الخدمة يُخفون تلقائياً — المنطق في `shared/lib/employeeVisibility.ts`
4. **Salary engine**: حساب الرواتب يمر عبر Edge Function → PostgreSQL RPC
5. **الـ imports**: استيراد Excel يدعم مطابقة ذكية للأسماء العربية
