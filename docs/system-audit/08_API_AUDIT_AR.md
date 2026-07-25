# ٠٨ — جرد ومراجعة APIs

> **الأساس:** قراءة كاملة لـ `api/_lib.js` · `api/functions/*.js` · `server/index.js` · `server/lib/handlers.js` · `server/lib/requestValidation.js` · `ai-backend/main.py` + حساب الحالة النهائية لصلاحيات `EXECUTE` بإعادة تشغيل ٣٩٥ عبارة `GRANT`/`REVOKE`.

---

## ١. سطح الـ API الكامل — أربع طبقات

```
١. HTTP الداخلي   : 5 نقاط POST على /api/functions/*   (Express محليًا · Vercel إنتاجًا)
٢. PostgREST      : 60 جدولًا + 5 views  ← أوسع سطح بكثير، محكوم بـ RLS وحده
٣. RPCs           : 8 دوال تُستدعى من الواجهة (من أصل 91 دالة)
٤. FastAPI        : 9 نقاط (8 محمية + /health) — لا تُستدعى من المتصفح مباشرة
```

**الملاحظة المعمارية الأهم:** الطبقة ٢ (PostgREST) هي السطح الحقيقي الأكبر — ٦٠ جدولًا مكشوفًا للقراءة/الكتابة المباشرة من المتصفح، ودفاعها **RLS وحده**. أي جرد APIs يتوقف عند النقاط الخمس يُغفل ٩٥٪ من سطح الهجوم. لذلك جدول RLS الكامل في `04` جزء لا يتجزأ من مراجعة الـ API هذه.

---

## ٢. جرد الطبقة ١ — نقاط `/api/functions/*`

| # | Method · Path | الوظيفة | authn | authz | التحقق | حدّ المعدّل | يستخدم `service_role`؟ | المخاطر المسجَّلة |
|---|---|---|---|---|---|---|---|---|
| 1 | `POST /api/functions/salary-engine` | حساب/معاينة الرواتب (٣ أوضاع) | ✅ `requireAuth` → `getUser()` + RPC `is_active_user` | ✅ `user_roles ∈ {admin, finance}` (`handlers.js:114`) | ✅ Zod `discriminatedUnion` + `.strict()` | ✅ 30/60ث | ✅ نعم | W-021 (يكتب فوق المعتمد) · W-043 · W-044 |
| 2 | `POST /api/functions/admin-update-user` | إنشاء/تحديث/حذف مستخدم · إبطال جلسة · تغيير كلمة مرور | ✅ | ✅ `admin` **أو** مفوَّض بـ `user_permissions.settings.can_edit` + `assertDelegateAllowed` | ✅ Zod لكل `action` منفصلًا + `.strict()` | ✅ 30/60ث | ✅ نعم | W-028 (٣ كتابات بلا معاملة) |
| 3 | `POST /api/functions/groq-chat` | وسيط مباشر لـ Groq LLM | ✅ | ✅ `user_roles ∈ {admin, operations}` | ⚠️ Zod لكن `.passthrough()` على الرسائل | ✅ 15/60ث | ✅ (للحدّ فقط) | W-035 |
| 4 | `POST /api/functions/ai-chat` | محادثة AI مع ١٢ أداة قراءة | ✅ | ❌ **لا بوابة دور** — أي مستخدم مصادَق | ⚠️ Zod يسمح بدور `system` | ✅ 15/60ث | ✅ (للحدّ فقط) | W-033 · W-034 · W-040 |
| 5 | `POST /api/functions/ai-analytics` | وسيط إلى FastAPI (٨ مسارات) | ✅ | ✅ RPC `has_permission('ai_analytics','view')` | ✅ Zod + **قائمة بيضاء للمسارات** | ✅ 30/60ث | ✅ (للحدّ فقط) | — |
| 6 | `GET /health` | فحص حياة (Express فقط) | ❌ بلا مصادقة (مقصود) | — | — | ❌ | — | لا يوجد مقابل على Vercel |

