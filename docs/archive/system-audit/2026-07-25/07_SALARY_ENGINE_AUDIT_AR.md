# ٠٧ — مراجعة محرك الرواتب

> **الأساس:** قراءة كاملة للتعريف الفعّال للدوال الثلاث في `supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql` (المُحدَّد بإعادة تشغيل الـ ٢٤٠ migration بالترتيب) + قراءة مسار الحفظ في الواجهة.
>
> **حدود:** لم أشغّل المحرك على بيانات حقيقية. كل ما يلي مستنبط من نص الدوال ومن كود الواجهة. حالات الاختبار في §٧ مصمَّمة ليُشغّلها فريق التطوير في بيئة اختبار.

---

## ١. 🔴 النتيجة المركزية: خمس صيغ مختلفة لصافي الراتب في نظام واحد

هذه أهم نتيجة في المراجعة كلها من الناحية المالية. تتبّعت الرقم «صافي الراتب» في كل موضع يُحسب أو يُعرض أو يُحفظ فيه، فوجدت **خمس صيغ لا تتطابق**:

| # | الموضع | الصيغة الفعلية | يشمل العلاوات؟ | يشمل خصم الحضور؟ | يشمل الخصم اليدوي؟ | أرضية عند صفر؟ |
|---|---|---|---|---|---|---|
| 1 | **معاينة الشهر** (RPC)<br>`preview_salary_for_month:315` | `GREATEST(base − external − advance, 0)` | ❌ | ❌ | ❌ | ✅ |
| 2 | **محرك الحساب** (RPC)<br>`calculate_salary_for_employee_month:388` | `GREATEST(base − 0 − external − advance − manual, 0)` | ❌ | ❌ (ثابت صفر) | ✅ | ✅ |
| 3 | **ما يُحفظ فعلًا عند الاعتماد**<br>`useSalaryPersistence.ts:154,429` | `Math.max(base + totalAdditions − totalDeductions, 0)` | ✅ | ✅ | ✅ | ✅ |
| 4 | **ما يُعرض في الجدول**<br>`useSalaryTable.ts:12` | `totalWithSalary − totalDeductions` | ✅ | ✅ | ✅ | ❌ **لا أرضية** |
| 5 | **ما يُطبع في كشف الراتب**<br>`PayslipModal.tsx:54` · `buildBatchSlipHTML.ts:30` | `totalEarnings − totalDeductions` | ✅ | ✅ | ✅ | ❌ **لا أرضية** |

### ماذا يعني هذا عمليًا

لموظف واحد في شهر واحد، الرقم الذي يراه المستخدم في الجدول قد يختلف عن الرقم في المعاينة، عن الرقم المحفوظ في قاعدة البيانات، عن الرقم في كشف الراتب المطبوع، عن الرقم في تقارير لوحة التحكم (التي تقرأ `salary_records.net_salary` مباشرة).

**والأخطر:** أي منهما يُحفظ يعتمد على **المسار الذي سلكه المستخدم**:
- ضغط «احسب رواتب الشهر» ⇒ الصيغة رقم ٢ تُكتب في `salary_records`.
- ضغط «اعتماد» على صف من الجدول ⇒ الصيغة رقم ٣ تُكتب في نفس العمود.
- ثم إعادة «احسب الشهر» ⇒ الصيغة رقم ٢ **تكتب فوق** ما كتبته رقم ٣ (انظر W-021 في `05`).

### تصحيح لاستنتاج سابق في هذه المراجعة

في `01_ARCHITECTURE_REVIEW_AR.md` §٥ كتبت أن «مصدر الحقيقة واحد وهو PostgreSQL — وهذه نقطة قوة معمارية». **هذا الاستنتاج ناقص ويجب تصحيحه.** الصحيح:

> **مصدر الحقيقة لـ `base_salary` (أجر المنصات) هو PostgreSQL** ✅ — الواجهة تستهلك `preview.platform_breakdown[].earnings` ولا تحسبه.
> **لكن `net_salary` — الرقم الذي يُصرف فعلًا — يُحسب في المتصفح ويُكتب مباشرة إلى `salary_records`** بتخطٍّ كامل للمحرك.

الدليل الحاسم — `useSalaryPersistence.ts:236-252`:

```ts
const writeResult = await run(
  () => writeSalaryRecordWithVersionCheck(row, {
    employee_id: row.employeeId,
    month_year: selectedMonth,
    base_salary: baseSalary,
    allowances: totalAdditions,
    attendance_deduction: row.violations,     // ← الواجهة تحدّده
    advance_deduction: advanceDeduction,
    external_deduction: externalDeduction,
    manual_deduction: manualDeduction,
    net_salary: netSalary,                    // ← الواجهة تحسبه
    is_approved: true,
    approved_by: user?.id ?? null,
    approved_at: new Date().toISOString(),
    payment_method: row.paymentMethod,
    sheet_snapshot: rowSnapshot,
  }),
  { errorTitle: 'تعذّر حفظ الاعتماد' },
);
```

⇒ الواجهة تكتب `net_salary` **و** `is_approved: true` **و** `approved_by` **و** `approved_at` في عملية واحدة، بلا أي مرور على محرك الرواتب أو على الخلفية. الضابط الوحيد هو RLS على `salary_records` (admin/finance ✅) و`writeSalaryRecordWithVersionCheck` (تحقّق تعارض بعمود `version` ✅).

---

### [W-043] خمس صيغ متباعدة لصافي الراتب · والواجهة تكتب الرقم المالي النهائي مباشرة

- **التصنيف:** Business Logic / Financial Integrity
- **الخطورة:** **Critical**
- **الأولوية:** **P0**
- **الثقة:** Confirmed (قراءة الخمس مواضع نصًّا)
- **CWE:** CWE-1339 (Insufficient Precision/Accuracy) · CWE-682 (Incorrect Calculation)
- **المكان:** `supabase/migrations/20260716010000_…sql:315,388` · `frontend/modules/salaries/hooks/useSalaryPersistence.ts:154,429` · `frontend/modules/salaries/hooks/useSalaryTable.ts:12` · `frontend/modules/salaries/components/PayslipModal.tsx:54`
- **الوصف:** الجدول أعلاه.

