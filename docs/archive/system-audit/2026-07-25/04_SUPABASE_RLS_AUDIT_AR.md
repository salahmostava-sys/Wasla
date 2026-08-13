# ٠٤ — مراجعة Supabase و Row Level Security

> **المنهجية:** لم أثق بأي ملف migration منفرد. بنيت **الحالة النهائية الفعّالة** بإعادة تشغيل كل الـ ٢٤٠ migration بالترتيب الزمني عبر محلّل SQL كتبته لهذا الغرض، متتبعًا: `CREATE/DROP TABLE` · `ENABLE/DISABLE/FORCE ROW LEVEL SECURITY` · `CREATE/DROP POLICY` · `CREATE/DROP/ALTER FUNCTION` (بما فيها تغيير `SECURITY DEFINER↔INVOKER` و`SET SCHEMA`) · `CREATE/ALTER/DROP VIEW` · `GRANT/REVOKE`. آخر تعريف باقٍ لكل كائن هو الحقيقة.
>
> **الثقة:** تحليل ساكن على الـ migrations. **لم أتصل بقاعدة بيانات الإنتاج** ولم أشغّل أي استعلام عليها. لذا كل ما يلي يصف *ما يجب أن تكون عليه القاعدة إن طُبِّقت الـ migrations وحدها*. وجود `supabase/oneoff/` (١٠ ملفات تُطبَّق يدويًا — انظر W-009) يعني احتمال انحراف الإنتاج عن هذه الصورة. طرق التحقق اليدوي في §٩.

---

## ١. الحالة النهائية — الأرقام

| المقياس | القيمة |
|---|---|
| migrations أُعيد تشغيلها | 240 |
| جداول موجودة في الحالة النهائية | **60** |
| جداول مُفعَّل عليها RLS | **60 (100%)** ✅ |
| جداول مُعطَّل عليها RLS صريحًا | **0** ✅ |
| جداول بـ `FORCE ROW LEVEL SECURITY` | 0 |
| سياسات فعّالة (بعد كل الـ DROP/CREATE) | **241** (من أصل 970 عبارة `CREATE POLICY` مكتوبة) |
| دوال في الحالة النهائية | 91 |
| منها `SECURITY DEFINER` | **18** |
| `SECURITY DEFINER` بلا `SET search_path` | **0** ✅ |
| Views | 5 — **كلها `security_invoker = true`** ✅ |
| عبارات `GRANT`/`REVOKE` | 395 |
| سياسات `USING (true)` أو `WITH CHECK (true)` | **2** |
| سياسات تعتمد على `user_metadata` القابل للتعديل من العميل | **0** ✅ |
| سياسات كتابة (INSERT/UPDATE) بلا `WITH CHECK` | **0** ✅ |
| سياسات مُصرَّح بها لـ `anon` صريحًا | **0** ✅ |

### تصحيح لادعاء في `README.md`

`README.md:165` يقول «RLS مُفعّل على كل الجداول». **هذا الادعاء صحيح** — تحقّقت منه بإعادة تشغيل الـ migrations: الـ ٦٠ جدولًا كلها عليها `ENABLE ROW LEVEL SECURITY`، ولا يوجد `DISABLE` في أي مكان. لكن — وهذا جوهر هذا التقرير — **تفعيل RLS ليس دليلًا على صحة السياسات**، وهنا تكمن المشكلة.

---

## ٢. 🔴 النتيجة الرئيسية: ١٦ سياسة قراءة قيدها الأمني مُبطَل منطقيًا

### [W-014] فرع `OR` تكراري يُبطل فحص الدور في ١٦ سياسة `SELECT`

- **التصنيف:** Security / Database (Broken Access Control)
- **الخطورة:** **High**
- **الأولوية:** **P0**
- **الثقة:** Confirmed (تحليل منطقي للمُسندات + قراءة الملف مباشرة)
- **CWE:** CWE-732 (Incorrect Permission Assignment) · CWE-284 (Improper Access Control)
- **OWASP:** A01:2021 — Broken Access Control · API1:2023 — BOLA
- **المكان:** `supabase/migrations/20260628130500_fix_all_remaining_rls.sql` — ١٦ سياسة
- **المكون المتأثر:** ١٦ جدولًا، أخطرها `trade_registers` و`salary_schemes` و`pricing_rules`

#### الوصف

عملية «توحيد سياسات RLS» (بدأت في `20260606000007_unified_rls_policies.sql` واكتملت في `20260628130500`) دمجت — بشكل آلي على ما يبدو — كل سياسة «عرض» قديمة مع سياسة «إدارة» قديمة عبر `OR`. النتيجة مُسند بالشكل:

```
(A AND B) OR A
```

وهذا **مكافئ منطقيًا لـ `A` وحده**. الجزء `AND B` (فحص الدور) لا أثر له إطلاقًا. السياسة تُقرأ كأنها مقيّدة بدور، وهي في الحقيقة مفتوحة لكل مستخدم نشط.

#### الدليل من الكود

المثال الأخطر — `trade_registers` (`20260628130500_fix_all_remaining_rls.sql:109-111`):

```sql
DROP POLICY IF EXISTS "unified_select_policy" ON public."trade_registers";
CREATE POLICY "unified_select_policy" ON public."trade_registers" FOR SELECT
  USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR is_active_user(auth.uid())) );
--        └────────────── A AND B ──────────────────────────────┘    └──── A ─────┘
--        المُسند الفعلي = is_active_user(auth.uid())  ⇒ فحص الـ admin ميت
```

بينما سياسات الكتابة على نفس الجدول **سليمة** (`:102-103`, `:106-107`, `:114-115`) — كلها `is_active_user AND has_role('admin')` بلا فرع تكراري. أي أن الخلل في `SELECT` فقط.

**تاريخ تطوّر الخلل** (يوضّح أنه انحدار وليس تصميمًا):

| Migration | سياسة SELECT على `trade_registers` |
|---|---|
| `20260226083236:451` | `FOR SELECT TO authenticated USING (true)` — مفتوحة صريحًا |
| `20260309003853:208` | `USING (is_active_user(auth.uid()))` — تضييق جزئي |
| `20260320000002:741-743` | `USING (is_active_user(auth.uid()))` |
| `20260606000007:1165-1169` | `USING ((active AND admin) OR (active))` ← **هنا وُلد الخلل** |
| `20260628130500:110-111` | نفس الصيغة — نُقلت كما هي |

#### القائمة الكاملة للسياسات المتأثرة (١٦)

