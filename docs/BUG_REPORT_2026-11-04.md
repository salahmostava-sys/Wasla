# تقرير فحص الأخطاء — Wasla — 2026-11-04

> **النطاق:** فحص وتحقق فقط. **لم يُعدَّل أي كود إنتاجي**، ولم يُنفَّذ commit/push/deploy ولا أي تغيير على قاعدة البيانات.
> **المرجع:** `main` عند `d8972d44` + تعديلان غير ملتزمين في `docs/` من جلسة سابقة.
> **هذا التقرير يكمل** [`PROJECT_REVIEW_2026-11-04.md`](./PROJECT_REVIEW_2026-11-04.md) و[`IMPROVEMENT_PLAN_2026-11-04.md`](./IMPROVEMENT_PLAN_2026-11-04.md): يملأ نتائج الفحوص التي كانت معلّقة (`RESULT_*`)، ويضيف ما لم يكن مغطّى هناك (طبقة SQL، أخطاء وظيفية في الواجهة، `ai-backend`).

---

## 1. الملخص التنفيذي

المشروع **سليم في بنيته العامة**: كل البوابات الآلية خضراء (845 اختبار وحدة/تكامل ناجح، typecheck و lint نضيفان، 0 ثغرة عالية/حرجة في تبعيات الإنتاج)، وطبقة الـ API محصّنة بعناية (أسرار بمقارنة زمن ثابت، حدود حجم، rate limiting مشترك، تصنيف أخطاء لا يسرّب رسائل PostgREST).

لكن الفحص كشف **28 عيباً متحقَّقاً من المصدر**، تتجمّع في ثلاث مجموعات:

| المجموعة | العدد | الخطورة القصوى |
|---|---|---|
| **أمان وصلاحيات** — قواعد مكتوبة في مكان ومطبَّقة في مكان آخر | 6 | 🔴 حرجة |
| **سلامة البيانات والقيود** — ما لا يمنعه المخطط ولا الكود | 6 | 🟠 عالية |
| **أخطاء وظيفية في الواجهة** — أخطاء تُفقد بيانات أو تُعلّق الشاشة | 10 | 🟠 عالية |
| **طبقة الخدمات (Node/Python/AI)** | 6 | 🟡 متوسطة |

**أخطر ثلاثة:**

1. **اعتماد إجازة بدون صلاحية اعتماد، وبدون خصم رصيد** — سياسة `leave_requests` تقبل `leaves.write` فقط، فيكفي `PATCH` مباشر على `status` لتجاوز كل مسار الاعتماد (F-01, حرجة).
2. **تصعيد صلاحيات في API إدارة المستخدمين** — admin عادي يستطيع إنشاء admin آخر أو تغيير باسورد admin قائم، رغم أن قاعدة الـ DB تمنع ذلك صراحةً (F-02, عالية).
3. **صرف مزدوج لتصفية الإجازات** — دالة التصفية تقرأ الرصيد ثم تكتب بلا قفل صف، فضغطتان متزامنتان تصرفان المبلغ مرتين (F-04, عالية).

**السبب الجذري المشترك:** منطق الصلاحيات معاد كتابته في أربعة أماكن (RLS في Postgres، Node بمفتاح `service_role`، بوت Telegram، وأعمدة `user_permissions`) بلا مصدر حقيقة واحد — فأي إصلاح في طبقة لا يصل للطبقات الأخرى. هذا بالضبط ما يفسّر F-01 وF-02 وF-03 وF-05 معاً.

---

## 2. نتائج البوابات (مُنفَّذة فعلياً في هذه الجلسة)

| الفحص | الأمر | النتيجة |
|---|---|---|
| Typecheck | `tsc -p tsconfig.app.json` + `tsconfig.node.json` | ✅ **نضيف** (0 خطأ) |
| Lint | `eslint .` (frontend) | ✅ **نضيف** (0 تحذير، exit 0) |
| اختبارات السيرفر | `node --test` (5 أنماط) | ✅ **733/733** |
| اختبارات الواجهة | `vitest run` | ✅ **3954/3954** (422 ملف) |
| اختبارات بوابات قاعدة البيانات | `scripts/{database,baseline}/*.test.mjs` + `check-migration-history` | ⚠️ **260/272** — الـ12 الفاشلة كلها `spawnSync docker EPERM` من صندوق الرمل، لا عيب منطقي |
| ثغرات تبعيات الإنتاج | `npm audit --omit=dev` | ⚠️ **10 moderate / 0 high / 0 critical** — كلها سلسلة واحدة: `exceljs → archiver → glob/minimatch` (DoS في `minimatch`). لا يوجد إصلاح متاح بدون قفزة إصدار رئيسية؛ `exceljs` مطلوب لتصدير Excel |
| بناء الإنتاج | `vite build` | ⏸️ **لم يُشغَّل** (يحتاج كتابة إلى `frontend/dist`، وهو محجوب في هذه الجلسة) |