- **سيناريو حدوث المشكلة (ملموس بالأرقام):**

  موظف: أجر منصات `base = 4000` · علاوة `allowances = 500` · خصم مخالفات `violations = 200` · خصم سلفة `advance = 500` · خصم يدوي `manual = 300`.

  | الخطوة | الرقم الظاهر/المحفوظ |
  |---|---|
  | المعاينة (RPC رقم ١) | `4000 − 0 − 500 = 3500` |
  | الجدول (رقم ٤) | `(4000 + 500) − (200 + 500 + 300) = 3500` |
  | المستخدم يعتمد الصف (رقم ٣) ⇒ يُحفظ | `max(4000 + 500 − 1000, 0) = 3500` ✅ |
  | لاحقًا: مسؤول آخر يضغط «احسب الشهر» (رقم ٢) ⇒ يُكتب فوقه | `max(4000 − 0 − 500 − 500 − 300, 0) = 2700` |
  | ماذا صار في `salary_records`؟ | `net_salary = 2700` · `attendance_deduction = 0` · `allowances = 500` (لم تُمس) · `is_approved` لا يزال `true` |
  | ما يظهر في لوحة التحكم والتقارير | **2700** (تقرأ العمود مباشرة) |
  | ما يظهر في كشف الراتب المطبوع (رقم ٥) | **3500** (يحسب من `sheet_snapshot`) |

  ⇒ **فرق ٨٠٠ ريال بين كشف الراتب المُعطى للموظف والمبلغ المُسجَّل في النظام**، والصف يبدو معتمدًا من مسؤول بتاريخ محدد.

- **الأثر المحتمل:**
  - صرف مبلغ يخالف السجل، أو تسجيل مبلغ يخالف المصروف — في كل الحالتين **عدم توازن محاسبي**.
  - تقارير لوحة التحكم وتكلفة الرواتب الشهرية (`pl_records.cost_salaries`) مبنية على رقم قد لا يطابق ما صُرف.
  - ملف WPS (`useWpsExport.ts:94` يستخدم `c.netSalary` أي الصيغة رقم ٥) قد يحوّل مبلغًا مختلفًا عن المسجَّل.
  - استحالة التسوية: لا يمكن معرفة أي رقم «الصحيح» لأن كل صيغة صحيحة داخليًا.
  - **العلاوات (`allowances`) غائبة كليًا من صيغة المحرك** ⇒ أي إعادة حساب تُسقط العلاوة من الصافي مع بقائها مسجّلة في عمودها.

- **طريقة إعادة الإنتاج:**
  1. في بيئة اختبار، أنشئ موظفًا بطلبات تُنتج `base = 4000`.
  2. أضف علاوة ٥٠٠ وخصم مخالفات ٢٠٠ من واجهة الرواتب، واعتمد الصف.
  3. سجّل `SELECT net_salary, allowances, attendance_deduction FROM salary_records …`.
  4. اضغط «احسب رواتب الشهر».
  5. أعد نفس الاستعلام — قارن.

- **الإصلاح المقترح (على مراحل — لا يُنفَّذ دفعة واحدة):**

  **المرحلة ١ (فورية، بلا كسر): إثبات وقياس الانحراف.**
  استعلام تشخيصي يكشف حجم المشكلة في الإنتاج قبل أي تغيير:
  ```sql
  -- الصفوف التي لا يطابق فيها net_salary مجموع مكوّناته
  SELECT employee_id, month_year, base_salary, allowances,
         attendance_deduction, external_deduction, advance_deduction, manual_deduction,
         net_salary,
         GREATEST(base_salary + allowances
                  - attendance_deduction - external_deduction
                  - advance_deduction - manual_deduction, 0) AS recomputed,
         net_salary - GREATEST(base_salary + allowances
                  - attendance_deduction - external_deduction
                  - advance_deduction - manual_deduction, 0) AS drift
    FROM public.salary_records
   WHERE net_salary <> GREATEST(base_salary + allowances
                  - attendance_deduction - external_deduction
                  - advance_deduction - manual_deduction, 0)
   ORDER BY abs(net_salary - GREATEST(base_salary + allowances
                  - attendance_deduction - external_deduction
                  - advance_deduction - manual_deduction, 0)) DESC;
  ```
  **هذا الاستعلام هو أول ما يجب تشغيله** — يحدّد عدد الصفوف المتأثرة وحجم الفرق المالي.

  **المرحلة ٢: توحيد الصيغة في مكان واحد داخل قاعدة البيانات.**
  عمود محسوب مُخزَّن يجعل الانحراف مستحيلًا بنيويًا:
  ```sql
  -- 1) الصيغة الواحدة المتفق عليها، كعمود محسوب
  ALTER TABLE public.salary_records
    DROP COLUMN IF EXISTS net_salary_calc;

  ALTER TABLE public.salary_records
    ADD COLUMN net_salary_calc NUMERIC(14,2)
    GENERATED ALWAYS AS (
      GREATEST(
        COALESCE(base_salary, 0) + COALESCE(allowances, 0)
        - COALESCE(attendance_deduction, 0)
        - COALESCE(external_deduction, 0)
        - COALESCE(advance_deduction, 0)
        - COALESCE(manual_deduction, 0)
      , 0)
    ) STORED;

  -- 2) بعد التحقق من تطابق net_salary_calc مع net_salary على كل الصفوف،
  --    يُحوَّل net_salary إلى نفس التعبير المحسوب ويُمنع الكتابة المباشرة عليه.
  ```
  وتصحيح صيغة المحرك لتشمل العلاوات وخصم الحضور:
  ```sql
  -- داخل calculate_salary_for_employee_month
  SELECT COALESCE(SUM(sr.allowances), 0) INTO v_allowances
    FROM public.salary_records sr
   WHERE sr.employee_id = p_employee_id AND sr.month_year = p_month_year;
  -- ← يحفظ العلاوة القائمة بدل إسقاطها

  v_net := GREATEST(
    COALESCE(v_platform_pay.base_salary, 0)
      + COALESCE(v_allowances, 0)
      - v_attendance_deduction        -- انظر W-044: يجب أن يُحسب فعلًا
      - v_external_deduction
      - v_advance_deduction
      - COALESCE(p_manual_deduction, 0)
  , 0);
  ```

  **المرحلة ٣: منع الواجهة من كتابة `net_salary`.**
  الواجهة تحسب للعرض فقط؛ الحفظ يمرّ عبر RPC واحدة تكتب المكوّنات، والصافي يُحسب في قاعدة البيانات:
  ```ts
  // بدل writeSalaryRecordWithVersionCheck(...{ net_salary: netSalary })
  await callServerFunction('salary-approve', {
    employee_id: row.employeeId,
    month_year: selectedMonth,
    allowances: totalAdditions,
    attendance_deduction: row.violations,
    manual_deduction: manualDeduction,
    manual_deduction_note: row.manualDeductionNote,
    payment_method: row.paymentMethod,
    expected_version: row.dbVersion,      // تحقّق التعارض يبقى
  });
  // الخلفية تحسب base/external/advance من المحرك، وقاعدة البيانات تحسب net
  ```

  **المرحلة ٤: توحيد صيغة العرض.**
  دالة واحدة مُصدَّرة من `salaryDomain.ts` يستوردها الجدول وكشف الراتب وWPS، مع أرضية `Math.max(…, 0)` في كلها — لإصلاح غياب الأرضية في الصيغتين ٤ و٥.

