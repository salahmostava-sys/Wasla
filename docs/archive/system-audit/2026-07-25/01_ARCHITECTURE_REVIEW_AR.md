# ٠١ — مراجعة بنية النظام (Architecture)

> **النطاق:** المستودع بالكامل · **الفرع:** `main` @ `34cfd56`
> كل ما في هذا الملف مبني على قراءة الكود فعليًا أو على تحليل آلي شُغِّل ونتائجه معروضة. أي فرضية غير مؤكدة موسومة صراحةً.

---

## ١. الخلاصة المعمارية

Wasla **ليس** نظامًا بثلاث خدمات خلفية كما توثّقه `README.md`. الحقيقة أبسط وأفضل:

> **معمارية «Supabase-first» مع طبقة خلفية رقيقة واحدة** — الواجهة تتحدث مباشرة مع PostgreSQL عبر Supabase في ~٩٥٪ من العمليات، ولا تمرّ بالخلفية إلا في خمس عمليات تحتاج `service_role` أو أسرارًا خارجية. الخلفية نفسها موجودة في نسختين (Express محليًا / Vercel في الإنتاج) لكنهما **تستوردان نفس ملف المنطق** — فلا تكرار فعلي.

النتيجة المعمارية المباشرة والأهم في هذا التقرير:

> **خط الدفاع الوحيد الحقيقي لمعظم النظام هو RLS في PostgreSQL.** أي جدول تسمح سياسته بأكثر مما ينبغي = تسريب بيانات مباشر، لأن العميل يحمل `anon key` ويستطيع استدعاء أي جدول من console المتصفح دون المرور بأي كود من كود التطبيق.

---

## ٢. الرسم ١ — المعمارية الحالية الفعلية

```
╔══════════════════════════════════════════════════════════════════════════════╗
║  المتصفح — SPA (Vite build · 4.3MB dist · 1107.8KB JS gzip)                  ║
║                                                                              ║
║  app/main.tsx → app/App.tsx                                                  ║
║    QueryClientProvider (staleTime 5د · gcTime 10د · retry 1 · لا refetch     ║
║                          on focus/reconnect)                                 ║
║      └─ ThemeProvider → TooltipProvider → ErrorBoundary → RouterProvider     ║
║           └─ AppProvidersShell                                               ║
║                AuthProvider → UndoProvider → LanguageProvider →              ║
║                TemporalProvider → SystemSettingsProvider                     ║
║                  ├─ /login  (PublicLayout)                                    ║
║                  └─ /       (ProtectedRoute → DashboardLayout)                ║
║                       ├─ /                    ⚠️ بلا PageGuard               ║
║                       ├─ 15 مسارًا محميًا بـ PageGuard(pageKey)             ║
║                       ├─ /profile             (بلا PageGuard — مقصود)        ║
║                       └─ 12 إعادة توجيه (redirect)                           ║
║                                                                              ║
║  507 ملف TS/TSX · 1873 حافة استيراد · 15 module                             ║
╚═════════╤═════════════════════════════════════════════════╤══════════════════╝
          │  ~٩٥٪ من الحركة                                  │  ٥ عمليات فقط
          │  (anon key + JWT المستخدم)                        │  (JWT → خلفية)
          ▼                                                   ▼
┌──────────────────────────────────────────┐  ┌───────────────────────────────────┐
│  frontend/services/  — 70 ملفًا           │  │  POST /api/functions/<name>        │
│  ┌────────────────────────────────────┐  │  │                                    │
│  │ supabase/client.ts                 │  │  │  ┌──── بيئة التطوير ────────────┐  │
│  │  · sessionStorage (لا localStorage) │  │  │  │ server/index.js :3001        │  │
│  │  · flowType: 'pkce'                │  │  │  │  + helmet                    │  │
│  │  · wrappedFetch: retry مرة بعد 401  │  │  │  │  + express-rate-limit        │  │
│  └────────────────────────────────────┘  │  │  │    (1000/15د لكل IP)         │  │
│   ↓ .from(table)  ·  ↓ .rpc(fn)          │  │  │  + cors (ALLOWED_ORIGINS)    │  │
└────────────────┬─────────────────────────┘  │  │  + compression               │  │
                 │                             │  │  + body 256kb / 2mb للـ AI   │  │
                 ▼                             │  └──────────────┬───────────────┘  │
╔════════════════════════════════════════╗    │  ┌──── بيئة الإنتاج ───┴─────────┐  │
║  Supabase / PostgreSQL                 ║    │  │ api/functions/*.js (Vercel)   │  │
║   · ~٩٨ جدول                           ║    │  │  5 wrappers × 7 أسطر          │  │
║   · 970 عبارة CREATE POLICY            ║◄───┼──┤  ⚠️ لا helmet                 │  │
║   · 162 دالة SECURITY DEFINER           ║    │  │  ⚠️ لا express-rate-limit     │  │
║   · 240 migration                       ║    │  │  → رؤوس vercel.json فقط       │  │
║   · Realtime (profiles.is_active)      ║    │  └──────────────┬───────────────┘  │
║   · Storage buckets                     ║    │                 │                  │
║                                         ║    │   يستوردان نفس الملف:             │
║   RPCs المالية الحساسة:                 ║    │   server/lib/handlers.js (560س)   │
║    calculate_salary_for_employee_month ║    │   + requestValidation.js          │
║    calculate_salary_for_month          ║    │   + api/_lib.js (159س)            │
║    preview_salary_for_month            ║    │   + api/_aiTools.js               │
║    enforce_rate_limit                   ║    │                                    │
║    is_active_user · get_my_role         ║    │   يستخدم SERVICE_ROLE_KEY 🔑      │
║    has_permission · has_role            ║    └────────┬──────────────┬───────────┘
╚═════════════════════════════════════════╝             │              │
                                                         ▼              ▼
                                        ┌────────────────────┐  ┌──────────────────────┐
                                        │ Groq API (LLM)     │  │ ai-backend (FastAPI) │
                                        │ llama3-8b-8192     │  │ main.py (469س)       │
                                        │ · groq-chat        │  │ model.py             │
                                        │ · ai-chat + tools  │  │ 8 endpoints          │
                                        └────────────────────┘  │ X-Internal-Key       │
                                                                │ sklearn LinearReg    │
                                                                │ redis أو in-memory RL│
                                                                └──────────────────────┘
```

### ما تدّعيه الوثائق ولا وجود له

| الادعاء | الموضع | الحقيقة |
|---|---|---|
| ٤ Supabase Edge Functions بلغة Deno في `supabase/functions/` | `README.md:103-108` | **المجلد غير موجود.** لا ملف واحد في الكود المصدري يستخدم `Deno.` |
| جدول Edge Functions (`salary-engine`, `admin-update-user`, `ai-chat`) | `README.md:157-163` | كلها الآن معالجات في `server/lib/handlers.js` |
| أوامر نشر `npx supabase functions deploy … --no-verify-jwt` | `README.md:194-202` | لا شيء لنشره |
| «ملاحظة أمنية» مطوّلة تبرّر `--no-verify-jwt` | `README.md:202` | **تبرير أمني لخدمة غير موجودة** — يُوهم القارئ بوجود سطح هجوم/حماية غير قائمين |
| توثيق داخلي يشير لـ `supabase/functions/` كمرجع لفحص الأدوار | `usePermissions.ts:26-28` | مرجع ميت |
| modules `platform-accounts`, `leaves`, `performance` | `README.md:69-72` | غير موجودة |
| «١٨٠+ migration» | `README.md:54` | ٢٤٠ |

**والمشروع يعرف ذلك بنفسه** — سكربتُه الخاص يقولها صراحة:

```
$ node scripts/validate-supabase-assets.mjs
Supabase audit assets validated: 3 audit SQL files, 0 edge functions, 240 migrations.
```

وكذلك تعليق في الكود المصدري (`services/serverFunction.ts:4-6`):
> «يُستبدل هذا `supabase.functions.invoke()` الذي يستدعي Supabase Edge Functions السحابية (**غير موجودة**)»

---

## ٣. الرسم ٢ — تدفق المصادقة

