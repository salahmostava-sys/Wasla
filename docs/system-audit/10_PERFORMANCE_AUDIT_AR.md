# ١٠ — مراجعة الأداء وتحليل التوسّع

> **الأساس:** بناء إنتاجي فعلي + `npm run audit:bundle` + تحليل آلي لـ ٢٢٥ استعلامًا + قراءة محرك الرواتب و`dashboardService.ts`.

---

## ١. حجم الحزمة — ✅ داخل الميزانية

```
$ npm run audit:bundle
Frontend bundle budget (gzip)
  Initial JavaScript: 261.0 KB / 300.0 KB     ← 87% من الحدّ
  Largest chunk: xlsx-BYOeieq-.js at 155.6 KB / 180.0 KB   ← 86%
  Total JavaScript: 1107.8 KB / 1400.0 KB     ← 79%
```

البناء: **2.21 ثانية** · `dist` = 4.3MB · **صفر sourcemap** ✅

| الملف | الحجم | gzip | ملاحظة |
|---|---|---|---|
| `xlsx-BYOeieq-.js` | 493.25 kB | 160.67 kB | مُقسَّم بنجاح — يُحمَّل عند الحاجة |
| `jspdf.es.min-…js` | 399.41 kB | 129.67 kB | مُقسَّم |
| `serviceError-…js` | 203.75 kB | 52.76 kB | ⚠️ **تسمية مضلّلة** — انظر W-074 |
| `index-…js` | 203.40 kB | 64.97 kB | الحزمة الرئيسية |
| `html2canvas-…js` | 199.57 kB | 46.78 kB | مُقسَّم |
| `SalariesPage-…js` | 150.53 kB | 42.70 kB | أثقل صفحة |
| `index-…css` | 124.42 kB | 21.81 kB | — |

### ✅ التقسيم يعمل فعلًا

`App.tsx` يستخدم `lazy(() => import(...))` لكل الصفحات الـ ٢١ ✅، و`salaryPdfLoaders.ts` يحمّل `xlsx`/`jspdf` عند الطلب فقط ✅. مقاس Initial JS **261KB gzip** جيد لتطبيق بهذا الحجم.

### [W-074] chunk بحجم 203.75 kB باسم `serviceError`

- **الخطورة:** Low (تشخيصي) · **الأولوية:** P3 · **الثقة:** Confirmed
- **الوصف:** `services/serviceError.ts` ملف صغير، لكن Rollup سمّى chunk بحجم 203.75 kB باسمه. يحدث هذا عندما يكون الملف أول عضو أبجديًا في مجموعة مشتركة — فالاسم لا يدل على المحتوى. `serviceError.ts` مستورد في **٧٤ ملفًا** (أعلى ثاني معدّل في المشروع) فصار «مركز» chunk مشترك.
- **الأثر:** يستحيل معرفة ما يُشحَن فعلًا في هذا الـ chunk من التسمية ⇒ أي تحسين حجم يبدأ من نقطة عمياء.
- **الإصلاح:** `ANALYZE=true npm run build` ثم فتح `dist/stats.html` لتحديد المحتوى الحقيقي، أو `manualChunks` صريح في `vite.config.ts`.

---

## ٢. 🔴 [W-075] ٢٢٥ استعلامًا بلا حدّ — أخطر بند أداء

- **التصنيف:** Performance / Scalability
- **الخطورة:** **High**
- **الأولوية:** **P1**
- **الثقة:** Confirmed (عدّ آلي)
- **الوصف:** ٢٢٥ استدعاء `.select()` في `services/` بلا `.limit()` ولا `.range()` ولا `.single()`.

| الملف | استعلامات بلا حدّ |
|---|---|
| `dashboardService.ts` | **27** |
| `vehicleService.ts` | 15 |
| `salaryService.ts` | 15 |
| `orderService.ts` | 15 |
| `attendanceService.ts` | 14 |
| `employeeService.ts` | 12 |
| `advanceService.ts` | 11 |
| `appService.ts` · `alertsService.ts` | 10 لكل |
| `treasuryService.ts` | 9 |
| `maintenanceService.ts` | 8 |