- **اختبار يمنع رجوع المشكلة (الأهم في هذا التقرير):**
  ```ts
  // modules/salaries/lib/netSalary.test.ts — اختبار تكافؤ بين الطبقات
  import { computeNetSalary } from '@modules/salaries/lib/netSalary';

  const CASES = [
    { base: 4000, allowances: 500, attendance: 200, external: 0,   advance: 500, manual: 300, expected: 3500 },
    { base: 0,    allowances: 0,   attendance: 0,   external: 0,   advance: 0,   manual: 0,   expected: 0    },
    { base: 100,  allowances: 0,   attendance: 0,   external: 0,   advance: 500, manual: 0,   expected: 0    }, // أرضية
    { base: 4000, allowances: 0,   attendance: 0,   external: 4000, advance: 0,  manual: 0,   expected: 0    },
  ];

  it.each(CASES)('single formula: %o', (c) => {
    expect(computeNetSalary(c)).toBe(c.expected);
  });

  // وأهم اختبار: التكافؤ مع قاعدة البيانات
  it('browser formula matches the DB generated column for every case', async () => {
    for (const c of CASES) {
      const dbNet = await queryDbNetSalary(c);      // على قاعدة اختبار
      expect(computeNetSalary(c)).toBe(dbNet);
    }
  });
  ```
  ⚠️ ملاحظة على التغطية: `salaryDomain.test.ts` فيه ١٠٠٨ أسطر اختبار **ولم يلتقط هذا الانحراف**، لأنه يختبر بناء الصفوف لا تكافؤ الصيغ. و`useSalaryPersistence.ts` و`useSalaryTable.ts` و`PayslipModal.tsx` **بلا أي تغطية إطلاقًا** (من `16_COMMANDS_AND_RESULTS.md` §٥).

- **هل الإصلاح قد يسبب Breaking Change؟** **نعم، وبقوة.** توحيد الصيغة سيغيّر أرقامًا محفوظة. لذا:
  1. لا تُطبَّق المرحلة ٢ قبل تشغيل استعلام التشخيص وموافقة مالك المشروع على قيمة الانحراف.
  2. الصفوف التاريخية المعتمدة/المصروفة **لا يجوز تعديلها بأثر رجعي** — تُترك كما هي مع علم `legacy_formula = true`، ويُطبَّق التوحيد على الشهور الجديدة فقط.
  3. الرجوع: `net_salary` يبقى عمودًا عاديًا في المرحلة ٢ (مع عمود محسوب موازٍ للمقارنة) قبل أي تحويل نهائي.

- **ملفات مرتبطة:** `frontend/services/salaryService.ts:396-546` · `frontend/modules/salaries/hooks/useSalaryIO.ts:46` · `frontend/modules/salaries/lib/wpsExport.ts` · `frontend/services/dashboardService.ts:385,419` · `supabase/migrations/20260706100000_fix_salary_engine_insert_columns.sql`

---

## ٢. 🔴 [W-044] خصم الحضور لا يُحسب في المحرك إطلاقًا — متغيّر ميت منذ ١٣ إصدارًا

- **التصنيف:** Business Logic / Bug
- **الخطورة:** **High**
- **الأولوية:** **P0**
- **الثقة:** Confirmed (بحث شامل في كل نسخ الدالة)
- **المكان:** `supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql:356,389,416`

### الدليل

في التعريف الفعّال، المتغيّر يُعرَّف بصفر ثم يُستخدم مرتين ولا يُسنَد إليه شيء أبدًا:

```
$ grep -n "v_attendance_deduction" supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql
356:  v_attendance_deduction NUMERIC := 0;      ← التعريف
389:      - v_attendance_deduction              ← الاستخدام في صيغة الصافي
416:    v_attendance_deduction,                 ← الاستخدام في INSERT
```

لا سطر ثالث. لا `SELECT … INTO v_attendance_deduction` ولا `v_attendance_deduction := …`.

### تحقّق تاريخي — وتصحيح لفرضية أولية عندي

فحصت الـ ١٧ migration التي تذكر المتغيّر. أول قراءة أوحت بأنه «انحدار» (أربع نسخ قديمة فيها إسناد، والبقية لا). **لكن الفحص الدقيق يدفع ذلك:** الإسناد في النسخ القديمة كان حرفيًا:

```sql
-- supabase/migrations/20260327113000_fix_salary_employee_id_ambiguity.sql:82
  v_attendance_deduction := 0;
```

⇒ إسناد صفر صريح. أي أن **خصم الحضور لم يُحسب في المحرك في أي إصدار على الإطلاق** — من `20260324200000` (أول نسخة) حتى اليوم. ليس انحدارًا بل ميزة لم تُنفَّذ في المحرك قط، مع بقاء عمودها وبنيتها التحتية كاملة.

### البنية التحتية الموجودة بلا استخدام