```
┌── تسجيل الدخول ──────────────────────────────────────────────────────────────┐
│                                                                              │
│  Login.tsx                                                                   │
│    └─ AuthContext.signIn(email, password)              [AuthContext.tsx:365] │
│         ├─ withTimeout(15s)                                                  │
│         ├─ authService.signIn()                          [authService.ts:78] │
│         │    ├─ trim + lowercase للبريد · trim لكلمة المرور                  │
│         │    ├─ supabase.auth.signInWithPassword()                           │
│         │    │     → JWT + refresh token → sessionStorage  ✅ (لا localStorage)│
│         │    └─ INSERT INTO audit_log (من العميل!)   [authService.ts:91-97] │
│         │         ⚠️ الفشل يُسجَّل console.warn فقط → فقدان صامت للتدقيق      │
│         └─ authService.fetchIsActive(userId)  withTimeout(10s)                │
│              ├─ RPC is_active_user(_user_id)                                 │
│              └─ fallback: SELECT profiles.is_active                          │
│                   ⚠️ return data?.is_active !== false   [authService.ts:153] │
│                      → null/غائب = "نشط"  = يفشل مفتوحًا (fail-open)         │
└──────────────────────────────────────────────────────────────────────────────┘

┌── دورة حياة الجلسة ──────────────────────────────────────────────────────────┐
│                                                                              │
│  onAuthStateChange  ──┐                                                      │
│  getSession bootstrap ─┴─→ checkActiveAndApplySession()  [AuthContext.tsx:158]│
│                              ├─ verifyCurrentUserActive() → forceSignOut إن  │
│                              │                              كان معطّلًا       │
│                              ├─ setSession · setUser                         │
│                              └─ fetchRole (مُخزَّن مؤقتًا per-userId)         │
│                                   RPC get_my_role → fallback SELECT user_roles│
│                                                                              │
│  آليات الاستعادة/الحماية العاملة:                                            │
│   · wrappedFetch: 401 → refreshSession مرة واحدة → إعادة الطلب [client.ts:45]│
│   · onWake (visibility/focus/online) مع cooldown 4 دقائق  [AuthContext:310]  │
│   · Realtime على profiles.is_active → forceSignOut فوري    [AuthContext:348]  │
│   · authFailureBus: أخطاء React Query 401 → حالة غير مصادَق  [App.tsx:57-60] │
│   · useSessionManager: خروج تلقائي عند الخمول + مزامنة بين التابات           │
│   · redirectLock + cooldown 2s يمنع حلقات إعادة التوجيه                      │
└──────────────────────────────────────────────────────────────────────────────┘

┌── الخروج ────────────────────────────────────────────────────────────────────┐
│                                                                              │
│  signOut() (بمبادرة المستخدم)          [AuthContext.tsx:396]                │
│    └─ authService.signOut()                                                  │
│         └─ supabase.auth.signOut({ scope: "local" })   [authService.ts:103]  │
│              ⚠️ محلي فقط — refresh token يبقى صالحًا على الخادم               │
│                                                                              │
│  forceSignOut() (حساب معطّل)            [AuthContext.tsx:106]                │
│    ├─ authService.signOut()                                                  │
│    └─ authService.revokeSession(userId)                                      │
│         └─ POST /api/functions/admin-update-user {action:'revoke_session'}    │
│              └─ supabaseAdmin.auth.admin.signOut(user_id, 'global') ✅        │
│                                                                              │
│  ⇒ عدم تناسق: الخروج القسري يُبطل الجلسة عالميًا، والخروج الطوعي لا يفعل.    │
└──────────────────────────────────────────────────────────────────────────────┘
```

### تصحيح لفرضية كانت في خطة المراجعة

خطة المراجعة (`AUDIT_PLAN_AR.md` بند 5.4.م) افترضت تخزين JWT في `localStorage`. **الفرضية خاطئة** — الكود يستخدم `sessionStorage` صريحًا:

```ts
// frontend/services/supabase/client.ts:70-76
auth: {
  storage: sessionStorage,
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: true,
  flowType: 'pkce',
}
```

`sessionStorage` + `pkce` اختيار جيد: الجلسة تموت بإغلاق التاب، ونطاق أي XSS محدود بالتاب الواحد. **هذه نقطة قوة تُحسب للنظام.**

---

## ٤. الرسم ٣ — تدفق الصلاحيات (ثلاث طبقات)

```
╭──────────── الطبقة ٣: الواجهة (تجميلية — ليست أمنًا) ────────────╮
│                                                                  │
│  PageGuard(pageKey)                    [PageGuard.tsx:11]        │
│    └─ usePermissions(pageKey)          [usePermissions.ts:159]   │
│         └─ usePermissionMap()                                    │
│              └─ useQuery(['permissions', userId], staleTime 5د)   │
│                   └─ permissionsService.getUserPermissions()     │
│                        └─ SELECT permission_key, can_view,       │
│                             can_edit, can_delete                 │
│                           FROM user_permissions                  │
│                           WHERE user_id = <me>       ← يمر بـ RLS │
│                                                                  │
│    الافتراضي عند غياب صف = DENY_ALL  ✅ (fail-closed)            │
│    الافتراضي عند خطأ الاستعلام = {} → DENY_ALL  ✅                │
│                                                                  │
│  ⚠️ DEFAULT_PERMISSIONS (usePermissions.ts:31-152 · 122 سطرًا)   │
│     مُصدَّرة لكن usePermissions() لا تستخدمها إطلاقًا.            │
│     مصدر حقيقة ثانٍ معلَّق في الهواء (تفصيل في §7).             │
╰──────────────────────────────────────────────────────────────────╯
                              │
                              │  المستخدم يستطيع تخطّي هذه الطبقة كليًا
                              │  (fetch مباشر بالـ anon key + JWT)
                              ▼
╭──────────── الطبقة ٢: الخلفية (٥ نقاط فقط) ─────────────────────╮
│                                                                  │
│  requireAuth()                              [api/_lib.js:47]     │
│    ├─ Authorization header موجود؟           → 401                │
│    ├─ callerClient.auth.getUser()           → 401                │
│    └─ RPC is_active_user(user.id)                                │
│         · خطأ  → 503  ✅ fail-closed                             │
│         · false → 403  ✅                                        │
│                                                                  │
│  ثم فحص التخويل حسب المعالج:                                     │
│   salary-engine     → SELECT user_roles ∈ {admin, finance}        │
│                                        [handlers.js:107-116]     │
│   admin-update-user → resolveUserManagementAccess()              │
│                        admin ⟶ كل شيء                            │
│                        غير admin + user_permissions.settings     │
│                          .can_edit ⟶ مستخدمون عاديون فقط         │
│                        + assertDelegateAllowed() حاجز الترقية    │
│                                        [handlers.js:266-308]     │
│   groq-chat         → user_roles ∈ {admin, operations}            │
│   ai-chat           → RPC get_my_role (افتراضي 'viewer' fail-closed)│
│   ai-analytics      → RPC has_permission('ai_analytics','view')   │
│                                                                  │
│  ثم RPC enforce_rate_limit(key, limit, window)                   │
│    · خطأ → allowed:false  ✅ fail-closed  [handlers.js:41-44]    │
╰──────────────────────────────────────────────────────────────────╯
                              │
                              ▼
╭──────────── الطبقة ١: RLS — الحكم النهائي ───────────────────────╮
│                                                                  │
│  970 عبارة CREATE POLICY على ~٩٨ جدولًا                          │
│  دوال مساعدة: is_active_user() · has_role() · has_permission()   │
│  162 دالة SECURITY DEFINER (تتجاوز RLS بحكم التعريف)             │
│                                                                  │
│  ⇒ هذه الطبقة وحدها هي ما يحمي ٩٥٪ من العمليات.                 │
│    تفصيلها الكامل في 04_SUPABASE_RLS_AUDIT_AR.md                │
╰──────────────────────────────────────────────────────────────────╯
```

### تناقضات مؤكدة في خرائط الصلاحيات

قارنت ثلاث قوائم: مفاتيح `permissionPages.ts` (القابلة للمنح في واجهة الإدارة) · قيم `pageKey` في `PageGuard` داخل `App.tsx` · استدعاءات `usePermissions()` في المكوّنات.

| المفتاح | قابل للمنح؟ | حراسة المسار (PageGuard) | فحص داخل المكوّنات | الحكم |
|---|---|---|---|---|
| `employees` | ✅ | `employees` | ✅ | متسق |
| `attendance` | ✅ | `attendance` | — | متسق |
| `orders` | ✅ | `orders` | ✅ | متسق |
| `salaries` | ✅ | `salaries` | ✅ | متسق |
| `advances` | ✅ | `advances` | ✅ | متسق |
| `vehicles` | ✅ | `vehicles` | ✅ | متسق |
| `vehicle_assignment` | ✅ | `vehicle_assignment` | ✅ | متسق |
| `fuel` | ✅ | `fuel` | ✅ | متسق |
| `maintenance` | ✅ | `maintenance` | ✅ | متسق |
| `alerts` | ✅ | `alerts` | ✅ | متسق |
| `apps` | ✅ | `apps` | ✅ | متسق |
| `violation_resolver` | ✅ | `violation_resolver` | ✅ | متسق |
| `employee_tiers` | ✅ | `employee_tiers` | ✅ | متسق |
| `settings` | ✅ | `settings` | ✅ | متسق |
| `finance` | ✅ | `finance` | — | متسق |
| **`wallet`** | ✅ | **`finance`** ❗ | `OrdersPage.tsx:90` (تاب) | 🔴 **المسار `/wallet` محروس بـ `finance` لا بـ `wallet`** |
| **`treasury`** | ✅ | **لا مسار** | `FinancePage.tsx:305` (تابات) | 🟠 تابات داخل `/finance` — الحراسة الفعلية `finance` |
| **`salary_schemes`** | ✅ | **لا مسار** | `SalarySchemes.tsx:46` | 🟠 يُحمَّل داخل `/settings` (المحروس بـ `settings`) |
| **`ai_analytics`** | ✅ | **لا مسار** | لا شيء في العميل | ℹ️ يُفرض على الخادم فقط (`handlers.js:511`) — سليم |

---

### [W-001] المسار `/wallet` محروس بصلاحية `finance` بينما يوجد مفتاح `wallet` مستقل قابل للمنح