### أنماط مشتركة عبر النقاط الخمس — تقييم

| الجانب | الحالة | التقييم |
|---|---|---|
| `ensurePostRequest` (CORS + OPTIONS + رفض غير POST) | ✅ في كل wrapper | ✅ |
| ترتيب الفحوص | authn → authz → validation → rate limit → تنفيذ | ⚠️ **حدّ المعدّل بعد التحقق** — انظر W-052 |
| `requestId` (`randomUUID`) في كل معالج | ✅ | ✅ correlation ID موجود |
| سجل مهيكل JSON (`logInfo`/`logError`) | ✅ | ✅ |
| إخفاء أخطاء 500 | ✅ `'Internal server error'` | ✅ |
| رموز الحالة | 200 · 400 · 401 · 403 · 405 · 413 · 429 · 502 · 503 · 504 | ✅ تغطية جيدة |
| مهلة على النداءات الخارجية | ✅ FastAPI 30s (`AbortController`) · ❌ **لا مهلة على Groq** | ⚠️ W-053 |
| إعادة المحاولة / circuit breaker | ❌ لا شيء | ⚠️ W-053 |
| `idempotency key` | ❌ لا شيء — لكن `UNIQUE(employee_id, month_year)` يغطي الحالة المالية الحرجة | مقبول |
| pagination / filtering / sorting | ❌ لا ينطبق (النقاط ليست قوائم) | — |
| تتبّع الطلب بين الطبقات | ⚠️ `requestId` يُسجَّل محليًا لكن **لا يُمرَّر** إلى FastAPI ولا يُعاد للعميل | W-054 |

---

## ٣. نتائج الطبقة ١

### [W-052] حدّ المعدّل يُفحص بعد التحقق من المدخلات في بعض المسارات

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **الوصف:** الترتيب غير متسق بين المعالجات:
  - `salaryEngineHandler`: authz → **validation** (`:118`) → **rate limit** (`:124`)
  - `adminUpdateUserHandler`: authz → **rate limit** (`:324`) → validation (`:329`)
  - `aiAnalyticsHandler`: authz → **validation** (`:538`) → **rate limit** (`:543`)
- **الأثر:** طلبات فاشدة التحقق تستهلك دورة Zod كاملة قبل أن يُرفض المستخدم المتجاوز للحدّ. أثر ضئيل (Zod رخيص)، لكن التناسق مهم لأن أي تحقق أثقل مستقبلًا سيصبح ناقلًا لاستهلاك الموارد.
- **الإصلاح:** توحيد الترتيب: `requireAuth → authz → rate limit → validation → تنفيذ` في المعالجات الخمسة.

### [W-053] لا مهلة ولا circuit breaker على نداء Groq

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **المكان:** `server/lib/handlers.js:387-397` · `api/_aiTools.js:66-70`
- **الدليل:** `fetch()` نحو Groq بلا `signal` ولا `AbortController`، بخلاف نداء FastAPI الذي يملك مهلة صريحة:
  ```js
  // handlers.js:493-494 — النمط الصحيح، مُطبَّق على FastAPI فقط
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30_000);
  ```
  ```js
  // handlers.js:387 — Groq: بلا مهلة
  const groqResponse = await fetch(`${GROQ_BASE_URL}/chat/completions`, { method: 'POST', headers: {…}, body: … });
  ```
  و`callGroqChat` في `_aiTools.js:66` كذلك.
- **الأثر:** على Vercel، دالة معلّقة تستهلك مدة التنفيذ كاملة حتى المهلة القصوى للمنصة ثم تفشل بخطأ عام. وفي `ai-chat` يُستدعى Groq **مرتين** (مرة للأدوات ومرة للرد النهائي) ⇒ ضِعف المخاطرة. ولا circuit breaker: إن كان Groq متعطلًا، كل طلب ينتظر كامل المهلة.
- **الإصلاح:**
  ```js
  async function callGroqChat(groqApiKey, groqBaseUrl, msgs, tools, model, timeoutMs = 20_000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const groqRes = await fetch(`${groqBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqApiKey}` },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      …
    } finally {
      clearTimeout(timer);
    }
  }
  ```
  ومعالجة `AbortError` بـ 504 كما يفعل `aiAnalyticsHandler:557` أصلًا.