| المكوّن | الحالة |
|---|---|
| عمود `salary_records.attendance_deduction NUMERIC(10,2)` | ✅ موجود |
| جدول `attendance` بسياسات RLS كاملة | ✅ موجود |
| جدول `attendance_status_configs` (إعدادات حالات الحضور) | ✅ موجود |
| وحدة `modules/attendance` كاملة + صفحة + مكوّنات | ✅ موجودة |
| مسار `/attendance` بصلاحية مستقلة | ✅ موجود |
| حقل «المخالفات» في جدول الرواتب (`row.violations`) | ✅ موجود ويُحفظ |
| **حسابه في محرك الرواتب** | ❌ **غير موجود** |

### الأثر المحتمل

- **كل خصم حضور/غياب يُدخله المستخدم يُمحى إلى صفر بأول إعادة حساب** — لأن المحرك يكتب `attendance_deduction = 0` في `DO UPDATE` (تفاعل مباشر مع W-021).
- المنشأة تعتقد أن لديها نظام خصم غياب آلي مربوط بجدول الحضور. الواقع أن الخصم **يدوي بالكامل** ومعرّض للمحو.
- تشغيل «احسب رواتب الشهر» على شهر أُدخلت فيه خصومات غياب = **رفع رواتب كل من عليه خصم غياب**، بصمت.

### الإصلاح المقترح

قرار عمل أولًا، ثم تنفيذ. **يجب سؤال مالك المشروع:** هل خصم الغياب آلي (يُحسب من `attendance`) أم يدوي (يُدخله المستخدم)؟

**إن كان آليًا** — يُحسب في المحرك:
```sql
-- داخل calculate_salary_for_employee_month، قبل حساب v_net
SELECT COALESCE(SUM(
         CASE WHEN asc_cfg.deduction_amount IS NOT NULL
              THEN asc_cfg.deduction_amount
              ELSE 0 END), 0)
  INTO v_attendance_deduction
  FROM public.attendance a
  LEFT JOIN public.attendance_status_configs asc_cfg ON asc_cfg.status = a.status
 WHERE a.employee_id = p_employee_id
   AND to_char(a.date, 'YYYY-MM') = p_month_year;
```
> ⚠️ الأعمدة المستخدمة أعلاه (`attendance_status_configs.deduction_amount`, `attendance.status`) **افتراضية — يجب التحقق من أسمائها الفعلية** قبل التنفيذ. لم أقرأ تعريف `attendance_status_configs` في هذه المرحلة.

**إن كان يدويًا** — يُحفظ من محو المحرك:
```sql
  ON CONFLICT ON CONSTRAINT salary_records_employee_id_month_year_key
  DO UPDATE SET
    …
    -- لا تمحُ خصمًا يدويًا أدخله مستخدم
    attendance_deduction = public.salary_records.attendance_deduction,
    …
```
مع حذف المتغيّر الميت وتوثيق أن الحقل يدوي.

### اختبار يمنع الرجوع

```sql
-- إن كان آليًا: خصم الغياب يُحسب فعلًا
INSERT INTO public.attendance (employee_id, date, status) VALUES ('<emp>', '2026-07-05', 'absent');
SELECT attendance_deduction FROM public.calculate_salary_for_employee_month('<emp>','2026-07','cash',0,NULL);
-- متوقّع > 0

-- إن كان يدويًا: خصم الغياب يصمد أمام إعادة الحساب
UPDATE public.salary_records SET attendance_deduction = 200
 WHERE employee_id='<emp>' AND month_year='2026-07';
SELECT public.calculate_salary_for_employee_month('<emp>','2026-07','cash',0,NULL);
SELECT is((SELECT attendance_deduction FROM public.salary_records
            WHERE employee_id='<emp>' AND month_year='2026-07'), 200::numeric,
          'manual attendance deduction must survive recalculation');
```

---

## ٣. 🔴 [W-045] `daily_shifts` و`app_hybrid_rules` يُترجَمان مباشرة إلى مبالغ — وكلاهما مفتوح للكتابة

هذا **إتمام لـ W-015 و W-016** في `04_SUPABASE_RLS_AUDIT_AR.md`. هناك كانت الخطورة موسومة «تحتاج تأكيدًا بالقراءة». **القراءة أُنجزت والتأكيد حصل.**

### الدليل ١ — كل صف في `daily_shifts` = مال

```sql
-- calculate_employee_platform_pay:78-92
SELECT COUNT(*)::INTEGER
INTO v_app_shift_days
FROM public.daily_shifts ds
WHERE ds.employee_id = p_employee_id
  AND ds.app_id = v_app.app_id
  AND ds.date BETWEEN v_start AND v_end
  AND ds.hours_worked > 0;

v_monthly_amount := COALESCE(v_app.monthly_amount, 0);
IF v_monthly_amount > 0 AND v_app_shift_days > 0 THEN
  v_app_earnings := ROUND((v_monthly_amount / c_days_per_month) * v_app_shift_days);
END IF;
```

⇒ كل صف بـ `hours_worked > 0` يضيف `monthly_amount / 30` ريالًا. وسياسة `daily_shifts` للإدراج هي `is_active_user(auth.uid())` وحدها.

**سيناريو الاستغلال المكتمل:** مستخدم بأي دور نشط (حتى `viewer`) يُدرج ٣٠ صفًا في `daily_shifts` لموظف على منصة `shift` بـ `monthly_amount = 3000` ⇒ يضيف **٣٠٠٠ ريال** إلى راتب ذلك الموظف. وقيد `UNIQUE(employee_id, app_id, date)` ✅ يمنع التكرار في نفس اليوم لكن لا يمنع تعبئة كل أيام الشهر. والحذف مفتوح كذلك ⇒ يستطيع تصفير راتب دوام موظف آخر.

### الدليل ٢ — `app_hybrid_rules.shift_rate` = مال مباشر

```sql
-- calculate_employee_platform_pay:126-129
IF v_hours_worked IS NOT NULL AND v_hours_worked > 0 THEN
  v_app_earnings := v_app_earnings + v_hybrid_rule.shift_rate;
  v_app_shift_days := v_app_shift_days + 1;
```