- **التصنيف:** Architecture / Security (Broken Function Level Authorization)
- **الخطورة:** Medium (الأثر الحقيقي يتحدد بـ RLS على جداول المحفظة — يُحسم في المرحلة ٥)
- **الثقة:** Confirmed (قراءة كود)
- **المكان:** `frontend/app/App.tsx:140`
- **المكون المتأثر:** وحدة المحفظة والعهد · مصفوفة الصلاحيات في `/settings?tab=users`
- **الوصف:** واجهة إدارة الصلاحيات تعرض مفتاحًا مستقلًا `wallet` (`permissionPages.ts:22`) ويمكن للمسؤول منعه صريحًا. لكن مسار `/wallet` محروس بـ `pageKey="finance"`، فقيمة `wallet` لا تُقرأ عند حماية المسار.
- **الدليل من الكود:**
  ```tsx
  // frontend/app/App.tsx:139-140
  { path: "finance", element: <PageGuard pageKey="finance"><FinancePage /></PageGuard> },
  { path: "wallet",  element: <PageGuard pageKey="finance"><WalletPage /></PageGuard> },
  //                                              ^^^^^^^ متوقع: "wallet"
  ```
  ```ts
  // frontend/shared/constants/permissionPages.ts:22
  { key: 'wallet', labelAr: 'المحفظة', labelEn: 'Wallet' },
  ```
  ومفتاح `wallet` يُقرأ فعلًا في مكان واحد فقط، ولتاب داخل صفحة الطلبات لا للمسار:
  ```
  $ grep -rn "usePermissions('wallet')" modules shared app
  modules/orders/pages/OrdersPage.tsx:90:  const { permissions: walletPerms } = usePermissions('wallet');
  ```
- **سيناريو حدوث المشكلة:** مسؤول يمنح مستخدمًا `finance.can_view` ويمنع عنه `wallet` صريحًا، ظنًّا أنه حجب المحفظة. المستخدم يكتب `/wallet` في المتصفح ويفتح الصفحة.
- **الأثر المحتمل:** انكشاف بيانات المحفظة/العهد لمستخدم منع عنه المسؤول ذلك صريحًا. الأثر الفعلي على البيانات يتحدد بسياسات RLS على جداول المحفظة (المرحلة ٥). حتى لو منعت RLS البيانات، تبقى الواجهة تعطي المسؤول انطباعًا كاذبًا بأن المنع نافذ.
- **طريقة إعادة الإنتاج:** امنح مستخدمًا `finance.can_view = true` و`wallet.can_view = false` → سجّل دخوله → افتح `/wallet` مباشرة.
- **الإصلاح المقترح:** استخدام `pageKey="wallet"` للمسار، وإضافة اختبار يمنع الانحراف بين قائمة المفاتيح القابلة للمنح ومفاتيح الحراسة.
- **مثال كود:**
  ```diff
  - { path: "wallet", element: <PageGuard pageKey="finance"><WalletPage /></PageGuard> },
  + { path: "wallet", element: <PageGuard pageKey="wallet"><WalletPage /></PageGuard> },
  ```
- **اختبار يمنع الرجوع:** اختبار يتحقق أن كل مفتاح في `PERMISSION_PAGE_ENTRIES` إمّا يُستخدم كـ `pageKey` لمسار، أو يُقرأ داخل مكوّن، أو مُدرَج في قائمة بيضاء صريحة «يُفرض على الخادم فقط» (`ai_analytics`) — وإلا يفشل الاختبار. مقترح في المرحلة ١٢.
- **Breaking change؟** نعم جزئيًا: مستخدمون يعتمدون حاليًا على `finance` للوصول للمحفظة سيفقدونه حتى يُمنحوا `wallet`. يتطلب backfill: `INSERT` صف `wallet` لكل من يملك `finance` قبل النشر.
- **ملفات مرتبطة:** `shared/constants/permissionPages.ts` · `shared/hooks/usePermissions.ts` · `modules/wallet/pages/WalletPage.tsx` · `modules/pages/UsersAndPermissions.tsx`

---

### [W-002] المسار الرئيسي `/` (لوحة التحكم) بلا أي حراسة صلاحيات، ويقرأ أكثر الجداول حساسية

- **التصنيف:** Architecture / Security (Broken Access Control)
- **الخطورة:** ~~High~~ → **Medium** (خُفّضت بعد مراجعة RLS — انظر «تحديث الخطورة» في نهاية البند)
- **الثقة:** Confirmed للبنية · أثر البيانات محسوم الآن بمراجعة RLS
- **المكان:** `frontend/app/App.tsx:132` · `frontend/services/dashboardService.ts`
- **المكون المتأثر:** لوحة التحكم — الصفحة التي يهبط عليها كل مستخدم بعد الدخول
- **الوصف:** كل المسارات الأخرى (١٥ مسارًا) محروسة بـ `PageGuard`. المسار الرئيسي وحده بلا حراسة، ولا يوجد فحص صلاحية داخل `DashboardPage.tsx` أيضًا. وفي الوقت نفسه `dashboardService.ts` يقرأ مباشرة من أكثر الجداول حساسية في النظام.
- **الدليل من الكود:**
  ```tsx
  // frontend/app/App.tsx:131-133
  children: [
    { index: true, element: <Dashboard /> },        // ← بلا PageGuard
    { path: "employees", element: <PageGuard pageKey="employees"><Employees /></PageGuard> },
  ```
  ```
  $ grep -n "usePermissions\|permissions\." modules/dashboard/pages/DashboardPage.tsx
  (لا نتائج — لا فحص صلاحية داخل الصفحة)
  ```
  والجداول التي يقرأها `dashboardService.ts` (٢٨ قراءة مباشرة):
  ```
  salary_records · advances · attendance · daily_orders · employees · audit_log
  profiles · vehicles · alerts · apps · employee_apps · app_targets
  system_settings · supervisor_employee_assignments · vehicle_mileage_daily
  maintenance_logs
  ```
  و`routesManifest.ts:35` يعرّف اللوحة بلا حقل `permission` أصلًا:
  ```ts
  { id: 'dashboard', titleAr: 'لوحة التحكم', …, path: '/', sidebar: true },
  ```
- **سيناريو حدوث المشكلة:** مستخدم بدور `viewer` — وكل صلاحياته `can_view: false` عدا `alerts` و`maintenance` — يسجّل دخوله فيهبط تلقائيًا على `/`، فتنطلق استعلامات نحو `salary_records` و`advances` و`audit_log`.
- **الأثر المحتمل:** إن كانت أي سياسة RLS على هذه الجداول أوسع من اللازم، فمستخدم `viewer` يرى مؤشرات رواتب وسلف على مستوى الشركة. سياسة `audit_log` للقراءة **مقصورة على admin** (تحقّقت منها — §٦)، لكن بقية الجداول تحتاج حسمًا في المرحلة ٥.
- **طريقة إعادة الإنتاج:** أنشئ مستخدمًا بدور `viewer` بلا أي صلاحيات → سجّل دخوله → راقب طلبات الشبكة على `/`.
- **الإصلاح المقترح:** خيارَان (الثاني أفضل):
  1. حراسة اللوحة بمفتاح صلاحية مخصص `dashboard`.
  2. **الأصحّ معماريًا:** نقل تجميع بيانات اللوحة إلى RPC واحدة `SECURITY DEFINER` تُطبّق التصفية حسب صلاحيات المستخدم داخليًا، بدل ٢٨ قراءة مباشرة من العميل. هذا يحل مشكلة الأداء (المرحلة ١٠) والصلاحيات معًا.
- **اختبار يمنع الرجوع:** اختبار RLS بمستخدم `viewer` يؤكد أن `SELECT` على `salary_records` و`advances` يعيد صفرًا من الصفوف.
- **Breaking change؟** الخيار ١ يمنع اللوحة عن أدوار لم تُمنح المفتاح. الخيار ٢ تغيير معماري يحتاج migration.
- **ملفات مرتبطة:** `app/routesManifest.ts:35` · `modules/dashboard/pages/DashboardPage.tsx` · `services/dashboardService.ts` · `supabase/migrations/20260722000000_optimize_dashboard_performance.sql`

#### تحديث الخطورة بعد إنجاز مراجعة RLS (المرحلة ٥)

خفّضت الخطورة من **High** إلى **Medium** بناءً على دليلين قاطعين:

**١. الـ RPC الرئيسية للوحة فيها فحص تخويل داخلي سليم.** قرأت جسم التعريف الفعّال (`supabase/migrations/20260722000000_optimize_dashboard_performance.sql:149-159`):

```sql
CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(p_month_year TEXT, p_today DATE DEFAULT CURRENT_DATE)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT (
    public.is_active_user(auth.uid())
    AND ( public.has_role(auth.uid(), 'admin')
       OR public.has_role(auth.uid(), 'hr')
       OR public.has_role(auth.uid(), 'finance')
       OR public.has_role(auth.uid(), 'operations') )
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF p_month_year !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Invalid month_year format. Expected YYYY-MM';
  END IF;
```

⇒ دور `viewer` **يُرفض** صريحًا، والمُدخل مُتحقَّق منه. ورغم أن الدالة `SECURITY DEFINER` ومُصرَّح بها لـ `authenticated`، فالحاجز الداخلي يقوم بالعمل.

**٢. أحسّ الجداول محمية فعلًا بـ RLS.** من مصفوفة `04_SUPABASE_RLS_AUDIT_AR.md`:

