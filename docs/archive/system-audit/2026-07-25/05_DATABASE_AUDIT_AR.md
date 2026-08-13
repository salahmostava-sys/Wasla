# ٠٥ — مراجعة بنية قاعدة البيانات

> يكمّل هذا الملف `04_SUPABASE_RLS_AUDIT_AR.md`. هناك: الصلاحيات والسياسات. هنا: البنية والقيود والفهارس والمعاملات وسلامة البيانات المالية.
>
> **الأساس:** إعادة تشغيل الـ ٢٤٠ migration بالترتيب + قراءة مباشرة لملفات الـ migration الحرجة. **لا اتصال بقاعدة إنتاج.**

---

## ١. صورة عامة

| المقياس | القيمة | التقييم |
|---|---|---|
| جداول | 60 | — |
| علاقات `REFERENCES` | 240 | — |
| `CREATE INDEX` | 174 | جيد |
| `CREATE UNIQUE INDEX` | 9 | — |
| `DROP INDEX` | 10 | تنظيف مقصود |
| `ON DELETE SET NULL` | 58 | — |
| `ON DELETE CASCADE` | **47** | ⚠️ انظر W-021 |
| `ON DELETE RESTRICT` | 4 | قليل جدًا |
| أعمدة `TIMESTAMPTZ` | 131 | ✅ |
| أعمدة `TIMESTAMP` بلا منطقة زمنية | 0 في تعريفات الجداول | ✅ |
| أعمدة أموال بنوع `numeric` (بلا دقة محددة) | ~449 موضع | ⚠️ انظر W-023 |
| أعمدة أموال بنوع `numeric(10,2)` / `(12,2)` / `(6,2)` | 31 موضع | ✅ |
| أعمدة أموال بنوع `float` / `double precision` / `real` | **0** | ✅✅ ممتاز |
| قيود `CHECK` على عدم سلبية المبالغ | 5 فقط | ⚠️ انظر W-024 |

### ✅ أول نتيجة إيجابية مهمة: لا حسابات مالية بأعداد عائمة في قاعدة البيانات

فحصت كل تعريفات الأعمدة التي تحمل معنى ماليًا (`amount`, `salary`, `cost`, `price`, `deduction`, `allowance`, `bonus`, `balance`, `total`, `paid`, `fee`, `rate`):

```
449 numeric
156 integer
 26 numeric(10,2)
  3 numeric(12,2)
  2 numeric(6,2)
  1 decimal(10,…)
  0 double precision / real / float    ← صفر
```

هذا يعني أن **قاعدة البيانات لا تستخدم أعدادًا عائمة للأموال إطلاقًا** — وهو أهم شرط لسلامة الحسابات المالية، وكثير من الأنظمة يفشل فيه. نقطة قوة حقيقية.

---

## ٢. ✅ تصحيح فرضية: محرك الرواتب **محصَّن** ضد التكرار على مستوى قاعدة البيانات

خطة المراجعة (`AUDIT_PLAN_AR.md` بند 5.5.ج) افترضت غياب idempotency في محرك الرواتب واحتمال «راتب مكرّر». **الفرضية مدفوعة.**

### الدليل ١ — قيد تفرّد موجود في تعريف الجدول

```sql
-- supabase/migrations/20260226083236_…sql:311-329
CREATE TABLE IF NOT EXISTS public.salary_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  month_year TEXT NOT NULL,
  base_salary NUMERIC(10,2) NOT NULL DEFAULT 0,
  …
  net_salary NUMERIC(10,2) NOT NULL DEFAULT 0,
  is_approved BOOLEAN NOT NULL DEFAULT false,
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  …
  UNIQUE(employee_id, month_year)          -- ← القيد الحاسم
);
```

> **ملاحظة منهجية:** أول بحث لي عن `ADD CONSTRAINT` و`CREATE UNIQUE INDEX` على `salary_records` لم يُرجع شيئًا، فبدا أن القيد غائب. القيد معرَّف **داخل** `CREATE TABLE` (سطر 328) فلم يظهر في ذلك البحث. لو أبلغت بناءً على البحث الأول لكانت نتيجة خاطئة بخطورة عالية.

### الدليل ٢ — الـ RPC تستخدم upsert صريحًا على ذلك القيد

```sql
-- supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql:428
ON CONFLICT ON CONSTRAINT salary_records_employee_id_month_year_key
DO UPDATE SET …
```

**النتيجة:** إعادة تشغيل المحرك — سواء بالضغط المزدوج على الزر، أو بإعادة تحميل الصفحة أثناء العملية، أو بـ ٣٠ نداءً في الدقيقة (حدّ المعدّل) — **لا تُنتج صفًّا ثانيًا**. تُحدّث الصف القائم. الـ upsert ذرّي على مستوى الصف بحكم قيد التفرّد.

وأعمدة الأموال كلها `NUMERIC(10,2)` بدقة محددة ✅. و`month_year TEXT` بنمط `YYYY-MM` مُتحقَّق منه في الخلفية (`isValidMonth` في `api/_lib.js:145`).

**لكن** هذا الـ upsert نفسه يحمل المشكلة التالية — وهي أخطر ما وجدته في الجانب المالي.

---

## ٣. 🔴 [W-021] إعادة الحساب تكتب فوق راتب **معتمد** وتُبقيه معتمدًا

- **التصنيف:** Business Logic / Database (Financial Integrity)
- **الخطورة:** **High**
- **الأولوية:** **P0**
- **الثقة:** Confirmed (قراءة نص الـ RPC الفعّال)
- **CWE:** CWE-284 (Improper Access Control) · CWE-471 (Modification of Assumed-Immutable Data)
- **المكان:** `supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql:428-441`
- **المكون المتأثر:** `salary_records` · محرك الرواتب · دورة اعتماد الرواتب