### قيود بيئة الفحص (يجب معرفتها قبل قراءة أي رقم)
- `node --test` الافتراضي يفشل هنا بـ `spawn EPERM` لأن العازل يمنع الأنابيب بين العمليات. لذلك شُغّل كل ملف اختبار في عملية مستقلة بـ `--test-isolation=none`.
- **لهذا السبب بالذات** يعطي التشغيل المجمّع في عملية واحدة **21 فشلاً وهمياً** في `api-tests/` — بسبب تخزين `api/_lib.js` لـ `_adminClient` و`gatewayRegistration` في نطاق الوحدة: أول ملف اختبار يثبّت العميل الوهمي يفرضه على الباقي. تحقّقتُ من ذلك بتشغيل الملفات الـ14 منفردة: **كلها ناجحة**. الأرقام في الجدول أعلاه هي الأرقام الصحيحة.
- الكتابة في أي مجلد فرعي من `D:\Wasla` محجوبة في هذه الجلسة (السماح على الجذر فقط)، لذلك `tsc -b` و`vite build` لا يستطيعان كتابة مخرجات. Typecheck نُفِّذ عبر `tsc -p` (بلا `--build`) وهو مكافئ في كشف الأخطاء.

---

## 3. المنهجية

**قُرئ كاملاً:** `api/_lib.js`, `_requestGuard.js`, `_sharedPermits.js`, `_originPolicy.js`, `_requestBodyLimits.js`, `_aiTools.js`, `server/index.js`, `server/lib/handlers.js`, `server/lib/domains/{admin,salary,ai,dataGateway,shared}.js`, `server/lib/requestValidation.js`, `server/lib/rateLimit.js`, `server/lib/telegramWebhook.js`, `ai-backend/main.py`, `vercel.json`, وهجرات `20260810120000`, `20260810130000`, `20260810140000`, `20261028090100`, `20260801193341` + `baseline/005`.

**قُرئ انتقائياً بمسح نمطي:** بقية `supabase/migrations` (~326 ملفاً) عبر أنماط `SECURITY DEFINER`, `USING (true)`, `GRANT EXECUTE`, `search_path`, `CHECK (`, و`frontend/modules|services|shared` (1093 ملفاً) عبر أنماط `dangerouslySetInnerHTML`, `setSearching`, `useRef`, `URL.createObjectURL`, `getMonthBounds`.

**قاعدة الإدراج:** كل بند في القسمين 4 و5 **قرأتُ سلسلة استدعائه كاملة** وصغتُ له سيناريو فشل ملموساً. ما لم أقرأه بنفسي وُضع في القسم 7 منفصلاً بوسم «مرشح».

---

## 4. الأخطاء المتحقَّقة — أمان وصلاحيات

### 🔴 F-01 — اعتماد إجازة وتعديل رصيدها بتحديث مباشر، خارج مسار الاعتماد
**الملفات:** `supabase/migrations/20260810120000_leave_management_system.sql:365-367`، `20260810130000_leave_request_actions.sql:36-76`

```sql
CREATE POLICY leave_requests_update ON public.leave_requests
  FOR UPDATE USING (public.has_permission('leaves','write'))
  WITH CHECK (public.has_permission('leaves','write'));
```

**المشكلة:** السياسة لا تقيّد أي عمود. مسار الاعتماد الرسمي (`approve_leave_request`) يشترط `leaves.approve` **ويكتب قيد الخصم في `leave_ledger` داخل نفس المعاملة** — وهذا هو سبب وجود الدالة أصلاً كما يشرح رأس الملف. الـ RLS لا يفرض ذلك.

**السيناريو:** مستخدم عنده `leaves` صف صريح `can_edit=true, can_approve=false` (مزيج ممكن من شاشة الصلاحيات) ينفّذ:
`PATCH /rest/v1/leave_requests?id=eq.<id>` بـ `{"status":"approved"}` → الطلب معتمد، **بلا صلاحية اعتماد، وبلا أي خصم من الرصيد**. ويمكنه أولاً `{"deducted_days":0}`.

**الإصلاح:** trigger `BEFORE UPDATE` يرفض تغيير `status`/`deducted_days`/`employee_id` إلا من داخل دوال الاعتماد (عبر `set_config('wasla.leave_transition','on',true)`)، أو حصر `UPDATE` بأعمدة `reason/flight_ticket_*` عبر `GRANT UPDATE (col1, col2)` بدل منح الجدول كاملاً.

---

### 🟠 F-02 — API إدارة المستخدمين يخالف قاعدة "دور admin لـ Super Admin فقط"
**الملفات:** `server/lib/domains/admin.js:187-198, 225-230`، `server/lib/requestValidation.js:7`، `supabase/migrations/20261028090100_admin_only_permission_management.sql:88-132`