| الجدول الذي تقرؤه اللوحة | هل يراه `viewer`؟ |
|---|---|
| `salary_records` · `advances` · `advance_installments` · `external_deductions` | ❌ admin/finance فقط |
| `employees` · `attendance` · `daily_orders` | ❌ محكوم بـ `has_permission` / أدوار |
| `audit_log` | ❌ admin فقط |
| `profiles` | ⚠️ نعم (W-017 — مسجَّل مستقلًا) |
| `apps` · `alerts` · `app_targets` · `daily_shifts` · `vehicles` | ⚠️ نعم (W-014 / W-015 — مسجَّلة مستقلًا) |

⇒ **الانكشاف المتبقّي من هذا البند مغطّى بالفعل في W-014 و W-015 و W-017** ولا يضيف خطرًا جديدًا. ما يبقى خاصًّا بـ W-002 هو:
- عدم الاتساق المعماري (مسار واحد من ١٦ بلا حراسة) — دَين تقني حقيقي.
- ٢٨ قراءة مباشرة تُنفَّذ لمستخدم لن يرى معظم نتائجها ⇒ هدر أداء (يُعالَج في `10`).
- استعلامات تفشل بصمت لمن لا يملك الصلاحية ⇒ تجربة مستخدم سيئة (لوحة نصف فارغة بلا تفسير).

الإصلاح المقترح يبقى صحيحًا، لكن أولويته تنزل إلى **P2** بعد إصلاح W-014.

---

## ٥. الرسم ٤ — تدفق حساب الرواتب

```
┌─── الواجهة ──────────────────────────────────────────────────────────────────┐
│                                                                              │
│  SalariesPage.tsx                                                            │
│    ├─ useSalaryData / useSalaryTable / useSalaryPersistence (574س)           │
│    └─ salaryDomain.ts (888س) ← ⚠️ ليس محرك حساب: باني view-model             │
│                                                                              │
│         buildSalaryRows()                            [salaryDomain.ts:600]   │
│           └─ buildEmployeeSalaryRow()                [salaryDomain.ts:457]   │
│                ├─ لكل منصة: preview.platform_breakdown[platform].salary      │
│                │              ← الرقم يأتي من الخادم، لا يُحسب هنا  ✅       │
│                ├─ إن غاب previewMetric ⇒ fallbackMetric { salary: 0 } ⚠️      │
│                │                                    [salaryDomain.ts:498-509]│
│                └─ إن كان معتمدًا: savedSnapshot يطغى على preview            │
│                     + علم snapshotStale عند اختلاف الطلبات ✅               │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ callServerFunction('salary-engine', payload)
                                │ POST /api/functions/salary-engine + Bearer JWT
                                ▼
┌─── الخلفية ──────────────────────────────────────────────────────────────────┐
│  salaryEngineHandler()                                   [handlers.js:100]   │
│    1. requireAuth()            → 401/403/503                                 │
│    2. SELECT user_roles ∈ {admin, finance} → وإلا 403     [handlers.js:114]  │
│    3. validateSalaryRequest(req.body)      → وإلا 400                        │
│    4. getAdminClient()  🔑 SERVICE_ROLE_KEY                                  │
│    5. RPC enforce_rate_limit('salary_engine_'+uid, 30, 60)  → 429            │
│    6. توجيه الوضع:                                                           │
│         mode=employee      → RPC calculate_salary_for_employee_month         │
│         mode=month         → RPC calculate_salary_for_month                  │
│         mode=month_preview → RPC preview_salary_for_month                    │
│                                                                              │
│    ⚠️ لا idempotency key · لا transaction على مستوى المعالج                  │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                ▼
┌─── PostgreSQL — مصدر الحقيقة الوحيد للمبلغ ✅ ───────────────────────────────┐
│                                                                              │
│  calculate_salary_for_employee_month(p_employee_id, p_month_year,            │
│                                      p_payment_method, p_manual_deduction,   │
│                                      p_manual_deduction_note)                │
│  calculate_salary_for_month(p_month_year, p_payment_method)                  │
│  preview_salary_for_month(p_month_year)                                      │
│                                                                              │
│  ⚠️ كل واحدة منها أُعيد تعريفها في ٢٠ migration مختلفًا.                     │
│     التعريف الفعّال الأخير: 20260716010000_group_platform_orders_            │
│                              by_salary_scheme.sql                            │
│     ← يُراجع وحده في 07_SALARY_ENGINE_AUDIT_AR.md                           │
└──────────────────────────────────────────────────────────────────────────────┘
```

### حسم سؤال «مصدرَي الحقيقة»

خطة المراجعة افترضت (بند 5.5.أ) أن `salaryDomain.ts` قد يكرّر الحساب في المتصفح. **قرأت الكود والفرضية خاطئة:** الملف لا يحسب راتبًا. المبلغ يُقرأ من `preview.platform_breakdown[platform].salary` أي من مخرَج الـ RPC:

```ts
// frontend/modules/salaries/lib/salaryDomain.ts:487-494
if (previewMetric) {
  platformMetrics[platformName] = previewMetric;
  platformOrders[platformName] = getPrimaryPlatformActivityCount(previewMetric);
  // FIX #4: Store the raw float — do NOT round per-platform here.
  // Rounding at cell level causes banker's-rounding drift: sum of rounded values
  // may differ from the server's total. Round only in the display formatter.
  platformSalaries[platformName] = previewMetric.salary;
  continue;
}
```

**مصدر الحقيقة لـ `base_salary` (أجر المنصات) هو PostgreSQL** ✅ — وهذه نقطة قوة. والتعليق أعلاه يدل على وعي حقيقي بانحراف التقريب.

---

### 🔴 تصحيح لاحق لهذا القسم (أُضيف بعد المرحلة ٧)

الاستنتاج أعلاه **ناقص، وقد صحّحته بعد قراءة مسار الحفظ كاملًا**. أسجّل التصحيح هنا صريحًا بدل تعديل الاستنتاج الأصلي:

> صحيح أن الواجهة لا تحسب **أجر المنصات** (`base_salary`) — تستهلكه من الـ RPC.
> **لكن `net_salary` — الرقم الذي يُصرف فعلًا ويُقرأ في كل التقارير — يُحسب في المتصفح ويُكتب مباشرة إلى `salary_records` بتخطٍّ كامل للمحرك والخلفية.**

الدليل (`frontend/modules/salaries/hooks/useSalaryPersistence.ts:236-252`):

```ts
writeSalaryRecordWithVersionCheck(row, {
  base_salary: baseSalary,
  allowances: totalAdditions,
  attendance_deduction: row.violations,
  advance_deduction: advanceDeduction,
  external_deduction: externalDeduction,
  manual_deduction: manualDeduction,
  net_salary: netSalary,                 // ← الواجهة تحسبه وتكتبه
  is_approved: true,                     // ← والاعتماد في نفس العملية
  approved_by: user?.id ?? null,
  approved_at: new Date().toISOString(),
  …
})
```

والنتيجة النهائية: **خمس صيغ مختلفة لصافي الراتب** في النظام (المعاينة · المحرك · الحفظ · الجدول · كشف الراتب) — بفروق في العلاوات وخصم الحضور والخصم اليدوي وأرضية الصفر.

التفصيل الكامل بالأرقام في **`07_SALARY_ENGINE_AUDIT_AR.md` §١ (W-043 — Critical / P0)**.

⇒ الرسم في §٥ أعلاه يصف مسار **الحساب** بدقة، لكنه لا يُظهر مسار **الحفظ الثاني** الذي يتخطّاه. الرسم المُصحَّح:

```
┌─── مسار ١: الحساب عبر المحرك (زر «احسب رواتب الشهر») ──────────────────────┐
│  الواجهة → /api/functions/salary-engine → RPC → INSERT/UPDATE salary_records │
│  الصيغة: GREATEST(base − 0 − external − advance − manual, 0)   ← بلا علاوات  │
└──────────────────────────────────────────────────────────────────────────────┘

┌─── مسار ٢: الاعتماد من الجدول (زر «اعتماد» على صف) ───────────────────────┐
│  الواجهة → supabase.from('salary_records').upsert(...)  ← مباشرة، بلا خلفية  │
│  الصيغة: Math.max(base + totalAdditions − totalDeductions, 0)  ← مختلفة     │
└──────────────────────────────────────────────────────────────────────────────┘
                    ⚠️ المسار ١ يكتب فوق ما كتبه المسار ٢
```

---

وقراءة الكود كشفت كذلك مشكلتين أخريين في `salaryDomain.ts` نفسه:

---

### [W-003] «الصفر الصامت»: عند غياب بيانات المعاينة يُعرض راتب المنصة صفرًا بلا أي إشارة خطأ