### الوصف

جملة `DO UPDATE` تُحدِّث **كل** الحقول المالية بلا أي فحص لحالة `is_approved`:

```sql
  ON CONFLICT ON CONSTRAINT salary_records_employee_id_month_year_key
  DO UPDATE SET
    base_salary          = EXCLUDED.base_salary,
    attendance_deduction = EXCLUDED.attendance_deduction,
    external_deduction   = EXCLUDED.external_deduction,
    advance_deduction    = EXCLUDED.advance_deduction,
    manual_deduction     = EXCLUDED.manual_deduction,
    manual_deduction_note= EXCLUDED.manual_deduction_note,
    net_salary           = EXCLUDED.net_salary,
    payment_method       = EXCLUDED.payment_method,
    calc_status          = EXCLUDED.calc_status,
    calc_source          = EXCLUDED.calc_source,
    updated_at           = now()
  -- لا WHERE · لا فحص is_approved · و is_approved نفسه ليس في قائمة SET
```

ثلاث نتائج مترتبة على ذلك:

**(١) الراتب المعتمد يتغيّر بصمت مع بقاء علم الاعتماد.** `is_approved` مذكور في قائمة أعمدة `INSERT` (بقيمة `false` للصف الجديد) لكنه **غائب عن `DO UPDATE SET`** — فيبقى `true` على الصف القائم. وكذلك `approved_by` و`approved_at`. النتيجة: صف يقول «اعتمده فلان بتاريخ كذا» بمبلغ **مختلف** عن المبلغ الذي اعتمده فعلًا.

**(٢) الخصم اليدوي يُمحى إلى صفر.** `manual_deduction = EXCLUDED.manual_deduction` أي القيمة المُمرَّرة في هذا النداء. والخلفية تُمرّر صفرًا عند عدم التحديد:

```js
// server/lib/handlers.js:61-69
async function executeEmployeeMode(adminClient, payload) {
  const { month_year, payment_method, employee_id, manual_deduction, manual_deduction_note } = payload;
  const { data, error } = await adminClient.rpc('calculate_salary_for_employee_month', {
    …
    p_manual_deduction: Number(manual_deduction || 0),        // ← صفر افتراضيًا
    p_manual_deduction_note: manual_deduction_note ?? null,   // ← null افتراضيًا
  });
```

فأي إعادة حساب لا تُعيد إرسال الخصم اليدوي **تمحوه**، مع ملاحظته.

**(٣) الوضع الشهري يمس كل الموظفين دفعة واحدة.** `mode: 'month'` يستدعي `calculate_salary_for_month(p_month_year, p_payment_method)` بلا أي وسيط للخصم اليدوي إطلاقًا — أي أن إعادة حساب شهر كامل تمرّ على كل موظف. مسار الاستدعاء يمرّ عبر `calculate_salary_for_employee_month` لكل موظف، فينطبق البندان (١) و(٢) على **الشهر كله**.

### سيناريو حدوث المشكلة (واقعي جدًا)

1. تُحسب رواتب شهر 2026-06. مسؤول مالي يضيف خصمًا يدويًا ٣٠٠ ريال على موظف مع ملاحظة «تلفيات مركبة».
2. يعتمد الشهر ⇒ `is_approved = true`, `approved_by`, `approved_at` تُسجَّل.
3. تُصرف الرواتب.
4. بعد أيام تُكتشف طلبات ناقصة لموظف آخر في نفس الشهر، فيُعاد حساب الشهر (`mode: 'month'`) — وهو إجراء يبدو بريئًا تمامًا.
5. النتيجة على الموظف الأول: `manual_deduction` صار `0` · `manual_deduction_note` صار `NULL` · `net_salary` ارتفع ٣٠٠ ريال · و`is_approved` لا يزال `true` بنفس `approved_by`/`approved_at`.
6. **لا خطأ، لا تحذير، ولا حتى إعادة اعتماد مطلوبة.** التقرير الشهري يعرض الآن مبلغًا لم يعتمده أحد.

### الأثر المحتمل

- **خطأ مالي مباشر:** خصومات مصروفة تختفي من السجل، فيبدو أن الموظف يستحق مبلغًا أعلى؛ أو العكس إن تغيّرت المعطيات.
- **انهيار سلسلة العهدة:** `approved_by`/`approved_at` يصيران غير صادقين — لا يمكن الاعتماد على السجل في تسوية أو تحقيق أو تدقيق خارجي.
- **إلغاء فعلي للفصل بين الإعداد والاعتماد:** أي شخص يملك دور `finance` (لا `admin` فقط) يستطيع تغيير مبلغ راتب معتمد بمجرد الضغط على «إعادة حساب».
- سجل التدقيق سيرصد التغيير (trigger موجود ✅) لكن **بعد** وقوعه، ودون منعه.

### طريقة إعادة الإنتاج (بيئة اختبار)

```sql
-- 1) احسب واعتمد
SELECT * FROM public.calculate_salary_for_employee_month(
  '<emp>', '2026-06', 'bank', 300, 'تلفيات مركبة');
UPDATE public.salary_records
   SET is_approved = true, approved_by = '<admin>', approved_at = now()
 WHERE employee_id = '<emp>' AND month_year = '2026-06';

-- 2) أعد الحساب بلا خصم يدوي (كما يفعل الوضع الشهري)
SELECT * FROM public.calculate_salary_for_employee_month(
  '<emp>', '2026-06', 'bank', 0, NULL);

-- 3) لاحظ النتيجة
SELECT manual_deduction, manual_deduction_note, net_salary,
       is_approved, approved_by, approved_at
  FROM public.salary_records
 WHERE employee_id = '<emp>' AND month_year = '2026-06';
-- manual_deduction = 0 · note = NULL · net_salary أعلى · is_approved لا يزال true
```