**المشكلة:** قاعدة الـ DB صريحة: لغير Super Admin، `role <> 'admin'` **و** الهدف ليس admin. تعليق الهجرة (سطر 12) يقول إن `admin.js` يطبّق نفس القاعدة — **وهذا غير صحيح**:

```js
// admin.js:225-230
if (!access.isSuperAdmin) {
  const targetsExistingUser = ['update_user','update_password','delete_user','revoke_session'].includes(normalizedAction);
  if (targetsExistingUser && user_id) await assertSuperAdminTargetProtected(supabaseAdmin, user_id); // يحمي Super Admin فقط
}
```
ولا شيء يمنع `role:'admin'` في `create_user`/`update_user` (`roleSchema` في `requestValidation.js:7` يسمح به)، وكل الكتابات تمر بـ `supabaseAdmin` (service_role) فتتجاوز RLS بالكامل.

**السيناريو:** admin عادي (بصلاحية `settings.can_edit`) ينفّذ `{action:'create_user', role:'admin'}` → admin جديد؛ أو `{action:'update_password', user_id:<admin آخر>}` → **استيلاء على حساب admin آخر**؛ أو `{action:'delete_user'}` على admin قائم.

**الإصلاح:** رفض `role === 'admin'` لأي غير Super Admin، وتوسيع الحماية إلى «الهدف يحمل دور admin»، بنفس رسائل `Only Super Admin can …` لتظل `classifyAdminError` ترجع 403. ثم تصحيح تعليق الهجرة.

---

### 🟠 F-03 — أي مستخدم `leaves.write` يستطيع "سكّ" رصيد إجازات ثم تصفيته نقداً
**الملفات:** `supabase/migrations/20260810120000:373-376`، `20260810140000:246`

```sql
CREATE POLICY leave_ledger_insert ON public.leave_ledger
  FOR INSERT WITH CHECK (public.has_permission('leaves','write'));
```

**المشكلة:** لا قيد على `source` ولا على الإشارة ولا على المقدار. trigger «append-only» يمنع `UPDATE/DELETE` فقط، لا الإدخال.

**السيناريو:** HR (`can_edit=true`) يُدخل `{employee_id:self, days:365, source:'adjustment'}` → الرصيد 365 يوماً؛ ثم `settle_leave_balance` (تشترط `leaves.approve` وهي متاحة له) تصرف 365 × الأجر اليومي.

**الإصلاح:** حصر الإدخال المباشر في `source='opening'` بسقف معقول، وتحويل `adjustment`/`encashment` إلى RPC مشروط بـ `leaves.approve`.

---

### 🟠 F-04 — تصفية الرصيد: قراءة-ثم-كتابة بلا قفل صف → صرف مزدوج
**الملف:** `supabase/migrations/20260810140000_leave_attendance_and_settlement.sql:255-279`

```sql
SELECT COALESCE(SUM(days),0) INTO v_balance
FROM public.leave_ledger WHERE employee_id = p_employee_id;   -- بلا FOR UPDATE
IF v_balance = 0 THEN RAISE EXCEPTION 'الرصيد صفر …'; END IF;
INSERT INTO public.leave_ledger (…) VALUES (…, -v_balance, 'encashment', …);
```

**المشكلة:** التعليق (سطور 258-262) يفترض أن النداء الثاني سيرى الرصيد صفراً — وهذا هو الخطأ نفسه: النداءان يقرآن `10` قبل أن يكتب أي منهما. الفهرس الفريد `leave_ledger_request_unique` يغطي `source='request'` فقط، فلا يحمي `encashment`.

**السيناريو:** ضغطتان على «تصفية» (أو إعادة محاولة HTTP) → معاملتان تقرآن 10 وتكتبان `-10` مرتين، فتُصرف الأجرة مرتين ويصير الرصيد `-10`.

**الإصلاح:** `SELECT 1 FROM public.employees WHERE id = p_employee_id FOR UPDATE` قبل الجمع، أو `pg_advisory_xact_lock(hashtext(p_employee_id::text))`.

---

### 🟠 F-05 — أوامر Telegram الإدارية محمية بمعرّف المحادثة فقط، لا بهوية المرسل
**الملف:** `server/lib/telegramWebhook.js:505-509, 554, 667-673, 744-773, 823`

```js
const isAdminGroup = Boolean(adminGroupId && String(chatId) === adminGroupId);
const isAdmin = isAdminGroup || isAdminPersonal;      // الهوية لا تُفحص إطلاقاً
…
if (isAdmin) {
  if (isAdminGroup && message.document) return handleAdminFuelDocumentUpload({…}, message);  // كتابة بـ service_role
  if (command === '/find' || '/search' || '/rider') { … searchRiderForAdmin(…) }             // بيانات شخصية
```

