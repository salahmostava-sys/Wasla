# وصلة — Wasla

نظام إدارة شركات التوصيل — يشمل إدارة الموظفين، الطلبات اليومية، الرواتب، السلف، المركبات، الحضور، والتنبيهات.


**Stack:** React 18 · TypeScript · Vite · Supabase · Express (Node.js) · FastAPI (Python) · TanStack Query · Tailwind CSS · React Aria Components


---

## 📊 Business Logic
- Salary calculation is centralized
- Based on platform rules
- ظهور التطبيقات في الطلبات والدوام يتبع تفعيل الشهر المختار؛ النوع «مختلط» يظهر في الاثنين، ويُستخدم التفعيل العام عند غياب إعداد خاص بالشهر.

---

## 🚀 التشغيل المحلي

### المتطلبات
- Node.js 22.22.1+ أو 24+ (أقل نسخة تشغّلها كل الأدوات: lint-staged وESLint 10 وvitest 4 وjsdom؛ Node 23 غير مدعوم منها) — مثبّت في `engines` بـ `package.json`
- npm (المشروع يستخدم npm workspaces — لا تستخدم pnpm أو yarn)

### الخطوات

```bash
# 1. Clone
git clone <repo-url>
cd Wasla

# 2. Install (من الجذر — يثبّت frontend و server معًا)
npm install

# 3. Environment variables
cp frontend/.env.example frontend/.env.local
# عدّل VITE_SUPABASE_URL و VITE_SUPABASE_PUBLISHABLE_KEY

# 4. Run (يشغّل الواجهة وخادم Express معًا)
npm run dev
```

الواجهة على `http://localhost:5173` · خادم Express على `http://localhost:3001`

> لتشغيل جزء واحد فقط: `npm run dev:frontend` أو `npm run dev:server`

بوابة البيانات المحمية تحتاج إعداد `SUPABASE_SERVICE_ROLE_KEY` في ملف `.env.local`
في جذر المشروع، وتطبيق ترحيلات الحماية الخاصة بـ `reserve_api_ingress_permits`
و`register_wasla_data_gateway` على قاعدة البيانات المستهدفة. مفتاح الخادم لا يحمل
بادئة `VITE_` ولا يُضاف إلى Git.

لمعاينة الواجهة محليًا قبل توفر ترحيلات البوابة، يمكن ضبط
`VITE_LOCAL_DIRECT_DATA_API=true` في `frontend/.env.local`. يعمل هذا الخيار أثناء
التطوير وعلى عناوين loopback فقط؛ تستخدم طلبات البيانات جلسة المستخدم وصلاحيات
RLS الحالية. إعدادات بناء الإنتاج وعناوين المواقع الأخرى تستمر باستخدام البوابة.
تتصل هذه المعاينة بقاعدة المشروع المحددة في الإعدادات، لذلك عمليات الحفظ تؤثر في
بيانات تلك القاعدة.

---

## 📁 هيكل المشروع

