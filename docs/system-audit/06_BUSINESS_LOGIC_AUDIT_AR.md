# ٠٦ — مراجعة منطق الأعمال

> **الأساس:** قراءة `salaryDomain.ts` و`useSalaryPersistence.ts` والتعريف الفعّال لمحرك الرواتب + الحالة النهائية لسياسات RLS + جرد آلي لطبقة الخدمات.
>
> **نطاق:** منطق الرواتب مُفصَّل في `07` (الأخطر ماليًا) وهذا الملف يغطي بقية الوحدات والحالات الحدّية المشتركة.
>
> **حدود صريحة:** لم أشغّل النظام. الحالات الحدّية أدناه مستنبطة من الكود، والموسومة `Requires Verification` تحتاج تشغيلًا فعليًا لحسمها.

---

## ١. جرد الوحدات وحالة كل منها

| الوحدة | الملفات | RLS على جداولها | نتائج مسجَّلة |
|---|---|---|---|
| **employees** | 18 + `employeeService` | ✅ `has_permission('employees','view')` للقراءة · admin/hr/operations للكتابة | W-022 (CASCADE) |
| **orders** (daily_orders) | 17 + `orderService` | ✅ **الأقوى**: دور + `employee_in_my_company` | W-003 · W-079 |
| **shifts** (daily_shifts) | داخل orders | 🔴 `is_active_user` وحده | **W-015 · W-045** |
| **attendance** | 4 + `attendanceService` | ✅ admin/hr + انتماء | **W-044** (الخصم لا يُحسب) |
| **salaries** | 32 + 5 خدمات | ✅ admin/finance + انتماء | **W-021 · W-043 · W-044 · W-046 · W-047 · W-051** |
| **advances** | 5 + `advanceService` | ✅ admin/finance + انتماء | W-004 · W-047 |
| **finance** | 7 + 3 خدمات | ✅ admin/finance (أُصلح في `20260705000000`) | — |
| **treasury** | داخل finance | ✅ admin/finance | W-001 (مفتاح `treasury` تجميلي جزئيًا) |
| **wallet** | 3 + `walletService` | ✅ admin/finance | **W-001** (`/wallet` محروس بـ `finance`) |
| **fuel** | 8 + `fuelService` | `is_active_user` | — |
| **vehicles** | 13 (في `modules/pages`) | `is_active_user` للقراءة | W-012 · W-085 |
| **maintenance** | 8 + `maintenanceService` | 🟠 SELECT مُبطَل (W-014) | W-014 |
| **violations** | 8 + `violationService` | ✅ admin/finance | — |
| **alerts** | 1 + `alertsService` | 🟠 SELECT مُبطَل (W-014) | W-014 |
| **apps** (platforms) | 9 + `appService` | 🟠 SELECT مُبطَل (W-014) | W-014 |
| **app_hybrid_rules** | داخل apps | 🔴 `is_active_user` وحده | **W-016 · W-045** |
| **settings** | 1 + `settingsHubService` | ✅ admin | — |
| **users & permissions** | `UsersAndPermissions.tsx` (1143س) | ✅ صفّي أو `has_settings_management_access()` | W-028 |
| **dashboard** | 17 + `dashboardService` | يعتمد على جداول غيره | W-002 · W-078 · W-075 |
| **leaves** | ❌ **الوحدة محذوفة** | جدول مقفل بالكامل | ✅ إقفال متعمَّد |
| **performance (HR)** | ❌ **الوحدة محذوفة** | جدول مقفل بالكامل | ✅ إقفال متعمَّد |

### ✅ ملاحظة إيجابية: الميزات الملغاة مُقفلة لا متروكة

`README.md` يذكر وحدتَي `leaves` و`performance` — وهما **غير موجودتين** في الكود. لكن جدولَيهما (`leave_requests` · `hr_performance_reviews`) **مُقفلان بالكامل** بـ migration متعمَّدة وموثَّقة (`20260705120000_lockdown_deprecated_hr_tables.sql`): كل السياسات محذوفة ⇒ RLS يرفض كل شيء.