- **التصنيف:** Business Logic / Bug (خطأ مالي)
- **الخطورة:** High
- **الثقة:** Confirmed (قراءة كود) — أثره العملي يحتاج تأكيد بتشغيل (هل تُحفظ الصفوف الصفرية؟) → المرحلة ٧
- **المكان:** `frontend/modules/salaries/lib/salaryDomain.ts:497-509`
- **المكون المتأثر:** جدول الرواتب · اعتماد الرواتب
- **الوصف:** إذا لم تُرجع `preview_salary_for_month` مقياسًا لمنصة ما (فشل جزئي، منصة غير مضبوطة، تعارض scheme، انتهاء مهلة)، يبني الكود مقياسًا بديلًا براتب `0` ويستمر بصمت. لا استثناء، ولا حالة خطأ، ولا تمييز بصري بين «صفر لأنه لم يعمل» و«صفر لأن الحساب فشل».
- **الدليل من الكود:**
  ```ts
  // frontend/modules/salaries/lib/salaryDomain.ts:497-509
  const orders = empOrders[platformName] || 0;
  const fallbackMetric: PlatformSalaryMetric = {
    appName: platformName,
    workType: appWorkTypeMap[platformName] || 'orders',
    calculationMethod: null,
    ordersCount: orders,
    shiftDays: 0,
    salary: 0,              // ← صفر صامت
  };

  platformMetrics[platformName] = fallbackMetric;
  platformOrders[platformName] = getPrimaryPlatformActivityCount(fallbackMetric);
  platformSalaries[platformName] = 0;
  ```
  لاحظ أن `ordersCount` يُملأ من `empOrders` (طلبات حقيقية) بينما `salary` صفر — أي أن الصف قد يُظهر **طلبات > 0 وراتبًا = 0**، وهو تركيب غير ممكن منطقيًا في تشغيل سليم ومع ذلك لا يُعلَّم.
- **سيناريو حدوث المشكلة:** موظف نفّذ ١٤٢ طلبًا على منصة. أثناء توليد المعاينة لا تُرجع الـ RPC مقياسًا لتلك المنصة (لأي سبب). الجدول يعرض «١٤٢ طلبًا / ٠ ريال». مسؤول مالي يعتمد الشهر لأن الصف يبدو مكتملًا.
- **الأثر المحتمل:** نقص في راتب موظف — خطأ مالي مباشر وربما مخالفة نظامية لأجور. وبعد الاعتماد يُخزَّن `sheet_snapshot` فيتجمّد الخطأ (السطر 574-591) — وإن كان علم `snapshotStale` قد يكشفه لاحقًا عند تغيّر الطلبات.
- **طريقة إعادة الإنتاج:** في بيئة اختبار، سجّل طلبات لموظف على منصة، ثم اجعل `preview_salary_for_month` تُغفل تلك المنصة (مثلًا بإزالة ربط `salary_scheme` للمنصة)، ثم افتح `/salaries` لذلك الشهر.
- **الإصلاح المقترح:** التمييز بين «لا نشاط» و«فشل الحساب». استخدام `salary: null` مع علم `calculationMissing` ومنع الاعتماد وإظهار تحذير:
  ```ts
  const fallbackMetric: PlatformSalaryMetric = {
    appName: platformName,
    workType: appWorkTypeMap[platformName] || 'orders',
    calculationMethod: null,
    ordersCount: orders,
    shiftDays: 0,
    salary: null,                              // بدل 0
    calculationMissing: orders > 0,             // طلبات بلا حساب = خلل
  };
  ```
  ثم في `SalaryActionsBar` منع الاعتماد إن وُجد أي صف بـ `calculationMissing`.
- **اختبار يمنع الرجوع:** اختبار وحدة على `buildSalaryRows` يمرّر موظفًا بـ `ordMap` غير صفرية و`previewMap` فارغة، ويتوقّع `calculationMissing === true` لا `salary === 0`. (`salaryDomain.test.ts` موجود بـ ١٠٠٨ أسطر — يُضاف إليه.)
- **Breaking change؟** يتطلب تحديث نوع `PlatformSalaryMetric` وكل قارئ لـ `salary` ليتعامل مع `null`. تغيير متوسط الحجم داخل وحدة الرواتب.
- **ملفات مرتبطة:** `modules/salaries/types/salary.types.ts` · `modules/salaries/components/SalaryTable.tsx` · `modules/salaries/components/SalaryActionsBar.tsx` · التعريف الفعّال لـ `preview_salary_for_month`

---

### [W-004] فشل استعلام أقساط السلف يُسقط الخصم بصمت إلى صفر

- **التصنيف:** Business Logic / Bug (خطأ مالي)
- **الخطورة:** High
- **الثقة:** Confirmed (قراءة كود)
- **المكان:** `frontend/modules/salaries/lib/salaryDomain.ts:419-430`
- **المكون المتأثر:** خصم أقساط السلف داخل كشف الرواتب
- **الوصف:** يستخدم الكود `Promise.allSettled` لجلب أقساط الشهر والأقساط المعلّقة، ثم يحوّل أي فشل إلى `null` ويستمر. النتيجة: الخرائط `advInstIds` و`advRemainingMap` تبقى فارغة، فيصبح خصم السلف والمتبقّي **صفرًا** بلا أي إشارة.
- **الدليل من الكود:**
  ```ts
  // frontend/modules/salaries/lib/salaryDomain.ts:417-430
  // FIX C5: run both queries in parallel — independent, no ordering requirement
  // Use Promise.allSettled to prevent single-query failure from breaking everything
  const [advInstDataResult, allPendingInstsResult] = await Promise.allSettled([
    salaryDataService.getMonthInstallmentsForAdvances(selectedMonth, advanceIds),
    salaryDataService.getPendingInstallmentsForAdvances(advanceIds),
  ]);
  const advInstData = advInstDataResult.status === 'fulfilled' ? advInstDataResult.value : null;
  const allPendingInsts = allPendingInstsResult.status === 'fulfilled' ? allPendingInstsResult.value : null;

  allPendingInsts?.forEach((inst) => { …advRemainingMap… });   // لا شيء إن كان null
  advInstData?.forEach((inst) => { …advInstIds… });            // لا شيء إن كان null
  ```
  التعليق يقول الغرض صريحًا: «prevent single-query failure from breaking everything» — لكن النتيجة أن الفشل يُترجم إلى **رقم مالي خاطئ** بدل أن يُترجم إلى خطأ ظاهر.
- **سيناريو حدوث المشكلة:** موظف عليه سلفة بقسط شهري ٥٠٠ ريال. أثناء بناء الجدول يفشل استعلام الأقساط (انقطاع لحظي، مهلة، خطأ RLS). الجدول يعرض «خصم السلف: ٠» و«المتبقي: ٠». يُعتمد الراتب فيُصرف للموظف ٥٠٠ ريال زائدة، ويبقى القسط `pending` فيُخصم مرتين لاحقًا أو يضيع.
- **الأثر المحتمل:** خسارة مالية مباشرة + فقدان اتساق بين `advance_installments` و`salary_records`. وهو من نوع الأخطاء التي لا تُكتشف إلا بمطابقة يدوية لاحقة.
- **طريقة إعادة الإنتاج:** في بيئة اختبار، اعترض `getPendingInstallmentsForAdvances` ليرمي خطأ، ثم افتح صفحة الرواتب لموظف عليه سلفة.
- **الإصلاح المقترح:** التمييز بين «لا أقساط» و«تعذّر الجلب». إعادة حالة خطأ توقف بناء الصف أو تُعلّمه:
  ```ts
  const failures = [advInstDataResult, allPendingInstsResult]
    .filter((r) => r.status === 'rejected');
  if (failures.length > 0) {
    // لا نُصفّر أرقامًا مالية بصمت — نُبلّغ ونمنع الاعتماد
    throw new SalaryDataIncompleteError('advance_installments', failures);
  }
  ```
  أو — إن كان استمرار العرض مطلوبًا — إرجاع `advanceDeduction: null` مع علم `advanceDataUnavailable` يمنع الاعتماد.
- **اختبار يمنع الرجوع:** اختبار يجعل أحد الاستعلامين يفشل ويتوقّع رمي `SalaryDataIncompleteError` (أو علم عدم التوفّر)، **لا** خصمًا يساوي صفرًا.
- **Breaking change؟** نعم — يغيّر سلوك الصفحة من «تُعرض بأرقام ناقصة» إلى «تُعرض حالة خطأ». وهذا هو السلوك الصحيح لبيانات مالية.
- **ملفات مرتبطة:** `services/salaryDataService.ts` · `modules/salaries/hooks/useSalaryData.ts` · `services/advanceService.ts`

> **ملاحظة مهمة على التغطية:** كل ملفات وحدة الرواتب المذكورة في W-003 و W-004 التي تستهلك هذه القيم (`SalaryTable.tsx`, `useSalaryPersistence.ts`, `SalaryActionsBar.tsx`, `useSalaryData.ts`) **غير مغطاة باختبارات إطلاقًا** — ٣٢ ملفًا من وحدة الرواتب غائبة كليًا عن تقرير التغطية (التفصيل في `16_COMMANDS_AND_RESULTS.md` §٥). الملف الوحيد المغطى جيدًا هو `salaryDomain.ts` نفسه، ومع ذلك لم تلتقط اختباراته الـ ١٠٠٨ أسطر أيًّا من هذين السلوكين.

---

## ٦. الرسم ٥ — تدفق البيانات وسلامة سجل التدقيق