| الجدول | القيد المكتوب (الميت) | المُسند الفعلي | حساسية البيانات |
|---|---|---|---|
| **`trade_registers`** | `admin` | أي مستخدم نشط | 🔴 **IBAN صاحب العمل · رقم منشأة MOL · الرقم الضريبي · السجل التجاري** |
| **`salary_schemes`** | `admin` أو `finance` | أي مستخدم نشط | 🔴 قواعد حساب الرواتب |
| **`salary_scheme_tiers`** | `admin` أو `finance` | أي مستخدم نشط | 🔴 شرائح احتساب الرواتب |
| **`pricing_rules`** | `admin` أو `finance` | أي مستخدم نشط | 🔴 أسعار الطلبات (أساس الراتب) |
| **`scheme_month_snapshots`** | `admin` أو `finance` | أي مستخدم نشط | 🟠 لقطات قواعد الشهور السابقة |
| **`locked_months`** | `admin` | أي مستخدم نشط | 🟠 أي شهور مقفلة |
| **`employee_targets`** | `admin`/`operations`/`hr`/… | أي مستخدم نشط | 🟠 أهداف الموظفين |
| **`app_targets`** | `admin`/`operations`/`finance` | أي مستخدم نشط | 🟠 أهداف المنصات |
| **`maintenance_logs`** | `admin` أو `operations` | أي مستخدم نشط | 🟠 تكاليف الصيانة |
| **`maintenance_parts`** | `admin` أو `operations` | أي مستخدم نشط | 🟠 قطع الصيانة وتكاليفها |
| **`spare_parts`** | `admin` أو `operations` | أي مستخدم نشط | 🟠 مخزون وتكاليف |
| **`supervisor_employee_assignments`** | `admin` أو `operations` | أي مستخدم نشط | 🟡 هيكل الإشراف |
| **`alerts`** | `admin` أو `hr` | أي مستخدم نشط | 🟡 التنبيهات |
| **`departments`** | `admin` أو `hr` | أي مستخدم نشط | 🟡 الأقسام |
| **`positions`** | `admin` أو `hr` | أي مستخدم نشط | 🟡 المسمّيات الوظيفية |
| **`apps`** | `admin` | أي مستخدم نشط | 🟡 المنصات |

#### الأخطر: `trade_registers` صار يحمل بيانات بنكية قبل يومين من هذه المراجعة

في **2026-07-23** أُضيفت أعمدة بنكية وحكومية إلى هذا الجدول تحديدًا:

```sql
-- supabase/migrations/20260723010000_add_wps_establishment_fields.sql
ALTER TABLE public.trade_registers
  ADD COLUMN IF NOT EXISTS mol_establishment_number text,
  ADD COLUMN IF NOT EXISTS employer_iban text,
  ADD COLUMN IF NOT EXISTS employer_bank_code text,
  ADD COLUMN IF NOT EXISTS tax_number text;

COMMENT ON COLUMN public.trade_registers.employer_iban IS
  'Employer bank IBAN that salaries are disbursed from (WPS header).';
```

أي أن **رقم الحساب البنكي (IBAN) الذي تُصرف منه الرواتب** أصبح قابلًا للقراءة من أي مستخدم مصادَق نشط في النظام — بما في ذلك حساب بدور `viewer` مُنعت عنه كل الصلاحيات في مصفوفة الصلاحيات.

#### سيناريو الاستغلال (خطوة بخطوة)

1. المهاجم يملك — أو يستولي على — أي حساب نشط في النظام. أضعف حساب ممكن: دور `viewer` بكل `can_view = false`.
2. يسجّل الدخول عبر الواجهة الطبيعية. `PageGuard` يمنعه من كل الصفحات — الواجهة تبدو محكمة.
3. يفتح Developer Console في المتصفح ويستخرج `anon key` و`access_token` (كلاهما متاح للصفحة بحكم التصميم).
4. ينفّذ طلبًا مباشرًا لـ PostgREST — بلا مرور على أي كود من كود التطبيق:
   ```
   GET /rest/v1/trade_registers?select=*
   apikey: <anon key>
   Authorization: Bearer <access_token>
   ```
5. RLS تُقيّم `unified_select_policy`: `is_active_user(uid)` = **true** ⇒ يُرجع كل الصفوف.
6. يحصل على: `employer_iban` · `mol_establishment_number` · `tax_number` · `employer_bank_code` · بيانات السجل التجاري · عنوان الشركة.
7. يكرّر نفس الطلب على `salary_schemes` و`pricing_rules` فيحصل على كامل منطق تسعير الرواتب.

**لا يحتاج المهاجم أي أداة خاصة** — `curl` أو تبويب الشبكة في المتصفح يكفيان. و`PageGuard` لا يُشكّل عقبة لأنه كود يعمل في متصفح المهاجم نفسه.

#### الأثر المحتمل

- انكشاف بيانات بنكية وحكومية للمنشأة (IBAN صرف الرواتب، رقم المنشأة في وزارة العمل، الرقم الضريبي) — مادة جاهزة للاحتيال المالي والهندسة الاجتماعية.
- انكشاف كامل منطق تسعير الرواتب (`pricing_rules`, `salary_schemes`, `salary_scheme_tiers`) — يمكّن من التلاعب المطّلع أو المنافسة غير العادلة.
- خرق لمبدأ Least Privilege في ١٦ موضعًا، وتوقّع خاطئ لدى المسؤول بأن مصفوفة الصلاحيات نافذة.

#### طريقة إعادة الإنتاج (في بيئة اختبار فقط — لا على الإنتاج)

```sql
-- 1) على قاعدة اختبار محلية (npx supabase start && supabase db reset)
-- 2) أنشئ مستخدمًا بأدنى صلاحية:
INSERT INTO public.user_roles (user_id, role) VALUES ('<test-uuid>', 'viewer');
INSERT INTO public.profiles (id, is_active) VALUES ('<test-uuid>', true)
  ON CONFLICT (id) DO UPDATE SET is_active = true;

-- 3) انتحل هويته وتحقّق:
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"<test-uuid>","role":"authenticated"}';
SELECT count(*) FROM public.trade_registers;   -- متوقّع 0 · فعليًا > 0  ← الثغرة
SELECT count(*) FROM public.salary_schemes;    -- متوقّع 0 · فعليًا > 0
```

#### الإصلاح المقترح

حذف الفرع التكراري من الـ ١٦ سياسة. مثال `trade_registers`:

```sql
-- supabase/migrations/<جديد>_fix_tautological_select_policies.sql
BEGIN;

DROP POLICY IF EXISTS "unified_select_policy" ON public.trade_registers;
CREATE POLICY "unified_select_policy" ON public.trade_registers FOR SELECT
  USING ( is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role) );

DROP POLICY IF EXISTS "unified_select_policy" ON public.salary_schemes;
CREATE POLICY "unified_select_policy" ON public.salary_schemes FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND ( has_role(auth.uid(), 'admin'::app_role)
       OR has_role(auth.uid(), 'finance'::app_role) )
  );

-- … وبقية الـ 14 بنفس النمط

NOTIFY pgrst, 'reload schema';
COMMIT;
```

**تحذير تنفيذي مهم:** لا تُطبَّق الـ ١٦ دفعة واحدة. عدة جداول من القائمة تُقرأ اليوم من مسارات تعمل بأدوار أوسع مما تسمح به السياسة المُصحَّحة (مثال: `pricing_rules` و`salary_schemes` تُقرأان من `salaryDomain.fetchPricingRulesMap` — ودور `operations` يفتح صفحة الطلبات). التضييق المباشر **سيكسر وظائف عاملة**. الترتيب الآمن:

1. **أولًا وفورًا:** `trade_registers` وحده — لا يقرؤه إلا شاشة إعدادات المنشأة (admin) وتصدير WPS. أقل خطر كسر وأعلى أثر أمني.
2. ثم `salary_schemes` + `salary_scheme_tiers` + `pricing_rules` + `scheme_month_snapshots` — بعد جرد كل قارئ لها في الواجهة وتوسيع القائمة للأدوار التي تحتاجها فعلًا.
3. ثم البقية.

لكل مجموعة: migration مستقلة + اختبار RLS + إمكانية rollback بإعادة السياسة السابقة.

#### اختبار يمنع رجوع المشكلة

اختبارَان — أحدهما ساكن (يمنع النمط أصلًا) والآخر وظيفي:

```js
// scripts/database/no-tautological-policies.test.mjs  (ساكن — يُشغَّل في CI)
// يرفض أي سياسة يكون فيها فرع OR مجموعة شروطه مجموعة فرعية من فرع آخر،
// لأن ذلك يجعل الفرع الأوسع هو المُسند الفعلي ويُبطل القيد المكتوب.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFinalPolicyState, findDefeatedRestrictions } from './rls-state.mjs';

test('no RLS policy has a self-defeating OR branch', async () => {
  const state = await buildFinalPolicyState('supabase/migrations');
  const defeated = findDefeatedRestrictions(state.policies);
  assert.deepEqual(defeated, [],
    'Policies whose role restriction is defeated by a broader OR branch:\n' +
    defeated.map((d) => `  ${d.table}.${d.name} [${d.cmd}]`).join('\n'));
});
```

```sql
-- supabase/tests/rls_trade_registers.test.sql  (وظيفي — pgTAP أو سكربت)
SET LOCAL request.jwt.claims TO '{"sub":"<viewer-uuid>","role":"authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM public.trade_registers), 0,
  'viewer must not read trade_registers (employer IBAN / MOL number)'
);
```

#### هل الإصلاح قد يسبب Breaking Change؟

**نعم — وهذا أهم تحذير في هذا البند.** التضييق سيمنع قراءات تعمل اليوم. يجب قبل كل مجموعة:
1. جرد كل استدعاء `.from('<table>')` في `frontend/services/` و`modules/`.
2. تحديد الأدوار التي تفتح الشاشات التي تستدعيها.
3. توسيع قائمة الأدوار في السياسة لتغطيها — أو نقل القراءة إلى RPC `SECURITY DEFINER` تُطبّق تصفية أدق.

#### الملفات المرتبطة

`supabase/migrations/20260606000007_unified_rls_policies.sql` (منشأ الخلل) · `supabase/migrations/20260628130500_fix_all_remaining_rls.sql` (الحالة الحالية) · `supabase/migrations/20260723010000_add_wps_establishment_fields.sql` (ما زاد الخطورة) · `frontend/services/commercialRecordService.ts` · `frontend/services/salarySchemeService.ts` · `frontend/modules/salaries/components/WpsExportDialog.tsx`

---

## ٣. 🟠 `daily_shifts` — أي مستخدم نشط يكتب بيانات تُدخل في حساب الراتب

### [W-015] سياسات `daily_shifts` بلا أي فحص دور على الكتابة، والدوام يغذّي الرواتب

- **التصنيف:** Security / Business Logic (Data Integrity)
- **الخطورة:** **High**
- **الأولوية:** **P0**
- **الثقة:** Confirmed (الحالة النهائية من إعادة تشغيل الـ migrations)
- **CWE:** CWE-284 · CWE-639 (Authorization Bypass Through User-Controlled Key)
- **OWASP:** A01:2021 · API5:2023 — Broken Function Level Authorization
- **المكان:** الحالة النهائية لسياسات `public.daily_shifts`

#### الوصف

الأربع عمليات على `daily_shifts` مُسندها **`is_active_user(auth.uid())` وحده** — لا فحص دور، ولا `employee_in_my_company()`، ولا أي ربط بملكية الصف:

```
── daily_shifts
   [SELECT] is_active_user(auth.uid())
   [INSERT] is_active_user(auth.uid())
   [UPDATE] is_active_user(auth.uid())
   [DELETE] is_active_user(auth.uid())
```

قارِن بالجدول النظير `daily_orders` الذي **يفرض** الدور والانتماء:

```
── daily_orders
   [SELECT] ((is_active_user(auth.uid()) AND employee_in_my_company(employee_id)
             AND (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'hr') OR …
   [INSERT] (نفس القيد)
   [UPDATE] (نفس القيد)
   [DELETE] (نفس القيد)
```

هذا **عدم تناسق صريح بين جدولين متناظرين**: الطلبات محمية، والدوام مفتوح.

#### لماذا هذا خطير ماليًا

`daily_shifts` ليس جدولًا هامشيًا — أيام الدوام مُدخَل مباشر في محرك الرواتب. من الرسم في `01_ARCHITECTURE_REVIEW_AR.md` §٥ وقراءة `salaryDomain.ts:530`:

```ts
const workDays = Math.max(attendanceDays, preview.total_shift_days || 0);
```

وسلسلة migrations كاملة تربط الدوام بالراتب صريحًا: `20260106000000_update_salary_engine_for_shifts.sql` · `20260403000001_update_salary_engine_for_shifts.sql` · `20260406000000_fix_salary_preview_for_shifts.sql` · `20260415200000_debug_and_fix_shift_salary.sql` · `20260415220000_shift_salary_always_full_month.sql`.

