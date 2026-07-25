# خطة المراجعة الشاملة لنظام Wasla

> **حالة الوثيقة:** خطة تنفيذ — المرحلة الأولى
> **تاريخ الإعداد:** 2026-07-25
> **الفرع:** `main` (نظيف عند بدء الاستكشاف)
> **آخر commit:** `903ee47 style(ui): standardize dropdown menus and action icons`
> **نطاق المراجعة:** المستودع بالكامل — frontend، server، api، ai-backend، supabase، scripts، CI، الوثائق

---

## 1. ملخص أولي لفهمي للنظام

Wasla نظام إدارة شركات توصيل، مبني كـ **SPA أحادي الصفحة** (React 18 + TypeScript + Vite) يتحدث مباشرة مع **Supabase (PostgreSQL)** كقاعدة بيانات وطبقة مصادقة، مع **طبقة خدمات خلفية رقيقة** تُستخدم فقط للعمليات التي تتطلب `service_role` أو أسرارًا خارجية.

### 1.1 ما وجدته فعليًا في الكود (مقابل ما تقوله الوثائق)

| العنصر | ما تقوله الوثائق | ما وجدته في الكود | الحالة |
|---|---|---|---|
| Supabase Edge Functions | `README.md:103-108` و`157-163` و`194-202` تصف 4 Edge Functions في `supabase/functions/` بلغة Deno + أوامر نشر بـ `--no-verify-jwt` | **لا يوجد مجلد `supabase/functions` إطلاقًا.** لا يوجد أي ملف يستخدم `Deno.` في الكود المصدري | ⚠️ **انحراف توثيقي مؤكد** — تمت هجرة الـ Edge Functions إلى Vercel Functions ولم تُحدَّث الوثائق |
| عدد الـ Backends | 3 (Express + Vercel + Edge) | فعليًا **2 فقط**: `server/index.js` (Express) و`api/functions/*.js` (Vercel) — والاثنان **يتشاركان نفس منطق العمل** من `server/lib/handlers.js` | ✅ أفضل مما توثّقه README |
| عدد الـ migrations | «180+» | **240 ملف** في `supabase/migrations/` | انحراف بسيط |
| RLS | «مُفعّل على كل الجداول» (`README.md:165`) | 98 عبارة `ENABLE ROW LEVEL SECURITY` + 970 `CREATE POLICY` — يحتاج تحقق فعلي: 28 سياسة تستخدم `USING (true)` | 🔍 يحتاج مراجعة تفصيلية |
| هيكل المشروع | يصف `modules/platform-accounts`, `modules/leaves`, `modules/performance` | هذه المجلدات **غير موجودة** — الموجود: advances, alerts, apps, attendance, dashboard, employees, finance, fuel, maintenance, orders, pages, salaries, settings, violations, wallet | ⚠️ انحراف توثيقي |
| البراند | «الاسم السابق مهمات التوصيل» | لا يزال الاسم القديم في `DESIGN.md:1`، `server/index.js:123` (`Muhimmat API server`)، `ai-backend/main.py:2,188` (`Muhimmat AI Engine`) | ⚠️ إعادة تسمية غير مكتملة |

### 1.2 المعمارية الفعلية المكتشفة

```
┌───────────────────────────────────────────────────────────────────────┐
│                        المتصفح (SPA — Vite build)                      │
│  frontend/app/App.tsx  →  createBrowserRouter (21 مسار + 12 redirect)  │
│  ProtectedRoute (مصادقة)  →  PageGuard (صلاحية الصفحة)                 │
│  TanStack Query cache (staleTime 5د · gcTime 10د · retry 1)            │
└───────────────┬───────────────────────────────────┬───────────────────┘
                │ (المسار الغالب — 95% من الحركة)    │ (مسار مميّز)
                ▼                                    ▼
┌───────────────────────────────────┐  ┌────────────────────────────────┐
│  Supabase JS Client (anon key)    │  │  Vercel Functions (Node CJS)   │
│  frontend/services/*.ts (70 ملف) │  │  api/functions/*.js (5 ملفات)  │
│  ├─ .from(table) مباشرة          │  │  wrapper رقيق (7 أسطر لكل ملف)  │
│  └─ .rpc(function)               │  │        │                        │
│         │                         │  │        ▼                        │
│         ▼                         │  │  server/lib/handlers.js (560س) │
│  ┌──────────────────────────────┐│  │  ├─ salaryEngineHandler        │
│  │  PostgreSQL + RLS            ││  │  ├─ adminUpdateUserHandler     │
│  │  ~98 جدول · 970 سياسة        ││◄─┤  ├─ groqChatHandler            │
│  │  162 SECURITY DEFINER fn     ││  │  ├─ aiChatHandler              │
│  │  RPCs: calculate_salary_*    ││  │  └─ aiAnalyticsHandler         │
│  └──────────────────────────────┘│  │      (service_role key)        │
└───────────────────────────────────┘  └──────┬──────────────┬──────────┘
                                              │              │
                    ┌─────────────────────────┘              ▼
                    ▼                          ┌──────────────────────────┐
        ┌────────────────────────┐             │  ai-backend (FastAPI)    │
        │  Groq API (LLM خارجي)  │             │  main.py · model.py      │
        └────────────────────────┘             │  X-Internal-Key auth     │
                                               │  sklearn LinearRegression│
                                               └──────────────────────────┘

بيئة التطوير المحلية: server/index.js (Express, port 3001) يستورد
نفس handlers.js — يضيف helmet + express-rate-limit + CORS + compression.
بيئة الإنتاج (Vercel): api/functions/* تستورد نفس handlers.js — لكن
بدون helmet وبدون express-rate-limit (تعتمد على vercel.json headers فقط).
```

### 1.3 مسار المصادقة والصلاحيات (كما فهمته من الكود)

```
تسجيل الدخول
  Login.tsx → supabase.auth.signInWithPassword()
      → JWT في localStorage (سلوك supabase-js الافتراضي)
      → AuthContext (frontend/app/providers/AuthContext.tsx) يوزّع user/session

حماية المسار (طبقة الواجهة — تجميلية فقط)
  ProtectedRoute  → يتحقق من وجود session
  PageGuard(pageKey) → usePermissions(pageKey) → usePermissionMap()
      → permissionsService.getUserPermissions(userId)
      → SELECT من جدول user_permissions (يمر عبر RLS)
      → DENY_ALL افتراضيًا إن لم توجد صلاحية

الفرض الحقيقي (3 طبقات مستقلة — يجب أن تتوافق)
  الطبقة 1: RLS Policies على الجداول (970 سياسة)
  الطبقة 2: role check داخل handlers.js (user_roles / user_permissions / RPC has_permission)
  الطبقة 3: SECURITY DEFINER functions (162) + GRANT EXECUTE

⚠️ ملاحظة معمارية مهمة: DEFAULT_PERMISSIONS في usePermissions.ts (165 سطر)
   يُصدَّر لكنه لا يُستخدم في usePermissions() نفسها — تحقق ما إذا كان
   dead code أو مصدر ثانٍ للحقيقة.
```

### 1.4 مسار حساب الرواتب

```
SalariesPage (الواجهة)
  → useSalaryPersistence.ts (574س) / useSalaryTable.ts
  → serverFunction.ts → POST /api/functions/salary-engine
      → salaryEngineHandler (handlers.js:100)
          1. requireAuth → getUser() + RPC is_active_user
          2. SELECT user_roles → يشترط admin أو finance
          3. validateSalaryRequest (requestValidation.js)
          4. getAdminClient() ← service_role key
          5. RPC enforce_rate_limit (30 طلب / 60 ثانية)
          6. توجيه حسب الوضع:
             mode=employee      → RPC calculate_salary_for_employee_month
             mode=month         → RPC calculate_salary_for_month
             mode=month_preview → RPC preview_salary_for_month

⚠️ منطق موازٍ محتمل في الواجهة:
   frontend/modules/salaries/lib/salaryDomain.ts (888 سطر)
   → يحتاج تحقق: هل يحسب الراتب مرة أخرى في المتصفح؟ إن نعم فهناك
     مصدران للحقيقة والـ preview قد لا يطابق الحفظ النهائي.

⚠️ دالة calculate_salary_for_employee_month مُعاد تعريفها في 20 migration
   مختلفًا — يجب تحديد التعريف الفعّال الأخير ومراجعته وحده.
```