**عامل تخفيف مهم:** Supabase/PostgREST يطبّق حدًّا افتراضيًا للصفوف على مستوى الخادم (`db-max-rows`، غالبًا ١٠٠٠ في الإعداد الافتراضي). ⇒ الاستعلام لن يجلب مليون صف. **لكن الأثر أسوأ من الحجم:** النتيجة تُقتطع **بصمت** عند الحدّ، فالتطبيق يحسب على بيانات ناقصة ويعرضها كأنها كاملة.

⚠️ **يحتاج تحقّقًا:** قيمة `db-max-rows` الفعلية في مشروع Supabase — لوحة التحكم → Settings → API. إن كانت مضبوطة عاليًا أو معطّلة فالخطورة ترتفع إلى Critical.

- **الأثر بالأرقام:**

| الحجم | `daily_orders` شهريًا (تقديري) | نتيجة استعلام بلا حدّ |
|---|---|---|
| 100 موظف × 2 منصة × 30 يومًا | 6,000 صف | ✅ يعمل |
| 1,000 موظف | 60,000 صف | 🔴 يُقتطع عند الحدّ ⇒ **رواتب محسوبة على بيانات ناقصة** |
| 10,000 موظف | 600,000 صف | 🔴 اقتطاع حاد |

- **الإصلاح المقترح:** ثلاث طبقات:
  1. **فوريًا (تشخيص):** غلاف يحذّر عند بلوغ الحدّ:
     ```ts
     // services/supabase/guardedSelect.ts
     const HARD_LIMIT = 1000;
     export async function selectAll<T>(build: () => PostgrestFilterBuilder<T>, label: string) {
       const { data, error } = await build().limit(HARD_LIMIT + 1);
       if (error) throw error;
       if (data && data.length > HARD_LIMIT) {
         // لا نعرض بيانات ناقصة كأنها كاملة — نُبلّغ صريحًا
         throw new DataTruncatedError(label, HARD_LIMIT);
       }
       return data ?? [];
     }
     ```
  2. **التصفح للقوائم الكبيرة:** `useAuthedPagedQuery` موجود بالفعل ✅ — يُعمَّم على الجداول الكبيرة.
  3. **التجميع في قاعدة البيانات:** لوحة التحكم لا تحتاج الصفوف بل المجاميع. RPC واحدة تُرجع المؤشرات المحسوبة تُلغي ٢٧ استعلامًا (يحل W-002 معًا).

---

## ٣. 🔴 [W-049] N+1 داخل قاعدة البيانات — انفجار الرواتب

مسجَّل تفصيليًا في `07_SALARY_ENGINE_AUDIT_AR.md`. الحساب من منظور الأداء:

```sql
-- calculate_employee_platform_pay:113-159 — مسار المنصات المختلطة
FOR v_day IN SELECT generate_series(v_start, v_end, '1 day')::DATE LOOP
  SELECT ds.hours_worked … FROM daily_shifts …          -- استعلام لكل يوم
  … SELECT SUM(d.orders_count) … FROM daily_orders …    -- استعلام لكل يوم
  … SELECT earnings FROM calculate_order_salary_for_app(…)  -- دالة لكل يوم
END LOOP;
```

و`preview_salary_for_month` يستدعيها **لكل موظف نشط**:

| الحجم | منصات مختلطة | استعلامات في نداء معاينة واحد |
|---|---|---|
| 100 موظف | 2 | ~18,600 |
| 1,000 موظف | 2 | **~186,000** |
| 10,000 موظف | 2 | **~1,860,000** |

وهذا يُستدعى **عند كل فتح لصفحة الرواتب**. الإصلاح (تجميع مجموعي بدل الحلقة اليومية) في `07` §W-049.

---