⚠️ **يحتاج تأكيد بالقراءة:** لم أقرأ بعد جسم `calculate_employee_platform_pay` كاملًا للتأكد من الوزن الدقيق لأيام الدوام في المعادلة للمنصات من نوع `shift` و`hybrid`. سأحسم ذلك في `07_SALARY_ENGINE_AUDIT_AR.md`. لكن حتى بلا ذلك، كتابة غير مقيّدة على جدول تشغيلي يخصّ كل الموظفين مشكلة أمنية قائمة بذاتها.

#### سيناريو الاستغلال

1. مستخدم بدور `viewer` (أو `operations` — أي دور نشط) يسجّل الدخول.
2. يستدعي PostgREST مباشرة:
   ```
   POST /rest/v1/daily_shifts
   { "employee_id": "<أي موظف>", "shift_date": "2026-07-15", "hours": 12, … }
   ```
3. RLS: `is_active_user(uid)` = true ⇒ يُقبل الإدراج.
4. يستطيع كذلك `DELETE` سجلات دوام موظف آخر، أو `UPDATE` ساعاته.
5. عند حساب رواتب الشهر، تدخل السجلات الملفّقة في `total_shift_days`.

#### الأثر المحتمل

- **تلاعب مالي:** نفخ أيام دوام موظف (بما فيه المهاجم نفسه إن كان موظفًا) لرفع الراتب، أو حذف دوام موظف آخر لخفض راتبه.
- **فقدان بيانات:** `DELETE` غير مقيّد على سجلات تشغيلية.
- سجل التدقيق سيُسجّل العملية (trigger موجود ✅) لكن **بعد** وقوعها.

#### الإصلاح المقترح

مواءمة `daily_shifts` مع `daily_orders` تمامًا:

```sql
-- supabase/migrations/<جديد>_harden_daily_shifts_rls.sql
BEGIN;

DROP POLICY IF EXISTS "unified_select_policy" ON public.daily_shifts;
CREATE POLICY "unified_select_policy" ON public.daily_shifts FOR SELECT
  USING (
    is_active_user(auth.uid())
    AND employee_in_my_company(employee_id)
    AND ( has_role(auth.uid(), 'admin'::app_role)
       OR has_role(auth.uid(), 'hr'::app_role)
       OR has_role(auth.uid(), 'operations'::app_role)
       OR has_permission('orders', 'view') )
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.daily_shifts;
CREATE POLICY "unified_insert_policy" ON public.daily_shifts FOR INSERT
  WITH CHECK (
    is_active_user(auth.uid())
    AND employee_in_my_company(employee_id)
    AND ( has_role(auth.uid(), 'admin'::app_role)
       OR has_role(auth.uid(), 'operations'::app_role)
       OR has_permission('orders', 'write') )
  );

-- UPDATE: نفس الشرط في USING و WITH CHECK معًا (يمنع تحويل الصف لموظف آخر)
DROP POLICY IF EXISTS "unified_update_policy" ON public.daily_shifts;
CREATE POLICY "unified_update_policy" ON public.daily_shifts FOR UPDATE
  USING      ( is_active_user(auth.uid()) AND employee_in_my_company(employee_id)
               AND ( has_role(auth.uid(),'admin'::app_role)
                  OR has_role(auth.uid(),'operations'::app_role)
                  OR has_permission('orders','write') ) )
  WITH CHECK ( is_active_user(auth.uid()) AND employee_in_my_company(employee_id)
               AND ( has_role(auth.uid(),'admin'::app_role)
                  OR has_role(auth.uid(),'operations'::app_role)
                  OR has_permission('orders','write') ) );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.daily_shifts;
CREATE POLICY "unified_delete_policy" ON public.daily_shifts FOR DELETE
  USING ( is_active_user(auth.uid())
          AND employee_in_my_company(employee_id)
          AND ( has_role(auth.uid(),'admin'::app_role)
             OR has_permission('orders','delete') ) );

NOTIFY pgrst, 'reload schema';
COMMIT;
```

#### اختبار يمنع الرجوع

```sql
-- viewer لا يقرأ ولا يكتب
SET LOCAL request.jwt.claims TO '{"sub":"<viewer>","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.daily_shifts), 0, 'viewer cannot read shifts');
SELECT throws_ok(
  $$ INSERT INTO public.daily_shifts (employee_id, shift_date, hours)
     VALUES ('<other-employee>', '2026-07-15', 12) $$,
  '42501', NULL, 'viewer cannot insert shifts for another employee');
```

بالإضافة إلى اختبار ساكن يقارن سياسات `daily_shifts` و`daily_orders` ويفشل إن اختلف مستوى التقييد بينهما — فالجدولان يجب أن يظلّا متناظرين.

#### هل الإصلاح قد يسبب Breaking Change؟

نعم. `frontend/modules/orders/components/ShiftsTab.tsx` (٦٩٨ سطرًا) و`frontend/services/shiftService.ts` يكتبان في هذا الجدول. يجب تأكيد أن الأدوار التي تفتح تبويب «الدوام» مشمولة في السياسة الجديدة قبل النشر، وإلا سيتوقف إدخال الدوام.

#### ملفات مرتبطة

`frontend/services/shiftService.ts` · `frontend/modules/orders/components/ShiftsTab.tsx` · `supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql` (محرك الرواتب) · `frontend/modules/salaries/lib/salaryDomain.ts:530`

---

## ٤. 🟠 `app_hybrid_rules` — قواعد حساب مختلطة قابلة للتعديل من أي مستخدم نشط

### [W-016] `app_hybrid_rules` بأربع سياسات بلا فحص دور

- **التصنيف:** Security / Business Logic
- **الخطورة:** Medium–High (تعتمد على وزن القواعد في المعادلة — يُحسم في المرحلة ٧)
- **الأولوية:** P1
- **الثقة:** Confirmed
- **الوصف:** نفس نمط `daily_shifts` بالضبط:
  ```
  ── app_hybrid_rules
     [SELECT] is_active_user(auth.uid())
     [INSERT] is_active_user(auth.uid())
     [UPDATE] is_active_user(auth.uid())
     [DELETE] is_active_user(auth.uid())
  ```
  الجدول يحدّد كيف تُحسب المنصات «المختلطة» (طلبات + دوام) — أي أنه **إعداد يؤثر مباشرة على مبلغ الراتب**، ومع ذلك يستطيع أي مستخدم نشط تعديله أو حذفه.