### 1.5 مقاييس أولية للمشروع

| المقياس | القيمة |
|---|---|
| ملفات TypeScript/TSX | 522 (299 `.ts` + 223 `.tsx`) |
| إجمالي أسطر frontend | ~85,827 |
| ملفات migration SQL | 240 |
| ملفات اختبار | 103 (unit/integration) + 6 ملفات E2E (Playwright) |
| خدمات (services layer) | 70 ملف |
| `any` في الكود | 89 موضع |
| `@ts-ignore` / `@ts-expect-error` | 0 ✅ |
| `eslint-disable` | 17 موضع |
| `NOSONAR` | **548 موضع** ⚠️ (كتم واسع لتحذيرات SonarQube) |
| `console.log` | 0 ✅ (يوجد logger مخصص) |
| `dangerouslySetInnerHTML` | 0 ✅ |
| TODO/FIXME/HACK | 4 فقط |
| أكبر ملف مصدري | `services/supabase/types.ts` (3,924س — مولّد) |
| أكبر ملف بشري | `modules/pages/UsersAndPermissions.tsx` (1,143س) |
| أكبر migration | `20260606000007_unified_rls_policies.sql` (1,357س) |

---

## 2. المكونات الرئيسية المكتشفة

### 2.1 الواجهة (`frontend/`)
- **نقطة الدخول:** `app/main.tsx` → `app/App.tsx`
- **التوجيه:** `createBrowserRouter` — 21 مسار محمي + 12 إعادة توجيه + `routesManifest.ts` للقائمة الجانبية
- **مزوّدات السياق (6):** `AuthContext`, `LanguageContext`, `SystemSettingsContext`, `TemporalContext`, `ThemeContext`, `MobileSidebarContext` + `UndoContext`
- **15 module:** advances, alerts, apps, attendance, dashboard, employees, finance, fuel, maintenance, orders, pages, salaries, settings, violations, wallet
- **طبقة الخدمات:** 70 ملف في `services/` — كلها تكتب إلى Supabase مباشرة
- **`shared/`:** 40 hook، 62 ملف lib، design-system، مكونات UI (shadcn)

### 2.2 الخدمات الخلفية
| الخدمة | الملفات | الغرض | البيئة |
|---|---|---|---|
| Express | `server/index.js` (128س) | تطوير محلي — port 3001 | dev |
| منطق مشترك | `server/lib/handlers.js` (560س) + `requestValidation.js` | 5 معالجات: salary-engine, admin-update-user, groq-chat, ai-chat, ai-analytics | dev+prod |
| Vercel Functions | `api/functions/*.js` (5×7س) + `api/_lib.js` (159س) + `api/_aiTools.js` | الإنتاج | prod |
| FastAPI | `ai-backend/main.py` (469س) + `model.py` | 8 endpoints تحليلات ML | منفصلة |

### 2.3 قاعدة البيانات (`supabase/`)
- 240 migration، أقدمها `20260106000000`، أحدثها `20260723020000_add_company_address`
- `config.toml`, `manual_sync.sql`, `migration-policy.json`
- `oneoff/` — 10 ملفات SQL تُشغَّل يدويًا (خارج نظام الـ migrations) ⚠️
- `migrations_consolidated_draft/` — محاولة دمج غير مكتملة

### 2.4 CI/CD والأدوات
- 4 workflows: `build.yml`, `sonarqube.yml`, `supabase-baseline.yml`, `system-audit.yml`
- 40+ سكربت في `scripts/` (بعضها PowerShell لإصلاحات Sonar آلية)
- `vercel.json` — CSP كامل + رؤوس أمنية + قواعد cache
- Husky pre-commit hooks

---

## 3. ترتيب مراجعة المكونات (والمنطق وراء الترتيب)

سأراجع بترتيب **«الأخطر أولًا، والأكثر اعتمادية أولًا»**:

| # | المكوّن | لماذا هذا الترتيب |
|---|---|---|
| 1 | بوابات الجودة (typecheck/lint/test/build) | لا معنى لأي مراجعة إن كانت البوابات نفسها معطّلة — **وقد وجدت مؤشرًا خطيرًا هنا بالفعل (بند 5.1)** |
| 2 | المصادقة والجلسات | كل شيء آخر يعتمد على صحتها |
| 3 | RLS + SECURITY DEFINER + GRANTs | خط الدفاع الأخير — إن سقط سقط كل شيء |
| 4 | نظام الصلاحيات (3 طبقات) | تسريب البيانات وتجاوز الصلاحيات |
| 5 | محرك الرواتب + العمليات المالية | أخطر منطق أعمال ماليًا |
| 6 | APIs والخدمات الخلفية | سطح الهجوم المباشر |
| 7 | AI backend + ميزات LLM | prompt injection + تسريب بيانات لمزود خارجي |
| 8 | منطق الأعمال لبقية الـ modules | صحة وظيفية |
| 9 | المعمارية والديون التقنية | صيانة وتوسّع |
| 10 | الأداء | يظهر مع النمو |
| 11 | UI/UX والتصميم | تجربة المستخدم |
| 12 | الاختبارات والتغطية | ثقة مستقبلية |
| 13 | DevOps والنشر | استمرارية |

---

## 4. الملفات والمجلدات ذات الأولوية

### 4.1 أولوية قصوى — أمن ومصادقة (سأقرأها كلها كاملة)
```
api/_lib.js                                  ← requireAuth · requireRole · setCors
api/_aiTools.js                              ← أدوات LLM (سطح prompt injection)
server/lib/handlers.js                       ← كل منطق العمل الخلفي (560س)
server/lib/requestValidation.js              ← كل validation المدخلات
server/index.js                              ← CORS · helmet · rate limit
frontend/app/providers/AuthContext.tsx
frontend/shared/components/ProtectedRoute.tsx
frontend/shared/components/PageGuard.tsx
frontend/shared/hooks/usePermissions.ts
frontend/services/permissionsService.ts
frontend/services/userPermissionService.ts
frontend/services/authService.ts
frontend/services/supabase/client.ts
frontend/shared/lib/session/sessionManager.ts
frontend/shared/lib/security.ts
frontend/shared/lib/security/sanitize.ts
frontend/shared/lib/storagePath.ts
vercel.json · frontend/vite.config.ts
```

### 4.2 أولوية قصوى — RLS وقاعدة البيانات
```
supabase/migrations/20260606000007_unified_rls_policies.sql        (1,357س)
supabase/migrations/20260628130500_fix_all_remaining_rls.sql         (759س)
supabase/migrations/20260320000002_rls_comprehensive_fix.sql         (764س)
supabase/migrations/20260326013000_..._core_rls_audit_rpc.sql        (795س)
supabase/migrations/20260712000000_user_permissions_source_of_truth.sql
supabase/migrations/20260712033000_harden_security_definer_execute_privileges.sql
supabase/migrations/20260716000000_harden_active_users_and_file_access.sql
supabase/migrations/20260718000000_harden_exposed_security_definer_rpcs.sql
supabase/migrations/20260722143039_harden_dashboard_views_and_live_data.sql
supabase/oneoff/*.sql                                  ← 10 ملفات خارج النظام
+ كل الـ 240 migration بفحص آلي (بند 6)
```