- **ملاحظة إضافية:** `callGroqChat` يقرأ `(await groqRes.json()).choices[0].message` بلا حماية — إن أعاد Groq `choices: []` فالنتيجة `TypeError` تُترجم إلى 500 عام. يُضاف `?.` وفحص صريح.

### [W-054] `requestId` لا يُمرَّر بين الطبقات ولا يُعاد للعميل

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **الوصف:** كل معالج يولّد `requestId = randomUUID()` ويسجّله ✅ — لكن:
  - **لا يُمرَّر** إلى FastAPI (`callAiAnalyticsBackend:496-504` يرسل `X-Internal-Key` فقط)
  - **لا يُعاد** في استجابة الخطأ للعميل
  - **لا يُسجَّل** في `audit_log`
- **الأثر:** عند شكوى مستخدم «فشل حساب الرواتب»، لا وسيلة لربط الشكوى بسجل محدد. وتتبّع طلب عبر Vercel → FastAPI مستحيل.
- **الإصلاح:** إضافة `X-Request-Id` في نداء FastAPI (وقراءته هناك في السجلات)، وإرجاع `{ error, request_id }` في استجابات 4xx/5xx.

---

## ٤. جرد الطبقة ٣ — RPCs المستدعاة من الواجهة

الحالة النهائية لصلاحيات `EXECUTE` محسوبة بإعادة تشغيل ٣٩٥ عبارة `GRANT`/`REVOKE`:

| RPC | صلاحية التنفيذ النهائية | Security | فحص تخويل داخلي | الحكم |
|---|---|---|---|---|
| `performance_dashboard_rpc(text,date)` | `authenticated`, `service_role` | **DEFINER** | ✅ `is_active_user` + `admin\|hr\|finance\|operations` + regex على الشهر | ✅ آمن |
| `rider_profile_performance_rpc(uuid,text,date)` | `authenticated`, `service_role` | غلاف في `public` → `private` | ⚠️ **لم أقرأ الجسم** | Requires Verification |
| `replace_daily_orders_month_rpc(text,jsonb,text,text,uuid)` | `authenticated`, `service_role` | INVOKER (غلاف) | RLS على `daily_orders` محكم ✅ | ✅ مقبول |
| `assign_platform_account(uuid,uuid,date,text,uuid)` | `authenticated`, `service_role` | غلاف → `private` | ⚠️ **لم أقرأ الجسم** | Requires Verification |
| `capture_salary_month_snapshot(text)` | `authenticated` | INVOKER | RLS يحكم | ✅ مقبول |
| `check_in(uuid,timestamptz)` | `authenticated` | INVOKER | RLS على `attendance` (admin/hr) ✅ | ✅ مقبول |
| `check_out(uuid,timestamptz)` | `authenticated` | **DEFINER** | ⚠️ **لم أقرأ الجسم** | 🟠 Requires Verification |
| `check_employee_operational_records(uuid)` | (بلا GRANT صريح) | DEFINER · `search_path=''` | استعلام قراءة فقط | ✅ آمن (W-022 يخص استخدامه لا أمنه) |

### الدوال الحساسة التي **لا** تُستدعى من الواجهة — وصلاحيتها النهائية