### الإصلاح المقترح

الإصلاح الصحيح **لا** يكون بمنع إعادة الحساب (فهي احتياج مشروع)، بل بجعل الراتب المعتمد غير قابل للتعديل الضمني، وإجبار مسار صريح لإلغاء الاعتماد.

```sql
-- supabase/migrations/<جديد>_protect_approved_salaries.sql
BEGIN;

-- (أ) الـ upsert يتخطّى الصفوف المعتمدة، ويحافظ على الخصم اليدوي عند عدم تمريره
  ON CONFLICT ON CONSTRAINT salary_records_employee_id_month_year_key
  DO UPDATE SET
    base_salary           = EXCLUDED.base_salary,
    attendance_deduction  = EXCLUDED.attendance_deduction,
    external_deduction    = EXCLUDED.external_deduction,
    advance_deduction     = EXCLUDED.advance_deduction,
    -- لا تمحُ خصمًا يدويًا قائمًا إذا لم يُمرَّر واحد جديد صريح
    manual_deduction      = COALESCE(NULLIF(EXCLUDED.manual_deduction, 0),
                                     public.salary_records.manual_deduction),
    manual_deduction_note = COALESCE(EXCLUDED.manual_deduction_note,
                                     public.salary_records.manual_deduction_note),
    net_salary            = EXCLUDED.net_salary,
    payment_method        = EXCLUDED.payment_method,
    calc_status           = EXCLUDED.calc_status,
    calc_source           = EXCLUDED.calc_source,
    updated_at            = now()
  WHERE public.salary_records.is_approved = false;   -- ← الحاجز الأساسي

-- (ب) حاجز على مستوى قاعدة البيانات لا يمكن لأي مسار تخطّيه
CREATE OR REPLACE FUNCTION private.forbid_approved_salary_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.is_approved AND NEW.is_approved
     AND ( NEW.net_salary          IS DISTINCT FROM OLD.net_salary
        OR NEW.base_salary         IS DISTINCT FROM OLD.base_salary
        OR NEW.manual_deduction    IS DISTINCT FROM OLD.manual_deduction
        OR NEW.advance_deduction   IS DISTINCT FROM OLD.advance_deduction
        OR NEW.external_deduction  IS DISTINCT FROM OLD.external_deduction
        OR NEW.attendance_deduction IS DISTINCT FROM OLD.attendance_deduction )
  THEN
    RAISE EXCEPTION
      'Cannot modify an approved salary record. Un-approve %/% first.',
      OLD.employee_id, OLD.month_year
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_protect_approved_salary ON public.salary_records;
CREATE TRIGGER trg_protect_approved_salary
  BEFORE UPDATE ON public.salary_records
  FOR EACH ROW EXECUTE FUNCTION private.forbid_approved_salary_mutation();

-- (ج) عند إلغاء الاعتماد تُصفَّر آثار الاعتماد بدل بقائها كاذبة
CREATE OR REPLACE FUNCTION private.clear_approval_metadata()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.is_approved AND NOT NEW.is_approved THEN
    NEW.approved_by := NULL;
    NEW.approved_at := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_clear_approval_metadata ON public.salary_records;
CREATE TRIGGER trg_clear_approval_metadata
  BEFORE UPDATE ON public.salary_records
  FOR EACH ROW EXECUTE FUNCTION private.clear_approval_metadata();

COMMIT;
```

وعلى مستوى الواجهة: عند محاولة إعادة حساب شهر يحتوي صفوفًا معتمدة، يجب أن تُبلّغ الخلفية بعدد الصفوف المتخطّاة ليعرضها المستخدم صريحًا («٤ رواتب معتمدة لم تُحدَّث — ألغِ اعتمادها أولًا»)، لا أن تنجح صامتة.

### اختبار يمنع رجوع المشكلة

```sql
-- supabase/tests/salary_approved_immutable.test.sql
SELECT public.calculate_salary_for_employee_month('<emp>','2026-06','bank',300,'note');
UPDATE public.salary_records SET is_approved = true
 WHERE employee_id='<emp>' AND month_year='2026-06';

-- إعادة الحساب لا تُغيّر شيئًا
SELECT public.calculate_salary_for_employee_month('<emp>','2026-06','bank',0,NULL);
SELECT is( (SELECT manual_deduction FROM public.salary_records
             WHERE employee_id='<emp>' AND month_year='2026-06'), 300::numeric,
           'approved salary manual_deduction must survive recalculation');

-- ومحاولة تعديل مباشر تُرفض
SELECT throws_ok(
  $$ UPDATE public.salary_records SET net_salary = 1
      WHERE employee_id='<emp>' AND month_year='2026-06' $$,
  '42501', NULL, 'direct mutation of an approved salary must be rejected');
```

### هل الإصلاح قد يسبب Breaking Change؟

**نعم.** إعادة حساب شهر يحتوي صفوفًا معتمدة ستتوقف عن تعديلها. هذا هو السلوك المطلوب، لكنه تغيير في تجربة المستخدم يحتاج:
1. مسار «إلغاء اعتماد» واضح في الواجهة (تحقّق: هل هو موجود؟ → المرحلة ٧).
2. رسالة صريحة بعدد الصفوف المتخطّاة.
3. اتفاق مع المالك: هل يُسمح لدور `finance` بإلغاء الاعتماد أم للـ `admin` فقط؟ (سؤال فصل صلاحيات — قرار عمل لا قرار تقني).

### ملفات مرتبطة

`server/lib/handlers.js:61-98` · `frontend/modules/salaries/hooks/useSalaryPersistence.ts` · `frontend/modules/salaries/components/SalaryActionsBar.tsx` · `frontend/modules/salaries/lib/salaryDomain.ts:519-523` (علم `snapshotStale` — يكشف أثرًا جانبيًا لهذه المشكلة لكنه لا يمنعها)