### 4.3 أولوية قصوى — الرواتب والمال
```
frontend/modules/salaries/lib/salaryDomain.ts            (888س) ← منطق موازٍ محتمل
frontend/modules/salaries/hooks/useSalaryPersistence.ts  (574س)
frontend/modules/salaries/hooks/useSalaryTable.ts
frontend/services/salaryService.ts                       (685س)
frontend/services/salaryDataService.ts
frontend/services/salaryDraftService.ts
frontend/services/salarySchemeService.ts
frontend/services/advanceService.ts
frontend/services/financeService.ts · treasuryService.ts · walletService.ts
frontend/services/externalDeductionService.ts
frontend/shared/lib/salaryValidation.ts
آخر تعريف فعّال لـ: calculate_salary_for_employee_month
                    calculate_salary_for_month
                    preview_salary_for_month
```

### 4.4 أولوية عالية — أكبر الملفات (تعقيد ومسؤوليات متعددة)
```
frontend/modules/pages/UsersAndPermissions.tsx      (1,143س)
frontend/modules/pages/Motorcycles.tsx              (1,132س) ← 8 أخطاء TS
frontend/modules/pages/EmployeeTiers.tsx              (943س)
frontend/modules/advances/components/AddAdvanceModal.tsx (848س)
frontend/modules/pages/settings-hub/ActivityLogContent.tsx (836س)
frontend/modules/salaries/components/SalaryTable.tsx  (688س) ← 12 خطأ TS
frontend/modules/dashboard/lib/performanceEngine.ts   (679س)
frontend/modules/orders/utils/spreadsheetFileOps.ts   (634س)
```

### 4.5 أولوية عالية — AI
```
ai-backend/main.py (469س) · ai-backend/model.py
api/_aiTools.js
frontend/services/aiService.ts · analyticsService.ts · predictionService.ts
frontend/shared/lib/analytics/riderPredictionAnalytics.ts
```

---

## 5. المخاطر الأولية المتوقعة

مرتبة حسب ما رأيته فعلًا في الكود خلال الاستكشاف. **البنود 5.1 و5.2 و5.3 مؤكدة بالفعل** — بقيتها فرضيات ستُختبر.

### 5.1 🔴 مؤكد — بوابة `typecheck` معطّلة تمامًا (لا تفحص أي ملف)

**الدليل:** `frontend/tsconfig.json` يحتوي `"files": []` مع `"references"` فقط (solution-style config). الأمر `tsc --noEmit` على هذا الملف **لا يفحص أي ملف** ويعود دائمًا بـ exit 0 (فحص المشاريع المُشار إليها يتطلب `tsc -b`).

**تحقق فعلي شغّلته:**
```
$ npx tsc --noEmit                        (ما يشغّله npm run typecheck)
→ exit=0 · صفر مخرجات

$ npx tsc -p tsconfig.app.json --noEmit   (المشروع الحقيقي)
→ exit=2 · 192 خطأ TypeScript
```

**الأخطاء الحقيقية المخفية موزّعة على ملفات إنتاجية:**
`SalaryTable.tsx` (12) · `Motorcycles.tsx` (8) · `VehicleReportPage.tsx` (7) · `treasuryService.ts` (4) · `Alerts.tsx` (4) · `employeeService.ts` (3) · `useSalaryTable.ts` (3) · `vehicleReportService.ts` (3) … إضافة إلى أخطاء في ملفات اختبار.

**الأثر:** كل من `npm run verify` و`npm run audit:frontend` و`build.yml` في CI يمر بنجاح كاذب. هذا **السبب الجذري المباشر** لخطأ الإنتاج الذي ظهر اليوم (`ReferenceError: Download is not defined` في `OrdersSpreadsheetToolbar.tsx` — 5 أيقونات مستخدمة بدون import، وقد أصلحته قبل بدء المراجعة).

**التصنيف المتوقع:** DevOps/Testing · Critical · P0

### 5.2 🟠 مؤكد — انحراف توثيقي واسع يضلّل أي مراجع أو مطور جديد

- `README.md:103-108,157-163,194-202` تصف Edge Functions غير موجودة، وتوصي بأوامر نشر `--no-verify-jwt` لخدمات لم تعد موجودة.
- `README.md:213` يشير إلى `shared/constants/permissionPages.ts` (موجود) لكن أيضًا إلى `supabase/functions/` (غير موجود).
- `usePermissions.ts:26-28` توثيق داخلي يشير إلى `supabase/functions/` غير الموجود.
- `README.md` يذكر modules غير موجودة (`platform-accounts`, `leaves`, `performance`).
- البراند القديم «Muhimmat» باقٍ في `DESIGN.md:1`, `server/index.js:123`, `ai-backend/main.py:2,188`.

**التصنيف المتوقع:** Architecture/Documentation · Medium · P2

### 5.3 🟠 مؤكد — 548 موضع `NOSONAR`

كتم واسع النطاق لتحذيرات التحليل الساكن. بعضها له تعليق مبرِّر (مثل `server/index.js:122`)، لكن الحجم يعني أن SonarQube/SonarCloud **لم يعد بوابة جودة فعّالة**. سأصنّف كل `NOSONAR` في مسار أمني حسّاس على حدة.

### 5.4 🔴 فرضيات أمنية عالية الخطورة (تحتاج إثبات)

| # | الفرضية | مؤشر أولي رأيته |
|---|---|---|
| أ | **28 سياسة RLS بـ `USING (true)`** تسمح بقراءة/كتابة غير مقيّدة | `grep` على migrations أرجع 28 نتيجة + 2 بـ `WITH CHECK (true)` |
| ب | **162 دالة `SECURITY DEFINER`** — تجاوز RLS. 256 عبارة `SET search_path` (قد لا تُغطّي كلها) | يحتاج مطابقة دالة-بدالة |
| ج | **14 عبارة `GRANT ... TO anon`** — منح لمستخدم غير مصادَق | يحتاج فحص كل واحدة |
| د | `frontend/modules/pages/Motorcycles.tsx` وغيرها تستدعي Supabase مباشرة — **هل يوجد endpoint/جدول بلا RLS فعّال؟** | 70 ملف service يكتب مباشرة |
| هـ | **`requireRole` في `api/_lib.js:89` يستعلم `user_roles` عبر `callerClient` (anon key + JWT المستخدم)** — إن كانت سياسة `user_roles` تسمح للمستخدم بتعديل صفّه، يمكن ترقية الصلاحيات | `api/_lib.js:92-99` |
| و | نفس النمط في `handlers.js:107-116` (salary engine) و`:266-286` (user management) و`:365-373` (groq) | 4 مواضع |
| ز | **تفويض `settings.can_edit` يمنح إدارة المستخدمين** لغير الـ admin (`handlers.js:278-285`) — يوجد حاجز `assertDelegateAllowed` لكن يجب اختبار كل مسار | `handlers.js:291-308` |
| ح | `setCors` في `api/_lib.js:108-124`: عندما `ALLOWED_ORIGINS` فارغة **لا يُرفض أي origin** — إعداد إنتاجي ناقص = CORS مفتوح فعليًا | `api/_lib.js:113` شرط `size > 0` |
| ط | Vercel functions **لا تمر بـ helmet ولا express-rate-limit** — الحماية الوحيدة هي `enforce_rate_limit` RPC + رؤوس `vercel.json` | مقارنة `server/index.js` مع `api/functions/*` |
| ي | **`ai-backend`: المصادقة تُلغى تلقائيًا إن لم يُضبط `AI_INTERNAL_KEY`** (`main.py:170-171`) و`/docs` يُكشف في نفس الحالة (`main.py:191-192`) | حماية `ENV=production` فقط (`main.py:66-72`) |
| ك | **`import redis` في منتصف `main.py:121`** بعد كود التنفيذ — و`redis` في requirements لكن المنطق fallback يبتلع الأخطاء (`main.py:146-147`) | `main.py:121-147` |
| ل | Prompt injection عبر `api/_aiTools.js` — أدوات LLM تُنفَّذ بـ `callerClient` ودور المستخدم (`handlers.js:430`) | يحتاج قراءة `_aiTools.js` كاملة |
| م | تخزين JWT في `localStorage` (سلوك supabase-js الافتراضي) — عرضة لـ XSS إن وُجدت ثغرة XSS | CSP في `vercel.json` يخفّف لكن لا يمنع |
| ن | `supabase/oneoff/*.sql` (10 ملفات) — تعديلات يدوية خارج نظام الـ migrations = انحراف مؤكّد بين البيئات | وجود المجلد نفسه |