والتعليق في تلك الـ migration يكشف أن الحالة السابقة كانت سياسة بشرط `true` على دور `public` — أي أن **أي شخص بلا تسجيل دخول كان يقرأ كل البيانات فيهما**، وقد أُصلح. هذا نمط تعامل صحيح مع الميزات الملغاة.

---

## ٢. الحالات الحدّية — فحص منهجي

### ٢.١ الموظف

| الحالة | السلوك المتوقّع | الفعلي | الحكم |
|---|---|---|---|
| حذف موظف مرتبط ببيانات | يُرفض | ⚠️ الواجهة تحذّر · القاعدة **تسمح وتمحو ٢١ جدولًا** | 🔴 **W-022** |
| موظف هارب / منتهي الخدمة | يُخفى | ✅ `employeeVisibility.ts` + اختباره | ✅ |
| موظف غير نشط في الرواتب | يُستثنى | ✅ `preview_salary_for_month`: `WHERE e.status = c_active` | ✅ |
| موظف بلا منصة | راتب صفر بلا خطأ | ✅ `platform_breakdown = []` · `base_salary = 0` | ✅ |
| موظف على أكثر من منصة | جمع الأجور | ✅ حلقة على كل المنصات + منع الدفع المزدوج للمخطط المشترك | ✅ **مدروس** |
| تغيير حالة الموظف أثناء الشهر | — | ⚠️ الحساب يعتمد الحالة **لحظة الحساب** لا خلال الشهر | Requires Verification |
| انتقال الموظف بين المنصات | الأجر من كل منصة | ✅ الحساب لكل منصة على حدة من `daily_orders`/`daily_shifts` | ✅ |
| موظف بلا IBAN مع دفع بنكي | — | ✅ `fallbackPaymentMethod = hasIban ? 'bank' : 'cash'` (`salaryDomain.ts:531`) · وWPS يفصل صفوف البنك | ✅ **مدروس** |

### ٢.٢ الشهر والزمن

| الحالة | الفعلي | الحكم |
|---|---|---|
| تغيير الشهر المختار | ✅ `TemporalContext` مركزي + `sessionStorage` (يُمحى عند الخروج القسري) | ✅ |
| تعديل شهر سابق | ⚠️ يوجد `locked_months` — لكن **لم أتحقق من فرضه في مسار الكتابة** | Requires Verification |
| شهر فبراير كبيسة | ✅ `(v_start + INTERVAL '1 month - 1 day')::DATE` صحيح | ✅ |
| حدّ السنة (ديسمبر) | ✅ نفس التعبير آمن | ✅ |
| «اليوم» بين ٠٠:٠٠ و٠٣:٠٠ بتوقيت الرياض | 🔴 يُحسب بـ UTC ⇒ يوم الأمس | **W-042 · W-072** |
| `written_off_at` (إعفاء سلفة) | 🟠 `TIMESTAMP` بلا منطقة زمنية ⇒ قد يقع في الشهر الخطأ | **W-026** |

### [W-110] لا يوجد ما يؤكد فرض «الشهر المقفل» في مسار الكتابة

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** **Requires Verification**
- **الوصف:** جدول `locked_months` موجود بسياسات RLS كاملة، وهناك زر «قفل الشهر» في شريط أدوات الطلبات (`onLockMonth` · `canShowLock` · `isMonthLocked` في `OrdersSpreadsheetToolbar`). والواجهة تُخفي أزرار التعديل عند القفل.
- **لكن:** لم أجد في الحالة النهائية لسياسات `daily_orders` ولا `daily_shifts` ولا `salary_records` أي شرط يشير إلى `locked_months`. سياسة `daily_orders` تفحص الدور والانتماء **فقط**.
- **الأثر إن ثبت:** «قفل الشهر» ضابط في الواجهة فقط. كتابة مباشرة عبر PostgREST تتخطّاه ⇒ تعديل شهر مقفل ومُعتمدة رواتبه. وهذا يتفاعل مع W-021 (إعادة الحساب تكتب فوق المعتمد).
- **التحقق:**
  ```sql
  SELECT tablename, policyname, cmd, qual, with_check
    FROM pg_policies
   WHERE schemaname='public'
     AND (qual ILIKE '%locked_month%' OR with_check ILIKE '%locked_month%');
  -- نتيجة فارغة = القفل غير مفروض في قاعدة البيانات
  ```