```
┌─── الكتابة العادية (٩٥٪ من العمليات) ───────────────────────────────────────┐
│                                                                              │
│  Component → hook → service → supabase.from(table).insert/update/delete()     │
│                                    │                                         │
│                                    ▼                                         │
│                          RLS policy check                                    │
│                                    │ ✅                                       │
│                                    ▼                                         │
│                          الصف يُكتب                                          │
│                                    │                                         │
│                                    ▼                                         │
│                    TRIGGER audit_<table>  AFTER INSERT/UPDATE/DELETE          │
│                      → log_audit_event()                                      │
│                      → INSERT INTO audit_log                                  │
│                        [20260710195200_audit_all_application_tables.sql:102] │
│                        ✅ تدقيق على مستوى قاعدة البيانات — غير قابل للتخطي   │
└──────────────────────────────────────────────────────────────────────────────┘

┌─── سياسات audit_log الفعّالة (آخر تعريف: 20260628130500) ────────────────────┐
│                                                                              │
│  SELECT: is_active_user(auth.uid()) AND has_role(auth.uid(),'admin')  ✅      │
│  INSERT: is_active_user(auth.uid()) AND auth.uid() = user_id          ✅      │
│  UPDATE: لا سياسة  ⇒ ممنوع (RLS يرفض افتراضيًا)                      ✅      │
│  DELETE: لا سياسة  ⇒ ممنوع                                            ✅      │
│                                                                              │
│  ⇒ سجل التدقيق غير قابل للتعديل أو الحذف من العميل. نقطة قوة.               │
│  ⇒ ولا يمكن انتحال user_id لشخص آخر (WITH CHECK يثبّته على المتصل).         │
└──────────────────────────────────────────────────────────────────────────────┘
```

### تصحيح لفرضية أولية

عند قراءة `authService.ts:91-97` وجدت أن **العميل** يكتب في `audit_log` عند تسجيل الدخول:

```ts
const { error: logError } = await supabase.from('audit_log').insert({
  user_id: data.user.id,
  action: 'auth.login',
  table_name: 'auth.users',
  new_value: { meta: { email: normalizedEmail } },
});
if (logError) console.warn('[authService] Failed to log login action:', logError);
```

افترضت أولًا أن هذا يعني سجل تدقيق قابل للتلفيق. بعد فحص السياسات والـ triggers **خفّضت التقدير**: الكتابة من العميل تكميلية فقط لحدث `auth.login` (وهو في مخطط `auth` الذي لا تصله triggers المشروع). كل تدقيق DML الحقيقي يجري عبر triggers على مستوى قاعدة البيانات ولا يمكن تخطّيه. والسياسة تُثبّت `user_id` على المتصل فلا يمكن تلفيق حدث باسم شخص آخر.

**ما يبقى من المشكلة (خطورة منخفضة):**

### [W-005] تسجيل حدث الدخول يعتمد على العميل، وفشله صامت

- **التصنيف:** Security / Logging (OWASP A09 — Security Logging Failures)
- **الخطورة:** Low
- **الثقة:** Confirmed
- **المكان:** `frontend/services/authService.ts:91-97`
- **الوصف:** ثلاث نتائج: (١) من يصادق باستخدام الـ anon key مباشرة دون واجهة التطبيق لا يُنتج أي سجل دخول؛ (٢) فشل الإدراج يُسجَّل `console.warn` فقط فيُفقد الحدث بصمت؛ (٣) مستخدم نشط يستطيع إدراج أحداث بأي `action` و`table_name` تحت `user_id` نفسه — تلويث للسجل (لا انتحال لشخص آخر).
- **الأثر المحتمل:** تقرير سجل النشاط (`ActivityLogContent.tsx`) قد يُغفل عمليات دخول فعلية، أو يحتوي أحداثًا ملفّقة ذاتيًا. لا يمكن الاعتماد عليه كدليل في تحقيق.
- **الإصلاح المقترح:** نقل تسجيل الدخول إلى الخادم — `AFTER INSERT` trigger على `auth.sessions`، أو Auth Hook من Supabase، أو تسجيله داخل نقطة خلفية. وحصر `action` المسموح من العميل بقائمة بيضاء عبر `CHECK constraint` أو `WITH CHECK` أدق.
- **اختبار يمنع الرجوع:** اختبار قاعدة بيانات يتحقق من وجود صف `audit_log` بعد تسجيل دخول لا يمرّ بالواجهة.
- **Breaking change؟** لا.

---

## ٧. مصادر الحقيقة المتعددة والديون المعمارية

### [W-006] `DEFAULT_PERMISSIONS` — ١٢٢ سطرًا من مصفوفة صلاحيات مُصدَّرة وغير مستعملة في القرار

- **التصنيف:** Architecture / Technical Debt
- **الخطورة:** Medium (خطر تضليل، لا ثغرة مباشرة)
- **الثقة:** Confirmed
- **المكان:** `frontend/shared/hooks/usePermissions.ts:31-152`
- **الوصف:** المصفوفة تُعرّف صلاحيات كل دور من الأدوار الخمسة على ١٩ صفحة (٢٨٥ قيمة منطقية). لكن `usePermissions()` **لا تقرؤها إطلاقًا** — تعتمد فقط على جدول `user_permissions`:
  ```ts
  // frontend/shared/hooks/usePermissions.ts:159-164
  export const usePermissions = (pageKey: string) => {
    const { permissionsByPage, loading } = usePermissionMap();
    const permissions = permissionsByPage[pageKey] ?? DENY_ALL;   // ← لا DEFAULT_PERMISSIONS
    return { permissions, loading };
  };

  export { DEFAULT_PERMISSIONS };                                  // ← تُصدَّر فقط
  ```
- **الخطر:** قارئ الكود (أو مطوّر جديد، أو مراجع أمني) يفترض أن الأدوار تمنح صلاحيات افتراضية. الواقع أن مستخدمًا بدور `admin` بلا صفوف في `user_permissions` يحصل على `DENY_ALL` على كل الصفحات. المصفوفة تصف **نيّة** لا **تنفيذًا**.
- **مفاقم:** توثيقها الداخلي يوجّه إلى مسار غير موجود:
  ```ts
  // usePermissions.ts:26-28
  * @see supabase/migrations/ — RLS policy definitions
  * @see supabase/functions/ — Edge Function role checks    ← مجلد غير موجود
  ```
- **الإصلاح المقترح:** أحد أمرين، لا وسط بينهما: (أ) حذفها إن كان `user_permissions` هو المصدر الوحيد — وهذا ما تقوله migration `20260712000000_user_permissions_source_of_truth.sql` باسمها؛ أو (ب) استخدامها فعلًا كأساس يُدمج مع التخصيصات. الوضع الحالي (موجودة ولا تُستخدم) أسوأ الخيارين.
- **Breaking change؟** الحذف لا يغيّر أي سلوك (تحقّقت أن لا مستهلك لها خارج الملف).

### [W-007] أربع تبعيات دائرية (circular dependencies)

- **التصنيف:** Architecture / Code Quality
- **الخطورة:** Medium
- **الثقة:** Confirmed (تحليل آلي لرسم الاستيراد: ٥٠٧ ملفات · ١٨٧٣ حافة)
- **الدوائر:**
  1. `modules/employees/types/employee.types.ts` → `modules/employees/lib/employeeImport.ts` → (رجوع)
  2. `modules/attendance/components/MonthlyRecord.tsx` → `modules/attendance/lib/attendanceDomain.ts` → (رجوع)
  3. `modules/attendance/components/MonthlyRecord.tsx` → `modules/attendance/components/BulkAttendanceDialog.tsx` → (رجوع)
  4. `shared/hooks/useAppColors.ts` → `modules/apps/lib/appsModel.ts` → (رجوع)
- **الوصف والأثر:** الدائرة ١ (ملف types يستورد ملف منطق) والدائرة ٢ (مكوّن ↔ ملف domain) تكسران اتجاه الاعتماد المفترض في الوثائق (`README.md:120-127`: `pages → components → hooks → model/lib → types`). الدائرة ٤ **تكسر حدود الطبقات**: ملف في `shared/` يستورد من `modules/` — أي أن الطبقة المشتركة تعتمد على وحدة ميزة، ما يجعل `shared` غير قابل لإعادة الاستخدام ويولّد اقترانًا عكسيًا.
- **الأثر العملي:** خطر `undefined` وقت التشغيل في ترتيب تنفيذ الموديولات (ESM يعطي binding غير مُهيّأ للدائرة)، وتضخّم chunks لأن Rollup لا يستطيع فصل الدائرة، وصعوبة الاختبار المعزول.
- **الإصلاح المقترح:** للدائرة ١: نقل الأنواع المشتركة إلى ملف types بحت لا يستورد شيئًا. للدائرة ٤: نقل ما يحتاجه `useAppColors` من `appsModel` إلى `shared/`، أو نقل الـ hook إلى `modules/apps/hooks/`.
- **اختبار يمنع الرجوع:** إضافة قاعدة ESLint `import/no-cycle` وقاعدة تمنع `shared/**` من استيراد `modules/**`:
  ```js
  {
    files: ["shared/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [{
      group: ["@modules/*"],
      message: "shared/ must not depend on modules/ — invert the dependency."
    }]}]}
  }
  ```

### [W-008] ٥ ملفات ميتة (٨٣٧ سطرًا) في وحدة لوحة التحكم