### 5.5 🟡 فرضيات مالية/منطقية (تحتاج إثبات)

| # | الفرضية | مؤشر أولي |
|---|---|---|
| أ | **مصدران للحقيقة في حساب الراتب**: `salaryDomain.ts` (888س، مع 1,008س اختبارات) في المتصفح + RPCs في PostgreSQL → `preview` قد لا يطابق الحفظ النهائي | حجم الملف + وجود `mode=month_preview` منفصل |
| ب | **`calculate_salary_for_employee_month` مُعاد تعريفها في 20 migration** — احتمال تعريف قديم فعّال أو تعارض | `grep` على migrations |
| ج | **لا idempotency key** في `salary-engine` — الضغط المزدوج/إعادة الإرسال قد يُنتج راتبًا مكرّرًا | `handlers.js:100-141` لا يمرّر أي مفتاح تفرّد |
| د | **rate limit = 30/60ث** للـ salary engine — لا يمنع تكرارًا خلال ثوانٍ | `handlers.js:124` |
| هـ | استخدام `float`/`Number()` للمبالغ (`handlers.js:67` `Number(manual_deduction)`) بدل `numeric` — أخطاء تقريب | يحتاج فحص أنواع الأعمدة |
| و | `handleUpdateUser` (`handlers.js:237-242`) ينفّذ 3 طبقات تحديث **بدون transaction** — فشل جزئي = حالة غير متسقة (auth محدّث، role لا) | `handlers.js:238-240` |
| ز | `handleCreateUser` له تنظيف تعويضي يدوي (`handlers.js:168-174`) — أفضل من لا شيء لكنه ليس ذريًا | نفس الملف |
| ح | تعديل قواعد المنصة بعد إنشاء رواتب سابقة — هل يوجد snapshot للقواعد؟ | يحتاج فحص schema |

### 5.6 🟡 فرضيات أداء

- `services/supabase/types.ts` (3,924س) في الـ bundle — يحتاج تأكيد أنه types-only (يُحذف عند البناء)
- 70 ملف service يستعلم Supabase مباشرة — احتمال N+1 وجلب كل السجلات بلا `limit`
- `xlsx` من CDN tarball في `dependencies` — حجم كبير + عدم قابلية تثبيت الإصدار عبر registry
- `html2canvas` + `jspdf` + `recharts` — chunks ثقيلة
- `performanceEngine.ts` (679س) — حسابات ثقيلة في المتصفح
- Dashboard RPCs أُعيد تعريفها 5 مرات في يوليو 2026 (`fix_dashboard_stats` → `revert` → `optimize`) = مشكلة أداء معروفة غير محلولة

### 5.7 🟡 فرضيات UI/UX

- **انتهاك مؤكد لـ `DESIGN.md:48` («NO emojis anywhere»)**: `OrdersSpreadsheetToolbar.tsx:21,28,34` تستخدم `📦 ⏰ 🔄`
- `DESIGN.md` يمنع `Inter` ويوجب `Geist` — يحتاج فحص `tailwind.config.js` و`index.css`
- `DESIGN.md:24` يوجب skeleton loaders ويمنع spinners — لكن `Loader2` (spinner) مستخدم في عدة أماكن
- RTL + عربي: يحتاج فحص محاذاة الأرقام والتواريخ والجداول
- استجابة الجداول على الهاتف (`DESIGN.md:36-37` يمنع الـ horizontal overflow)

---

## 6. أدوات وأوامر الفحص التي سأستخدمها

كل أمر سيُسجَّل مع مخرجاته الحقيقية في `docs/system-audit/16_COMMANDS_AND_RESULTS.md`. **لن أدّعي نجاح أي أمر لم أشغّله.**

### 6.1 الأوامر الأساسية
```bash
# التبعيات (مثبّتة مسبقًا — سأتحقق فقط)
npm ls --depth=0                              # root
npm ls --depth=0 -w frontend

# البوابات (بالإعداد الصحيح، ليس المعطّل)
cd frontend && npx tsc -p tsconfig.app.json --noEmit   # ← الفحص الحقيقي
cd frontend && npx tsc -p tsconfig.node.json --noEmit
cd frontend && npm run lint          -- --format=json
cd frontend && npm run lint:strict                      # 0 warnings
cd frontend && npm run test          -- --reporter=verbose
cd frontend && npm run test:coverage
cd frontend && npm run build
cd frontend && npx cross-env ANALYZE=true vite build    # تحليل الـ bundle

# الخدمات الخلفية
node --test server/lib/requestValidation.test.js
node --test scripts/baseline/*.test.mjs
node --test scripts/check-migration-history.test.mjs

# سكربتات المراجعة الداخلية للمشروع
npm run audit:bundle              # scripts/check-frontend-bundle.mjs
npm run audit:migrations          # scripts/check-migration-history.mjs
npm run audit:supabase-usage      # scripts/audit-supabase-usage.mjs
node scripts/system-audit.mjs
node scripts/validate-supabase-assets.mjs

# التبعيات والثغرات
npm audit --json                  # root
npm audit --json -w frontend
npm outdated
pip list --outdated               # ai-backend (إن أمكن)
```

### 6.2 فحوص ساكنة مخصّصة سأكتبها
| الفحص | الطريقة |
|---|---|
| جداول بلا RLS | استخراج كل `CREATE TABLE` مقابل كل `ENABLE ROW LEVEL SECURITY` |
| سياسات فضفاضة | `USING (true)` · `WITH CHECK (true)` · `TO public` · بدون `WITH CHECK` على UPDATE/INSERT |
| `SECURITY DEFINER` بلا `search_path` | مطابقة كل تعريف دالة مع وجود `SET search_path` داخله |
| `GRANT` زائدة | كل `GRANT ... TO anon|authenticated|public` |
| RPCs مكشوفة | مقارنة `GRANT EXECUTE` مع فحوص الصلاحية الداخلية |
| migrations متعارضة | آخر تعريف فعّال لكل دالة/سياسة (240 ملف بالترتيب الزمني) |
| مفاتيح مكشوفة | نمط `eyJ` (JWT) · `sk-` · `sbp_` · `service_role` في كل الملفات المتتبَّعة + تاريخ git |
| تسريب VITE_ | كل `import.meta.env.VITE_*` — التأكد أن لا سرّ يصل المتصفح |
| ملفات ميتة | تحليل الاستيرادات (كل ملف غير مستورد من أي مكان) |
| تكرار | مقارنة دوال متشابهة بين modules |
| N+1 | حلقات `for/map` تحتوي `await supabase` |
| استعلامات بلا حدّ | `.select(` بدون `.limit(` أو `.range(` |
| نقاء المال | `parseFloat`/`Number`/`*`/`+` على حقول مبالغ + `toFixed` |
| تنظيف effects | `useEffect` مع listener/timer بدون `return () =>` |

### 6.3 ما لن أفعله (حدود صريحة)
- ❌ **لا اختبار هجومي على أي خدمة إنتاجية.** كل الفحص الأمني ساكن (SAST) + استدلال من الكود.
- ❌ **لا اتصال بقاعدة بيانات Supabase الحقيقية.** لا أملك بيانات اعتماد ولن أطلبها.
- ❌ **لا تشغيل `supabase db push`** ولا أي تعديل على بيانات فعلية.
- ❌ **لا عرض أي مفتاح أو سرّ أو بيانات مستخدم** في التقارير — سأشير للموضع فقط.
- ⚠️ لن أشغّل `npx supabase start` (يتطلب Docker) — إن كان متاحًا سأجرّب تشغيل الـ migrations من صفر محليًا؛ وإن لم يكن سأوضّح ذلك و أُدرج التحقق في `18_UNVERIFIED_RISKS.md`.