```
Wasla/                             ← npm workspaces (frontend + server)
│
├── frontend/                  ← React SPA (Vite · port 5173)
│   ├── app/                   ← Routing, providers, i18n, layout
│   │   ├── App.tsx            ← Route definitions
│   │   ├── routesManifest.ts  ← Sidebar navigation config
│   │   ├── providers/         ← Auth, Language, SystemSettings, Temporal, Theme
│   │   ├── layout/            ← DashboardLayout · PublicLayout
│   │   ├── i18n/              ← ملفات الترجمة
│   │   └── pages/             ← صفحات على مستوى التطبيق (NotFound)
│   │
│   ├── modules/               ← Feature modules (كل feature منفصلة)
│   │   ├── advances/          ← السلف
│   │   ├── alerts/            ← التنبيهات
│   │   ├── apps/              ← إدارة المنصات (أمازون، هنقرستيشن...)
│   │   ├── attendance/        ← الحضور والانصراف
│   │   ├── auth/              ← تسجيل الدخول والملف الشخصي
│   │   ├── dashboard/         ← لوحة التحكم
│   │   ├── employees/         ← الموظفين وفئاتهم (tiers)
│   │   ├── fuel/              ← استهلاك الوقود
│   │   ├── leaves/            ← الإجازات والسفر ومتابعة العودة
│   │   ├── letters/           ← نماذج الخطابات واعتماد الختم
│   │   ├── maintenance/       ← الصيانة وقطع الغيار
│   │   ├── orders/            ← الطلبات اليومية والورديات
│   │   ├── salaries/          ← الرواتب
│   │   ├── settings/          ← الإعدادات، المستخدمون والصلاحيات، أنظمة الرواتب
│   │   ├── vehicles/          ← المركبات وإسنادها للسائقين
│   │   ├── violations/        ← المخالفات
│   │   └── wallet/            ← المحفظة
│   │
│   ├── services/              ← Supabase API layer (طبقة الوصول للبيانات)
│   ├── shared/                ← مكونات وأدوات محايدة تجاه الميزات
│   │   ├── components/        ← UI عام (ui/, table/, layout/, Temporal/)
│   │   ├── hooks/             ← Custom hooks مشتركة
│   │   ├── lib/               ← Utility functions (validation, formatting…)
│   │   ├── constants/         ← ثوابت النظام
│   │   ├── context/           ← Contexts مشتركة
│   │   ├── design-system/     ← رموز التصميم
│   │   └── types/             ← Types مشتركة
│   ├── e2e/                   ← اختبارات Playwright
│
├── server/                    ← Express API server (Node.js · port 3001)
│   ├── index.js               ← نقطة الدخول — CORS، routes، Groq proxy
│   └── lib/
│       ├── handlers.js        ← منطق كل النقاط الخلفية (مشترك مع api/)
│       ├── requestValidation.js ← دوال التحقق المشتركة (isUuid، isValidMonth…)
│       └── loadEnv.js         ← تحميل متغيرات البيئة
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
├── docs/                      ← توثيق النظام والتدقيق
│
└── supabase/                  ← Database only
    └── migrations/            ← SQL migrations (مرتّبة بالتاريخ؛ cutoff في migration-policy.json والعدد مشتق بأداة التدقيق)
```

**التوثيق الحالي:** [docs/CURRENT_SYSTEM_STATUS.md](docs/CURRENT_SYSTEM_STATUS.md) · [docs/PERMISSIONS.md](docs/PERMISSIONS.md) · [DATABASE_CHANGE_POLICY.md](DATABASE_CHANGE_POLICY.md) · [MIGRATION_CHECKLIST.md](MIGRATION_CHECKLIST.md) · [docs/SUPABASE_MIGRATION_WORKFLOW.md](docs/SUPABASE_MIGRATION_WORKFLOW.md)

**مراجعة الكود والواجهة:** [الخلاصة والأعمال المتبقية](docs/audits/CODE_HEALTH.md).


**اتفاقيات التسمية:**
- صفحات الـ router تنتهي بـ `Page.tsx` (مثل `MotorcyclesPage.tsx`) وتعيش في `modules/<feature>/pages/`
- الاستيراد دائمًا عبر الـ aliases: `@app/*` · `@modules/*` · `@shared/*` · `@services/*` — لا مسارات نسبية عابرة للمجلدات
- `shared/` محايد تجاه الميزات؛ أي مكوّن يخصّ ميزة واحدة مكانه داخل موديولها

> **ملاحظة:** لا يتتبع المستودع Supabase Edge Functions ولا يعتمد عليها مسار التطبيق الحالي. المنطق الخلفي كله في `server/lib/handlers.js`، ويُشغَّل في بيئتين:
> - **محليًا:** `server/index.js` (Express · port 3001) — يضيف helmet وexpress-rate-limit وCORS
> - **الإنتاج:** `api/*.js` (Vercel Serverless) — أغلفة رقيقة تستورد نفس ملف المنطق
>
> للتأكد في أي وقت: `node scripts/validate-supabase-assets.mjs` يتحقق أن عدد ملفات Edge Functions داخل المستودع يساوي صفرًا. توجد أربع وظائف قديمة نشطة في مشروع Supabase المرتبط؛ لا تُحذف من Production قبل تدقيق اعتماد مستقل.

---

## 🧩 بنية الـ Module

كل module يتبع نفس النمط:

```
modules/[feature]/
├── pages/          ← صفحات الـ feature (تُربط بالـ router · تنتهي بـ Page.tsx)
├── components/     ← UI components خاصة بالـ feature
├── hooks/          ← Business logic + state management
├── lib/            ← Pure functions, calculations, utils
└── types.ts        ← Type definitions
```