- **الأثر المحتمل:** تغيير قواعد الاحتساب لمنصة يغيّر رواتب كل الموظفين المرتبطين بها. وبخلاف `daily_shifts` (بيانات) هذا **إعداد** — فأثر التعديل الواحد أوسع.
- **الإصلاح المقترح:** قصر SELECT على الأدوار التي تحتاج القراءة (`admin`, `finance`, `operations`)، وقصر INSERT/UPDATE/DELETE على `admin` أو `finance` — وهو نفس مستوى `salary_schemes` بعد إصلاح W-014.
- **اختبار يمنع الرجوع:** اختبار RLS يؤكد أن `operations` لا يستطيع `UPDATE` على `app_hybrid_rules`، وأن `viewer` لا يقرؤه.
- **ملفات مرتبطة:** `frontend/services/hybridRuleService.ts` · `frontend/shared/lib/workType.ts`

---

## ٥. 🟡 نتائج متوسطة ومنخفضة

### [W-017] `profiles` — أي مستخدم نشط يقرأ بيانات كل المستخدمين

- **التصنيف:** Security / Privacy (PII Exposure)
- **الخطورة:** Medium
- **الأولوية:** P2
- **الثقة:** Confirmed
- **المكان:** الحالة النهائية `<- 20260628130500_fix_all_remaining_rls.sql`
- **الدليل:**
  ```
  [SELECT] USING: (is_active_user(auth.uid()) OR (auth.uid() = id))
  ```
  الفرع `OR (auth.uid() = id)` **زائد تمامًا** — من يجتاز `is_active_user` أصلًا لا يحتاجه، ومن لا يجتازه لا يستفيد منه (المستخدم غير النشط لن يجتاز `is_active_user` لكنه سيجتاز `auth.uid() = id` لصفّه ⇒ الفرع يخدم فقط حالة «مستخدم معطّل يقرأ صفّه»). النتيجة العملية: **كل مستخدم نشط يقرأ كل صفوف `profiles`** (الاسم، البريد الإلكتروني، `avatar_url`، `is_active`).
- **الأثر المحتمل:** تعداد كامل لمستخدمي النظام وبُرُدهم الإلكترونية من أي حساب — مادة أساسية لهجمات التصيّد الموجّه (spear-phishing) وحشو بيانات الاعتماد. وهو ما يُصنَّف OWASP A01 + انكشاف PII.
- **ملاحظة تخفيف:** بقية سياسات `profiles` سليمة — `INSERT` و`DELETE` للـ admin فقط، و`UPDATE` للـ admin أو المالك.
- **الإصلاح المقترح:**
  ```sql
  DROP POLICY IF EXISTS "unified_select_policy" ON public.profiles;
  CREATE POLICY "unified_select_policy" ON public.profiles FOR SELECT
    USING (
      auth.uid() = id                                        -- صفّي دائمًا
      OR (is_active_user(auth.uid())
          AND ( has_role(auth.uid(), 'admin'::app_role)
             OR public.has_settings_management_access() ))    -- من يدير المستخدمين
    );
  ```
- **Breaking change؟** نعم محتمل — أي شاشة تعرض «أنشأه/عدّله فلان» عبر join على `profiles` ستفقد الاسم. الحل: view مقيّد يكشف `id, name` فقط (بلا بريد) للمستخدمين النشطين، مع `security_invoker = true`.

### [W-018] `app_monthly_activations` — سياسة `USING (true) WITH CHECK (true)` لكل العمليات

- **التصنيف:** Security / Database
- **الخطورة:** Low (الأثر الحالي ≈ صفر — انظر أدناه)
- **الأولوية:** P2
- **الثقة:** Confirmed
- **المكان:** `supabase/migrations/20260330000000_monthly_app_archives.sql:20-26`
- **الدليل:**
  ```sql
  CREATE POLICY "Authenticated users can manage app activations"
  ON public.app_monthly_activations
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);
  ```
  والتعليق في الملف نفسه يكشف أنها كُتبت بالتخمين:
  > `-- Assuming there is a standard policy for apps, we replicate it here.`
  > `-- Based on previous context, we use a simple "Authenticated users can read" or similar.`
- **لماذا الخطورة منخفضة (بعد التحقق):**
  1. محتوى الجدول منخفض الحساسية: `app_id` · `month_year` · `created_at` فقط.
  2. **لا يُستخدم في أي منطق**: بحثت في كل الـ migrations فلم أجد له ذكرًا إلا في قوائم تسجيل الـ audit triggers. ولا يُستعلم من الواجهة إطلاقًا (الذكر الوحيد هو تسمية عربية في `ActivityLogContent.tsx:82`).
  3. غائب عن `frontend/services/supabase/types.ts` المولّد.
- **الأثر المحتمل:** لا أثر عملي اليوم. الخطر مستقبلي: إن بُنيت ميزة أرشفة شهرية عليه، تصبح السياسة المفتوحة ثغرة كتابة/حذف كاملة.
- **الإصلاح المقترح:** إمّا `DROP TABLE` (إن كانت الميزة مُلغاة) أو تضييق السياسة إلى `admin` للكتابة و`is_active_user` للقراءة.

### [W-019] الأنواع المولّدة (`types.ts`) منحرفة عن السكيما الفعلية

- **التصنيف:** Code Quality / Database
- **الخطورة:** Medium
- **الأولوية:** P2
- **الثقة:** Confirmed (دليلان مستقلان)
- **الدليل ١** — جدول موجود في الـ migrations وغائب عن الأنواع:
  ```
  tables from migration replay : 60
  tables in generated types.ts : 59
  in replay but NOT in types.ts (1):  app_monthly_activations
  ```
- **الدليل ٢** — أعمدة أُضيفت ولم تنعكس، فظهرت كأخطاء أنواع حقيقية:
  ```
  services/vehicleReportService.ts(215,28): error TS2339:
    Property 'rental_start_date' does not exist on type '{…}'
  services/vehicleReportService.ts(216,32): error TS2339:
    Property 'rental_monthly_amount' does not exist on type '{…}'
  ```
  العمودان أُضيفا فعلًا في `supabase/migrations/20260714030000_add_rental_fields_to_vehicles.sql`.
- **الأثر:** الكود يعمل وقت التشغيل والأنواع تكذب. وبما أن `npm run typecheck` معطّل (انظر `16_COMMANDS_AND_RESULTS.md` §١) فلا شيء ينبّه للانحراف. أي أن أمان الأنواع على طبقة قاعدة البيانات — أهم ما يحمي من أخطاء أعمدة الأموال — غائب فعليًا.
- **الإصلاح المقترح:** تشغيل `npm run gen:types` وإضافة خطوة CI تفشل إن أنتج الأمر فرقًا (`git diff --exit-code`)، بعد إصلاح بوابة typecheck.