⇒ `shift_rate` تُضاف حرفيًا لكل يوم عمل. وسياسة `app_hybrid_rules` للتحديث `is_active_user(auth.uid())` وحدها ⇒ **أي مستخدم نشط يستطيع مضاعفة `shift_rate` فيرتفع راتب كل الموظفين على تلك المنصة**. وهذا أخطر من W-015 لأن أثر التعديل الواحد **جماعي** لا فردي.

### تحديث الخطورة

| المعرّف | الخطورة قبل التأكيد | بعد التأكيد |
|---|---|---|
| W-015 (`daily_shifts`) | High (يحتاج تأكيدًا) | **High — Confirmed** كمسار تلاعب مالي مباشر |
| W-016 (`app_hybrid_rules`) | Medium–High | **High — Confirmed** · أثر جماعي |

الإصلاحات المقترحة في `04` تبقى صحيحة، وترتفع أولويتهما إلى **P0**.

---

## ٤. 🟠 نتائج أخرى في المحرك

### [W-046] المعاينة لا تُظهر ما سيُحفظ — بفارق ثلاثة بنود

- **الخطورة:** High · **الأولوية:** P1 · **الثقة:** Confirmed
- **الوصف:** `preview_salary_for_month:315` يحسب `net_salary := GREATEST(base_salary - external_deduction - advance_deduction, 0)`. أي أن المعاينة **لا تعرف** بالعلاوات ولا بخصم الحضور ولا بالخصم اليدوي. والقيمة تُعاد للواجهة في حقل اسمه `net_salary` — فأي مستهلك يظن أنه الصافي.
- **عامل تخفيف:** الواجهة **لا تستخدم** `preview.net_salary` للعرض (تحسب صيغتها رقم ٤ من المكوّنات)، وتستخدم من المعاينة `base_salary` و`platform_breakdown` و`external_deduction` و`advance_deduction`. تحقّقت من ذلك في `salaryDomain.ts:559-570`. ⇒ **لا خطأ عرض حاليًا**، لكن الحقل قنبلة موقوتة: أول من يستخدمه بحسن نية سيعرض رقمًا خاطئًا.
- **الإصلاح:** إمّا إكمال الصيغة في المعاينة لتطابق الصيغة الموحّدة، أو **إعادة تسمية الحقل** إلى `partial_net_excluding_manual_and_attendance` ليكون الالتباس مستحيلًا. الثاني أسرع وأكثر أمانًا.

### [W-047] `GREATEST(…, 0)` يُسقط المديونية بصمت

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** Confirmed
- **المكان:** `20260716010000…sql:315,388` + `useSalaryPersistence.ts:154,429`
- **الوصف:** إن تجاوزت الخصومات الأجر (سلفة كبيرة + مخالفات)، الصافي يُثبَّت على صفر. **المبلغ الفائض يتبخّر** — لا يُنقل للشهر التالي ولا يُسجَّل كمديونية.
- **سيناريو:** أجر ١٠٠٠ · قسط سلفة ١٥٠٠ ⇒ الصافي صفر، و٥٠٠ ريال من القسط **لم تُستوفَ ولم تُسجَّل**. وحالة القسط تبقى `pending` (المحرك لا يغيّرها) فسيُخصم كاملًا الشهر القادم أيضًا ⇒ إمّا خصم مزدوج أو ضياع دائم، حسب ما يفعله مسار تحديث الأقساط.
- **⚠️ يحتاج تأكيدًا:** لم أتحقق بعد من الكود الذي ينقل حالة القسط من `pending` إلى `deducted` (هل هو في `useSalaryPersistence` أم trigger؟). سيُحسم في المرحلة ٦.
- **الإصلاح المقترح:** عمود `carried_over_debt NUMERIC(14,2)` على `salary_records` يستقبل الفائض، وخصمه في الشهر التالي — أو على الأقل تسجيله وإظهاره في الواجهة بدل إسقاطه.

### [W-048] `ROUND()` بلا منازل عشرية يُقرّب أجر الدوام إلى ريال صحيح

- **الخطورة:** Low–Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **المكان:** `20260716010000…sql:90`
- **الدليل:** `v_app_earnings := ROUND((v_monthly_amount / c_days_per_month) * v_app_shift_days);`
  `ROUND(numeric)` بوسيط واحد يُقرّب إلى **عدد صحيح**. بينما `salary_records.base_salary` من نوع `NUMERIC(10,2)` وأجر الطلبات (`calculate_order_salary_for_app`) يُحتمل أن يحتفظ بالهللات.
- **مثال:** `monthly_amount = 3000` · `shift_days = 7` ⇒ `3000/30*7 = 700` بالضبط (لا فرق). لكن `monthly_amount = 3100` · `shift_days = 7` ⇒ `723.333…` تُقرَّب إلى `723` — فقدان ٠.٣٣ ريال. تراكميًا على ١٠٠٠ موظف × ١٢ شهرًا = مئات الريالات وفرق مستمر بين مجموع البنود والصافي.
- **الإصلاح:** `ROUND(…, 2)` توحيدًا مع دقة العمود، وتوثيق سياسة التقريب صريحًا (نصف لأعلى؟ بنكي؟) — يرتبط بـ W-023 في `05`.

### [W-049] حلقة داخل حلقة يوميًا: N+1 داخل قاعدة البيانات

- **الخطورة:** Medium (أداء) · **الأولوية:** P1 · **الثقة:** Confirmed
- **المكان:** `20260716010000…sql:113-159`
- **الوصف:** مسار المنصات المختلطة (`hybrid`) يمرّ على أيام الشهر واحدًا واحدًا:
  ```sql
  FOR v_day IN
    SELECT generate_series(v_start, v_end, '1 day'::INTERVAL)::DATE AS day_date
  LOOP
    SELECT ds.hours_worked INTO v_hours_worked FROM public.daily_shifts ds WHERE …;   -- استعلام ١
    IF … ELSIF v_hybrid_rule.fallback_to_orders THEN
      SELECT COALESCE(SUM(d.orders_count), 0) INTO v_day_orders FROM public.daily_orders d WHERE …;  -- استعلام ٢
      … SELECT earnings FROM public.calculate_order_salary_for_app(…)                  -- استعلام ٣ (دالة)
  ```
  ⇒ حتى **٣ × ٣١ = ٩٣ استعلامًا لكل منصة مختلطة لكل موظف**.