---

## ٤. 🔴 [W-022] حذف موظف واحد يمحو ٢١ جدولًا بالسلسلة — بما فيها رواتب معتمدة ومصروفة

- **التصنيف:** Database / Business Logic (Data Loss)
- **الخطورة:** **High**
- **الأولوية:** **P1**
- **الثقة:** Confirmed (قراءة تعريفات الجداول + سياسة RLS + كود الواجهة)
- **CWE:** CWE-284 · CWE-693 (Protection Mechanism Failure)
- **المكان:** ٢١ تعريف عمود `employee_id … ON DELETE CASCADE` في الـ migrations

### الوصف

٢١ جدولًا يرتبط بـ `employees(id)` بـ `ON DELETE CASCADE`، منها جداول مالية وقانونية:

```sql
-- supabase/migrations/20260226083236_…sql:313
CREATE TABLE IF NOT EXISTS public.salary_records (
  …
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
```

ومثلها: `advances` · `advance_installments` · `attendance` · `daily_orders` · `daily_shifts` · `external_deductions` · `employee_wallet_transactions` · `platform_accounts` · `vehicle_assignments` · `vehicle_mileage_daily` · `employee_apps` · `employee_targets` · `salary_drafts` · `salary_month_snapshots` · `supervisor_employee_assignments` …

⇒ `DELETE FROM employees WHERE id = '…'` **يمحو التاريخ المالي والتشغيلي الكامل للموظف**، بما في ذلك سجلات رواتب `is_approved = true` صُرفت فعلًا.

### الحماية الموجودة — ولماذا لا تكفي

يوجد حاجز، لكنه **في الواجهة فقط**:

```sql
-- supabase/migrations/20260425000000_check_employee_operational_records.sql
CREATE OR REPLACE FUNCTION public.check_employee_operational_records(p_employee_id UUID)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.daily_orders        WHERE employee_id = p_employee_id
    UNION ALL SELECT 1 FROM public.advances            WHERE employee_id = p_employee_id
    UNION ALL SELECT 1 FROM public.attendance          WHERE employee_id = p_employee_id
    UNION ALL SELECT 1 FROM public.vehicle_assignments WHERE employee_id = p_employee_id
    UNION ALL SELECT 1 FROM public.platform_accounts   WHERE employee_id = p_employee_id
    UNION ALL SELECT 1 FROM public.salary_records      WHERE employee_id = p_employee_id
  );
$$;
```

وتُستدعى من `frontend/services/employeeService.ts:37`. لكنها **تُرجع منطقيًا فقط** — لا تمنع شيئًا. وسياسة `employees` لعملية DELETE تسمح لأدوار `admin` و`hr` و`operations`:

```
[DELETE] is_active_user(auth.uid()) AND ( has_role('admin') OR has_role('hr')
         OR has_role('operations') OR EXISTS (SELECT 1 FROM public.user_p… ) )
```

فطلب `DELETE` مباشر إلى PostgREST **يتخطّى الحاجز بالكامل**:

```
DELETE /rest/v1/employees?id=eq.<uuid>
Authorization: Bearer <jwt لمستخدم hr>
```

وهذا تطبيق حرفي للقاعدة التي وضعتها المراجعة: *«لا تعتبر validation في الواجهة حماية أمنية»*.

### الأثر المحتمل

- **فقدان بيانات لا يمكن التراجع عنه**: رواتب معتمدة ومصروفة، سلف وأقساطها، حضور، طلبات يومية. سجلات الرواتب مطلوبة نظاميًا للاحتفاظ.
- سجل التدقيق سيحتوي صفوف DELETE (trigger موجود على الجداول) لكن **استعادة البيانات منه غير مضمونة** — يخزّن `old_value` كـ JSONB، والاستعادة إلى ٢١ جدولًا بعلاقاتها عملية يدوية شاقة وقد تكون مستحيلة.
- تناقض في التقارير التاريخية: تكلفة الرواتب لشهر ماضٍ تتغيّر بأثر رجعي عند حذف موظف.

### الإصلاح المقترح (على ثلاث طبقات)

**(أ) تحويل الجداول المالية إلى `RESTRICT`** — قاعدة البيانات ترفض الحذف بدل أن تمحو:

```sql
ALTER TABLE public.salary_records
  DROP CONSTRAINT salary_records_employee_id_fkey,
  ADD  CONSTRAINT salary_records_employee_id_fkey
       FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE RESTRICT;
-- ومثلها: advances · advance_installments · external_deductions
--          · employee_wallet_transactions · salary_month_snapshots
```

**(ب) حاجز على مستوى قاعدة البيانات لا يمكن تخطّيه من أي مسار:**

```sql
CREATE OR REPLACE FUNCTION private.forbid_employee_delete_with_records()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.check_employee_operational_records(OLD.id) THEN
    RAISE EXCEPTION
      'Employee % has operational records and cannot be deleted. Archive instead.', OLD.id
      USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END $$;

CREATE TRIGGER trg_forbid_employee_delete_with_records
  BEFORE DELETE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION private.forbid_employee_delete_with_records();
```

**(ج) الأرشفة بدل الحذف:** النظام يملك المكوّنات أصلًا — `employeeVisibility.ts` يخفي موظفي الهروب/إنهاء الخدمة، و`apps.is_archived` سابقة قائمة للحذف الناعم. التوصية: حالة `archived` على `employees` وإزالة زر الحذف الصلب من الواجهة نهائيًا.

### اختبار يمنع الرجوع

```sql
SELECT throws_ok(
  format('DELETE FROM public.employees WHERE id = %L', '<emp-with-salary>'),
  '23503', NULL, 'deleting an employee with salary records must be rejected');

-- والأهم: التأكد أن السجلات المالية لم تُمسّ
SELECT is((SELECT count(*)::int FROM public.salary_records
            WHERE employee_id = '<emp-with-salary>'), 1,
          'salary records must survive a rejected employee delete');
```