---

## ٦. ✅ ما وجدته محكمًا فعلًا (تحقّقت منه ولا يجب المساس به)

مراجعة نزيهة يجب أن تسجّل هذا. النظام يحتوي عملًا أمنيًا جيدًا حقًا:

### ٦.١ عزل دوال RLS في schema غير مكشوف — تصميم متقدم

`supabase/migrations/20260718000000_harden_exposed_security_definer_rpcs.sql` نقل كل دوال المساعدة الحساسة إلى schema `private` غير معروض عبر Data API، وأبقى في `public` غلافات رقيقة:

```sql
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- نقل مع الحفاظ على هوية الكائن حتى تنتقل تبعيات السياسات معه:
ALTER FUNCTION public.is_active_user(uuid) SET SCHEMA private;
ALTER FUNCTION public.has_role(uuid, public.app_role) SET SCHEMA private;
ALTER FUNCTION public.has_permission(text, text) SET SCHEMA private;
-- …
```

والغلاف العام يضيف **حاجزًا ضد التعداد** — لا يمكنك السؤال إلا عن نفسك:

```sql
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT CASE
    WHEN auth.role() = 'service_role' OR _user_id = auth.uid()
      THEN private.has_role(_user_id, _role)
    ELSE false
  END;
$$;
```

ثلاث نقاط قوة في هذه القطعة:
- استخدام `ALTER FUNCTION … SET SCHEMA` بدل حذف/إنشاء **يحافظ على هوية الكائن**، فتنتقل كل تبعيات السياسات تلقائيًا بلا كسر. تقنية migration دقيقة.
- `SET search_path = pg_catalog, public, private` — `pg_catalog` أولًا يمنع اختطاف الدوال المدمجة.
- لمستخدم `anon` تكون `auth.uid()` هي `NULL` فيصبح `_user_id = auth.uid()` قيمته `NULL` ⇒ الفرع `ELSE false` ⇒ **`private.has_role` لا تُستدعى أبدًا** فلا يظهر خطأ صلاحية على schema `private`. سلوك صحيح ومقصود.

### ٦.٢ إقفال ميزات مُلغاة بدل تركها مكشوفة

`supabase/migrations/20260705120000_lockdown_deprecated_hr_tables.sql` — جدولا `hr_performance_reviews` و`leave_requests` بلا أي سياسة في الحالة النهائية ⇒ **RLS يرفض كل شيء** (fail-closed). وهذا **مقصود وموثَّق**، والتعليق في الملف يذكر أن الحالة السابقة كانت سياسة بشرط `true` على دور `public` — أي أن **أي شخص بلا تسجيل دخول كان يقرأ كل البيانات فيهما**، وقد أُصلح ذلك.

هذا نمط صحيح: قفل الميزة الملغاة مع الاحتفاظ بالبيانات، بدل `DROP TABLE` المتعجّل.

### ٦.٣ إصلاح موثَّق لثغرة مالية سابقة

`supabase/migrations/20260705000000_fix_critical_financial_rls_vulnerability.sql` — قصر `finance_transactions` و`treasury_accounts` و`treasury_transactions` على `admin` أو `finance`. تحقّقت من نص السياسات مباشرة:

```sql
CREATE POLICY "treasury_transactions_select" ON public.treasury_transactions FOR SELECT
  USING (is_active_user(auth.uid()) AND
         (has_role(auth.uid(), 'admin'::public.app_role) OR
          has_role(auth.uid(), 'finance'::public.app_role)));
```

وكذلك `20260703000002_fix_wallet_rls.sql` لـ `employee_wallet_transactions`. **هذه الجداول محمية فعلًا** — وقد كانت فرضية أولية عندي أنها مكشوفة، وأثبت التحقق العكس.

### ٦.٤ نقاط قوة أخرى مُتحقَّقة

| # | النقطة | الدليل |
|---|---|---|
| 1 | RLS مُفعَّل على **كل** الجداول الـ ٦٠، ولا `DISABLE` في أي migration | إعادة تشغيل كامل |
| 2 | **صفر** دالة `SECURITY DEFINER` بلا `SET search_path` (١٨ دالة، كلها مضبوطة) | إعادة تشغيل كامل |
| 3 | كل الـ Views الخمسة `security_invoker = true` — بما فيها اثنان أُصلحا لاحقًا بـ `ALTER VIEW … SET (security_invoker = true)` في `20260722143039` | إعادة تشغيل + قراءة الملف |
| 4 | **صفر** سياسة تعتمد على `user_metadata` / `raw_user_meta_data` القابل للتعديل من العميل — وهي أشهر ثغرة RLS في Supabase | إعادة تشغيل كامل |
| 5 | **صفر** سياسة `INSERT`/`UPDATE` بلا `WITH CHECK` ⇒ لا يمكن تحويل ملكية صف | إعادة تشغيل كامل |
| 6 | **صفر** سياسة مُصرَّح بها لـ `anon` صريحًا | إعادة تشغيل كامل |
| 7 | `REVOKE EXECUTE … FROM anon` على كل دوال الرواتب ولوحة التحكم والصلاحيات (عشرات العبارات) | جرد الـ GRANT/REVOKE |
| 8 | `REVOKE ALL ON TABLE public.edge_rate_limits FROM anon, authenticated` — جدول حدود المعدّل محجوب على مستوى الصلاحيات لا RLS فقط (والصلاحيات تُفحص **قبل** RLS) | `20260325211000` |
| 9 | `audit_log`: قراءة للـ admin فقط · إدراج مقيّد بـ `auth.uid() = user_id` · **لا سياسة UPDATE ولا DELETE** ⇒ سجل غير قابل للتعديل أو الحذف من العميل | `20260628130500:106-113` |
| 10 | `user_roles` و`user_permissions`: القراءة لصفّ المستخدم فقط أو لمن يملك `has_settings_management_access()`، والكتابة لهم فقط ⇒ **لا ترقية صلاحيات ذاتية** | `20260710010000` |
| 11 | `pl_records` و`commercial_records` و`vehicle_documents` و`employees` مقيّدة بـ `has_permission()` ⇒ مصفوفة الصلاحيات مفروضة على مستوى قاعدة البيانات، لا الواجهة فقط | إعادة تشغيل كامل |

### تصحيح لفرضية كانت في خطة المراجعة