## ٤. سلوك النظام عند كل حجم

### ١٠٠ موظف — ✅ يعمل

كل شيء ضمن الحدود. المعاينة ~١٨,٦٠٠ استعلامًا داخليًا (ثوانٍ). لا اقتطاع.

### ١,٠٠٠ موظف — 🟠 مشاكل واضحة

| المشكلة | الأثر |
|---|---|
| `preview_salary_for_month` ~١٨٦,٠٠٠ استعلامًا | مهلة محتملة · الواجهة تنتظر دقائق |
| اقتطاع `daily_orders` عند حدّ PostgREST | **رواتب على بيانات ناقصة** |
| لوحة التحكم ٢٧ استعلامًا بلا حدّ | اقتطاع في المؤشرات |
| `attendanceService.getDailyAttendanceBase` بحلقة `PAGE_SIZE=1000` | ~٣٠ رحلة لكل شهر |
| `_toolEmployeeStats` يجلب ٢٠٠٠ صفًا لعدّ الحالات | ✅ فيه علم `note` عند الاقتطاع — سلوك صحيح |

### ١٠,٠٠٠ موظف — 🔴 لا يعمل

- المعاينة ~١.٨ مليون استعلام ⇒ مهلة مؤكدة على Vercel (حدّ ١٠–٦٠ ثانية).
- تصدير WPS يبني كل الصفوف في الذاكرة ⇒ خطر نفاد ذاكرة المتصفح.
- `SalaryTable.tsx` يستخدم virtualization ✅ فالعرض يصمد — لكن **جلب** البيانات لا يصمد.

### مستخدمون متزامنون

| الجانب | الحالة |
|---|---|
| حدّ المعدّل | `salary_engine` 30/60ث **لكل مستخدم** ⇒ ٥ مستخدمين = ١٥٠ نداءً/دقيقة على القاعدة |
| تعارض التحرير | ✅ عمود `version` + `writeSalaryRecordWithVersionCheck` |
| اتصالات القاعدة | ⚠️ `getAdminClient()` يُنشئ عميلًا **جديدًا لكل طلب** — لا تجميع (pooling). على serverless مع cold starts هذا يستنزف حدّ اتصالات Supabase |
| Realtime | ✅ خُفِّف صريحًا في `20260712230000_reduce_audit_and_realtime_load.sql` |

### [W-076] `getAdminClient()` ينشئ عميلًا جديدًا لكل طلب

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **المكان:** `api/_lib.js:38-45`
- **الدليل:**
  ```js
  function getAdminClient() {
    if (!SUPABASE_SERVICE_ROLE_KEY) throw new Error('Admin client unavailable: …');
    return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);   // ← جديد كل مرة
  }
  ```
  و`salaryEngineHandler` يستدعيها في كل طلب (`handlers.js:122`)، وكذلك `adminUpdateUserHandler` و`groqChatHandler` و`aiChatHandler` و`aiAnalyticsHandler`.
- **الأثر:** كل طلب يفتح مساره الخاص إلى Supabase. تحت الحمل مع cold starts متعددة، يقترب من حدّ اتصالات Supabase (`Max client connections`) فتفشل الطلبات بأخطاء اتصال لا أخطاء منطق.
- **الإصلاح:** تخزين العميل على مستوى الموديول (يبقى بين الاستدعاءات الدافئة على Vercel):
  ```js
  let _adminClient = null;
  function getAdminClient() {
    if (!SUPABASE_SERVICE_ROLE_KEY) throw new Error('Admin client unavailable: …');
    // إعادة استخدام العميل بين الاستدعاءات الدافئة يمنع استنزاف حدّ الاتصالات
    _adminClient ??= createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return _adminClient;
  }
  ```
  و`persistSession: false` مهم: عميل `service_role` لا يحتاج جلسة، وإبقاؤها يستهلك موارد بلا فائدة.

---

## ٥. TanStack Query — التقييم