- **حساب التوسّع:** `preview_salary_for_month` يمرّ على **كل** الموظفين النشطين ويستدعي `calculate_employee_platform_pay` لكل واحد. مع ١٠٠٠ موظف ومنصتَين مختلطتَين: `1000 × 2 × 93 ≈ 186,000` استعلامًا في نداء واحد للمعاينة. وهذا يُستدعى عند كل فتح لصفحة الرواتب.
- **الإصلاح:** استبدال الحلقة اليومية بتجميع مجموعي واحد:
  ```sql
  WITH days AS (SELECT generate_series(v_start, v_end, '1 day')::DATE AS d),
  shift_days AS (
    SELECT d, ds.hours_worked FROM days
    LEFT JOIN public.daily_shifts ds
      ON ds.employee_id = p_employee_id AND ds.app_id = v_app.app_id AND ds.date = d
  )
  SELECT
    COUNT(*) FILTER (WHERE hours_worked > 0)                       AS shift_days,
    COALESCE(SUM(CASE WHEN hours_worked > 0 THEN v_hybrid_rule.shift_rate END), 0) AS shift_earnings
  FROM shift_days;
  ```
  ومعالجة أيام الرجوع للطلبات بتجميع واحد كذلك. تفصيل الأداء في `10_PERFORMANCE_AUDIT_AR.md`.

### [W-050] «الصفر الصامت» — تصحيح وتوضيح لـ W-003

في `01_ARCHITECTURE_REVIEW_AR.md` سجّلت W-003 («الصفر الصامت» عند غياب مقياس المعاينة) واقترحت وسم الحالة بـ `calculationMissing: orders > 0`. **قراءة المحرك تكشف تعقيدًا يجب الانتباه له عند التنفيذ:**

في مخططات الرواتب المُجمَّعة (grouped schemes)، عندما تتشارك عدة منصات نفس `scheme_id`، يُدفع المخطط **مرة واحدة** ويأخذ باقي المنصات صفرًا صريحًا:

```sql
-- calculate_employee_platform_pay:201-210
IF v_scheme_total_orders > 0
  AND NOT (v_app.scheme_id = ANY(v_paid_order_scheme_ids)) THEN
  … v_app_earnings := earnings … ;
  v_paid_order_scheme_ids := array_append(v_paid_order_scheme_ids, v_app.scheme_id);
ELSE
  v_app_earnings := 0;      -- ← صفر مقصود وصحيح
END IF;
```

⇒ حالة «طلبات > 0 وأجر = 0» **مشروعة تمامًا** في هذا السياق. لذا:

- ✅ **صياغة W-003 الأصلية صحيحة** لأن الشرط يقع في فرع «`previewMetric` **غائب** تمامًا» — والمحرك في حالة المخطط المُجمَّع **يُرجع** مقياسًا (بأجر صفر). فلا تضارب.
- ⚠️ **تحذير للمنفّذ:** لا تُوسَّع القاعدة إلى «`orders > 0 && salary === 0` ⇒ خطأ» على مستوى الجدول، فذلك سيُنتج تحذيرات كاذبة على كل المخططات المُجمَّعة. التمييز الصحيح هو **غياب المفتاح** في `platform_breakdown` لا قيمة الأجر.
- ملاحظة إضافية: المحرك يُدرج المنصة في `platform_breakdown` فقط إذا `v_app_orders > 0 OR v_app_shift_days > 0 OR v_app_earnings > 0` (`:232`). فمنصة بلا نشاط تُحذف من المخرَج ⇒ الواجهة تدخل مسار الاحتياطي بصفر — **وهذا صحيح ومطلوب**. المشكلة الحقيقية في W-003 هي الحالة التي فيها نشاط ومع ذلك يغيب المفتاح (فشل جزئي في الـ RPC).

---

## ٥. ✅ ما هو محكم في المحرك (تحقّقت منه)

| # | الضابط | الدليل |
|---|---|---|
| 1 | **لا تكرار لسجل الراتب** | `UNIQUE(employee_id, month_year)` + `ON CONFLICT ON CONSTRAINT … DO UPDATE` |
| 2 | **صلاحيات التنفيذ مقصورة على `service_role`** | `REVOKE ALL … FROM PUBLIC, anon, authenticated` + `GRANT EXECUTE … TO service_role` على الدوال الثلاث |
| 3 | **بوابة دور على الخلفية** | `handlers.js:114` — `admin` أو `finance` فقط |
| 4 | **تحقّق مدخلات صارم** | Zod `discriminatedUnion` + `.strict()` + `manual_deduction` مقيّد `0..1,000,000` و`.finite()` |
| 5 | **حدّ معدّل fail-closed** | `enforce_rate_limit('salary_engine_…', 30, 60)` — يرفض عند خطأ الفحص |
| 6 | **`SET search_path`** على الدوال الثلاث | `SET search_path TO public` |
| 7 | **التحقق من وجود الموظف** قبل الحساب | `RAISE EXCEPTION 'Employee not found'` (`:363-365`) |
| 8 | **منع الدفع المزدوج للمخطط المُجمَّع** | `v_paid_order_scheme_ids` (`:201,208`) — منطق مدروس |
| 9 | **استثناء الطلبات الملغاة** | `AND (d.status IS NULL OR d.status <> c_cancelled)` في كل استعلام طلبات |
| 10 | **قيد تفرّد على الدوام** | `daily_shifts_unique_employee_app_date UNIQUE(employee_id, app_id, date)` ⇒ `SELECT INTO` حتمي |
| 11 | **ثوابت مركزية بدل أرقام سحرية** | `_const_payment_cash()` · `_const_days_per_month()` · `_const_order_cancelled()` … |
| 12 | **حماية التحرير المتزامن** | عمود `version` + `writeSalaryRecordWithVersionCheck` (`useSalaryPersistence.ts`) |
| 13 | **`snapshotStale`** يكشف تغيّر الطلبات بعد الاعتماد | `salaryDomain.ts:519-523` |
| 14 | **بنية لقطات القواعد قائمة** | `scheme_month_snapshots` · `salary_month_snapshots` · `capture_salary_month_snapshot()` |
| 15 | **`sheet_snapshot`** يحفظ ما اعتُمد فعلًا | `useSalaryPersistence.ts:251` — وهو ما يجعل كشف الراتب مطابقًا للحظة الاعتماد |