| RPC | الصلاحية النهائية | الحكم |
|---|---|---|
| `calculate_salary_for_employee_month(uuid,text,text,numeric,text)` | **`service_role` فقط** | ✅ **محكم** — لا يمكن للعميل تخطّي بوابة `admin\|finance` في الخلفية |
| `calculate_salary_for_month(text,text)` | `service_role` فقط | ✅ |
| `preview_salary_for_month(text)` | `service_role` فقط | ✅ |
| `calculate_employee_platform_pay(uuid,text)` | `service_role` فقط | ✅ |
| `calculate_order_salary_for_app(...)` | **لا أحد** | ✅ |
| `calculate_employee_salary(...)` | **لا أحد** | ✅ |
| `enforce_rate_limit(text,integer,integer)` | `service_role` فقط | ✅ لا يستطيع المستخدم مسح عدّاده |
| `prune_audit_logs(integer,integer)` | `service_role` فقط | ✅ |

### [W-055] بصمات دوال قديمة (overloads) لا تزال مصرَّحًا بها لـ `authenticated`

- **الخطورة:** Low–Medium · **الأولوية:** P2
- **الثقة:** **Requires Runtime Verification** — إعادة تشغيل الـ migrations تُظهر الصلاحية، لكن لا أعرف إن كانت البصمة نفسها لا تزال موجودة في القاعدة
- **الدليل:** حساب الحالة النهائية للصلاحيات أظهر بصمات بأعداد وسائط **مختلفة** عن التعريف الحالي، لا تزال مصرَّحًا بها لـ `authenticated`:
  ```
  🔴 calculate_salary_for_employee_month(uuid,text)          → authenticated
  🔴 calculate_salary(uuid,text,text,numeric,text)           → authenticated
  🔴 enforce_rate_limit(text,int,int)                        → authenticated
  🔴 dashboard_overview_rpc(text,integer,integer,date)       → authenticated
  🔴 dashboard_overview_rpc(text,text,date)                  → authenticated
  🔴 dashboard_overview_rpc(integer,integer,date)            → authenticated
  ```
  التعريف الحالي لدالة الرواتب يأخذ **٥** وسائط (`uuid,text,text,numeric,text`) والبصمة ثنائية الوسائط `(uuid,text)` بقيت من إصدار قديم. و`enforce_rate_limit(text,int,int)` بأسماء أنواع مختصرة قد تكون نفس البصمة أو غيرها.
- **الأثر إن كانت البصمات موجودة فعلًا:** أي مستخدم مصادَق يستطيع استدعاء نسخة قديمة من محرك الرواتب مباشرة عبر PostgREST، **متخطّيًا بوابة `admin|finance`** في `handlers.js:114` وحدّ المعدّل معه. وهذا ينقلب إلى **P0** إن ثبت.
  إن كانت البصمات محذوفة (`DROP FUNCTION`) فالصلاحية بلا موضوع والخطورة تسقط.
- **⚠️ هذا أهم بند في هذا التقرير يحتاج تحقّقًا يدويًا. استعلام واحد يحسمه:**
  ```sql
  SELECT n.nspname AS schema,
         p.proname AS function,
         pg_get_function_identity_arguments(p.oid) AS args,
         p.prosecdef AS is_security_definer,
         p.proconfig,
         array_agg(DISTINCT a.privilege_type || ':' || a.grantee) AS grants
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    LEFT JOIN information_schema.routine_privileges a
           ON a.specific_schema = n.nspname AND a.routine_name = p.proname
   WHERE n.nspname IN ('public','private')
     AND p.proname IN ('calculate_salary_for_employee_month','calculate_salary',
                       'calculate_salary_for_month','preview_salary_for_month',
                       'enforce_rate_limit','dashboard_overview_rpc')
   GROUP BY 1,2,3,4,5
   ORDER BY 1,2,3;
  ```
- **الإصلاح (وقائي، آمن في كل الأحوال):**
  ```sql
  -- حذف البصمات القديمة إن وُجدت، وسحب الصلاحية إن لم تُحذف
  DROP FUNCTION IF EXISTS public.calculate_salary_for_employee_month(uuid, text);
  DROP FUNCTION IF EXISTS public.calculate_salary(uuid, text, text, numeric, text);
  REVOKE ALL ON FUNCTION public.calculate_salary_for_employee_month(uuid, text, text, numeric, text)
    FROM PUBLIC, anon, authenticated;
  -- وكذلك لكل بصمة dashboard_overview_rpc غير مستخدمة
  ```