| الجانب | الحالة | التقييم |
|---|---|---|
| `staleTime` | 5 دقائق | ✅ |
| `gcTime` | 10 دقائق | ✅ |
| `refetchOnWindowFocus` | `false` | ✅ يمنع عاصفة استعلامات |
| `refetchOnReconnect` | `false` | ✅ |
| `retry` | 1 | ✅ متحفّظ ومناسب |
| مفاتيح الاستعلام | ✅ منظّمة (`['permissions', userId]`) | ✅ |
| `useAuthQueryGate` | ✅ يمنع الاستعلام قبل جهوز المصادقة | ✅ ممتاز — يمنع 401 storms |
| إبطال الـ cache | ⚠️ لم أفحص كل `invalidateQueries` | Requires Verification |
| Virtualization | ⚠️ في `SalaryTable.tsx` **فقط** | W-077 |
| Optimistic updates | ⚠️ لم أجد استخدامًا | فرصة تحسين |

### [W-077] Virtualization في جدول واحد من عشرات

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الوصف:** `@tanstack/react-virtual` مستخدم في `SalaryTable.tsx` فقط. بقية الجداول الكبيرة (`EmployeeTable` · `Motorcycles` ١١٣٢ سطرًا · `AdvanceTable` · `VehicleAssignment` ٦٧٨ سطرًا · `ActivityLogContent` ٨٣٦ سطرًا) تعرض كل الصفوف.
- **الأثر:** مع ١,٠٠٠ موظف، جدول الموظفين يُنشئ ~١,٠٠٠ صف DOM × ~١٥ خلية = ١٥,٠٠٠ عنصر ⇒ تجمّد عند التمرير والفرز والفلترة.
- **الإصلاح:** استخراج `VirtualizedTable` مشترك من `SalaryTable.tsx` (النمط مُنفَّذ بنجاح هناك) وتطبيقه على الجداول الأخرى.

---

## ٦. لوحة التحكم والتقارير

خمس محاولات إصلاح متتالية في يوليو ٢٠٢٦ تدل على مشكلة أداء معروفة وغير محلولة:

```
20260721000000_fix_dashboard_stats.sql
20260721000001_fix_dashboard_rpc_active_column.sql
20260721000002_revert_dashboard_stats.sql          ← تراجع!
20260722000000_optimize_dashboard_performance.sql
20260722143039_harden_dashboard_views_and_live_data.sql
```

**ما نجح:** `20260722000000` يستخدم `WITH … AS MATERIALIZED` وفيه فحص تخويل داخلي ✅. و`20260722143039` حوّل `mv_rider_daily_performance` من materialized view إلى view عادي بـ `security_invoker = true` — مقايضة أمن مقابل أداء واعية.

**ما بقي:** `dashboardService.ts` لا يزال يقرأ ٢٨ جدولًا مباشرة **بالتوازي مع** الـ RPC المحسَّنة. أي أن التحسين أُضيف ولم يُستبدل به الاستعلام القديم.

### [W-078] لوحة التحكم تقرأ ٢٨ جدولًا مباشرة رغم وجود RPC محسَّنة

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** Confirmed
- **الأثر المركّب:** ٢٧ استعلامًا بلا حدّ + معظمها سيفشل صامتًا لمستخدم بلا صلاحية (W-002) + الاستعلامات تُنفَّذ حتى لو لم تُعرض نتيجتها.
- **الإصلاح:** توسيع `performance_dashboard_rpc` لتغطي ما تبقى، وحذف القراءات المباشرة من `dashboardService.ts`. يحل ثلاث مشاكل معًا: الأداء · الصلاحيات (W-002) · الاقتطاع الصامت (W-075).

---

## ٧. الفهارس

| المقياس | القيمة |
|---|---|
| `CREATE INDEX` | 174 |
| `CREATE UNIQUE INDEX` | 9 |
| `DROP INDEX` | 10 |
| علاقات `REFERENCES` | 240 |