- **الإصلاح المقترح:** trigger `BEFORE INSERT/UPDATE/DELETE` على `daily_orders` و`daily_shifts` و`salary_records` يرفض إن كان الشهر مقفلًا:
  ```sql
  CREATE OR REPLACE FUNCTION private.forbid_locked_month_writes()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
  DECLARE v_month TEXT;
  BEGIN
    v_month := COALESCE(
      to_char(COALESCE(NEW.date, OLD.date), 'YYYY-MM'),
      COALESCE(NEW.month_year, OLD.month_year));
    IF EXISTS (SELECT 1 FROM public.locked_months lm WHERE lm.month_year = v_month) THEN
      RAISE EXCEPTION 'Month % is locked; unlock it before making changes.', v_month
        USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END $$;
  ```

### ٢.٣ الأرقام والقيم

| الحالة | الفعلي | الحكم |
|---|---|---|
| قيم سالبة في المبالغ | 🟠 لا قيد `CHECK` على `salary_records` · Zod يحمي المسار الخلفي فقط | **W-024** |
| قيمة فارغة (`null`) في حساب | ✅ `COALESCE` منتشر في SQL · `?? 0` في الواجهة | ✅ |
| `Infinity` / `NaN` | ✅ Zod `.finite()` على `manual_deduction` | ✅ للمسار الخلفي |
| قيم قصوى | ✅ Zod `.max(1_000_000)` · Pydantic حدود صريحة | ✅ |
| الخصومات > الأجر | 🟠 `GREATEST(…, 0)` يُسقط الفائض بصمت | **W-047** |
| التقريب | 🟠 `ROUND()` بلا منازل في أجر الدوام · وخمس صيغ عرض | **W-048 · W-043** |
| قسمة على صفر | ✅ `c_days_per_month` ثابت ٣٠ · و`IF v_monthly_amount > 0` | ✅ |
| `orders_count` سالب | ⚠️ لا قيد `CHECK` — يُطرح من المجموع | Requires Verification |

### ٢.٤ التكرار والتزامن

| الحالة | الفعلي | الحكم |
|---|---|---|
| الضغط المزدوج على «حساب» | ✅ upsert على قيد تفرّد ⇒ صف واحد | ✅ **محكم** |
| إعادة تحميل الصفحة أثناء العملية | ✅ الـ RPC ذرّية | ✅ |
| مستخدمان يعتمدان نفس الصف | ✅ عمود `version` + رسالة تعارض | ✅ |
| الضغط المزدوج على «اعتماد» | ✅ `setApprovingRowId` + تحقّق الإصدار | ✅ |
| إعادة الحساب بعد اعتماد | 🔴 تكتب فوقه | **W-021** |
| فشل جزئي في تحديث مستخدم | 🟠 ٣ كتابات بلا معاملة | **W-028** |
| فشل جزئي في جلب الأقساط | 🔴 خصم السلف يصير صفرًا بصمت | **W-004** |
| دفع مزدوج لمخطط مشترك | ✅ `v_paid_order_scheme_ids` | ✅ **مدروس** |

---

## ٣. نتائج جديدة في هذه المرحلة

### [W-111] حالة القسط لا تنتقل إلى `deducted` في المحرك — احتمال خصم متكرر