---

## 7. الاختبارات التي سأشغّلها

| النوع | الأمر | الحالة المتوقعة |
|---|---|---|
| Unit + Integration (Vitest) | `npm run test -w frontend` | 103 ملف اختبار — سأسجّل النتيجة الحقيقية بما فيها أي فشل |
| التغطية | `npm run test:coverage -w frontend` | سأنقل الأرقام كما هي — **لن أختلق رقمًا** |
| Node (validation) | `node --test server/lib/requestValidation.test.js` | — |
| Node (scripts) | `node --test scripts/**/*.test.mjs` | — |
| Python | `pytest ai-backend/test_smoke.py` | يتطلب venv — إن فشل التحضير سأوضّح السبب |
| E2E (Playwright) | `npx playwright test` | **يحتاج بيانات اعتماد حقيقية** (`E2E_DASHBOARD_EMAIL/PASSWORD`) → سأراجع الكود فقط ولن أشغّلها |
| Build | `npm run build -w frontend` | — |

**اختبارات جديدة سأكتبها** (للمشاكل Critical/High فقط، بعد إثباتها):
- Golden tests لمحرك الرواتب (طبيعي / حدّي / خاطئ)
- اختبارات صلاحيات على `requireRole` / `resolveUserManagementAccess` / `assertDelegateAllowed`
- اختبارات regression أمنية لكل ثغرة مؤكدة
- اختبار يمنع رجوع مشكلة الأيقونات المفقودة (typecheck فعّال في CI)

---

## 8. طريقة التحقق من المشاكل الأمنية

منهجية **SAST + تتبّع التدفق يدويًا** — لا اختبار حيّ.

### 8.1 المنهجية لكل ثغرة مرشّحة
```
1. تحديد source  (من أين تدخل بيانات المستخدم؟)
2. تتبّع التدفق  (ما الطبقات التي تمرّ بها؟)
3. تحديد sink    (أين تُستخدم؟ SQL · HTML · fetch · fs · prompt)
4. البحث عن الحاجز (validation؟ sanitization؟ parameterization؟ authz؟)
5. تقييم الالتفاف (هل يمكن تجاوز الحاجز؟)
6. كتابة سيناريو استغلال ملموس (خطوة بخطوة)
7. تصنيف: CWE + OWASP + الخطورة + الثقة
8. اقتراح patch عملي + اختبار regression
```

### 8.2 التغطية المرجعية
- **OWASP Top 10 (2021):** A01 Broken Access Control · A02 Cryptographic Failures · A03 Injection · A04 Insecure Design · A05 Security Misconfiguration · A06 Vulnerable Components · A07 Auth Failures · A08 Data Integrity · A09 Logging Failures · A10 SSRF
- **OWASP API Top 10 (2023):** API1 BOLA · API2 Broken Auth · API3 BOPLA · API4 Resource Consumption · API5 BFLA · API6 Business Flows · API7 SSRF · API8 Misconfig · API9 Inventory · API10 Unsafe APIs
- **OWASP LLM Top 10:** LLM01 Prompt Injection · LLM02 Insecure Output · LLM06 Info Disclosure · LLM08 Excessive Agency

### 8.3 مصفوفة الفحص العملية
| الفئة | كيف سأتحقق تحديدًا |
|---|---|
| JWT | تتبّع كل `getUser()` — التأكد أنه يُتحقق مع Supabase وليس فكّ ترميز محلي |
| الجلسات | `sessionManager.ts` — timeout · refresh · logout كامل · session fixation |
| تخزين الأسرار | grep على أنماط المفاتيح في الملفات المتتبَّعة + `git log -p` للتاريخ |
| CORS | مصفوفة: (بيئة × ALLOWED_ORIGINS × مسار) لكل من Express و Vercel و FastAPI |
| CSRF | هل هناك مصادقة قائمة على cookie؟ (JWT في header = محصّن نسبيًا) |
| IDOR/BOLA | لكل endpoint: هل المُعرَّف المُمرَّر يُتحقق من ملكيته؟ |
| BFLA | لكل عملية admin: هل الفحص على الخادم أم الواجهة فقط؟ |
| Mass assignment | كل `.update(obj)` / `.insert(obj)` — هل الحقول محصورة بقائمة بيضاء؟ |
| SQL Injection | كل `EXECUTE` / `format()` / string concat داخل دوال PL/pgSQL |
| XSS | `dangerouslySetInnerHTML` (0 حاليًا) · `innerHTML` · `DOMPurify` usage |
| CSV/Excel injection | كل تصدير: هل الخلايا التي تبدأ بـ `= + - @` مُهرَّبة؟ |
| Path traversal | `storagePath.ts` + كل بناء مسار Storage |
| SSRF | كل `fetch(` بعنوان متأثر بالمستخدم — خصوصًا `AI_BACKEND_URL` و`analyticsRequest.path` |
| ReDoS | كل regex معقّد على مدخل مستخدم |
| Prototype pollution | كل دمج كائنات / `JSON.parse` على مدخل غير موثوق |
| رفع الملفات | نوع · حجم · تخزين · تنفيذ |
| Rate limiting | تحليل التفاف: هل `enforce_rate_limit` يمكن تجاوزه؟ هل الـ IP-based قابل للانتحال؟ |
| Prompt injection | `_aiTools.js` — هل بيانات النظام تُدرج في prompt بلا تنقية؟ هل ردّ LLM يُنفَّذ؟ |
| تسريب للـ LLM | ما البيانات الفعلية المرسلة لـ Groq؟ (أسماء · رواتب · معرّفات) |

---

## 9. طريقة التحقق من الصلاحيات وRLS

### 9.1 بناء الحالة النهائية للسكيما من 240 migration
لأن السياسات والدوال تُعاد تعريفها مرارًا، لن أثق بأي ملف منفرد. سأبني **جدول الحالة النهائية** بمعالجة الـ migrations بالترتيب الزمني، وتتبّع كل `CREATE POLICY` / `DROP POLICY` / `ALTER POLICY` / `CREATE OR REPLACE FUNCTION` / `GRANT` / `REVOKE` — والنتيجة هي آخر تعريف فعّال لكل كائن.

### 9.2 مصفوفة RLS المطلوبة (في `04_SUPABASE_RLS_AUDIT_AR.md`)
| الجدول | العملية | اسم السياسة | من يستطيع؟ | الشرط (USING / WITH CHECK) | آمنة؟ | المشكلة المحتملة | الإصلاح المقترح |
|---|---|---|---|---|---|---|---|

### 9.3 معايير «غير آمنة»
- `USING (true)` أو `WITH CHECK (true)` على جدول يحتوي بيانات حسّاسة
- `TO public` أو `TO anon` على جدول أعمال
- `UPDATE` / `INSERT` بلا `WITH CHECK` (يسمح بتغيير المالك)
- سياسة تعتمد على `auth.jwt() -> 'user_metadata'` (قابل للتعديل من العميل ⚠️)
- سياسة تعتمد على جدول يمكن للمستخدم تعديله (مثل `user_roles` لو كانت سياسته فضفاضة)
- `SECURITY DEFINER` بلا `SET search_path` (قابل للاختطاف)
- جدول بلا `ENABLE ROW LEVEL SECURITY` أصلًا
- `FORCE ROW LEVEL SECURITY` غائب على جداول يملكها نفس دور التطبيق

### 9.4 مصفوفة توافق الطبقات الثلاث
لكل مورد (`employees`, `salaries`, `advances`, `finance`, `settings`, …) × كل دور (`admin`, `hr`, `finance`, `operations`, `viewer`) × كل عملية (`view`, `edit`, `delete`):

| المورد | الدور | الطبقة 1: RLS | الطبقة 2: API | الطبقة 3: UI (`DEFAULT_PERMISSIONS`) | متوافقة؟ |
|---|---|---|---|---|---|