**فهارس جيدة موجودة:** `idx_daily_shifts_employee_date` · `idx_daily_shifts_app_date` · `idx_audit_log_created_at DESC` · `idx_audit_log_action` · `idx_audit_log_table_name` · `idx_monthly_activations_month` …

⚠️ **W-025** (في `05`): PostgreSQL لا يُنشئ فهرسًا تلقائيًا على عمود المفتاح الأجنبي. مع ٢٤٠ علاقة و١٧٤ فهرسًا، احتمال وجود FK بلا فهرس قائم. ووجود `scripts/database/generate_fk_indexes.js` يدل على أن المشكلة معروفة. **الاستعلام الحاسم في `05` §W-025.**

الأثر الأخطر: كل `DELETE` على `employees` يفحص ٢١ جدولًا ابنًا (بسبب CASCADE — W-022). بلا فهارس على `employee_id` فذلك ٢١ فحصًا كاملًا للجداول.

---

## ٨. استيراد وتصدير Excel

| العملية | الحالة |
|---|---|
| تحميل `xlsx` | ✅ lazy (`salaryPdfLoaders.ts`) — لا يدخل الحزمة الأولية |
| حجم `xlsx` | 493 kB (155.6 kB gzip) — 86% من ميزانية أكبر chunk |
| الاستيراد | ⚠️ `XLSX.read` متزامن على الخيط الرئيسي ⇒ تجمّد الواجهة لملف كبير |
| التصدير | ⚠️ نفس المشكلة (`XLSX.writeFile`) |
| Web Worker | ❌ غير مستخدم |
| حدّ حجم الملف | ❌ لم أجد فحصًا |

### [W-079] معالجة Excel متزامنة على الخيط الرئيسي بلا حدّ حجم

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الأثر:** ملف ١٠ آلاف صف يجمّد الواجهة عدة ثوانٍ (لا مؤشر تقدّم، والمستخدم يظن التطبيق تعطّل فيعيد المحاولة). وملف ضخم قد يُنفد ذاكرة التاب.
- **الإصلاح:** فحص حجم قبل القراءة (`file.size > 5MB` ⇒ تحذير) + نقل `XLSX.read`/`write` إلى Web Worker + مؤشر تقدّم.

---

## ٩. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-075** | ٢٢٥ استعلامًا بلا حدّ ⇒ اقتطاع صامت وحساب على بيانات ناقصة | **High** | **P1** | Confirmed (قيمة `db-max-rows` تحتاج تحققًا) |
| **W-049** | N+1 داخل قاعدة البيانات: ~١٨٦ ألف استعلام لمعاينة ١٠٠٠ موظف | **High** | **P1** | Confirmed |
| W-078 | لوحة التحكم ٢٨ قراءة مباشرة رغم وجود RPC محسَّنة | Medium | P1 | Confirmed |
| W-076 | `getAdminClient()` عميل جديد لكل طلب — استنزاف حدّ الاتصالات | Medium | P2 | Confirmed |
| W-077 | Virtualization في جدول واحد فقط | Medium | P2 | Confirmed |
| W-079 | Excel متزامن على الخيط الرئيسي بلا حدّ حجم | Medium | P2 | Confirmed |
| W-074 | chunk 203 kB باسم مضلّل (`serviceError`) | Low | P3 | Confirmed |
| W-025 | احتمال FK بلا فهرس (٢٤٠ علاقة / ١٧٤ فهرسًا) | Medium | P2 | Requires Verification |

### ✅ نقاط قوة الأداء

lazy loading لكل الصفحات · ميزانية bundle مُفعَّلة كبوابة · `refetchOnWindowFocus: false` · `useAuthQueryGate` يمنع عواصف 401 · virtualization منفَّذ بنجاح في أثقل جدول · `WITH … AS MATERIALIZED` في RPC اللوحة · تخفيف حمل Realtime والتدقيق صريحًا · صفر sourcemap · بناء ٢.٢ ثانية.