خطة المراجعة (`AUDIT_PLAN_AR.md` بند 5.4.هـ/و) افترضت احتمال **ترقية صلاحيات** عبر `requireRole` في `api/_lib.js:89` الذي يقرأ `user_roles` بمفتاح anon وJWT المستخدم. **الفرضية مدفوعة الآن:** سياسة `user_roles` تسمح بقراءة صف المستخدم نفسه فقط، والكتابة تتطلب `has_settings_management_access()`. فالمستخدم **لا يستطيع تعديل دوره**، والقراءة تُرجع دوره الحقيقي. لا ثغرة هنا.

---

## ٧. مصفوفة السياسات — تغطية العمليات لكل جدول

`S`=SELECT · `I`=INSERT · `U`=UPDATE · `D`=DELETE · `-` = لا سياسة (مرفوض افتراضيًا)

| الجدول | SIUD | عدد السياسات | ملاحظة |
|---|---|---|---|
| `account_assignments` | `SIU-` | 3 | لا DELETE — مرفوض |
| `admin_action_log` | `SI--` | 2 | append-only ✅ |
| `advance_installments` | `SIUD` | 4 | admin/finance + `advance_in_my_company` ✅ |
| `advances` | `SIUD` | 4 | admin/finance + `employee_in_my_company` ✅ |
| `alerts` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `app_hybrid_rules` | `SIUD` | 4 | 🔴 بلا فحص دور (W-016) |
| `app_monthly_activations` | `SIUD` | 1 | 🟠 `USING(true)` (W-018) |
| `app_targets` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `apps` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `attendance` | `SIUD` | 4 | admin/hr + `employee_in_my_company` ✅ |
| `attendance_status_configs` | `SIUD` | 4 | إعدادات — `is_active_user` |
| `audit_log` | `SI--` | 2 | ✅ admin يقرأ · غير قابل للتعديل/الحذف |
| `commercial_records` | `SIUD` | 4 | `has_permission('employees',…)` ✅ |
| `daily_orders` | `SIUD` | 4 | ✅ الأقوى: دور + انتماء |
| `daily_shifts` | `SIUD` | 4 | 🔴 بلا فحص دور (W-015) |
| `departments` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `edge_rate_limits` | `SIUD` | 4 | ✅ محجوب بـ `REVOKE ALL` على مستوى الصلاحيات |
| `employee_apps` | `SIUD` | 4 | `is_active_user` |
| `employee_roles` | `SIUD` | 4 | `is_active_user` |
| `employee_scheme` | `SIUD` | 4 | `is_active_user` |
| `employee_targets` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `employee_tiers` | `SIUD` | 4 | `is_active_user` |
| `employee_wallet_transactions` | `SIUD` | 4 | ✅ admin/finance |
| `employees` | `SIUD` | 4 | ✅ `has_permission` للقراءة · admin/hr/operations للكتابة |
| `external_deductions` | `SIUD` | 4 | ✅ admin/finance + انتماء |
| `finance_transactions` | `SIUD` | 4 | ✅ admin/finance |
| `hr_performance_reviews` | `----` | **0** | ✅ مقفل بالكامل (مقصود) |
| `leave_requests` | `----` | **0** | ✅ مقفل بالكامل (مقصود) |
| `locked_months` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `maintenance_logs` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `maintenance_parts` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `order_import_batches` | `SIUD` | 4 | `is_active_user` |
| `pl_records` | `SIUD` | 4 | ✅ `has_permission('financials',…)` |
| `platform_accounts` | `SIUD` | 4 | ✅ admin/hr |
| `positions` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `pricing_rules` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `profiles` | `SIUD` | 4 | 🟠 SELECT لكل مستخدم نشط (W-017) |
| `roles` | `SIUD` | 4 | `is_active_user` |
| `salary_drafts` | `SIUD` | 4 | ✅ `auth.uid() = user_id` |
| `salary_month_snapshots` | `SIUD` | 4 | `is_active_user` |
| `salary_records` | `SIUD` | 4 | ✅ admin/finance + انتماء + `has_permission` |
| `salary_scheme_tiers` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `salary_schemes` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `salary_slip_templates` | `SIUD` | 4 | `is_active_user` |
| `salary_tiers` | `SIUD` | 4 | `is_active_user` |
| `scheme_month_snapshots` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `spare_parts` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `supervisor_employee_assignments` | `SIUD` | 4 | 🔴 SELECT مُبطَل (W-014) |
| `system_settings` | `SIU-` | 3 | ℹ️ `SELECT USING (true)` — **مقصود** (§٨) |
| `trade_registers` | `SIUD` | 4 | 🔴🔴 **SELECT مُبطَل + بيانات بنكية** (W-014) |
| `treasury_accounts` | `SIUD` | 4 | ✅ admin/finance |
| `treasury_categories` | `SIUD` | 4 | `is_active_user` |
| `treasury_transactions` | `SIUD` | 4 | ✅ admin/finance |
| `user_permissions` | `SIUD` | 4 | ✅ صفّي أو مدير الإعدادات |
| `user_roles` | `SIUD` | 4 | ✅ صفّي أو مدير الإعدادات |
| `vehicle_assignments` | `SIUD` | 4 | `is_active_user` |
| `vehicle_documents` | `SIUD` | 4 | ✅ `has_permission('vehicles',…)` |
| `vehicle_mileage` | `SIUD` | **6** | ⚠️ سياسات متراكبة (§٨) |
| `vehicle_mileage_daily` | `SIUD` | 4 | `is_active_user` |
| `vehicles` | `SIUD` | 4 | `is_active_user` |

---

## ٨. ملاحظتان تحتاجان قرارًا من المالك (لا أصنّفهما نتائج)

### ٨.١ `system_settings` — قراءة عامة بلا قيد: مقصودة

```
[SELECT] USING (true)          ← بلا TO ⇒ ينطبق على PUBLIC (بما فيه anon)
[INSERT] is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin')
[UPDATE] is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin')
[DELETE] لا سياسة ⇒ مرفوض
```

والتعليق في `20260308075948:22` يوضّح النية: `-- Everyone can read settings (it's public config)`.

**هذا مبرَّر:** صفحة تسجيل الدخول تحتاج اسم المشروع والشعار واللغة قبل المصادقة. وأعمدة الجدول كلها براندينج: `project_name_ar/en` · `project_subtitle_ar/en` · `logo_url` · `default_language` · `theme`.

**وتحقّقت من الخطر الأهم:** حقول WPS الحساسة (`employer_iban`, `mol_establishment_number`, `tax_number`) **لم** تُضَف هنا — أُضيفت إلى `trade_registers` (وهذا بدوره سبب W-014). لو كانت أُضيفت إلى `system_settings` لكانت الثغرة أخطر بكثير (قراءة بلا مصادقة أصلًا).