---

## ٦. فصل الصلاحيات: من يحسب، من يعتمد، من يصرف

| العملية | من يستطيع؟ | الضابط | التقييم |
|---|---|---|---|
| **الحساب / المعاينة** | `admin` · `finance` | `handlers.js:114` + RLS | ✅ |
| **الاعتماد** (`is_approved = true`) | `admin` · `finance` | RLS على `salary_records` UPDATE — **نفس** الأدوار | 🔴 **لا فصل** |
| **إلغاء الاعتماد** | `admin` · `finance` | نفس الأدوار | 🔴 **لا فصل** |
| **تعديل راتب معتمد** | `admin` · `finance` | لا حاجز إطلاقًا (W-021) | 🔴 |
| **الصرف** | لا حالة في النظام | لا عمود `is_paid` مستقل عن `is_approved`… | ⚠️ يحتاج تحقّقًا |

### [W-051] لا فصل صلاحيات بين إعداد الراتب واعتماده

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** Confirmed
- **الوصف:** المستخدم نفسه الذي يحسب الراتب يستطيع اعتماده وتعديله بعد الاعتماد وإلغاء اعتماده — كل ذلك بدور `finance` واحد. لا مبدأ «أربع عيون» (four-eyes) في أي موضع من الدورة المالية.
- **الدليل:** `useSalaryPersistence.ts:245-248` — الواجهة تكتب `is_approved: true` و`approved_by: user?.id` **في نفس العملية** التي تكتب فيها المبلغ. أي أن الحاسب والمعتمد هما نفس الشخص بحكم التصميم.
- **الأثر:** موظف مالي واحد يستطيع منفردًا تعديل راتب أي موظف واعتماده. ولا يوجد سجل «طلب اعتماد» ولا موافقة ثانية. وسجل التدقيق يرصد لكن لا يمنع.
- **الإصلاح المقترح:** فصل الحالتين: `calc_status = 'calculated'` (يضعها من يحسب) ثم `is_approved` تتطلب دورًا/صلاحية مختلفة (`salaries.approve`)، مع فرضه في RLS:
  ```sql
  DROP POLICY IF EXISTS "unified_update_policy" ON public.salary_records;
  -- سياسة عامة للتعديل قبل الاعتماد
  CREATE POLICY "salary_update_unapproved" ON public.salary_records FOR UPDATE
    USING  ( is_active_user(auth.uid()) AND NOT is_approved
             AND ( has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'finance'::app_role) ) )
    WITH CHECK ( is_active_user(auth.uid()) AND NOT is_approved
             AND ( has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'finance'::app_role) ) );
  -- الاعتماد يتطلب صلاحية منفصلة
  CREATE POLICY "salary_approve" ON public.salary_records FOR UPDATE
    USING  ( is_active_user(auth.uid()) AND has_permission('salaries','approve') )
    WITH CHECK ( is_active_user(auth.uid()) AND has_permission('salaries','approve') );
  ```
  ⚠️ **قرار عمل:** الفصل يعني أن منشأة صغيرة بموظف مالي واحد لن تستطيع إكمال الدورة. يجب سؤال المالك: هل الفصل مطلوب تنظيميًا؟ إن نعم، تُضاف صلاحية `salaries.approve` وتُمنح لشخص مختلف.
- **مرتبط بـ:** W-021 (تعديل المعتمد) — الإصلاحان يُنفَّذان معًا لأن الحاجز الأول شرط لفاعلية الثاني.

---

## ٧. مجموعة حالات الاختبار (Golden Test Cases)

مصمَّمة لتُشغَّل على بيئة اختبار. الغرض: تثبيت السلوك الصحيح قبل أي إصلاح، وكشف الفروق بين الطبقات.

### ٧.١ الحالات الطبيعية

| # | السيناريو | المدخلات | المتوقّع (بعد التوحيد) |
|---|---|---|---|
| N1 | منصة طلبات واحدة، مخطط شرائحي | 300 طلب · شريحة تعطي 4000 | `base=4000` · `net=4000` |
| N2 | منصة دوام، شهر كامل | `monthly_amount=3000` · 30 يومًا | `base=3000` · `shift_days=30` |
| N3 | منصة دوام، نصف شهر | `monthly_amount=3000` · 15 يومًا | `base=1500.00` (لا `1500`) |
| N4 | منصتان بمخططين مختلفين | 200 + 100 طلب | مجموع الأجرين · `platform_breakdown` عنصران |
| N5 | منصتان بنفس المخطط (مُجمَّع) | 200 + 100 طلب · نفس `scheme_id` | المخطط يُحسب على **300** ويُدفع **مرة واحدة**؛ الثانية بأجر 0 و`orders>0` |
| N6 | مختلطة مع قاعدة: أيام دوام + أيام طلبات | 10 أيام دوام · 20 يومًا بطلبات | `shift_rate×10` + أجر طلبات الـ 20 يومًا |
| N7 | راتب كامل بكل البنود | `base=4000` · علاوة 500 · حضور 200 · خارجي 100 · سلفة 500 · يدوي 300 | `net = 3400` |

### ٧.٢ الحالات الحدّية