### هل الإصلاح قد يسبب Breaking Change؟

نعم. أي مسار حذف موظف قائم سيبدأ بالفشل. يجب أولًا:
1. مسار أرشفة عامل في الواجهة.
2. جرد الموظفين المحذوفين تاريخيًا (إن وُجد أثر لهم في `audit_log`).
3. تغيير زر الحذف إلى «أرشفة» مع نص واضح.

### ملفات مرتبطة

`frontend/services/employeeService.ts:37` · `frontend/shared/lib/employeeVisibility.ts` · `frontend/services/bulkDeleteService.ts` · `supabase/migrations/20260410020000_fix_auth_users_fk_cascade_for_delete.sql`

---

## ٥. 🟡 نتائج متوسطة

### [W-023] عدم اتساق دقة الأعمدة المالية: `numeric` بلا دقة مقابل `numeric(10,2)`

- **التصنيف:** Database / Data Integrity
- **الخطورة:** Medium
- **الأولوية:** P2
- **الثقة:** Confirmed (جرد أنواع الأعمدة)
- **الوصف:** الأعمدة المالية موزّعة بين `numeric` (بلا دقة محددة — ~٤٤٩ موضع) و`numeric(10,2)` / `(12,2)` / `(6,2)` (٣١ موضع). `numeric` بلا دقة يقبل عددًا غير محدود من الأرقام العشرية.
- **لماذا هذا مهم:** حين تُخزَّن نتيجة قسمة (مثل توزيع راتب على منصات بحسب نسبة الطلبات) في `numeric` بلا دقة، يُحفظ الرقم بكل كسوره (`183.33333333…`). ثم يُعرض مقرَّبًا في الواجهة. **مجموع المعروض قد لا يساوي المجموع المخزَّن.** والكود واعٍ للمشكلة في الواجهة:
  ```ts
  // frontend/modules/salaries/lib/salaryDomain.ts:490-492
  // FIX #4: Store the raw float — do NOT round per-platform here.
  // Rounding at cell level causes banker's-rounding drift: sum of rounded values
  // may differ from the server's total. Round only in the display formatter.
  ```
  و`allocateSalaryByPlatformOrders` (`salaryDomain.ts:217-263`) يعمل بالهللات (`Math.round(totalSalary * 100)`) — وهو النهج الصحيح. لكن الاتساق مطلوب في قاعدة البيانات أيضًا.
- **الأثر المحتمل:** فروق هللات بين التقارير والجداول وكشوف الرواتب، تتضخّم مع عدد الموظفين. وفي WPS (تحويل بنكي حكومي) قد يُرفض ملف بمجموع لا يطابق تفصيله.
- **الإصلاح المقترح:** توحيد كل عمود مالي على `NUMERIC(14,2)` عبر migration، مع `ROUND(…, 2)` صريح في كل RPC مالية عند الإخراج. وإضافة فحص ساكن في CI يرفض أي عمود جديد باسم مالي بنوع `numeric` بلا دقة.
- **Breaking change؟** منخفض — التحويل من `numeric` إلى `numeric(14,2)` قد يفشل إن وُجدت قيم بأكثر من ١٢ رقمًا صحيحًا (غير متوقع)، وسيقرّب الكسور الموجودة. يجب فحص البيانات أولًا:
  ```sql
  SELECT count(*) FROM public.salary_records WHERE net_salary <> ROUND(net_salary, 2);
  ```

### [W-024] قيود `CHECK` على المبالغ شبه غائبة (٥ فقط)

- **التصنيف:** Database / Data Integrity
- **الخطورة:** Medium
- **الأولوية:** P2
- **الثقة:** Confirmed
- **الوصف:** وجدت خمسة قيود فقط تمنع القيم السالبة:
  ```
  CHECK (amount > 0
  CHECK (amount >= 0
  CHECK (estimated_cost IS NULL OR estimated_cost >= 0
  CHECK (rental_monthly_amount IS NULL OR rental_monthly_amount >= 0
  CHECK (residency_renewal_monthly_cost IS NULL OR residency_renewal_monthly_cost >= 0
  ```
  أي أن أعمدة `salary_records` — `base_salary`, `allowances`, `attendance_deduction`, `advance_deduction`, `external_deduction`, `manual_deduction`, `net_salary` — **بلا أي قيد يمنع القيم السالبة** (لديها `NOT NULL DEFAULT 0` فقط).
- **الأثر المحتمل:** خصم سالب = علاوة مقنّعة. `net_salary` سالب يعني نظريًا أن الموظف مدين للشركة — قد يكون مقصودًا في حالات، لكن **بلا قيد لا نعرف** إن كانت القيمة السالبة نية أم خطأ حسابي. وأي خطأ في المعادلة يُخزَّن بصمت بدل أن يُرفض عند حدّ قاعدة البيانات.
- **الإصلاح المقترح:** إضافة قيود بعد التحقق من البيانات القائمة:
  ```sql
  -- أولًا: تحقّق أن لا بيانات قائمة تخالف القيد
  SELECT count(*) FROM public.salary_records
   WHERE base_salary < 0 OR allowances < 0 OR attendance_deduction < 0
      OR advance_deduction < 0 OR external_deduction < 0 OR manual_deduction < 0;

  -- ثم:
  ALTER TABLE public.salary_records
    ADD CONSTRAINT salary_records_non_negative_components CHECK (
      base_salary >= 0 AND allowances >= 0 AND attendance_deduction >= 0
      AND advance_deduction >= 0 AND external_deduction >= 0 AND manual_deduction >= 0
    ),
    ADD CONSTRAINT salary_records_month_format CHECK (month_year ~ '^\d{4}-(0[1-9]|1[0-2])$');
  ```
  قيد `month_year` مهم بذاته: النمط مُتحقَّق منه في الخلفية (`api/_lib.js:145`) لكن **لا شيء يمنع كتابة صف بشهر غير صالح عبر PostgREST مباشرة** — وهو ما يفسد تجميعات التقارير.