- **اختبار يمنع الرجوع:** فحص ساكن في CI يفشل إن وُجدت أي دالة تُطابق `%salary%` أو `%calculate%` مصرَّحًا بها لـ `anon` أو `authenticated`.

### ✅ الدوال المتاحة لـ `anon` — كلها ثوابت غير حساسة

١٤ دالة فقط تبقى متاحة لـ `anon`، وكلها من نمط `_const_*`:

```
_const_order_cancelled() · _const_installment_pending() · _const_installment_deferred()
_const_approval_approved() · _const_work_orders() · _const_work_shift() · _const_work_hybrid()
_const_days_per_month() · _const_employee_active() · _const_payment_cash() · _const_payment_bank()
_const_calc_calculated() · _const_tier_fixed() · _const_tier_incremental()
```

كلها تُرجع سلاسل/أرقامًا ثابتة (`'cancelled'`, `30`, `'orders'` …) ⇒ **لا انكشاف بيانات**. المنح لـ `anon` غير ضروري لكنه غير ضار. ✅

---

## ٥. جرد الطبقة ٤ — FastAPI

| # | Method · Path | authn | حدّ المعدّل | تحقّق المدخلات | حدّ الحجم |
|---|---|---|---|---|---|
| 1 | `GET /health` | ❌ مقصود | ❌ | — | — |
| 2 | `POST /predict-orders` | ⚠️ `X-Internal-Key` **إن ضُبط** | ✅ per-IP | ✅ Pydantic (`min_length=1, max_length=1000`) | ✅ 100KB + 50K محرف |
| 3 | `POST /best-driver` | ⚠️ نفسه | ✅ | ✅ Pydantic | ❌ لا فحص حجم |
| 4 | `POST /top-platform` | ⚠️ | ✅ | ✅ | ❌ |
| 5 | `POST /smart-alerts` | ⚠️ | ✅ | ✅ (`min_length=7`) | ❌ |
| 6 | `POST /analyze` | ⚠️ | ✅ | ✅ حدود رقمية | — |
| 7 | `POST /predict-salary` | ⚠️ | ✅ | ✅ | — |
| 8 | `POST /best-employee` | ⚠️ | ✅ | ✅ (`max_length=500`) | ❌ |
| 9 | `POST /detect-anomalies` | ⚠️ | ✅ | ✅ + `model_post_init` يتحقق min≤max | — |

التفصيل الكامل في `09_AI_BACKEND_AUDIT_AR.md`.

---

## ٦. مراجعة الجوانب المطلوبة — ملخّص