**كل عدم توافق = finding.** الأخطر: حالة تسمح فيها RLS بما تمنعه الواجهة (لأن المستخدم يستطيع استدعاء Supabase مباشرة من console المتصفح بنفس الـ anon key والـ JWT).

### 9.5 اختبار الالتفاف على الواجهة
لكل صفحة محمية بـ `PageGuard`: هل استدعاء الخدمة المقابلة مباشرة (بدون الواجهة) يُرفض على مستوى قاعدة البيانات؟ إن كان الجواب لا، فـ`PageGuard` تجميلي والبيانات مكشوفة.

---

## 10. طريقة مراجعة الواجهة والتصميم

### 10.1 المصادر
1. **`DESIGN.md`** — العقد التصميمي المُلزم (58 سطر، قواعد صريحة + محظورات)
2. **`docs/DESIGN_SYSTEM.md`** و**`docs/UI_STANDARDS.md`** — معايير داخلية
3. **`frontend/shared/design-system/`** + `tailwind.config.js` + `app/styles/index.css`
4. **لقطات الشاشة الموجودة** — `scratch/ui-audit/` (~20 لقطة desktop) و`artifacts/audit/` (login بأربع حالات)

### 10.2 المنهجية
- **مراجعة كود أولًا:** استخراج القيم الفعلية (ألوان، خطوط، مسافات، أنصاف أقطار) ومقارنتها ببنود `DESIGN.md` بندًا ببند.
- **فحص الحالات الأربع** لكل شاشة رئيسية: loading / error / empty / disabled — بالبحث في الكود عن وجودها فعلًا.
- **RTL والعربية:** فحص `dir` · `ms-*`/`me-*` مقابل `ml-*`/`mr-*` · محاذاة الأرقام · تنسيق التواريخ · `LanguageContext`.
- **الاستجابة:** فحص كل جدول ونموذج ومودال — هل يوجد `overflow-x` على `<body>`؟ هل الـ tap targets ≥ 44px؟
- **الوصولية:** `aria-*` · `role` · focus states · تباين الألوان · الاعتماد على اللون وحده للدلالة · keyboard navigation.
- **منع الخطأ البشري:** تأكيد العمليات المدمّرة · التراجع (`UndoContext` موجود — هل يُستخدم فعلًا؟) · حفظ المسودات (`salaryDraftService` موجود).
- **الاتساق بين الـ modules:** مقارنة أنماط الجداول والأزرار والفلاتر بين 15 module.
- **التشغيل الحيّ:** إن استطعت تشغيل dev server محليًا (`npm run dev -w frontend`) سأتفقد الشاشات الرئيسية في المتصفح؛ وإن تعذّر (لغياب اتصال Supabase) سأعتمد على الكود واللقطات الموجودة **وأوضّح ذلك صراحة**.

### 10.3 شكل التقرير
لكل مشكلة: المشكلة · الشاشة/المكوّن · الملف:السطر · الأثر على المستخدم · الخطورة · الحل المقترح · Wireframe نصي عند الحاجة.
**لن أقترح إعادة تصميم شاملة.** التركيز على تحسينات عملية صغيرة قابلة للتنفيذ.

---

## 11. المخرجات النهائية

### 11.1 التقارير — `docs/system-audit/`
| # | الملف | المحتوى |
|---|---|---|
| 00 | `00_EXECUTIVE_SUMMARY_AR.md` | ملخص لمالك غير تقني: 7 تقييمات من 10 (كل واحد مربوط بأدلة) · أعداد المشاكل حسب الخطورة · أهم 10 مخاطر · ما يجب إصلاحه قبل الاستخدام · ما يمكن تأجيله · حجم الإصلاح · **قرار واضح: صالح / صالح بشروط / غير صالح** |
| 01 | `01_ARCHITECTURE_REVIEW_AR.md` | 5 رسوم نصية (المعمارية · المصادقة · الصلاحيات · الرواتب · تدفق البيانات) · فصل المسؤوليات · التكرار · circular deps · dead code · انحراف الوثائق |
| 02 | `02_CODE_QUALITY_AUDIT_AR.md` | TS strictness · `any` · async · race conditions · memory leaks · hooks · تكرار · تعقيد · تواريخ · دقة الأرقام المالية |
| 03 | `03_SECURITY_AUDIT_AR.md` | كل النتائج الأمنية بالتنسيق الكامل + CWE + OWASP + سيناريو استغلال |
| 04 | `04_SUPABASE_RLS_AUDIT_AR.md` | مصفوفة RLS الكاملة (جدول × عملية × سياسة × شرط × آمنة؟) + مصفوفة توافق الطبقات الثلاث |
| 05 | `05_DATABASE_AUDIT_AR.md` | migrations · constraints · indexes · FK · transactions · idempotency · audit log integrity · timezone · numeric precision |
| 06 | `06_BUSINESS_LOGIC_AUDIT_AR.md` | كل module + الحالات الحدّية |
| 07 | `07_SALARY_ENGINE_AUDIT_AR.md` | مصدر الحقيقة · ترتيب البنود · التقريب · idempotency · فصل الصلاحيات · مطابقة preview↔final + **مجموعة Test Cases كاملة** |
| 08 | `08_API_AUDIT_AR.md` | API inventory كامل (method · path · authn · authz · validation · rate limit · مخاطر) |
| 09 | `09_AI_BACKEND_AUDIT_AR.md` | FastAPI + Groq + prompt injection + excessive agency + تسريب بيانات + تبعيات Python |
| 10 | `10_PERFORMANCE_AUDIT_AR.md` | bundle · queries · re-renders + **تحليل السلوك عند 100 / 1,000 / 10,000 موظف** |
| 11 | `11_UI_UX_AUDIT_AR.md` | مقارنة بـ `DESIGN.md` بندًا ببند + وصولية + RTL + استجابة |
| 12 | `12_TESTING_GAPS_AR.md` | ما يُختبر وما لا يُختبر · اختبارات ضعيفة · mocks مخفية للأخطاء + **Test Strategy** كاملة |
| 13 | `13_DEVOPS_AUDIT_AR.md` | Vercel · Supabase · GitHub Actions · secrets · بيئات · rollback · backup · monitoring · health checks |
| 14 | `14_REMEDIATION_ROADMAP_AR.md` | خطة إصلاح 4 مراحل (A=P0 · B=P1 · C=P2 · D=P3) مع الاعتماديات والمخاطر وrollback |
| 15 | `15_FINDINGS_REGISTER.csv` | سجل موحّد قابل للفرز: id, title, category, severity, priority, confidence, file, line, component, cwe, owasp, breaking_change, status |
| 16 | `16_COMMANDS_AND_RESULTS.md` | كل أمر شغّلته + مخرجاته الحقيقية (بما فيها الفشل) |
| 17 | `17_FILES_REVIEWED.md` | قائمة كل ملف راجعته + عمق المراجعة (كامل / جزئي / آلي) |
| 18 | `18_UNVERIFIED_RISKS.md` | كل ما يحتاج Runtime Verification + كيف يُتحقق منه يدويًا |

### 11.2 الكود
- الإصلاحات المؤكدة Critical ثم High فقط، على فرع منفصل، كل إصلاح صغير ومحدد ومعه اختبار.
- **قبل أي تعديل حسّاس:** شرح بالعربية للمشكلة، سببها، الملفات، المخاطر، طريقة الاختبار، طريقة التراجع.

---

## 12. تقسيم العمل إلى مراحل