- **التصنيف:** Architecture / Dead Code
- **الخطورة:** Low
- **الثقة:** Confirmed — تحقّق مزدوج: تحليل رسم الاستيراد **و** `grep` نصي **و** غيابها من مخرَج البناء
- **الملفات:**
  | الملف | الأسطر |
  |---|---|
  | `modules/dashboard/components/DashboardPlatformsTab.tsx` | 370 |
  | `modules/dashboard/components/DashboardPerformanceAnalyticsTab.tsx` | 158 |
  | `modules/dashboard/components/AIRecommendationsSection.tsx` | 110 |
  | `modules/dashboard/components/DashboardRankingTab.tsx` | 107 |
  | `modules/dashboard/components/AIInsightsPanel.tsx` | 92 |
- **الدليل:**
  ```
  $ for n in AIInsightsPanel AIRecommendationsSection DashboardPerformanceAnalyticsTab \
             DashboardPlatformsTab DashboardRankingTab; do grep -rl "$n" …; done
  --- AIInsightsPanel : 0 referencing file(s)
  --- AIRecommendationsSection : 0 referencing file(s)
  --- DashboardPerformanceAnalyticsTab : 0 referencing file(s)
  --- DashboardPlatformsTab : 0 referencing file(s)
  --- DashboardRankingTab : 0 referencing file(s)

  $ ls dist/assets/ | grep -iE "AIInsights|AIRecommend|PerformanceAnalytics|PlatformsTab|RankingTab"
  (none — confirms excluded from bundle)
  ```
- **الأثر:** لا أثر على المستخدم (لا تُشحن). الأثر على الصيانة: ٨٣٧ سطرًا تُقرأ وتُصان ويُحسب لها تعقيد بلا مقابل، وتضلّل من يبحث عن مكوّن لوحة التحكم الفعّال.
- **الإصلاح المقترح:** الحذف. وإن كانت مقصودة للاستخدام المستقبلي فتُنقل إلى فرع أو تُوسم بتعليق يوضّح ذلك.
- **Breaking change؟** لا.

### [W-009] `supabase/oneoff/` — ١٠ ملفات SQL خارج نظام الـ migrations

- **التصنيف:** Architecture / Database Operations
- **الخطورة:** Medium
- **الثقة:** Confirmed (وجود الملفات) · أثرها على الإنتاج **Requires Runtime Verification**
- **المكان:** `supabase/oneoff/`
- **الملفات:** `APPLY_THIS_MIGRATION.sql` · `add_finance_permission.sql` · `apply_maintenance_migration.sql` · `apply_spare_parts_if_missing.sql` · `fix_performance_rpc_500_urgent.sql` · `fix_salary_function.sql` · `maintenance_system_tests.sql` · `mark_squash_migrations_as_applied.sql` · `phase_1_5_validation_checks.sql` · `tenant_rls_smoke_tests.sql`
- **الوصف:** هذه ملفات تُشغَّل يدويًا خارج `supabase/migrations/`، أي خارج نطاق `npm run audit:migrations` وخارج ترتيب التطبيق المُتحقَّق منه. أسماء مثل `APPLY_THIS_MIGRATION.sql` و`fix_performance_rpc_500_urgent.sql` و`fix_salary_function.sql` و`mark_squash_migrations_as_applied.sql` تدل على أنها **طُبِّقت على الإنتاج فعلًا**.
- **الأثر المحتمل:** انحراف بين حالة قاعدة بيانات الإنتاج وما تنتجه الـ migrations من قاعدة نظيفة. `fix_salary_function.sql` تحديدًا يعني احتمال أن **دالة الرواتب في الإنتاج تختلف عن آخر تعريف في الـ migrations** — وهو أخطر ما في هذا البند. سيُتحقَّق منه في المرحلة ٥.
- **طريقة التحقق (يدوي، لا أستطيع تشغيله):**
  ```sql
  -- على قاعدة الإنتاج (قراءة فقط)
  SELECT prosrc FROM pg_proc WHERE proname = 'calculate_salary_for_employee_month';
  -- ثم مقارنته بمخرَج آخر migration:
  -- supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql
  ```
- **الإصلاح المقترح:** لكل ملف: إمّا تحويله إلى migration مرقّمة (إن كان مُطبَّقًا) أو حذفه (إن كان أداة تشخيص). وتوثيق `maintenance_system_tests.sql` و`tenant_rls_smoke_tests.sql` و`phase_1_5_validation_checks.sql` صراحةً كأدوات فحص لا تعديل، أو نقلها إلى `scripts/database/tests/`.
- **Breaking change؟** لا (تنظيم فقط)، لكن إن كُشف انحراف حقيقي فسيحتاج migration تصحيحية.

### [W-010] `npm run audit:supabase-usage` يعدّل ملفًا متتبَّعًا كأثر جانبي

- **التصنيف:** DevOps / Architecture
- **الخطورة:** Low
- **الثقة:** Confirmed (لاحظته أثناء تشغيل المرحلة ١)
- **المكان:** `scripts/audit-supabase-usage.mjs` → يكتب `docs/SUPABASE_USAGE_CLASSIFICATION.md`
- **الدليل:**
  ```
  $ npm run audit:supabase-usage
  Wrote docs\SUPABASE_USAGE_CLASSIFICATION.md with 184 classified objects.
  $ git status --short
   M docs/SUPABASE_USAGE_CLASSIFICATION.md
  ```
- **الأثر:** أمر يُسمّى «تدقيق» يغيّر المستودع. لو شُغِّل في CI كبوابة لفشل بسبب dirty tree، أو مرّر تغييرًا غير مقصود إلى commit. أعدت الملف بـ `git checkout --`.
- **الإصلاح المقترح:** فصل الوضعين: `--check` (يقارن ويفشل عند الاختلاف، بلا كتابة) و`--write` (يُحدِّث). في CI يُستخدم `--check`.
- **Breaking change؟** لا.

### [W-011] إعادة التسمية إلى «وصلة» غير مكتملة

- **التصنيف:** Architecture / Documentation
- **الخطورة:** Low
- **الثقة:** Confirmed
- **المواضع:**
  | الملف:السطر | النص |
  |---|---|
  | `DESIGN.md:1` | `# Design System: Muhimmat Altawseel (Delivery Management System)` |
  | `server/index.js:123` | `` console.log(`[server] Muhimmat API server running on port ${PORT}`) `` |
  | `ai-backend/main.py:2` | `Muhimmat AI Backend — Full analytics engine.` |
  | `ai-backend/main.py:188` | `title="Muhimmat AI Engine"` ← **يظهر في OpenAPI العام** |
  | `README.md:29` | `cd MuhimmatAltawseel/frontend` |
  | `README.md:49-50` | شجرة المشروع باسم `MuhimmatAltawseel/` |
- **الأثر:** `ai-backend/main.py:188` هو الأهم — العنوان يُنشر في `/openapi.json` و`/docs` (المكشوفَين عندما `AI_INTERNAL_KEY` غير مضبوط، انظر المرحلة ٩)، أي أن البراند القديم مكشوف خارجيًا. البقية أثرها داخلي.
- **الإصلاح المقترح:** تحديث النصوص الستة. وملاحظة أن migration `20260723000000_rebrand_to_wasla.sql` غطّى جانب قاعدة البيانات فقط.

---

## ٨. ما يعمل جيدًا معماريًا (ولا ينبغي المساس به)

لا يصح أن تكون المراجعة قائمة مثالب فقط. هذه قرارات معمارية سليمة أثبتها الكود:

| # | القرار | الدليل |
|---|---|---|
| 1 | **لا تكرار فعلي بين Express و Vercel** — الاثنان wrappers حول ملف منطق واحد | `api/functions/*.js` سبعة أسطر لكل ملف، كلها `await import('../../server/lib/handlers.js')` |
| 2 | **مصدر حقيقة واحد لحساب الراتب** = PostgreSQL RPC | `salaryDomain.ts:487-494` يقرأ ولا يحسب |
| 3 | **الوعي بانحراف التقريب المالي** موثَّق ومُعالَج | `salaryDomain.ts:490-492` — «do NOT round per-platform here» |
| 4 | **`sessionStorage` + PKCE** بدل `localStorage` | `services/supabase/client.ts:70-76` |
| 5 | **fail-closed في مواضع القرار الحساسة على الخادم** | `_lib.js:76` (503 عند خطأ is_active) · `handlers.js:43` (rate limit) · `handlers.js:460` (دور `viewer` افتراضيًا) |
| 6 | **`DENY_ALL` افتراضيًا في الواجهة** | `usePermissions.ts:161` |
| 7 | **تدقيق DML على مستوى قاعدة البيانات** غير قابل للتخطي + سجل غير قابل للتعديل/الحذف | triggers في `20260710195200` + غياب سياسات UPDATE/DELETE على `audit_log` |
| 8 | **حاجز صريح ضد ترقية الصلاحيات** في التفويض | `handlers.js:291-308` `assertDelegateAllowed` |
| 9 | **تنظيف تعويضي عند فشل إنشاء مستخدم** | `handlers.js:168-174` |
| 10 | **مهل زمنية على كل نداءات المصادقة** | `AuthContext.tsx:40-52` `withTimeout` |
| 11 | **`snapshotStale`** يكشف اختلاف الطلبات بعد اعتماد الراتب | `salaryDomain.ts:519-523` |
| 12 | **لا sourcemaps في الإنتاج · لا `dangerouslySetInnerHTML` · لا `console.log` · صفر `@ts-ignore`** | فحوص المرحلة ١ |
| 13 | **CSP كاملة + رؤوس أمنية** في `vercel.json` | `vercel.json` headers |
| 14 | **ميزانية bundle مُفعَّلة كبوابة** | `npm run audit:bundle` — 261/300KB |
| 15 | **`import/no-restricted-imports` كحارس معماري** (أيقونات lucide فقط، React Query فقط) | `eslint.config.js:66-95` |