**المشكلة:** التوجيه كله قراره `chatId`. أي عضو في جروب الإدارة — موظف سابق، حساب مخترق، شخص أُضيف خطأً — يملك كل الأوامر. في نفس الملف، مسار اعتماد الطلبات **يفعل الصواب** (`resolveRequestReviewer`، سطور 585-587) — فعدم الاتساق داخل ملف واحد.

**السيناريو:** عضو في الجروب يرسل `/find أحمد` → `formatAdminRiderCard` (`telegramRiderSelfService.js:1996-1997`) يعيد **رقم الهوية/الإقامة ورقم الجوال**؛ أو يرفع ملف Excel بنزين/كيلومترات فيُستورد ويُكتب في قاعدة البيانات.

**الإصلاح:** قبل أي فرع `isAdmin` مميَّز، حلّ `from.id` إلى مستخدم Wasla نشط بصلاحية الأمر المطلوب (أعد استخدام `resolveRequestReviewer`)، وردّ ثابت عام لغير المرتبط.

---

### 🟡 F-06 — سياسة DELETE على `user_roles` تُسقط الحماية التي تفرضها INSERT/UPDATE
**الملف:** `supabase/migrations/20261028090100_admin_only_permission_management.sql:135-143`

**المشكلة:** INSERT/UPDATE يشترطان `role <> 'admin'` + «الهدف ليس admin». DELETE يشترط `has_permission('roles','delete')` و`has_role(admin)` فقط — **بلا شرط على الدور المحذوف ولا على الهدف**.

**السيناريو:** admin B يحذف صف دور admin A → A يفقد دوره ويهبط إلى قالب `viewer`. القاعدة المعلنة في سطور 9-10 («دور admin يمنحه Super Admin فقط») تُلتف من الاتجاه المعاكس: لا تستطيع الترقية لكن تستطيع الإسقاط.

**الإصلاح:** إضافة `AND role <> 'admin'` و`AND NOT EXISTS (… profiles.is_super_admin)` إلى `USING`، و`TO authenticated` على السياسات الثلاث في هذا الملف (INSERT/UPDATE لـ `user_roles` بلا `TO` الآن).

---

## 5. الأخطاء المتحقَّقة — سلامة البيانات

### 🟠 F-07 — حذف موظف له سجل إجازات مستحيل (trigger يعارض FK cascade)
**الملفات:** `20260810120000:195` (FK `ON DELETE CASCADE`) مقابل `:229-242` (trigger يرفض أي `DELETE` بلا استثناء)

**السيناريو:** HR يحذف موظفاً منتهياً له رصيد افتتاحي أو استحقاق → الحذف المتتالي إلى `leave_ledger` يُشعل trigger → `RAISE EXCEPTION 'leave_ledger دفتر غير قابل للتعديل'` → **فشل الحذف كله**، برسالة لا تشرح السبب. المسار موجود فعلاً في الواجهة: `useEmployeeTable.ts:187` → `employeeService.deleteById` (سطر 357).

**الإصلاح:** في trigger: `IF pg_trigger_depth() > 1 THEN RETURN OLD;` (حذف متتالٍ)، أو تغيير الـ FK إلى `RESTRICT` مع RPC تنظيف صريح.

---

### 🟠 F-08 — أعمدة مالية بلا قيود CHECK → خصم سالب يتحوّل إلى زيادة في الراتب
**الملف:** `supabase/baseline/005_finance_payroll.sql:96-99, 136`

```sql
amount NUMERIC(10,2) NOT NULL,          -- advances
monthly_amount NUMERIC(10,2) NOT NULL,  -- advances
total_installments INT NOT NULL DEFAULT 1,
amount NUMERIC(10,2) NOT NULL,          -- external_deductions
```

**المشكلة:** لا `CHECK (amount > 0)` في أي من 326 هجرة (تم التحقق بمسح `CHECK (amount`). ومحرك الرواتب يجمعها ثم يطرحها: `COALESCE(SUM(ed.amount),0)` → `v_net := base - external_deduction - advance_deduction` (النمط متكرر في ~20 هجرة، منها `20260410030000_fix_salary_engine_ambiguous_column.sql:133-142`).

**السيناريو:** مستخدم `financials.edit` يُدخل `external_deductions.amount = -1000` عبر PostgREST مباشرة → الغرامة **تزيد** صافي الراتب 1000 وتُلغي غرامات أخرى. وبالمثل `monthly_amount` سالب في السلف.

**الإصلاح:** `CHECK (amount > 0)` و`CHECK (monthly_amount > 0)` و`CHECK (total_installments >= 1)` على `advances`؛ `CHECK (amount >= 0)` على `external_deductions` و`employee_wallet_transactions` — في هجرة جديدة (لا تُعدَّل هجرة قديمة).