`lib/` هو الاسم الموحّد للمنطق الخالص في كل الموديولات — لا `model/` ولا `utils/`. الموديولات الصغيرة (`alerts`, `wallet`, `auth`) تحتوي ما تحتاجه فقط، لكن ما تحتويه يتبع نفس الأسماء.

**تدفق البيانات:**
```
Page → Hook → Service → Supabase
                ↓
            TanStack Query (cache)
```

### 🚧 حدود الطبقات (مفروضة بـ ESLint)

قواعد في [eslint.config.js](frontend/eslint.config.js) تمنع انعكاس الاعتماديات — كسرها يفشل `npm run lint`:

| القاعدة | السبب |
|---|---|
| `shared/` و`services/` لا تستوردان من `@modules/*` وقت التشغيل | الاتجاه الصحيح هو module → shared/services. الاستيراد النوعي (`import type`) مسموح لأنه يُمحى عند البناء |
| ممنوع `../../` فأكثر | كل استيراد عابر للمجلدات يمر عبر alias، فنقل ملف لا يترك خلفه مسارات مكسورة |
| الأيقونات من `lucide-react` فقط | منع خلط مكتبات أيقونات |
| ممنوع `axios` / `swr` / `redux` | React Query هي طبقة حالة الخادم الوحيدة |

`@app/*` مسموح لـ `shared/` عمدًا: الـ providers (Auth, Language, Theme, Temporal) هي جذر التركيب الذي تستهلكه المكوّنات المشتركة — وهذا هو الاتجاه المقصود.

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

نقاط الإنتاج في `api/*.js` (منطقها في `server/lib/domains/` عبر `server/lib/handlers.js`):

| النقطة | الغرض | التخويل |
|---|---|---|
| `POST /api/salary-engine` | حساب الرواتب (`employee` / `month` / `month_preview`) | `admin` أو `finance` + صلاحية `salaries` |
| `POST /api/admin-update-user` | إنشاء/تعديل/حذف مستخدم · إبطال جلسة | `admin` أو صلاحية `settings.can_edit` مُفوَّضة |
| `POST /api/groq-chat` | وسيط Groq LLM | `admin` أو `operations` |
| `POST /api/ai-chat` | مساعد ذكي بأدوات قراءة فقط مقيدة بالصلاحيات | مستخدم مصادَق + فحص صلاحيات كل أداة |
| `POST /api/ai-analytics` | وسيط إلى FastAPI | `has_permission('ai_analytics','view')` |
| `ALL /api/data` | بوابة البيانات المحمية (PostgREST proxy) | مستخدم مصادَق + `RLS` + `reserve_api_ingress_permits` |
| `POST /api/telegram` | إدارة بوت تيليجرام والحملات وقسائم الرواتب | صلاحيات الوحدة المطلوبة (`settings` / `salaries` / إلخ) |
| `POST /api/telegram-webhook` | استقبال تحديثات Telegram Bot Webhook | توقيع `X-Telegram-Bot-Api-Secret-Token` |
| `GET /api/telegram-operations-alerts` · `/api/telegram-rider-alerts` | تنبيهات تيليجرام اليومية المجدولة | `CRON_SECRET` |

نقاط المستخدمين تمرّ بـ `requireAuth` (تحقّق JWT + فحص أن الحساب نشط) ثم `enforce_rate_limit` في قاعدة البيانات.

### Security
- **RLS** مُفعّل على كل الجداول — السياسات تستخدم `has_permission()` على الجداول المُ hardened. راجع [docs/PERMISSIONS.md](docs/PERMISSIONS.md) و[docs/CURRENT_SYSTEM_STATUS.md](docs/CURRENT_SYSTEM_STATUS.md)
- **Role-based access**: admin, hr, finance, operations, viewer
- **Rate limiting**: `enforce_rate_limit` RPC لكل مستخدم (٣٠/٦٠ث للرواتب · ١٥/٦٠ث للذكاء الاصطناعي) — fail-closed
- **Audit logging**: triggers على مستوى قاعدة البيانات · السجل غير قابل للتعديل أو الحذف من العميل
- **الجلسة**: `sessionStorage` + PKCE
- **رؤوس أمنية**: CSP كاملة + HSTS في `vercel.json`

---

## 🔧 الأوامر المتاحة