- **Breaking change؟** يفشل تطبيق الـ migration إن وُجدت بيانات مخالفة. لذا يبدأ بالفحص أعلاه.

### [W-025] الفهارس: ١٧٤ فهرسًا مقابل ٢٤٠ مفتاحًا أجنبيًا

- **التصنيف:** Database / Performance
- **الخطورة:** Medium
- **الأولوية:** P2
- **الثقة:** **Requires Runtime Verification** (لا أستطيع حسم أي FK بلا فهرس بتحليل ساكن دقيق)
- **الوصف:** PostgreSQL **لا** يُنشئ فهرسًا تلقائيًا على العمود المُشير في مفتاح أجنبي (بخلاف الجانب المُشار إليه). كل FK بلا فهرس يعني:
  - `JOIN` على ذلك العمود = فحص كامل للجدول
  - و — الأهم — كل `DELETE` أو `UPDATE` على الجدول الأب يفحص الجدول الابن **كاملًا** للتحقق من القيد.
  ويوجد في المستودع سكربت مخصص لهذا: `scripts/database/generate_fk_indexes.js` — وجوده يدل على أن المشكلة معروفة، لكن لا أستطيع الجزم أن مخرَجه طُبِّق كاملًا.
- **طريقة التحقق (استعلام قراءة فقط على أي بيئة):**
  ```sql
  SELECT c.conrelid::regclass AS child_table,
         a.attname            AS fk_column,
         c.confrelid::regclass AS parent_table
    FROM pg_constraint c
    JOIN unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
   WHERE c.contype = 'f'
     AND c.connamespace = 'public'::regnamespace
     AND NOT EXISTS (
       SELECT 1 FROM pg_index i
        WHERE i.indrelid = c.conrelid
          AND (i.indkey::int2[])[0:array_length(c.conkey,1)-1] @> c.conkey
     )
   ORDER BY 1, 2;
  ```
- **الأثر المحتمل:** يظهر مع النمو — تفصيله في `10_PERFORMANCE_AUDIT_AR.md`.

### [W-026] `TIMESTAMP` بلا منطقة زمنية في عدة أعمدة

- **التصنيف:** Database / Correctness
- **الخطورة:** Low–Medium
- **الأولوية:** P2
- **الثقة:** Confirmed (بحث نصي) — الأعمدة المتأثرة تحتاج تأكيدًا بالاسم
- **الوصف:** الغالبية الساحقة `TIMESTAMPTZ` (١٣١ موضعًا) ✅، لكن بحثي وجد أنماطًا بلا منطقة زمنية على: `created_at` · `updated_at` · `returned_at` · `start_at` · `written_off_at`.
- **الأثر المحتمل:** النظام يخدم السعودية (`Asia/Riyadh`, UTC+3) وواجهته `ar-SA`. عمود `TIMESTAMP` يُخزَّن بلا منطقة، فيُفسَّر بمنطقة الجلسة. Supabase يعمل بـ UTC ⇒ عملية بعد الساعة ٩ مساءً بتوقيت الرياض تُسجَّل في **اليوم السابق** بـ UTC. أي تجميع «يومي» أو «شهري» يعتمد على هذه الأعمدة سيُخطئ عند حدود اليوم/الشهر — وهذا يمس بدقة تقارير الطلبات اليومية والحضور.
  `written_off_at` تحديدًا (إعفاء سلفة) مالي — قد يقع في الشهر الخطأ.
- **الإصلاح المقترح:** تحويلها إلى `TIMESTAMPTZ` (مع `USING col AT TIME ZONE 'UTC'` أو `'Asia/Riyadh'` حسب ما كُتبت به فعلًا — **يجب تحديد ذلك أولًا لأن التحويل الخاطئ يُزيح البيانات ٣ ساعات**). وإضافة فحص CI يرفض أي عمود `TIMESTAMP` جديد.
- **⚠️ تحذير:** لا تُطبَّق هذه الـ migration قبل تحديد المنطقة الزمنية الفعلية التي كُتبت بها القيم القائمة. تحويل خاطئ = إزاحة كل التواريخ.

### [W-027] `app_monthly_activations` — جدول في الـ migrations وغائب عن الأنواع المولّدة

مذكور في `04_SUPABASE_RLS_AUDIT_AR.md` (W-018, W-019). البُعد المتعلق بالسكيما: الجدول موجود في ٤ migrations (بما فيها قوائم تسجيل audit triggers الحديثة `20260714000000`) لكنه غائب عن `frontend/services/supabase/types.ts`. إمّا أن الأنواع قديمة أو أن الجدول لم يُطبَّق فعلًا على الإنتاج. **يحتاج تحقّقًا:**
```sql
SELECT to_regclass('public.app_monthly_activations') IS NOT NULL AS exists;
```

---

## ٦. المعاملات و idempotency و التزامن

### ✅ ما هو محكم