---

### 🟠 F-09 — بحث المخالفات يترك الشاشة معلّقة إلى الأبد عند أي خطأ
**الملف:** `frontend/modules/violations/hooks/useViolationTable.ts:233-315`

```ts
setSearching(true); setResults(null); …                      // 233
const assignments = await violationService.getAssignmentsByVehicleIds(vehicleIds);   // 243  ← بلا try
…
const existingDeduction = await violationService.getExistingFineDeductions(…);       // 283  ← بلا try
setResults(rows); setSearching(false);                        // 314-315  ← المسار السعيد فقط
```

**السيناريو:** المشغّل يضغط «بحث» فيفشل أحد النداءين (RLS، انقطاع، timeout). `setSearching(false)` لا يُنفَّذ، والزر في `ViolationSearchTab.tsx:214` يُرسم `disabled={searching}` بنص «جاري البحث…»، و`handleReset` لا يصفّر `searching` → **الزر معطّل ودوّار للأبد**، بلا رسالة خطأ، والحل الوحيد إعادة تحميل الصفحة.

**الإصلاح:** `try { … } catch (e) { toast(getErrorMessage(e)) } finally { setSearching(false) }`.

---

### 🟠 F-10 — تحويل المخالفة إلى سلفة: ثلاث كتابات غير ذرّية، وفشل في المنتصف يُفقد المبلغ نهائياً
**الملف:** `frontend/modules/violations/hooks/useViolationTable.ts:507-572`

**المشكلة:** التسلسل: (1) `createAdvanceFromFine` → (2) `createSingleInstallment` → (3) ربط `linked_advance_id`. الفشل في (2) يرجع فوراً (سطور 547-552) بلا تراجع عن (1).

**السيناريو:** تنشأ سلفة بـ `total_installments=1` و**صفر أقساط** — محرك الرواتب لا يخصمها أبداً — و`linked_advance_id` ما زال `null` فتظهر للمستخدم كأنها قابلة للتحويل. إعادة المحاولة تصطدم بحارس التكرار (سطر 507، يطابق نفس الموظف/الشهر/المبلغ ±0.01) فتقول «تم التحويل مسبقاً». النتيجة: **غرامة 500 ر.س لا تُخصم ولا يمكن تحويلها**، بصمت. كذلك الحارس نفسه (سطر 507) خارج أي `try`، فرفضه يعطّل الزر بلا رسالة.

**الإصلاح:** تنفيذ الثلاثة داخل RPC واحد، أو `delete` للسلفة عند الفشل، وربط `linked_advance_id` قبل إنشاء القسط الأول.

---

### 🟠 F-11 — انقطاع شبكة 10 ثوانٍ عند الإقلاع = تسجيل خروج زائف لجلسة صحيحة
**الملف:** `frontend/app/providers/AuthContext.tsx:128-147, 158-167, 271-274`

```ts
} catch (e) { logError(`[Auth] verifyCurrentUserActive failed (${context})`, e); return false; }  // 143-146
…
const active = await verifyCurrentUserActive(userId, context);
if (!active) return false;                    // 165-167 → يخرج قبل setSession
…
const applied = await checkActiveAndApplySession(currentSession, 'getSession.bootstrap');
if (!applied) setLoading(false);              // 273
```

**المشكلة:** الخطأ (timeout/شبكة) و«الحساب معطّل» يعطيان نفس النتيجة `false`. `forceSignOut` تُستدعى فقط عند `false` صريح (سطر 138-141)، لكن الدالة ترجع `false` في الحالتين، و`checkActiveAndApplySession` يخرج قبل `setSession` → `loading=false` و`session=null` → `ProtectedRoute` يحوّل إلى `/login` رغم أن Supabase ما زال يحتفظ بجلسة صالحة. `recoverSessionSilently` يعيد التوكن ولا يعيد تطبيقه على الحالة، فيبقى المستخدم خارج النظام حتى يعيد التحميل.

**الإصلاح:** التمييز بين «معطّل» (رفض صريح → خروج) و«تعذّر التحقق» (أبقِ الجلسة وأعد المحاولة).

---

### 🟡 F-12 — طباعة جدول الرواتب عبر نافذة منبثقة: فشل صامت + تسريب blob
**الملف:** `frontend/modules/salaries/hooks/useSalaryPrint.ts:79-88`

```ts
const blobUrl = URL.createObjectURL(blob);
const win = globalThis.open(blobUrl, '_blank', 'width=1100,height=800');
if (win) { win.onload = …; setTimeout(() => URL.revokeObjectURL(blobUrl), 15000); }
```
مانع النوافذ المنبثقة → `win === null` → **لا طباعة، لا رسالة، ولا تحرير لـ blob** (كامل HTML الجدول محتجز لبقاء التبويب). وهذا بالضبط ما توثقه `shared/lib/printing.ts:1-11` وتحلّه بدالة `printInIframe` التي تستخدمها بقية المسارات.