| # | السيناريو | المتوقّع |
|---|---|---|
| E1 | صفر طلبات وصفر دوام | `base=0` · `net=0` · المنصة **غائبة** من `platform_breakdown` |
| E2 | موظف بلا أي منصة مرتبطة | `base=0` · `platform_breakdown=[]` · بلا استثناء |
| E3 | الخصومات > الأجر | `net=0` **و** الفائض مُسجَّل (W-047) لا مُسقَط |
| E4 | منصة دوام بـ `monthly_amount = 0` | `earnings=0` · `shift_days` صحيح |
| E5 | منصة مختلطة بلا قاعدة (`app_hybrid_rules` فارغ) | رجوع إلى حساب الطلبات · `calculation_method = orders_fallback` |
| E6 | شهر فبراير في سنة كبيسة | 29 يومًا · `v_end` صحيح |
| E7 | شهر ديسمبر (حدّ السنة) | `v_end = 31 ديسمبر` لا يتخطّى للسنة التالية |
| E8 | كل الطلبات ملغاة (`status = cancelled`) | `total_orders=0` · `base=0` |
| E9 | `hours_worked = 0` في `daily_shifts` | **لا** يُحتسب يوم دوام |
| E10 | `hours_worked` سالبة | يجب أن تُرفض بقيد `CHECK` — **حاليًا لا قيد** (W-024) |
| E11 | موظف حالته ليست `active` | مُستثنى من `preview_salary_for_month` (`WHERE e.status = c_active`) |
| E12 | منصة `is_active = false` | مُستثناة من الحلقة (`WHERE a.is_active IS TRUE`) |

### ٧.٣ الحالات الخاطئة (يجب أن تفشل بوضوح)

| # | السيناريو | المتوقّع |
|---|---|---|
| F1 | `employee_id` غير موجود | `RAISE EXCEPTION 'Employee not found'` ✅ (موجود) |
| F2 | `month_year = '2026-13'` | يُرفض في Zod (`monthSchema`) ✅ |
| F3 | `month_year = 'abc'` | يُرفض في Zod ✅ · وعلى مستوى القاعدة **لا قيد** (W-024) |
| F4 | `manual_deduction = -100` | يُرفض في Zod (`.min(0)`) ✅ |
| F5 | `manual_deduction = Infinity` | يُرفض في Zod (`.finite()`) ✅ |
| F6 | استدعاء الـ RPC مباشرة بمفتاح anon | `permission denied` ✅ (`REVOKE`) |
| F7 | مستخدم بدور `operations` يستدعي المحرك | 403 ✅ (`handlers.js:114`) |
| F8 | حقل إضافي في الـ payload | يُرفض (`.strict()`) ✅ |

### ٧.٤ حالات التكرار والتزامن

| # | السيناريو | المتوقّع | الحالة الآن |
|---|---|---|---|
| C1 | استدعاء الحساب مرتين متتاليتين | صف واحد · نفس القيم | ✅ مضمون بـ upsert |
| C2 | ٣٠ استدعاءً في ٦٠ ثانية | كلها تنجح · صف واحد | ✅ |
| C3 | الاستدعاء ٣١ في نفس الدقيقة | 429 | ✅ |
| C4 | إعادة تحميل الصفحة أثناء الحساب | لا صف مكرّر ولا حالة جزئية | ✅ (الـ RPC ذرّية) |
| C5 | مستخدمان يعتمدان نفس الصف معًا | الثاني يُرفض بتعارض إصدار | ✅ `writeSalaryRecordWithVersionCheck` |
| C6 | **إعادة حساب شهر فيه صفوف معتمدة** | **يجب أن تُتخطَّى** | 🔴 **تُكتب فوقها** (W-021) |
| C7 | **إعادة الحساب بعد إدخال خصم يدوي** | الخصم يصمد | 🔴 **يُمحى** (W-021) |
| C8 | **إعادة الحساب بعد إدخال خصم حضور** | الخصم يصمد | 🔴 **يُمحى** (W-044) |

### ٧.٥ حالات تكافؤ الطبقات (الأهم — لا توجد اليوم)

| # | الاختبار | الغرض |
|---|---|---|
| P1 | `preview.net_salary` == الصافي المحفوظ لنفس المدخلات | يكشف W-046 |
| P2 | صيغة `useSalaryTable` == صيغة `useSalaryPersistence` | يكشف W-043 (غياب الأرضية) |
| P3 | صيغة كشف الراتب == الصافي المحفوظ | يكشف W-043 |
| P4 | `net_salary` في WPS == `net_salary` في `salary_records` | يمنع تحويل مبلغ خاطئ |
| P5 | `sum(platform_breakdown[].earnings)` == `base_salary` | يكشف انحراف التقريب (W-048) |
| P6 | مجموع `net_salary` للشهر == `pl_records.cost_salaries` | يكشف انحراف التقارير |

---

## ٨. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-043** | خمس صيغ لصافي الراتب · والواجهة تكتب الرقم النهائي مباشرة | **Critical** | **P0** | Confirmed |
| **W-044** | خصم الحضور متغيّر ميت — لم يُحسب في المحرك في أي إصدار | **High** | **P0** | Confirmed |
| **W-045** | تأكيد أن `daily_shifts` و`app_hybrid_rules` مسارا تلاعب مالي مباشر | **High** | **P0** | Confirmed |
| W-046 | المعاينة تُرجع `net_salary` ناقصًا ثلاثة بنود باسم مضلّل | High | P1 | Confirmed |
| W-047 | `GREATEST(…,0)` يُسقط المديونية بصمت | Medium | P1 | Confirmed (الأثر على الأقساط يحتاج تأكيدًا) |
| W-048 | `ROUND()` بلا منازل يُقرّب أجر الدوام إلى ريال صحيح | Low–Medium | P2 | Confirmed |
| W-049 | N+1 داخل قاعدة البيانات: حتى ٩٣ استعلامًا لكل منصة مختلطة لكل موظف | Medium | P1 | Confirmed |
| W-050 | توضيح W-003: «الصفر المشروع» في المخططات المُجمَّعة | — | — | تصحيح توثيقي |
| **W-051** | لا فصل صلاحيات بين الحساب والاعتماد | Medium | P1 | Confirmed |

### أهم ثلاث توصيات من هذه المرحلة

1. **شغّل استعلام التشخيص في §١ فورًا** — قبل أي إصلاح. هو الذي يحوّل «انحراف نظري في الصيغ» إلى رقم مالي معروف.
2. **لا تشغّل «احسب رواتب الشهر» على شهر يحتوي صفوفًا معتمدة** حتى إصلاح W-021 — العملية تمحو خصومات يدوية وخصومات حضور وتُعيد حساب الصافي بلا علاوات.
3. **أصلح W-015/W-016 (RLS) قبل غيرهما** — لأنهما يسمحان بتلاعب مالي من أي حساب نشط، وهما أرخص إصلاحين في القائمة (migration واحدة لكل جدول).