**التوصية:** إضافة تعليق `COMMENT ON TABLE public.system_settings` يوثّق أن القراءة عامة بنية مقصودة، وأن **أي عمود حساس يُضاف هنا سيصبح عامًا** — لمنع خطأ مستقبلي.

### ٨.٢ `vehicle_mileage` — ست سياسات متراكبة على نفس الجدول

```
[ALL]    "Admin/operations can manage vehicle_mileage"   is_active_user(...)
[SELECT] "Ops/admin can view vehicle_mileage"            is_active_user(...)
[SELECT] "unified_select_policy"                         is_active_user(...)
+ 3 أخرى
```

سياسات RLS المتعددة على نفس (جدول، عملية) تُدمج بـ **OR** — أي أن الأوسع يفوز دائمًا. وجود سياسة `FOR ALL` قديمة بجانب سياسات `unified_*` الجديدة يعني أن التوحيد لم يحذف القديم على هذا الجدول. الأسماء تقول «Admin/operations» لكن المُسند `is_active_user` فقط ⇒ الاسم مضلّل.

**التوصية:** حذف السياسات القديمة (`Admin/operations can manage vehicle_mileage`, `Ops/admin can view vehicle_mileage`) والاعتماد على `unified_*` وحدها بعد تصحيحها. وإضافة فحص ساكن في CI يفشل إن وُجدت أكثر من سياسة واحدة لكل (جدول، عملية) — فذلك دائمًا مصدر التباس.

---

## ٩. حدود هذا التحليل وكيف يُستكمل يدويًا

**ما لم أستطع التحقق منه، ولا أدّعي أنني فعلت:**

| البند | السبب | كيف يُتحقق منه يدويًا |
|---|---|---|
| مطابقة الإنتاج للـ migrations | لا أتصل بقاعدة إنتاج، ووجود `supabase/oneoff/` (١٠ ملفات) يعني احتمال انحراف | `SELECT schemaname, tablename, policyname, cmd, qual, with_check FROM pg_policies WHERE schemaname='public' ORDER BY tablename, cmd;` ومقارنته بمخرَج المحلّل |
| صلاحيات الجداول (GRANT) الفعّالة | Supabase يمنح `anon`/`authenticated` صلاحيات افتراضية عبر `ALTER DEFAULT PRIVILEGES` خارج الـ migrations، والصلاحيات تُفحص **قبل** RLS | `SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants WHERE table_schema='public' AND grantee IN ('anon','authenticated') ORDER BY table_name;` |
| سياسات Storage buckets | لا توجد أي عبارة `storage.` في الـ migrations — تُدار من لوحة Supabase | `SELECT * FROM storage.buckets;` و `SELECT * FROM pg_policies WHERE schemaname='storage';` — **يجب فحصه، فالنظام يرفع صور موظفين ومستندات مركبات** |
| تطبيق الـ ٢٤٠ migration من صفر | يتطلب Docker + Supabase CLI | `npx supabase start && npx supabase db reset` ثم مقارنة الحالة الناتجة |
| overloads للدوال | محلّلي يجمع الدوال بالاسم لا بالبصمة، فقد يخفي overload قديمًا لا يزال قائمًا | `SELECT p.proname, pg_get_function_identity_arguments(p.oid), p.prosecdef, p.proconfig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','private') ORDER BY 1,2;` |
| `SECURITY DEFINER` داخل schema `private` | محلّلي لا يتتبّع `SET SCHEMA`، فالدوال المنقولة تظهر كأنها `SECURITY INVOKER` (وهو صحيح للغلاف، لا للتنفيذ الفعلي) | نفس الاستعلام أعلاه على `nspname='private'` |

**نقطة أمانة منهجية:** أصلحت **أربع أخطاء** في محلّلي أثناء العمل، وكل واحد منها كان سيُنتج نتيجة خاطئة لو أبلغت عنها فورًا:
1. تعليقات `-- NOSONAR` في نهاية السطر كانت تُلحق بالعبارة التالية ⇒ ظهر `maintenance_parts` كأنه **بلا RLS** (خطأ).
2. عدم تتبّع `ALTER VIEW … SET (security_invoker = true)` ⇒ ظهر view-ان كأنهما **يتجاوزان RLS** (خطأ).
3. عدم تتبّع `ALTER FUNCTION … SECURITY INVOKER/DEFINER` ⇒ عدد `SECURITY DEFINER` كان ٢٥ بدل ١٨.
4. تعبير نمطي `has_role\([^)]*admin` يتوقف عند `)` داخل `auth.uid()` ⇒ ظهر **٤٣ جدولًا** مكشوفًا للقراءة بدل العدد الصحيح.

لذلك أُصرّ في هذا التقرير على أن كل نتيجة high/critical مسنودة **بقراءة نص الـ migration مباشرة** لا بمخرَج المحلّل وحده.

---

## ١٠. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | CWE | الثقة |
|---|---|---|---|---|---|
| **W-014** | ١٦ سياسة `SELECT` قيدها مُبطَل بفرع `OR` تكراري — أخطرها `trade_registers` الحامل لـ IBAN صاحب العمل | **High** | **P0** | CWE-732 · CWE-284 | Confirmed |
| **W-015** | `daily_shifts` بلا فحص دور على القراءة والكتابة، والدوام يغذّي الرواتب | **High** | **P0** | CWE-284 · CWE-639 | Confirmed |
| **W-016** | `app_hybrid_rules` بلا فحص دور — إعداد يؤثر على مبلغ الراتب | Medium–High | P1 | CWE-284 | Confirmed |
| **W-017** | `profiles` — أي مستخدم نشط يقرأ أسماء وبُرُد كل المستخدمين | Medium | P2 | CWE-200 | Confirmed |
| **W-018** | `app_monthly_activations` بسياسة `USING(true) WITH CHECK(true)` | Low | P2 | CWE-732 | Confirmed |
| **W-019** | الأنواع المولّدة منحرفة عن السكيما (جدول ناقص + عمودان) | Medium | P2 | — | Confirmed |
| **W-020** | `vehicle_mileage` — ٦ سياسات متراكبة بأسماء مضلّلة (الأوسع يفوز) | Low | P3 | — | Confirmed |

> نتائج بنية قاعدة البيانات (القيود، الفهارس، المفاتيح الأجنبية، الدقة العشرية، المعاملات، idempotency) في `05_DATABASE_AUDIT_AR.md`.