### من الجذر
| الأمر | الوصف |
|-------|-------|
| `npm run dev` | تشغيل الواجهة + خادم Express معًا |
| `npm run dev:frontend` · `npm run dev:server` | تشغيل جزء واحد فقط |
| `npm run build` | بناء الواجهة + فحص حجم الحزمة + نسخ الناتج إلى `public/` |
| `npm run test:server` | اختبارات `api/` و `server/lib/` |
| `npm run audit:migrations` · `npm run audit:supabase-usage` | تدقيق قاعدة البيانات |

### داخل `frontend/` (أو `npm run <cmd> -w frontend`)
| الأمر | الوصف |
|-------|-------|
| `npm run test` | تشغيل الاختبارات |
| `npm run test:watch` | اختبارات مستمرة |
| `npm run test:coverage` | تغطية الاختبارات |
| `npm run test:e2e` | اختبارات Playwright |
| `npm run typecheck` | فحص الأنواع |
| `npm run lint` | فحص ESLint |
| `npm run lint:fix` | إصلاح ESLint تلقائي |
| `npm run verify` | typecheck + lint + test + build |
| `npm run ci:local` | تشغيل بوابات CI محليًا بالترتيب (من الجذر) |
| `npm run gen:types` | توليد Types من Supabase |

---

## 🚢 Deploy

### Frontend (Vercel)
- مربوط بـ GitHub — push = auto deploy
- Environment variables مضبوطة في Vercel Dashboard

### النقاط الخلفية
تُنشر تلقائيًا مع الواجهة — `api/*.js` هي Vercel Serverless Functions، لا تحتاج أمر نشر منفصلًا.

**متغيرات بيئة مطلوبة على Vercel:**

| المتغيّر | ملاحظة |
|---|---|
| `SUPABASE_URL` · `SUPABASE_ANON_KEY` | قيم عامة (يمكن إعادة استخدام قيم `VITE_*`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **سرّ** — تحتاجه RPCs الرواتب. لا تضعه أبدًا ببادئة `VITE_` |
| `CRON_SECRET` | **سرّ** — يحمي مهمة تنبيهات تيليجرام اليومية المجدولة من Vercel |
| `TELEGRAM_WEBHOOK_ORIGIN` | رابط HTTPS العام للنسخة التي يستقبل عليها بوت تيليجرام الـ webhook (اختياري إذا كان رابط Vercel الإنتاجي متاحًا) |
| `ALLOWED_ORIGINS` | **إلزامي في الإنتاج** — بدونه ترفض النقاط الطلبات بـ 503 |
| `GROQ_API_KEY` | **على Vercel** لا في Supabase — يُقرأ من `process.env` في `api/_lib.js` |
| `AI_BACKEND_URL` · `AI_INTERNAL_KEY` | لتحليلات FastAPI (اختياري) |

### AI backend (FastAPI)
يحتاج `AI_INTERNAL_KEY` — **ترفض الخدمة الإقلاع بدونه**. للتطوير المحلي فقط يمكن `AI_ALLOW_INSECURE=true` (يعطّل المصادقة ويكشف `/docs` — لا تستخدمه في بيئة منشورة).

### Database Migrations
```bash
npm run db:deploy:production
```

> ⚠️ **قبل أي migration تمسّ بيانات:** خُذ نسخة احتياطية. لا يوجد في المشروع مسار تراجع تلقائي لأي migration مُطبَّقة. راجع [MIGRATION_CHECKLIST.md](MIGRATION_CHECKLIST.md) و[docs/SUPABASE_MIGRATION_WORKFLOW.md](docs/SUPABASE_MIGRATION_WORKFLOW.md).

---

## 📝 ملاحظات للصيانة

1. **نظام الصلاحيات:** per-user effective permissions منشورة — راجع [docs/PERMISSIONS.md](docs/PERMISSIONS.md)
2. **الشهر المحدد**: يُدار مركزياً عبر `TemporalContext` — كل الصفحات تتزامن
3. **Employee visibility**: موظفين الهروب/إنهاء الخدمة يُخفون تلقائياً — المنطق في `shared/lib/employeeVisibility.ts`
4. **Salary engine**: حساب الرواتب يمر عبر `POST /api/salary-engine` (منطقه في `server/lib/handlers.js`) → PostgreSQL RPC، ولا يعتمد على Edge Functions — راجع الملاحظة أعلاه.
5. **الـ imports**: استيراد Excel يدعم مطابقة ذكية للأسماء العربية