| # | الجانب | الحالة |
|---|---|---|
| 1 | تكرار سجل الراتب | ✅ ممنوع بـ `UNIQUE(employee_id, month_year)` + `ON CONFLICT DO UPDATE` |
| 2 | حماية التحرير المتزامن | ✅ `20260407000000_concurrent_editing_protection.sql` + عمود `version` على `salary_records` (يُقرأ في `salaryDomain.ts:536` كـ `dbVersion`) |
| 3 | مسودات الرواتب | ✅ `salary_drafts` بقيد `UNIQUE(user_id, month_year, employee_id)` وسياسة `auth.uid() = user_id` |
| 4 | حدّ المعدّل | ✅ في قاعدة البيانات (`enforce_rate_limit`) لا في ذاكرة الخادم — يعمل صحيحًا على serverless عديم الحالة |
| 5 | جدول حدّ المعدّل | ✅ `REVOKE ALL ON TABLE public.edge_rate_limits FROM anon, authenticated` |
| 6 | لقطات القواعد | ✅ `scheme_month_snapshots` و`salary_month_snapshots` و`capture_salary_month_snapshot()` موجودة ⇒ البنية التحتية لتثبيت قواعد الحساب التاريخية قائمة (فعاليتها تُراجَع في المرحلة ٧) |
| 7 | قفل الشهور | ✅ جدول `locked_months` موجود |
| 8 | الـ migrations كلها في `BEGIN … COMMIT` | ✅ (تحقّقت في الملفات المقروءة) |

### ⚠️ ما يحتاج انتباهًا

### [W-028] `handleUpdateUser` ينفّذ ثلاث عمليات كتابة بلا معاملة واحدة

- **التصنيف:** Business Logic / Data Integrity
- **الخطورة:** Medium
- **الأولوية:** P1
- **الثقة:** Confirmed
- **المكان:** `server/lib/handlers.js:237-242`
- **الدليل:**
  ```js
  async function handleUpdateUser(supabaseAdmin, user_id, { email, password, name, role, is_active }) {
    await updateAuthLayer(supabaseAdmin, user_id, { email, password });   // auth.users
    await updateProfileLayer(supabaseAdmin, user_id, { email, name, is_active }); // profiles
    await updateRoleLayer(supabaseAdmin, user_id, role);                  // user_roles
    return { success: true };
  }
  ```
  ثلاث كتابات متتالية على ثلاث طبقات مختلفة (نظام المصادقة + جدولان). أي رمي في الثانية أو الثالثة يترك حالة مركّبة غير متسقة.
- **سيناريو:** مسؤول يغيّر بريد مستخدم **و** دوره من `viewer` إلى `finance`. تنجح طبقة `auth` وطبقة `profiles`، ثم تفشل `updateRoleLayer` (خطأ شبكة). النتيجة: بريد جديد + دور قديم. الواجهة تُظهر الخطأ فيعيد المسؤول المحاولة — والبريد صار بالفعل الجديد فتنجح المحاولة الثانية. في هذا المثال يتعافى النظام. لكن العكس أخطر: لو نجح تغيير الدور وفشل تعطيل الحساب (`is_active`)، يبقى حساب **مُفترض تعطيله** نشطًا بدور أعلى.
- **ملاحظة توازن:** الدالة الشقيقة `handleCreateUser` (`handlers.js:145-176`) **تملك** تنظيفًا تعويضيًا:
  ```js
  } catch (err) {
    if (createdUserId) {
      await supabaseAdmin.auth.admin.deleteUser(createdUserId)
        .catch(e => logError('Failed to cleanup partially created user', { error: e.message }));
    }
    throw err;
  }
  ```
  فالوعي بالمشكلة موجود، لكنه لم يُعمَّم على مسار التحديث.
- **الإصلاح المقترح:** لا يمكن ضم `auth.users` (يُدار عبر Admin API) مع جداول `public` في معاملة PostgreSQL واحدة. البديل العملي:
  1. ضمّ `profiles` و`user_roles` في RPC واحدة `SECURITY DEFINER` (معاملة ذرّية واحدة).
  2. ترتيب العمليات بحيث تكون الأخيرة هي الأقل ضررًا عند الفشل — وتحديدًا **تعطيل الحساب أولًا** إن كان `is_active: false` مطلوبًا، لأن الفشل بعده يترك الحساب معطّلًا (fail-safe) لا نشطًا.
  3. تنظيف تعويضي مثل `handleCreateUser`.
  4. إرجاع تقرير جزئي صريح للواجهة عند نجاح بعض الطبقات: `{ ok: false, applied: ['auth','profile'], failed: 'role' }` بدل خطأ عام.
- **اختبار يمنع الرجوع:** اختبار وحدة يجعل `updateRoleLayer` يرمي، ويتأكد أن الاستجابة تُبلّغ صريحًا بالطبقات المطبَّقة (أو أن التغييرات تُتراجع) — لا أن ترجع خطأ عامًا يُخفي حالة مركّبة.
- **ملفات مرتبطة:** `frontend/services/authService.ts:232-246` · `frontend/modules/pages/UsersAndPermissions.tsx`

### [W-029] `supabase/oneoff/` — احتمال انحراف الإنتاج عن الـ migrations (تفصيل W-009)

من منظور قاعدة البيانات، أخطر ملفين في هذا المجلد:

| الملف | لماذا يقلق |
|---|---|
| `fix_salary_function.sql` | إن طُبِّق على الإنتاج فقد تكون **دالة الرواتب الفعلية مختلفة عن آخر تعريف في الـ migrations** — أي أن كل ما في هذا التقرير و`07_SALARY_ENGINE_AUDIT_AR.md` عن منطق الرواتب قد لا يصف الإنتاج |
| `mark_squash_migrations_as_applied.sql` | يعدّل `supabase_migrations.schema_migrations` — أي أن سجل التطبيق نفسه تلاعبت به يد، فلا يمكن الاعتماد على `npm run audit:migrations` بمفرده |

**التحقق المطلوب (قراءة فقط، أعلى أولوية للتحقق اليدوي في هذا التقرير كله):**
```sql
-- 1) هل دالة الرواتب في الإنتاج تطابق آخر migration؟
SELECT md5(prosrc) AS prod_hash, length(prosrc) AS len
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'calculate_salary_for_employee_month';
-- تُقارن بجسم الدالة في:
-- supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql:330+

-- 2) ما المُطبَّق فعلًا؟
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 20;
```