| المرحلة | الموضوع | المخرَج |
|---|---|---|
| **0** | إعداد الخطة (هذا الملف) + إنشاء `docs/system-audit/` | `AUDIT_PLAN_AR.md` |
| **1** | تشغيل كل بوابات الجودة وتسجيل النتائج الحقيقية | `16_COMMANDS_AND_RESULTS.md` |
| **2** | المعمارية + الرسوم النصية + انحراف الوثائق | `01` |
| **3** | جودة الكود | `02` |
| **4** | الأمن (OWASP كامل) | `03` |
| **5** | Supabase + RLS (بناء الحالة النهائية من 240 migration) | `04`, `05` |
| **6** | منطق الأعمال (15 module) | `06` |
| **7** | محرك الرواتب (معالجة خاصة) + Test Cases | `07` |
| **8** | APIs (inventory كامل) | `08` |
| **9** | AI backend | `09` |
| **10** | الأداء + تحليل التوسّع | `10` |
| **11** | UI/UX مقابل `DESIGN.md` | `11` |
| **12** | الاختبارات + Test Strategy | `12` |
| **13** | DevOps والنشر | `13` |
| **14** | التجميع: خطة الإصلاح + السجل + الملخص التنفيذي | `14`, `15`, `17`, `18`, `00` |
| **15** | تنفيذ إصلاحات P0 المؤكدة (فرع منفصل، إصلاح صغير + اختبار، ثم lint/typecheck/test/build) | commits |

---

## 13. Checklist لكل مرحلة

### المرحلة 1 — بوابات الجودة
- [ ] `npm ls` للجذر و`frontend` (تحقق سلامة التبعيات)
- [ ] `tsc -p tsconfig.app.json --noEmit` — تصنيف كل الـ 192 خطأ
- [ ] `tsc -p tsconfig.node.json --noEmit`
- [ ] `npm run lint` (+ `lint:strict`) — تسجيل عدد الأخطاء والتحذيرات
- [ ] `npm run test` — النتيجة الحقيقية بما فيها أي فشل
- [ ] `npm run test:coverage` — الأرقام كما هي
- [ ] `npm run build` + `audit:bundle`
- [ ] `node --test` لكل اختبارات Node
- [ ] `pytest ai-backend/test_smoke.py` (أو توضيح سبب التعذّر)
- [ ] `npm audit` للجذر و`frontend`
- [ ] `npm outdated`
- [ ] السكربتات الداخلية: `system-audit.mjs`, `validate-supabase-assets.mjs`, `audit-supabase-usage.mjs`, `check-migration-history.mjs`
- [ ] تأكيد أثر بند 5.1 (typecheck معطّل) على CI

### المرحلة 2 — المعمارية
- [ ] رسم المعمارية الحالية · المصادقة · الصلاحيات · الرواتب · تدفق البيانات (5 رسوم)
- [ ] جدول انحراف الوثائق مقابل التنفيذ (كل بند بملف:سطر)
- [ ] فصل المسؤوليات: frontend / server / api / ai-backend / supabase
- [ ] تكرار المنطق بين Express و Vercel (وهل هو تكرار فعلي أم مشاركة سليمة)
- [ ] تكرار business logic بين الواجهة والخلفية وقاعدة البيانات
- [ ] Circular dependencies
- [ ] الملفات > 500 سطر + المكونات متعددة المسؤوليات
- [ ] مواضع «مصدرين للحقيقة»
- [ ] Dead code وملفات غير مستوردة
- [ ] البراند القديم/الجديد
- [ ] `supabase/oneoff/` و`migrations_consolidated_draft/` — الحالة والخطر

### المرحلة 3 — جودة الكود
- [ ] تصنيف 89 موضع `any` (خطر/آمن)
- [ ] 17 `eslint-disable` — كل واحد على حدة
- [ ] **548 `NOSONAR`** — تصنيف: أيها في مسار أمني/مالي حسّاس
- [ ] Empty catch / أخطاء مبتلعة
- [ ] Promises غير معالجة / async في useEffect
- [ ] Race conditions / setState بعد unmount
- [ ] Memory leaks: listeners · timers · subscriptions · realtime channels
- [ ] Hook dependencies خاطئة
- [ ] Magic numbers/strings
- [ ] Imports وتبعيات غير مستخدمة
- [ ] Error boundaries + حالات loading/empty/error
- [ ] التواريخ والمناطق الزمنية
- [ ] **دقة الأرقام المالية** (float مقابل decimal · rounding)
- [ ] اختلاف validation بين الطبقات الثلاث

### المرحلة 4 — الأمن
- [ ] المصادقة: JWT · session · storage · logout · refresh · fixation
- [ ] CORS: 3 خدمات × كل بيئة
- [ ] CSRF · open redirects · header injection
- [ ] IDOR/BOLA لكل endpoint
- [ ] BFLA: كل عملية admin
- [ ] Mass assignment: كل `.update()` / `.insert()`
- [ ] Privilege escalation: مسار `settings.can_edit` وترقية الأدوار
- [ ] الصفحات المخفية من القائمة لكن قابلة للفتح عبر URL
- [ ] SQL/Command/Template injection
- [ ] XSS (3 أنواع) + sanitization
- [ ] CSV/Excel formula injection في كل تصدير
- [ ] Path traversal · SSRF · unsafe deserialization · prototype pollution · ReDoS
- [ ] رفع الملفات
- [ ] Prompt injection + tool injection + data exfiltration
- [ ] الأسرار: grep + تاريخ git + `VITE_*` + sourcemaps + debug mode + رسائل الأخطاء
- [ ] Rate limiting: تحليل التفاف كامل
- [ ] تصنيف كل نتيجة: CWE + OWASP + خطورة + ثقة + سيناريو + إصلاح + اختبار

### المرحلة 5 — Supabase وقاعدة البيانات
- [ ] بناء الحالة النهائية للسكيما من 240 migration بالترتيب
- [ ] كل جدول: RLS مفعّل؟ (مقابل كل `CREATE TABLE`)
- [ ] 28 سياسة `USING (true)` + 2 `WITH CHECK (true)` — كل واحدة
- [ ] `USING` مقابل `WITH CHECK` على كل UPDATE/INSERT
- [ ] إمكانية تغيير معرّف المالك
- [ ] الاعتماد على `user_metadata` القابل للتعديل
- [ ] 162 `SECURITY DEFINER` × `SET search_path`
- [ ] 14 `GRANT ... TO anon`
- [ ] RPCs مكشوفة بلا فحص صلاحية داخلي
- [ ] Views كاشفة للبيانات
- [ ] Storage buckets وسياساتها
- [ ] `service_role` خارج بيئة موثوقة
- [ ] migrations: تعارض · تكرار · ترتيب · قابلية التطبيق من صفر
- [ ] Constraints: FK · unique · check · NOT NULL
- [ ] Indexes: ناقصة · زائدة
- [ ] Cascade delete خطير · orphans · duplicates
- [ ] Timezone · numeric precision
- [ ] Transactions · lost updates · locking · idempotency
- [ ] سلامة `audit_logs` (هل يمكن تعديلها/حذفها؟)
- [ ] **مصفوفة RLS الكاملة + مصفوفة توافق الطبقات الثلاث**

### المرحلة 6 — منطق الأعمال
- [ ] لكل module من 15: قيم سالبة · فارغة · تكرار · حالات حدّية
- [ ] حذف موظف مرتبط ببيانات
- [ ] الموظف الهارب/المنتهي (`employeeVisibility.ts`)
- [ ] انتقال الموظف بين المنصات
- [ ] تغيير الشهر المختار (`TemporalContext`)
- [ ] تعديل شهر سابق
- [ ] بيانات ناقصة عند الحساب
- [ ] تغيير قواعد المنصة بعد رواتب سابقة
- [ ] الضغط المزدوج · إعادة التحميل أثناء العملية · الفشل الجزئي
- [ ] اتساق التقارير مقابل الجداول مقابل لوحة التحكم