- **التصنيف:** Business Logic / Financial
- **الخطورة:** **High**
- **الأولوية:** **P1**
- **الثقة:** Confirmed للقراءة · **Requires Verification** لمسار التحديث الفعلي
- **الوصف:** محرك الرواتب يقرأ الأقساط ويجمعها كخصم:
  ```sql
  -- calculate_salary_for_employee_month:379-385
  SELECT COALESCE(SUM(ai.amount), 0) INTO v_advance_deduction
    FROM public.advances advance_record
    JOIN public.advance_installments ai ON ai.advance_id = advance_record.id
   WHERE advance_record.employee_id = p_employee_id
     AND ai.month_year = p_month_year
     AND ai.status IN (c_pending, c_deferred);
  ```
  لكنه **لا يحدّث `ai.status`** إلى `deducted` بعد الخصم. بحثت في الدوال الثلاث كلها — صفر `UPDATE advance_installments`.
- **من يحدّثها؟** الواجهة: `salaryDomain.ts` تبني `advanceInstallmentIds` (الأقساط `pending`/`deferred`) و`deductedInstallmentIds`، و`useSalaryPersistence` هي التي تُحدِّث الحالة عند الاعتماد. ⇒ **تحديث الحالة معلّق على مسار الواجهة، لا على المحرك.**
- **الأثر المحتمل:**
  - إن حُسب الراتب بـ `mode: 'month'` (بلا اعتماد من الجدول)، فالقسط يبقى `pending` ⇒ **يُخصم مرة أخرى الشهر القادم** إن كان `month_year` نفسه، أو يبقى معلّقًا إلى ما لا نهاية.
  - ومع W-047 (`GREATEST(…,0)`): قسط لم يُستوفَ كاملًا يبقى `pending` بقيمته الكاملة ⇒ خصم مزدوج جزئي.
- **التحقق المطلوب:**
  ```sql
  -- أقساط بحالة pending لشهر مضى مع وجود سجل راتب معتمد لنفس الشهر
  SELECT a.employee_id, ai.month_year, ai.amount, ai.status, sr.is_approved, sr.advance_deduction
    FROM public.advance_installments ai
    JOIN public.advances a ON a.id = ai.advance_id
    JOIN public.salary_records sr ON sr.employee_id = a.employee_id AND sr.month_year = ai.month_year
   WHERE ai.status = 'pending' AND sr.is_approved = true
     AND ai.month_year < to_char(CURRENT_DATE, 'YYYY-MM')
   ORDER BY ai.month_year DESC LIMIT 50;
  ```
  **أي نتيجة = قسط خُصم من الراتب وبقي معلّقًا ⇒ خصم مزدوج محتمل.**
- **الإصلاح المقترح:** نقل تحديث حالة القسط إلى **داخل** المحرك، في نفس معاملة إدراج سجل الراتب:
  ```sql
  -- داخل calculate_salary_for_employee_month، بعد INSERT ... ON CONFLICT
  UPDATE public.advance_installments ai
     SET status = _const_installment_deducted(), updated_at = now()
    FROM public.advances a
   WHERE a.id = ai.advance_id
     AND a.employee_id = p_employee_id
     AND ai.month_year = p_month_year
     AND ai.status IN (_const_installment_pending(), _const_installment_deferred());
  ```
  ⚠️ **لكن لا يُنفَّذ قبل W-021** — وإلا فإعادة الحساب ستُخصم من أقساط سُوّيت أصلًا. الترتيب: A3 (حماية المعتمد) ← ثم هذا.
- **ملفات مرتبطة:** `frontend/modules/salaries/hooks/useSalaryPersistence.ts` · `frontend/services/advanceService.ts` · `salaryDomain.ts:402-447`

### [W-112] `snapshotStale` يكشف انحراف الطلبات ولا يكشف انحراف الصيغة

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **المكان:** `frontend/modules/salaries/lib/salaryDomain.ts:519-523`
- **الوصف:** علم ذكي يقارن الطلبات المحفوظة في اللقطة بالطلبات الحالية:
  ```ts
  const snapshotStale =
    !!saved?.is_approved &&
    status !== 'paid' &&
    !!savedSnapshot &&
    platformOrdersDiffer(platformOrders, savedSnapshot.platformOrders);
  ```