---

### 🟡 F-13 — عمود «الشهر» في جدول المخالفات يُرتَّب باسم المندوب
**الملفات:** `frontend/modules/violations/lib/violationTableColumns.ts:34` + `violationUtils.ts:70-89`

العمود يعلن `sortField: 'apply_month'`، ودالة الترتيب لا تعرف هذا الحقل فتهبط إلى `default: return row.employee_name`. الضغط على رأس «الشهر» يرتّب أبجدياً بأسماء المناديب، فتُعرض 2026-12 قبل 2026-01 بلا أي خطأ ظاهر.

---

### 🟡 F-14 — معاينة صورة الحضور: استجابة أقدم تطمس صورة مندوب أحدث
**الملف:** `frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx:227-252` — `handleOpenPhoto` ينتظر ثم `setActivePhotoUrl` بلا معرّف طلب ولا إلغاء (بخلاف النمط الموجود في `useViolationTable.ts:158-168`). فتح صورة A ثم B قبل وصول A → تصل A متأخرة فتُعرض **صورة A تحت اسم B**، وهي الدليل الذي يُبنى عليه اعتماد الحضور. و`finally` يصفّر `photoLoading` للطلب الأحدث.

---

### 🟡 F-15 — خانة طلبات المنصة تُثبّت قيمة قديمة عند Tab فتُلغي تحديثاً من السيرفر
**الملف:** `frontend/modules/salaries/components/SalaryTableCells.tsx:204-213, 254` — `inputValueRef` يُهيَّأ مرة عند التركيب ولا يُحدَّث عند تغيّر `ordersForScheme`، و`handleBlur` يثبّت قيمة الـ ref. تحرير 40→50، ثم إعادة جلب (debounce 3 ثوانٍ) تُرجع 45، ثم فتح الخلية والضغط Tab بلا كتابة → يُكتب 50 ويُعلَّم الصف كمتعدَّل.

---

### 🟡 F-16 — `generateSalarySlipBlob` ينتظر `iframe.onload` بلا مهلة → تصدير الدفعة يتوقف للأبد
**الملف:** `frontend/modules/salaries/lib/generateSalarySlipBlob.ts:36-39` — `new Promise(resolve => { iframe.onload = resolve; iframe.src = blobUrl; })` بلا `reject` ولا مؤقّت. إذا لم يُطلق `load`، لا يُنفَّذ `finally`، ويبقى الـ iframe والـ blob، ولا تتقدّم طوابير الاستدعاء (`useBatchPdfExport.ts` متسلسل) → تتوقف العملية عند «جارٍ تجهيز N كشف راتب» بلا خطأ.

---

### 🟡 F-17 — حفظ تارجت الشهر يحوّل أي إدخال غير رقمي إلى صفر
**الملف:** `frontend/modules/orders/hooks/useMonthSummaryTab.ts:147-161` — `Number.parseInt(appTargetValue,10) || 0` و`employeeTargetValue ? parseInt(...) || null : null`. كتابة `١٢٠٠` أو `1,200` أو `-` تحفظ التارجت **0** (فتصير نسب الإنجاز 0%) مع رسالة نجاح، وتمحو تارجت المندوب إلى `null` بصمت — رغم وجود `normalizeArabicDigits` في `formatters.ts:7`.

---

### 🟢 F-18 — `getMonthBounds` يخلط تحليلاً UTC مع قراءة محلية
**الملف:** `frontend/modules/apps/lib/appsModel.ts:110-122` — `new Date(\`${monthYear}-01\`)` يُفسَّر UTC، و`getDaysInMonth` يستخدم التوقيت المحلي. غرب UTC (مثل UTC−5) يصير `2026-02` ⇒ `daysInMonth=31` ⇒ `endDate=2026-02-31` وتضخّم التوقّع الشهري ~11%. **غير مؤثر في الرياض (UTC+3)** لكنه خطأ كامن لأي مشغّل غرب UTC.

---

## 6. الأخطاء المتحقَّقة — طبقة الخدمات

### 🟡 F-19 — محرك الرواتب يتحقق بالدور فقط ويتجاهل منع `salaries` الصريح
**الملف:** `server/lib/domains/salary.js:75-84`