---

## ٧. `audit_log` — سلامته وحجمه

### ✅ السلامة محكمة (تحقّق مزدوج)

| الجانب | الحالة | الدليل |
|---|---|---|
| تدقيق DML على مستوى قاعدة البيانات | ✅ لا يمكن تخطّيه | `20260710195200_audit_all_application_tables.sql:102` يسجّل trigger `log_audit_event()` على كل جدول تطبيقي |
| القراءة | ✅ admin فقط | `USING (is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role))` |
| الإدراج | ✅ مقيّد بالمتصل | `WITH CHECK (is_active_user(auth.uid()) AND auth.uid() = user_id)` — لا انتحال |
| التعديل | ✅ ممنوع | **لا سياسة UPDATE** ⇒ RLS يرفض |
| الحذف | ✅ ممنوع | **لا سياسة DELETE** ⇒ RLS يرفض |
| فهارس | ✅ | `idx_audit_log_created_at DESC` · `idx_audit_log_action` · `idx_audit_log_table_name` |

### ⚠️ [W-030] `prune_audit_logs` — تشذيب سجل التدقيق يحتاج قرار سياسة احتفاظ

- **الخطورة:** Low
- **الأولوية:** P3
- **الثقة:** Confirmed (وجود الدالة) · **Requires Runtime Verification** (هل تُشغَّل وبأي مدة؟)
- **الوصف:** توجد دالة `prune_audit_logs` (`SECURITY DEFINER`, `search_path=public`) في `20260714000000_system_integration_performance.sql`. وسلسلة migrations تدل على ضغط حجم: `20260712230000_reduce_audit_and_realtime_load.sql` و`20260712231000_skip_high_volume_audit_updates.sql` — أي أن حجم سجل التدقيق كان مشكلة أداء حقيقية.
- **القلق:** إن كان التشذيب يحذف صفوفًا تخص عمليات مالية (رواتب، سلف، خزينة)، فقد تُفقد قدرة التدقيق على فترة يُطلب فيها الإثبات. و`20260712231000_skip_high_volume_audit_updates.sql` يعني أن **بعض عمليات UPDATE لم تُعد تُسجَّل** — يجب معرفة أي جداول استُثنيت.
- **التحقق المطلوب:**
  ```sql
  SELECT prosrc FROM pg_proc WHERE proname = 'prune_audit_logs';   -- مدة الاحتفاظ
  SELECT * FROM cron.job;                                          -- هل تُشغَّل تلقائيًا؟
  SELECT table_name, count(*) FROM public.audit_log
   GROUP BY 1 ORDER BY 2 DESC LIMIT 20;                            -- التغطية الفعلية
  ```
- **الإصلاح المقترح:** سياسة احتفاظ صريحة موثَّقة، تستثني الجداول المالية (`salary_records`, `advances`, `advance_installments`, `treasury_transactions`, `finance_transactions`, `employee_wallet_transactions`, `user_roles`, `user_permissions`) من أي تشذيب، أو تنقلها إلى جدول أرشيف بارد قبل الحذف.

---

## ٨. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-021** | إعادة الحساب تكتب فوق راتب معتمد وتُبقيه معتمدًا · وتمحو الخصم اليدوي | **High** | **P0** | Confirmed |
| **W-022** | حذف موظف يمحو ٢١ جدولًا بالسلسلة (منها رواتب معتمدة) والحاجز في الواجهة فقط | **High** | **P1** | Confirmed |
| W-023 | عدم اتساق دقة الأعمدة المالية (`numeric` بلا دقة مقابل `numeric(10,2)`) | Medium | P2 | Confirmed |
| W-024 | قيود `CHECK` على المبالغ شبه غائبة (٥ فقط) · ولا قيد على نمط `month_year` | Medium | P2 | Confirmed |
| W-025 | ٢٤٠ مفتاحًا أجنبيًا مقابل ١٧٤ فهرسًا — احتمال FK بلا فهرس | Medium | P2 | Requires Runtime Verification |
| W-026 | أعمدة `TIMESTAMP` بلا منطقة زمنية (منها `written_off_at` المالي) | Low–Medium | P2 | Confirmed |
| W-027 | `app_monthly_activations` في الـ migrations وغائب عن الأنواع | Low | P3 | Confirmed |
| **W-028** | `handleUpdateUser` ثلاث كتابات بلا معاملة واحدة | Medium | P1 | Confirmed |
| **W-029** | احتمال انحراف الإنتاج عن الـ migrations بسبب `oneoff/` — أخطره `fix_salary_function.sql` | Medium | **P1** | Confirmed (الوجود) · يحتاج تحقّقًا |
| W-030 | `prune_audit_logs` بلا سياسة احتفاظ موثَّقة · واستثناءات تسجيل UPDATE | Low | P3 | Confirmed (الوجود) |

### ✅ فرضيات من خطة المراجعة أثبت التحقق أنها **غير صحيحة**

| بند الخطة | الفرضية | الواقع |
|---|---|---|
| 5.5.ج | لا idempotency في محرك الرواتب ⇒ راتب مكرّر | **مدفوعة** — `UNIQUE(employee_id, month_year)` + `ON CONFLICT DO UPDATE` |
| 5.5.هـ | استخدام `float` للمبالغ | **مدفوعة** — صفر أعمدة عائمة؛ كلها `numeric` |
| 5.5.أ | مصدران للحقيقة في حساب الراتب | **مدفوعة** — `salaryDomain.ts` يستهلك ولا يحسب |
| 5.4.هـ/و | ترقية صلاحيات عبر `user_roles` | **مدفوعة** — القراءة لصفّي فقط، والكتابة تتطلب `has_settings_management_access()` |