- **الفجوة:** يقارن **الطلبات** فقط. لا يقارن `net_salary` المحفوظ بما تُنتجه اللقطة ⇒ لا يكشف الحالة التي وصفها W-021: إعادة حساب غيّرت `net_salary` و`manual_deduction` **بلا** تغيّر عدد الطلبات.
- **الإصلاح المقترح (رخيص وعالي القيمة):** توسيع الفحص ليشمل الصافي:
  ```ts
  const snapshotAmountDiffers =
    !!savedSnapshot && !!saved &&
    Math.abs(Number(saved.net_salary ?? 0) - computeNetFromSnapshot(savedSnapshot)) > 0.01;

  const snapshotStale =
    !!saved?.is_approved && status !== 'paid' && !!savedSnapshot &&
    (platformOrdersDiffer(platformOrders, savedSnapshot.platformOrders) || snapshotAmountDiffers);
  ```
  هذا يجعل الواجهة **تكشف W-021 تلقائيًا** على الصفوف المتأثرة قبل إصلاحه — قيمة تشخيصية فورية.

### [W-113] `is_approved` و«مدفوع» في حالة واحدة — لا فصل بين الاعتماد والصرف

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed (فحص السكيما)
- **الوصف:** `salary_records` فيه `is_approved` · `approved_by` · `approved_at` — ولا عمود `is_paid` ولا `paid_at`. والواجهة تستخدم حالة `'paid'` (`salaryDomain.ts:520` `status !== 'paid'`) مشتقّة من منطق آخر لا من عمود مستقل.
- **الأثر:** لا يمكن التمييز بين «راتب معتمد لم يُصرف» و«راتب صُرف فعلًا». وهذا مهم لأن:
  - الراتب المعتمد غير المصروف **يجوز** تصحيحه (بإلغاء اعتماد)
  - الراتب المصروف **لا يجوز** تعديله بأي حال — هو سجل تاريخي مغلق
  ومع W-021 (إعادة الحساب تكتب فوق المعتمد)، غياب هذا الفصل يعني أن **حتى الرواتب المصروفة معرّضة للتعديل**.
- **الإصلاح المقترح:**
  ```sql
  ALTER TABLE public.salary_records
    ADD COLUMN IF NOT EXISTS is_paid BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS paid_by UUID REFERENCES auth.users(id),
    ADD CONSTRAINT salary_paid_requires_approval CHECK (NOT is_paid OR is_approved);
  ```
  وحاجز مطلق في الـ trigger المقترح في `05` §W-021: `IF OLD.is_paid THEN RAISE EXCEPTION`.

### [W-114] لا تحقّق من أن `apply_month` للخصم الخارجي داخل شهر عمل صالح

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **الوصف:** المحرك يجمع الخصومات الخارجية بشرط:
  ```sql
  WHERE ed.employee_id = p_employee_id
    AND ed.apply_month = p_month_year
    AND ed.approval_status = c_approved;
  ```
  المقارنة نصية بحتة. ولا قيد `CHECK` على نمط `apply_month` في `external_deductions` (مثل W-024 على `month_year`). ⇒ خصم بـ `apply_month = '2026-7'` (بلا صفر بادئ) أو `'2026-13'` **لن يُطابق أبدًا** ⇒ يُهمَل بصمت.
- **الأثر:** خصم معتمد لا يُطبَّق، والمستخدم لا يعرف. أثر مالي لصالح الموظف.
- **الإصلاح:** قيد `CHECK (apply_month ~ '^\d{4}-(0[1-9]|1[0-2])$')` على `external_deductions` وكل عمود شهر في النظام.

---

## ٤. اتساق البيانات بين الطبقات

| المقارنة | الحالة |
|---|---|
| صافي الراتب: الجدول ↔ المحفوظ ↔ الكشف ↔ المعاينة | 🔴 **خمس صيغ متباعدة** (W-043) |
| مجموع `platform_breakdown[].earnings` ↔ `base_salary` | ⚠️ يحتاج تحقّقًا — التقريب في `ROUND()` (W-048) قد يُنتج فرقًا |
| `salary_records.net_salary` ↔ `pl_records.cost_salaries` | ⚠️ لم أتحقق من مسار تحديث `pl_records` | Requires Verification |
| مؤشرات لوحة التحكم ↔ الجداول | ⚠️ اللوحة تقرأ مباشرة **و** عبر RPC ⇒ مسارَان قد يختلفان (W-078) |
| `advance_installments.status` ↔ `salary_records.advance_deduction` | 🔴 لا تحديث في المحرك (W-111) |
| WPS ↔ `salary_records` | 🔴 WPS يستخدم صيغة العرض لا المحفوظ (W-043) |