| الجانب | الحالة | ملاحظة |
|---|---|---|
| **request validation** | ✅ ممتاز | Zod `.strict()` على كل النقاط · Pydantic بحدود صريحة على FastAPI |
| **response validation** | ⚠️ جزئي | FastAPI فيه `response_model` ✅ · النقاط الخمس لا تتحقق من شكل الاستجابة |
| **schema validation** | ✅ | — |
| **status codes** | ✅ | تغطية واسعة ومتناسقة |
| **error consistency** | ✅ | `{ error: string }` في كل مكان · 500 مُخفى |
| **timeouts** | ⚠️ | FastAPI ✅ 30s · Groq ❌ (W-053) · Supabase: افتراضي المكتبة |
| **retries** | ❌ | لا إعادة محاولة على أي نداء خارجي |
| **circuit breakers** | ❌ | لا شيء (W-053) |
| **external API failures** | ✅ جزئيًا | Groq → 502 · FastAPI → 502/504 · رسائل عامة للعميل ✅ |
| **request body size** | ⚠️ | Express 256kb/2mb ✅ · Vercel افتراضي ❌ (W-037) · payload التحليلات محدود بـ 1MB في Zod ✅ |
| **pagination** | ⚠️ | غير منطبق على النقاط · **منطبق على PostgREST**: `useAuthedPagedQuery` موجود، لكن معظم الخدمات تجلب بلا حدّ (يُعالَج في `10`) |
| **N+1** | 🔴 | داخل قاعدة البيانات نفسها (W-049) — حتى ٩٣ استعلامًا لكل منصة مختلطة لكل موظف |
| **over-fetching** | ⚠️ | `dashboardService.ts` ٢٨ قراءة مباشرة · `_toolEmployeeStats` يجلب ٢٠٠٠ صفًا لعدّ حالات |
| **data leakage** | ✅ في الطبقة ١ | لا تُرجع النقاط بيانات أوسع من المطلوب · التسريب الحقيقي في RLS (`04`) |
| **unsafe logs** | ✅ | `sanitizeForLog` يحجب الأسرار · لا تسجيل لأجسام الطلبات |
| **correlation IDs** | ⚠️ | موجودة محليًا · لا تُمرَّر ولا تُعاد (W-054) |
| **idempotency keys** | ⚠️ | غائبة · لكن القيد الفريد يغطي الحالة المالية الحرجة |
| **request tracing** | ❌ | لا تتبّع موزّع |

---

## ٧. تقييم معماري: هل النقاط الخمس في المكان الصحيح؟

**نعم — والسبب مقنع.** النقاط الخمس هي بالضبط العمليات التي **لا يمكن** تنفيذها من المتصفح:

| النقطة | لماذا تحتاج خلفية |
|---|---|
| `salary-engine` | الـ RPCs مُصرَّح بها لـ `service_role` فقط ⇒ تحتاج المفتاح السري |
| `admin-update-user` | `auth.admin.*` يتطلب `service_role` |
| `groq-chat` · `ai-chat` | `GROQ_API_KEY` سرّ لا يجوز أن يصل المتصفح |
| `ai-analytics` | `AI_INTERNAL_KEY` + عنوان خلفية داخلي |

⇒ **لا نقطة زائدة، ولا عملية حساسة متروكة للعميل** — عدا الاستثناء الجوهري المسجَّل في `07` (W-043): **كتابة `net_salary` و`is_approved` تجري من المتصفح مباشرة إلى `salary_records`**، وهي عملية مالية كان يجب أن تكون النقطة السادسة.

### التوصية المعمارية الأولى من هذه المرحلة

> إضافة نقطة `POST /api/functions/salary-approve` تتولّى الاعتماد وحساب الصافي على الخادم، وسحب صلاحية `UPDATE` على أعمدة `net_salary` و`is_approved` و`approved_by` من العميل. هذا يحلّ W-043 و W-051 معًا ويجعل الطبقة ١ مكتملة منطقيًا.

---

## ٨. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-055** | بصمات دوال قديمة قد تكون مصرَّحًا بها لـ `authenticated` — منها محرك الرواتب | Low–Medium (**P0 إن ثبتت**) | P2 | **Requires Runtime Verification** |
| W-053 | لا مهلة ولا circuit breaker على نداء Groq · و`choices[0]` بلا حماية | Medium | P2 | Confirmed |
| W-054 | `requestId` لا يُمرَّر بين الطبقات ولا يُعاد للعميل | Low | P3 | Confirmed |
| W-052 | ترتيب حدّ المعدّل مقابل التحقق غير متسق | Low | P3 | Confirmed |
| W-056 | لا `response_model` ولا تحقق من شكل الاستجابة في النقاط الخمس | Low | P3 | Confirmed |
| W-057 | لا نقطة خلفية لاعتماد الراتب — العملية المالية تجري من المتصفح | High | P0 | Confirmed (مسجَّلة أساسًا كـ W-043) |
| — | **لا `/health` على Vercel** — لا فحص جاهزية في الإنتاج | Low | P3 | Confirmed |