---

## ٩. ملخص الاقتران بين الوحدات

من تحليل رسم الاستيراد — ١٤ زوجًا فقط من الاستيراد المتقاطع بين الوحدات:

```
   5  pages -> orders          4  fuel -> orders         4  pages -> salaries
   3  pages -> employees       2  fuel -> salaries       2  maintenance -> orders
   1  advances -> orders       1  apps -> settings       1  attendance -> orders
   1  dashboard -> orders      1  employees -> orders    1  orders -> wallet
   1  pages -> alerts          1  salaries -> orders
```

**التقييم:** الاقتران منخفض ومقبول. `orders` هي الوحدة المركزية (٨ وحدات تستوردها) وهذا منطقي لأن الطلبات اليومية أساس الرواتب والوقود والصيانة. `modules/pages` هي الأكثر استيرادًا من غيرها (١٣ استيرادًا) — وهي في الواقع ليست وحدة ميزة بل **مجمّع للصفحات المتفرّقة** (`Motorcycles`, `Alerts`, `EmployeeTiers`, `VehicleAssignment`, `UsersAndPermissions`, `SettingsHub`…).

### [W-012] `modules/pages/` ليست وحدة ميزة بل سلّة متنوّعة تخالف نمط المشروع المعلن

- **التصنيف:** Architecture / Technical Debt
- **الخطورة:** Low
- **الثقة:** Confirmed
- **الوصف:** `README.md:120-127` يعلن أن كل وحدة تتبع `pages/ · components/ · hooks/ · model|lib/ · types.ts`. لكن `modules/pages/` تحتوي صفحات لا تنتمي لأي وحدة: `Motorcycles.tsx` (١١٣٢س) · `UsersAndPermissions.tsx` (١١٤٣س) · `EmployeeTiers.tsx` (٩٤٣س) · `VehicleAssignment.tsx` (٦٧٨س) · `Alerts.tsx` (٧٢٢س) · `SettingsHub.tsx` · `settings-hub/*` · `SalarySchemes.tsx` · `ProfilePage.tsx` · `Login.tsx` · `NotFound.tsx`.
- **الأثر:** ٤ من أكبر ٦ ملفات في المشروع تقع هنا وبلا وحدة تحتضنها. هذا هو **المسار المباشر نحو monolith غير منظّم** الذي تسأل عنه المراجعة: كل صفحة جديدة لا تجد بيتًا واضحًا تُرمى هنا.
- **الإصلاح المقترح:** توزيعها على وحدات حقيقية: `Motorcycles` + `VehicleAssignment` + `VehicleDetailsModal` → `modules/vehicles/` · `UsersAndPermissions` + `SettingsHub` + `settings-hub/*` → `modules/settings/` (موجودة أصلًا وتحتوي ملفًا واحدًا!) · `EmployeeTiers` → `modules/employees/` أو وحدة مستقلة · `Alerts` → `modules/alerts/` (موجودة أصلًا) · `SalarySchemes` → `modules/salaries/`. ويبقى في `modules/pages/` ما هو فعلًا عام: `Login`, `NotFound`, `ProfilePage`.
- **Breaking change؟** لا (نقل ملفات + تحديث مسارات الاستيراد). لكن حجم الـ diff كبير، فيُنفَّذ على مراحل ووحدة واحدة في كل مرة.

---

## ١٠. جدول نتائج هذه المرحلة

| المعرّف | العنوان | التصنيف | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|---|
| W-001 | `/wallet` محروس بـ `finance` لا بـ `wallet` | Security/Arch | Medium | P2 | Confirmed |
| W-002 | لوحة التحكم `/` بلا حراسة وتقرأ أحسّ الجداول | Security/Arch | High* | P1 | Confirmed (البنية) |
| W-003 | «الصفر الصامت» في راتب المنصة عند غياب المعاينة | Business Logic | High | P1 | Confirmed |
| W-004 | فشل استعلام الأقساط يُصفّر خصم السلف بصمت | Business Logic | High | P1 | Confirmed |
| W-005 | تسجيل الدخول من العميل وفشله صامت | Security/Logging | Low | P3 | Confirmed |
| W-006 | `DEFAULT_PERMISSIONS` مصدر حقيقة معلّق غير مستخدم | Architecture | Medium | P2 | Confirmed |
| W-007 | ٤ تبعيات دائرية (إحداها تكسر حدود `shared`) | Architecture | Medium | P2 | Confirmed |
| W-008 | ٥ ملفات ميتة (٨٣٧ سطرًا) في dashboard | Dead Code | Low | P3 | Confirmed |
| W-009 | `supabase/oneoff/` — ١٠ ملفات خارج نظام migrations | Database/Arch | Medium | P1 | Confirmed (الوجود) |
| W-010 | سكربت التدقيق يعدّل ملفًا متتبَّعًا | DevOps | Low | P3 | Confirmed |
| W-011 | إعادة التسمية إلى «وصلة» غير مكتملة (٦ مواضع) | Documentation | Low | P3 | Confirmed |
| W-012 | `modules/pages/` سلّة متنوّعة تخالف النمط المعلن | Architecture | Low | P2 | Confirmed |
| W-013 | انحراف توثيقي واسع في `README.md` (٧ ادعاءات) | Documentation | Medium | P2 | Confirmed |

\* خطورة W-002 مشروطة بنتيجة مراجعة RLS في المرحلة ٥.

---

### [W-013] انحراف توثيقي واسع: `README.md` يوثّق معمارية غير قائمة

- **التصنيف:** Documentation / Architecture
- **الخطورة:** Medium
- **الثقة:** Confirmed (كل بند بملف:سطر، وسكربت المشروع نفسه يؤكده)
- **المكان:** `README.md:29,49-50,54,69-72,103-108,157-163,194-202,213` · `shared/hooks/usePermissions.ts:26-28`
- **الوصف والأثر:** الجدول الكامل في §٢ أعلاه. الأخطر بندان:
  1. `README.md:194-202` يعطي أوامر نشر لأربع Edge Functions غير موجودة، **مع «ملاحظة أمنية» مطوّلة تبرّر استخدام `--no-verify-jwt`**. مراجع أمني يقرأ هذا سيصرف وقتًا على سطح هجوم غير قائم، أو أسوأ: سيصدّق أن هناك تحقّقًا يدويًا داخل دوال لا وجود لها.
  2. `README.md:165` «RLS مُفعّل على كل الجداول» — ادعاء مطلق سيُختبر في المرحلة ٥ ولا يصح الاعتماد عليه (ووجود ٢٨ سياسة `USING (true)` يستدعي التحقق).
- **الإصلاح المقترح:** إعادة كتابة أقسام «هيكل المشروع» و«Edge Functions» و«Deploy» و«Security» لتطابق الواقع: خدمة خلفية واحدة بمنطق مشترك، تُنشر كـ Vercel Functions في الإنتاج وتُشغَّل كـ Express محليًا. وحذف قسم Edge Functions وأوامر نشره وملاحظته الأمنية بالكامل.
- **اختبار يمنع الرجوع:** توسيع `scripts/validate-supabase-assets.mjs` (الذي يعرف أصلًا أن العدد صفر) ليفشل إن ذكر `README.md` مسار `supabase/functions/` بينما المجلد غير موجود.
- **Breaking change؟** لا.

---

## ١١. الملفات التي قُرئت في هذه المرحلة

قراءة كاملة: `frontend/app/App.tsx` · `frontend/app/routesManifest.ts` · `frontend/app/providers/AuthContext.tsx` · `frontend/services/supabase/client.ts` · `frontend/services/authService.ts` · `frontend/services/permissionsService.ts` · `frontend/services/serverFunction.ts` · `frontend/shared/hooks/usePermissions.ts` · `frontend/shared/components/PageGuard.tsx` · `frontend/shared/components/ProtectedRoute.tsx` · `frontend/shared/constants/permissionPages.ts` · `api/_lib.js` · `server/index.js` · `server/lib/handlers.js` · `ai-backend/main.py` · `vercel.json` · `frontend/vite.config.ts` · `frontend/vitest.config.ts` · `frontend/tsconfig*.json` · `frontend/eslint.config.js` · `frontend/playwright.config.ts` · `.github/workflows/build.yml` · `README.md` · `DESIGN.md`

قراءة جزئية: `frontend/modules/salaries/lib/salaryDomain.ts` (الأسطر 400-610 + سطح التصدير) · `frontend/services/dashboardService.ts` (جرد الجداول) · `frontend/modules/finance/pages/FinancePage.tsx` (فحوص الصلاحية) · `supabase/migrations/20260628130500_fix_all_remaining_rls.sql` (سياسات audit_log) · `supabase/migrations/20260606000007_unified_rls_policies.sql` (سياسات audit_log)

تحليل آلي: كل الـ ٥٠٧ ملفات TS/TSX (رسم الاستيراد) · كل الـ ٢٤٠ migration (بحث نصي عن أنماط)

القائمة الكاملة التراكمية في `17_FILES_REVIEWED.md`.