---

## ٥. ✅ ما هو محكم في منطق الأعمال

| # | الضابط | الدليل |
|---|---|---|
| 1 | **منع الدفع المزدوج للمخطط المشترك** | `v_paid_order_scheme_ids` — منطق مدروس لحالة معقّدة |
| 2 | **استثناء الطلبات الملغاة** في كل استعلام | `AND (d.status IS NULL OR d.status <> c_cancelled)` |
| 3 | **إخفاء موظفي الهروب/إنهاء الخدمة** مركزيًا ومُختبَرًا | `employeeVisibility.ts` + `employeeVisibility.test.ts` |
| 4 | **الشهر المختار مركزي** | `TemporalContext` + مزامنة + مسح عند الخروج القسري |
| 5 | **طريقة الدفع تُستنبط من وجود IBAN** | `salaryDomain.ts:531` — يمنع تحويلًا بنكيًا بلا حساب |
| 6 | **حفظ المسودات** | `salary_drafts` بقيد تفرّد ثلاثي وسياسة `auth.uid() = user_id` |
| 7 | **حماية التحرير المتزامن** | عمود `version` + `writeSalaryRecordWithVersionCheck` |
| 8 | **`sheet_snapshot`** يحفظ ما اعتُمد فعلًا | يجعل كشف الراتب مطابقًا للحظة الاعتماد |
| 9 | **ثوابت مركزية** بدل أرقام سحرية | `_const_*` — ١٤ دالة ثابتة |
| 10 | **التحقق من وجود الموظف** قبل الحساب | `RAISE EXCEPTION 'Employee not found'` |
| 11 | **`Promise.allSettled`** يمنع فشل استعلام من إسقاط الصفحة | النية صحيحة — لكن التنفيذ يُصفّر أرقامًا مالية (W-004) |
| 12 | **إقفال الميزات الملغاة** بدل تركها مكشوفة | `20260705120000_lockdown_deprecated_hr_tables.sql` |
| 13 | **تنظيف تعويضي عند فشل إنشاء مستخدم** | `handlers.js:168-174` |
| 14 | **حاجز ضد ترقية الصلاحيات في التفويض** | `assertDelegateAllowed` |

---

## ٦. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-111** | حالة القسط لا تنتقل إلى `deducted` في المحرك — احتمال خصم متكرر | **High** | **P1** | Confirmed (القراءة) · يحتاج تحققًا |
| **W-110** | لا ما يؤكد فرض «الشهر المقفل» في مسار الكتابة | Medium | P1 | Requires Verification |
| W-112 | `snapshotStale` يكشف انحراف الطلبات ولا يكشف انحراف الصيغة | Medium | P2 | Confirmed |
| W-113 | لا فصل بين «معتمد» و«مصروف» ⇒ الرواتب المصروفة قابلة للتعديل | Medium | P2 | Confirmed |
| W-114 | لا قيد على نمط `apply_month` ⇒ خصم خارجي يُهمَل بصمت | Low | P3 | Confirmed |

### أهم توصيتين من هذه المرحلة

1. **شغّل استعلام W-111 فورًا** — يكشف إن كان خصم مزدوج للسلف وقع فعلًا على بيانات حقيقية. وهو استعلام قراءة آمن.
2. **وسّع `snapshotStale` ليشمل الصافي (W-112)** — تغيير صغير في الواجهة يجعلها **تكشف W-021 تلقائيًا** على الصفوف المتأثرة قبل إصلاح الجذر. قيمة تشخيصية فورية بأقل جهد.