### المرحلة 7 — محرك الرواتب
- [ ] تحديد مصدر الحقيقة الوحيد
- [ ] هل `salaryDomain.ts` (888س) يكرّر حساب الـ RPC؟
- [ ] آخر تعريف فعّال لكل RPC رواتب (من 20 migration)
- [ ] ترتيب البنود · التقريب · الكسور · القيم القصوى
- [ ] موظف بلا منصة / على أكثر من منصة
- [ ] snapshot لقواعد الحساب
- [ ] double payment · duplicate records · race conditions · idempotency
- [ ] transactions والتراجع عند الخطأ
- [ ] auditability
- [ ] فصل: من يحسب / من يعتمد / من يصرف
- [ ] إمكانية تعديل راتب معتمد
- [ ] **مطابقة preview مع النتيجة النهائية**
- [ ] **كتابة Golden Test Cases** (طبيعي · حدّي · خاطئ)

### المرحلة 8 — APIs
- [ ] API inventory كامل (Express + Vercel + FastAPI + RPCs)
- [ ] لكل endpoint: authn · authz · validation · rate limit · مخاطر
- [ ] request/response/schema validation
- [ ] status codes · error consistency · timeouts · retries
- [ ] حجم body · pagination · filtering · sorting
- [ ] N+1 · over-fetching · data leakage
- [ ] logs غير آمنة · correlation IDs · idempotency keys · tracing

### المرحلة 9 — AI Backend
- [ ] كل endpoint في FastAPI: auth · rate limit · validation
- [ ] المنطق الشرطي للمصادقة (`AI_INTERNAL_KEY` غير مضبوط = auth معطّل)
- [ ] `/docs` و`/redoc` في الإنتاج
- [ ] `import redis` في المنتصف + fallback يبتلع الأخطاء
- [ ] `UploadFile, File` مستورد بلا استخدام
- [ ] model persistence · serialization
- [ ] البيانات الحسّاسة المرسلة لـ Groq
- [ ] prompt injection · tool injection · exfiltration
- [ ] تنفيذ عمليات حسّاسة بناءً على رد LLM · human confirmation
- [ ] حدود التكلفة وعدد الطلبات
- [ ] تبعيات Python وثغراتها
- [ ] CORS · debug mode · endpoints غير محمية

### المرحلة 10 — الأداء
- [ ] حجم bundle + تحليل الـ chunks
- [ ] lazy loading و code splitting (موجود في `App.tsx` — تحقق الفعالية)
- [ ] TanStack Query: keys · invalidation · stale · refetch loops
- [ ] pagination · virtualization (`@tanstack/react-virtual` موجود — أين يُستخدم؟)
- [ ] re-renders · memoization · عمليات ثقيلة في render
- [ ] N+1 · missing indexes · استعلامات بلا limit
- [ ] لوحة التحكم والتقارير (5 محاولات إصلاح في يوليو = مشكلة معروفة)
- [ ] Excel import/export · large payloads
- [ ] cold starts · connection pooling · timeouts
- [ ] **تحليل: 100 / 1,000 / 10,000 موظف · مستخدمون متزامنون · Excel كبير · رواتب جماعية · تقارير شهرية**

### المرحلة 11 — UI/UX
- [ ] مقارنة كل بند من `DESIGN.md` (58 سطر) بالتنفيذ
- [ ] الألوان · الخطوط (`Geist` مقابل `Inter` المحظور) · المسافات · الأحجام
- [ ] الرسوم المحظورة: emojis (❗ انتهاك مؤكد) · spinners · centered headers · 3 بطاقات متساوية
- [ ] الجداول · النماذج · المودالات · التنقل · القائمة الجانبية
- [ ] الاستجابة + الهاتف + `overflow-x`
- [ ] RTL + العربية + الأرقام + التواريخ
- [ ] حالات loading/error/empty/disabled
- [ ] confirmation dialogs · destructive actions · toasts
- [ ] وضوح الصلاحيات · التراجع · حفظ المسودات
- [ ] keyboard nav · focus · contrast · ARIA · screen readers · اللون وحده
- [ ] الاتساق بين الـ 15 module
- [ ] wireframes نصية عند الحاجة

### المرحلة 12 — الاختبارات
- [ ] ما يُختبر فعلًا (103 ملف) وما لا يُختبر
- [ ] اختبارات ضعيفة لا تتحقق من النتيجة
- [ ] mocks تخفي الأخطاء · snapshots غير مفيدة · flaky · معتمدة على الترتيب
- [ ] عزل قاعدة البيانات
- [ ] تغطية: الصلاحيات · RLS · محرك الرواتب · الحالات الحدّية
- [ ] integration و E2E
- [ ] **Test Strategy كاملة** (10 أنواع)
- [ ] كتابة اختبارات فعلية للمشاكل Critical/High

### المرحلة 13 — DevOps
- [ ] `vercel.json`: CSP · رؤوس · rewrites · cache · functions
- [ ] نشر Supabase و`db push`
- [ ] 4 GitHub Actions — بما فيها أثر بند 5.1
- [ ] secrets management · فصل البيئات (dev/staging/prod)
- [ ] migrations أثناء النشر · rollback · backup · restore · DR
- [ ] monitoring · alerting · Sentry · structured logging · audit logging
- [ ] health/readiness checks
- [ ] dependency pinning · lock files · إصدارات Node/Python · reproducible builds
- [ ] CORS في كل بيئة · sourcemaps · preview deployments
- [ ] بيانات إنتاج في الاختبار (E2E يستخدم بيانات اعتماد حقيقية)
- [ ] debug endpoints

### المرحلة 14 — التجميع
- [ ] كل finding بالتنسيق الكامل (14 حقلًا)
- [ ] لا finding بدون دليل من الكود
- [ ] كل احتمال مُعلَّم صراحة بـ Requires Runtime Verification
- [ ] `15_FINDINGS_REGISTER.csv` مكتمل
- [ ] `14_REMEDIATION_ROADMAP_AR.md` بأربع مراحل + اعتماديات + rollback
- [ ] `00_EXECUTIVE_SUMMARY_AR.md` — 7 تقييمات مربوطة بأدلة + قرار واضح
- [ ] `17_FILES_REVIEWED.md` و`18_UNVERIFIED_RISKS.md`
- [ ] تأكيد أن لا سرّ ولا بيانات مستخدم في أي تقرير

### المرحلة 15 — التنفيذ
- [ ] فرع جديد
- [ ] P0 المؤكدة أولًا، إصلاح صغير واحد في المرة
- [ ] اختبار مع كل إصلاح
- [ ] lint + typecheck (بالإعداد الصحيح) + test + build بعد كل مجموعة
- [ ] لا `any` · لا `@ts-ignore` · لا تعطيل ESLint · لا حذف اختبارات فاشلة
- [ ] لا تعطيل RLS · لا CORS `*` · لا service_role في الواجهة · لا `--no-verify-jwt`
- [ ] شرح عربي (مشكلة/سبب/ملفات/مخاطر/اختبار/تراجع) قبل أي تعديل كبير

---

## 14. قواعد ملزمة على نفسي خلال المراجعة

1. لن أقول إنني راجعت ملفًا لم أقرأه فعلًا.
2. لن أقول إن أمرًا نجح إن لم أشغّله — وسأعرض الفشل كما هو.
3. لن أختلق رقم تغطية ولا نتيجة أمنية.
4. وجود تعليق أو توثيق يقول «آمن» ليس دليلًا — الدليل هو الكود.
5. وجود RLS ليس دليلًا على صحة السياسات.
6. validation في الواجهة ليست حماية أمنية.
7. إخفاء زر ليس نظام صلاحيات.
8. نجاح build أو الاختبارات الحالية ليس دليلًا على سلامة النظام — **خصوصًا مع بند 5.1**.
9. كل احتمال غير مؤكد يُعلَّم `Requires Runtime Verification` ولا يُعرض كحقيقة.
10. لن أعرض أي مفتاح أو سرّ أو بيانات مستخدم في أي تقرير.
11. لن أنفّذ أي اختبار هجومي على خدمة إنتاجية.
12. لن أغيّر منطق أعمال قبل إثبات المشكلة.
13. لن أستخدم حلًّا مؤقتًا أو تعطيل قاعدة لإخفاء مشكلة.
14. سأكمل كل الأجزاء ولن أتوقف عند أول مجموعة مشاكل.