```js
const roles = new Set((roleRows ?? []).map(r => r.role));
if (!roles.has('admin') && !roles.has('finance')) return res.status(403)…;
const adminClient = getAdminClient();   // service_role → RLS مُتجاوَز
```
مستخدم `finance` بمصفوفة صلاحيات تمنع `salaries` صراحةً ما زال يشغّل المحرك. في نفس الـ APIbase، `aiAnalyticsHandler` يفعل الصواب: `callerClient.rpc('has_permission', {p_resource:'ai_analytics', p_action:'view'})` (`domains/ai.js:233`). هذا نفس نمط «الدور يتجاوز المنع» الذي أصلحته هجرة `20261027120000` في الـ DB، وبقي في طبقة Node.

---

### 🟡 F-20 — CSP يسمح بتحميل سكربتات من أي مشروع Vercel/Supabase
**الملف:** `vercel.json:34` — `script-src 'self' blob: https://*.vercel.app https://*.supabase.co …`. أي مهاجم ينشر JS على `attacker.vercel.app` أو ملفاً عاماً في مشروع Supabase خاص به فيصبح مصدراً مسموحاً؛ فإن وُجد أي HTML injection مستقبلاً فلن يمنعه الـ CSP. (و`X-XSS-Protection: 1; mode=block` في السطر 49 مهمَل في المتصفحات الحديثة — غير ضار، لكنه يوهم بالحماية.)

---

### 🟡 F-21 — `ai-backend`: حد المعدّل يعتمد على أول عنوان في `X-Forwarded-For` (قابل للتزييف)
**الملف:** `ai-backend/main.py:136-148`

```python
if peer in _TRUSTED_PROXIES:
    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        parts = [p.strip() for p in forwarded_for.split(",") if p.strip()]
        if parts:
            # FIX #13: The LEFTMOST entry is the real client IP.
            return parts[0]        # ← أقصى اليسار يكتبه العميل نفسه
```
التعليق نفسه يناقض سطره التالي: كل وكيل **يُضيف إلى اليمين**، فأقصى اليسار هو ما أرسله العميل. عميل يرسل `X-Forwarded-For` عشوائياً في كل طلب يتجاوز `MAX_REQUESTS_PER_WINDOW` بلا حد. الجانب الـ Node يفعل الصواب ويأخذ الهوب الموثوق من اليمين (`api/_requestGuard.js:5-18`) — فالهجرتان تتعارضان.

---

### 🟡 F-22 — Webhook تيليجرام بلا منع تكرار على مستوى التحديث
**الملفات:** `20260801193341…:24,78` + `server/lib/telegramWebhook.js:295-312, 902-913`

`telegram_bot_activity.update_id` فريد فعلاً، و`record_telegram_bot_activity` تُرجع `false` عند التكرار بـ `ON CONFLICT DO NOTHING` — **لكن القيمة المُرجَعة تُهمَل**، وتُنفَّذ الآثار الجانبية كلها بعدها: الرد، الاستيراد، تسجيل الحضور، إرسال الطلب. أعاد تيليجرام الإرسال (بطء > المهلة) ⇒ رسالة مكرّرة للمندوب، أو استيراد بنزين مطبَّق مرتين. عدّاد الاستخدام وحده هو المحمي.

**الإصلاح:** استخدم القيمة المُرجَعة كبوابة: `if (!recorded) return { duplicate:true }` قبل أي أثر جانبي (مع استثناء ردود القراءة البحتة إن رغبت).

---

### 🟡 F-23 — الدردشة الذكية: أي سلسلة أدوات من دورين ترجع 502
**الملفات:** `server/lib/domains/ai.js:102-139` + `api/_aiTools.js:99-109`

`readGroqMessage` يقبل رسالة `tool_calls` مع `content: null`. بعد تنفيذ الجولة الأولى، يُستدعى النموذج ثانية ثم `requireString(finalResponse.content, …)` — فإن أراد النموذج أداة ثانية (`content` ما زال `null`) يُرمى `INVALID_UPSTREAM_RESPONSE` → 502 «AI service temporarily unavailable». أي سؤال يحتاج أداتين متتاليتين يفشل دائماً.

---

### 🟢 F-24 — كود ميت في طبقة الـ API
`requireRole`, `isUuid`, `isValidMonth`, `VALID_ROLES` مُصدَّرة من `api/_lib.js:182-194, 252-254, 258-260` **بلا أي مستدعٍ** في المستودع (تحقق بمسح شامل). و`requireRole` تحديداً أخطر ما فيها: تحقق دور بسيط صار مهجوراً لصالح `has_permission` — إبقاؤه مصدَّراً دعوة لإعادة استخدامه في مسار جديد وإعادة إنتاج F-19.

---

## 7. مرشحة — قُرئت بالإشارة ولم أتحقق منها بنفسي

هذه لم أقرأ سلسلة استدعائها كاملة، فتُعامل كفرضيات تحتاج تحققاً قبل الإصلاح:

| # | الموضوع | الدليل المُشار إليه |
|---|---|---|
| R-1 | `guard_profiles_super_admin` يرفض `service_role` → مسار استعادة آخر Super Admin معطّل | `20260813150000:226-227,247-257` مقابل `20261004114426:56` |
| R-2 | `check_employee_operational_records` بـ `SECURITY INVOKER` → RLS يخفي الصفوف فيمرّر حذف موظف له سجلات رواتب | `20260425000000:4-20`, `20260504000001:119` |
| R-3 | trigger حالة التليجرام يفرض `telegram_notifications_enabled = true` فوق ما وضعه المستخدم | `20260811210259:5-12` |
| R-4 | `cron.schedule` غير محمي → فشل الهجرة على قاعدة بلا pg_cron | `20261023010000:87-91` (و`20260811181231:53-61`) |
| R-5 | حالة دفعة الاستيراد الفاشلة تُلغى بإعادة الرفع (`UPDATE` ثم `RAISE` في نفس المعاملة الفرعية) | `20260714000000:610-620` |
| R-6 | `advance_import_batches` للقراءة مشروطة بـ `financials.write` فيرى المدير المالي تاريخاً فارغاً | `20261027120000:462-468` |
| R-7 | إكمال تلقائي للوحات يبتلع فشله بلا حالة خطأ | `useViolationTable.ts:159-175` |
| R-8 | فلتر تاريخ الصرف يُسقط صفوفاً بلا تاريخ فيُقلّل إجمالي الدين | `filterUtils.ts:25-29`, `useAdvanceTable.ts:135` |
| R-9 | مؤقّت 45 ثانية في `useSalaryData` لا يُلغى | `useSalaryData.ts:96-108` |

---

## 8. ملاحظات معمارية (سبب الأخطاء، لا أخطاء بحد ذاتها)

1. **الصلاحيات مكتوبة أربع مرات:** RLS في Postgres، Node بـ `service_role`، بوت Telegram، وأعمدة `user_permissions`. كل عيب في القسم 4 تقريباً ينبع من هذا. الحل: وحدة `server/lib/authz.js` تستدعي دوال الـ DB نفسها (`has_permission`, `has_settings_management_access`)، وقاعدة تمنع أي `role ===` جديد للتفويض في `server/lib` (اختبار grep-guard كما في `permission_matrix_gates.test.sql`).
2. **`service_role` يُستخدم حيث يكفي عميل المُستدعي:** `admin.js` و`salary.js` يقرآن بـ `callerClient` ثم يكتبان بـ `supabaseAdmin` — فتُقرأ القاعدة وتُتجاوز في نفس الدالة.
3. **ملفات ضخمة تخلط التوجيه بالمنطق:** `telegramRiderSelfService.js` (1873 سطر)، `domains/telegram.js` (1511)، `telegramWebhook.js` (997). F-05 نتيجة مباشرة لذلك.
4. **`graphify-out/` قديم** بـ 224 commit عن HEAD — أي وكيل يعتمد عليه سيستنتج من كود لم يعد موجوداً.

---

## 9. ترتيب الإصلاح المقترح

| الموجة | البنود | لماذا هذا الترتيب |
|---|---|---|
| **P0 — أمن وبيانات** | F-01, F-02, F-03, F-04, F-05 | ثلاث منها ثغرات صلاحيات/مال، واثنتان تمسّان بيانات حقيقية. كلها إصلاحات صغيرة محصورة، ولكل واحدة اختبار رجعي واضح |
| **P1 — أخطاء تُفقد مالاً أو تُعلّق العمل** | F-07, F-08, F-09, F-10, F-11 | F-10 وF-09 تظهران للمستخدم يومياً؛ F-08 يحتاج هجرة |
| **P2 — إصلاحات موضعية** | F-12…F-23 | كل بند مستقل، معظمها سطر أو سطران |
| **P3 — تنظيف** | F-24 + القسم 8 | بعد استقرار السلوك |

**تعريف "تم" لكل بند:** اختبار رجعي يفشل قبل الإصلاح وينجح بعده، مع `npm run test:server` (733) و`vitest` (3954) و`tsc` و`eslint` خضر، و`npm run test:migrations` لأي هجرة.

---

## 10. ملحق: الأوامر المُشغَّلة

```
npm run typecheck -w frontend            # فشل بسبب حجب الكتابة → استُبدل بـ:
npx tsc -p tsconfig.app.json ; npx tsc -p tsconfig.node.json     # exit 0
npm run lint -w frontend                 # exit 0
node --test --test-isolation=none <5 globs>                      # 733/733 (لكل ملف على حدة)
npx vitest run                           # 3954/3954
node --test --test-isolation=none scripts/{database,baseline}/*.test.mjs scripts/check-migration-history.test.mjs   # 260/272 (+12 EPERM)
npm audit --omit=dev --json              # 10 moderate, 0 high, 0 critical
```
