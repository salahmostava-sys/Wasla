# ١٨ — مخاطر تحتاج تحققًا (Runtime Verification)

> كل ما في هذا الملف **لم أستطع حسمه** بالتحليل الساكن، إمّا لأنه يقع خارج المستودع أو لأنه يحتاج اتصالًا بقاعدة بيانات أو خدمة حقيقية.
>
> **لم أتصل بأي قاعدة إنتاج ولم أشغّل أي اختبار هجومي.** لكل بند أدناه: السؤال · لماذا يهمّ · والاستعلام أو الأمر الذي يحسمه.
>
> ⚠️ **كل الاستعلامات أدناه للقراءة فقط** — لا تعدّل شيئًا. آمنة للتشغيل على الإنتاج.

---

## ١. 🔴 الأولوية القصوى — قد تنقلب إلى P0

### V-01 · هل بصمة قديمة من محرك الرواتب مصرَّح بها لـ `authenticated`؟ (W-055)

**السؤال:** حساب الحالة النهائية لصلاحيات التنفيذ (بإعادة تشغيل ٣٩٥ عبارة `GRANT`/`REVOKE`) أظهر بصمات دوال **بأعداد وسائط مختلفة** عن التعريف الحالي، ولا تزال مصرَّحًا بها لـ `authenticated`:

```
🔴 calculate_salary_for_employee_month(uuid,text)          → authenticated
🔴 calculate_salary(uuid,text,text,numeric,text)           → authenticated
🔴 enforce_rate_limit(text,int,int)                        → authenticated
🔴 dashboard_overview_rpc(text,integer,integer,date)       → authenticated
```

التعريف الحالي لدالة الرواتب يأخذ **٥** وسائط. البصمة الثنائية `(uuid,text)` بقيت من إصدار قديم.

**لماذا يهمّ:** إن كانت البصمة **موجودة فعلًا** في القاعدة، فأي مستخدم مصادَق يستطيع استدعاء نسخة قديمة من محرك الرواتب مباشرة عبر PostgREST، **متخطّيًا بوابة `admin|finance`** في `handlers.js:114` وحدّ المعدّل معها. ⇒ **ينقلب إلى P0 فوري.**
إن كانت محذوفة (`DROP FUNCTION`) فالصلاحية بلا موضوع والخطورة تسقط إلى Informational.

```sql
SELECT n.nspname AS schema,
       p.proname AS function,
       pg_get_function_identity_arguments(p.oid) AS args,
       p.prosecdef AS is_security_definer,
       p.proconfig AS config,
       array_agg(DISTINCT rp.privilege_type || ':' || rp.grantee) AS grants
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  LEFT JOIN information_schema.routine_privileges rp
         ON rp.specific_schema = n.nspname AND rp.routine_name = p.proname
 WHERE n.nspname IN ('public', 'private')
   AND p.proname IN ('calculate_salary_for_employee_month', 'calculate_salary',
                     'calculate_salary_for_month', 'preview_salary_for_month',
                     'calculate_employee_platform_pay', 'enforce_rate_limit',
                     'dashboard_overview_rpc', 'performance_dashboard_rpc')
 GROUP BY 1,2,3,4,5
 ORDER BY 1,2,3;
```

**الحكم المطلوب:** أي سطر فيه `schema='public'` و`grants` يشمل `authenticated` أو `anon` لدالة رواتب = **P0 فوري**.

**إصلاح وقائي آمن في كل الأحوال:**
```sql
DROP FUNCTION IF EXISTS public.calculate_salary_for_employee_month(uuid, text);
DROP FUNCTION IF EXISTS public.calculate_salary(uuid, text, text, numeric, text);
REVOKE ALL ON FUNCTION public.calculate_salary_for_employee_month(uuid, text, text, numeric, text)
  FROM PUBLIC, anon, authenticated;
```

---

### V-02 · هل دالة الرواتب في الإنتاج تطابق آخر migration؟ (W-029)

**السؤال:** يوجد `supabase/oneoff/fix_salary_function.sql` — ملف يُشغَّل يدويًا خارج نظام الـ migrations. إن طُبِّق على الإنتاج، فقد تكون **دالة الرواتب الفعلية مختلفة عن آخر تعريف في المستودع**.

**لماذا يهمّ:** كل ما في `07_SALARY_ENGINE_AUDIT_AR.md` مبني على `20260716010000_group_platform_orders_by_salary_scheme.sql`. إن كان الإنتاج مختلفًا، **بعض تحليلي قد لا يصف الإنتاج** — وهذا يشمل W-021 و W-043 و W-044.

```sql
-- بصمة الدالة في الإنتاج
SELECT md5(prosrc) AS prod_md5, length(prosrc) AS len,
       (prosrc ILIKE '%v_attendance_deduction%')            AS mentions_attendance_var,
       (prosrc ILIKE '%is_approved = false%')               AS has_approved_guard,
       (prosrc ILIKE '%allowances%')                        AS mentions_allowances
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'calculate_salary_for_employee_month';

-- ما المُطبَّق فعلًا من الـ migrations؟
SELECT version, name FROM supabase_migrations.schema_migrations
 ORDER BY version DESC LIMIT 25;
```

**الحكم:**
- `has_approved_guard = false` ⇒ **W-021 مؤكَّد على الإنتاج**
- `mentions_allowances = false` ⇒ **W-043 مؤكَّد** (العلاوات غائبة عن صيغة المحرك)
- `mentions_attendance_var = true` مع غياب أي إسناد ⇒ **W-044 مؤكَّد**
- غياب `20260716010000` من `schema_migrations` ⇒ الإنتاج يعمل بإصدار أقدم ⇒ **أعِد قراءة تقرير ٠٧ مقابل الإصدار الفعلي**

---

### V-03 · سياسات ملفات التخزين (Storage) — منطقة عمياء كاملة

**السؤال:** **صفر عبارة `storage.` في كل الـ ٢٤٠ migration.** أي أن سياسات التخزين تُدار من لوحة Supabase — خارج المستودع وخارج أي مراجعة.

**لماذا يهمّ:** النظام يرفع فعلًا:
- **صور الموظفين** (`services/supabase/avatarStorage.ts` · `storagePath.ts`)
- **مستندات المركبات** (`vehicle_documents`)
- **فواتير الصيانة** (`InvoiceUploadModal.tsx`)

هذه بيانات شخصية ومستندات رسمية. إن كان bucket عامًا (`public: true`) فكل مستند مقروء **بلا أي مصادقة** لمن يعرف الرابط. وهذه أكثر ثغرة شائعة في مشاريع Supabase.

```sql
-- ١) هل أي bucket عام؟
SELECT id, name, public, file_size_limit, allowed_mime_types
  FROM storage.buckets ORDER BY name;

-- ٢) سياسات التخزين
SELECT policyname, cmd, roles, qual, with_check
  FROM pg_policies WHERE schemaname = 'storage' ORDER BY policyname;

-- ٣) هل توجد كائنات بلا مالك واضح؟
SELECT bucket_id, count(*), count(*) FILTER (WHERE owner IS NULL) AS ownerless
  FROM storage.objects GROUP BY bucket_id;
```

**الحكم:** أي `public = true` على bucket يحتوي صور موظفين أو مستندات = **P0 (انكشاف PII بلا مصادقة)**.

**ملاحظة إيجابية:** طبقة بناء المسارات في الكود (`shared/lib/storagePath.ts`) **محكمة فعلًا** — ترفض `..` و`://` والمسار المطلق، وتفرض شكل `{uuid}/avatar.{ext}` حصرًا. المشكلة المحتملة في إعداد الـ bucket لا في الكود.

---

## ٢. 🟠 أولوية عالية

### V-04 · ما قيمة `db-max-rows`؟ (W-075)

**السؤال:** ٢٢٥ استعلامًا بلا `.limit()`. PostgREST يطبّق حدًّا افتراضيًا (`db-max-rows`) — لكن قيمته الفعلية تحدّد الخطورة.

**لماذا يهمّ:** إن كان الحدّ مضبوطًا (مثلًا ١٠٠٠) فالنتائج **تُقتطع بصمت** ⇒ الرواتب تُحسب على بيانات ناقصة عند تجاوز ١٠٠٠ صف. وإن كان **معطَّلًا** فالخطورة تنقلب من «اقتطاع» إلى «استنزاف ذاكرة» على المتصفح والقاعدة.

**كيف:** لوحة Supabase → Settings → API → `Max rows`. أو:
```sql
SELECT count(*) FROM public.daily_orders
 WHERE date >= date_trunc('month', CURRENT_DATE);   -- صفوف الشهر الحالي
SELECT count(*) FROM public.employees WHERE status = 'active';
```
إن كان عدد صفوف الشهر يقارب أو يتجاوز الحدّ ⇒ **الاقتطاع يحدث الآن فعلًا**.

### V-05 · أي مفتاح أجنبي بلا فهرس؟ (W-025)

**لماذا يهمّ:** ٢٤٠ علاقة مقابل ١٧٤ فهرسًا. ومع W-022 (حذف موظف يمسّ ٢١ جدولًا بالسلسلة)، كل FK بلا فهرس يعني فحصًا كاملًا للجدول الابن عند كل حذف.

```sql
SELECT c.conrelid::regclass  AS child_table,
       a.attname             AS fk_column,
       c.confrelid::regclass  AS parent_table,
       pg_size_pretty(pg_relation_size(c.conrelid)) AS child_size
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
 ORDER BY pg_relation_size(c.conrelid) DESC;
```

### V-06 · النسخ الاحتياطي — موجود؟ ومُجرَّب؟ (W-106)

**السؤال:** صفر ذكر لـ `backup`/`restore`/`pg_dump` في أي workflow. Supabase قد توفّرها.

**لماذا يهمّ:** مع W-022 (حذف موظف يمحو ٢١ جدولًا منها رواتب معتمدة) و W-107 (لا تراجع للـ migrations)، **النسخ الاحتياطي هو خط الدفاع الأخير الوحيد**.

**كيف:** لوحة Supabase → Database → Backups.
- ما التكرار؟ (يومي على المدفوعة · لا شيء على Free)
- ما مدة الاحتفاظ؟
- هل PITR مُفعَّل؟ (Pro+ فقط)
- **هل جُرِّبت استعادة فعلية مرة واحدة؟**

**الحكم:** «نعم موجودة» **ليست إجابة كافية**. المطلوب: استعادة مُجرَّبة على مشروع منفصل، مع توثيق الزمن والخطوات. نسخة غير مُجرَّبة ليست نسخة.

### V-07 · هل بيانات اعتماد E2E لمستخدم إنتاجي؟ (W-098)

**السؤال:** `build.yml:19-20` يستخدم `E2E_DASHBOARD_EMAIL`/`E2E_DASHBOARD_PASSWORD`.

**لماذا يهمّ:** إن كان الحساب على **الإنتاج** فذلك: (أ) اختبار على بيانات حقيقية (ب) بيانات اعتماد إنتاجية في CI (ج) اختبارات قد تُنشئ/تعدّل بيانات فعلية.

**كيف:** GitHub → Settings → Secrets، ثم فحص البريد المستخدم على أي مشروع Supabase هو.

**ملاحظة تحليلية:** استنتجت من الإعداد أن **الاختبارات المصادَق عليها لا تعمل إطلاقًا** — `build.yml` لا يضبط `VITE_SUPABASE_URL` فيرجع الإعداد إلى `placeholder.supabase.co`. فإمّا أن السرّين غير مضبوطين (والخطوة تُتخطّى صامتة) أو مضبوطان (وCI كان سيصير أحمر). وبما أن CI أخضر، **الاحتمال الأول هو الواقع**. يُتحقَّق بمراجعة سجل آخر تشغيل ناجح.

### V-08 · هل FastAPI منشورة ومكشوفة؟ (W-058)

**السؤال:** المصادقة تُلغى تلقائيًا إن لم يُضبط `AI_INTERNAL_KEY`، و`/docs` يُكشف في نفس الحالة.

**لماذا يهمّ:** إن كانت منشورة بلا مفتاح، النقاط الثمانية مفتوحة بلا مصادقة مع Swagger تفاعلي.

```bash
# إن كانت منشورة — من شبكة خارجية
curl -s -o /dev/null -w "%{http_code}\n" https://<ai-host>/health
curl -s -o /dev/null -w "%{http_code}\n" https://<ai-host>/docs      # 200 = مكشوف 🔴
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://<ai-host>/analyze \
  -H 'Content-Type: application/json' -d '{"base_salary":1,"orders":1,"bonus":0}'
# 200 بلا رأس X-Internal-Key = المصادقة معطّلة 🔴 ·  401/403 = تعمل ✅
```

**مؤشر مخفّف:** `VITE_AI_BACKEND_URL` **معلَّق** في `.env.example` ⇒ الميزة معطّلة افتراضيًا وقد لا يوجد انكشاف عملي.

---

## ٣. 🟡 أولوية متوسطة

### V-09 · صلاحيات الجداول (GRANT) الفعّالة

Supabase يمنح `anon`/`authenticated` صلاحيات افتراضية عبر `ALTER DEFAULT PRIVILEGES` **خارج** الـ migrations. والصلاحيات تُفحص **قبل** RLS.

```sql
SELECT grantee, table_name, string_agg(DISTINCT privilege_type, ',') AS privs
  FROM information_schema.role_table_grants
 WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')
 GROUP BY 1, 2 ORDER BY grantee, table_name;
```
**الحكم:** أي `INSERT`/`UPDATE`/`DELETE` لـ `anon` = مشكلة (RLS يجب أن يحجب، لكن الطبقة الزائدة خطر).

### V-10 · مطابقة الحالة الفعلية لسياسات RLS

كل `04_SUPABASE_RLS_AUDIT_AR.md` مبني على إعادة تشغيل الـ migrations. المطابقة مع الواقع:

```sql
SELECT tablename, policyname, cmd, roles, qual, with_check
  FROM pg_policies WHERE schemaname = 'public'
 ORDER BY tablename, cmd, policyname;

-- والفحص الحاسم لـ W-014:
SELECT tablename, policyname, qual
  FROM pg_policies
 WHERE schemaname = 'public' AND cmd = 'SELECT'
   AND qual LIKE '%OR is_active_user%'
 ORDER BY tablename;
```
**أي نتيجة للاستعلام الثاني = W-014 مؤكَّد على الإنتاج.**

### V-11 · حجم الانحراف المالي القائم (W-043)

```sql
SELECT count(*) AS affected_rows,
       sum(abs(net_salary - GREATEST(base_salary + allowances
             - attendance_deduction - external_deduction
             - advance_deduction - manual_deduction, 0))) AS total_drift_sar,
       max(abs(net_salary - GREATEST(base_salary + allowances
             - attendance_deduction - external_deduction
             - advance_deduction - manual_deduction, 0))) AS max_row_drift
  FROM public.salary_records
 WHERE net_salary <> GREATEST(base_salary + allowances
             - attendance_deduction - external_deduction
             - advance_deduction - manual_deduction, 0);
```
**هذا أهم استعلام تشخيصي في المراجعة كلها** — يحوّل «انحراف نظري في الصيغ» إلى رقم بالريال. **شغّلوه أولًا.**

### V-12 · هل رواتب معتمدة تغيّرت بعد اعتمادها؟ (W-021)

```sql
SELECT employee_id, month_year, approved_at, updated_at,
       (updated_at - approved_at) AS changed_after_approval,
       net_salary, manual_deduction, attendance_deduction
  FROM public.salary_records
 WHERE is_approved = true AND updated_at > approved_at + interval '1 minute'
 ORDER BY (updated_at - approved_at) DESC LIMIT 50;
```
**أي نتيجة = W-021 وقع فعلًا على بيانات حقيقية.** والأثر المالي يُقاس بمقارنة `net_salary` بـ `sheet_snapshot`.

### V-13 · هل خصومات يدوية أو خصومات غياب مُحيت؟ (W-021 · W-044)

```sql
-- صفوف فيها لقطة تُظهر خصمًا بينما العمود صفر ⇒ محو
SELECT employee_id, month_year,
       manual_deduction, attendance_deduction,
       sheet_snapshot->>'customDeductions' AS snapshot_manual,
       sheet_snapshot->>'violations'       AS snapshot_violations
  FROM public.salary_records
 WHERE sheet_snapshot IS NOT NULL
   AND ( (manual_deduction = 0     AND (sheet_snapshot->>'customDeductions') NOT IN ('0','[]','null',''))
      OR (attendance_deduction = 0 AND (sheet_snapshot->>'violations')       NOT IN ('0','null','')) )
 LIMIT 50;
```

### V-14 · سياسة الاحتفاظ بسجل التدقيق (W-030)

```sql
SELECT prosrc FROM pg_proc WHERE proname = 'prune_audit_logs';   -- مدة الاحتفاظ
SELECT * FROM cron.job;                                          -- هل تُشغَّل تلقائيًا؟
SELECT table_name, count(*), min(created_at), max(created_at)
  FROM public.audit_log GROUP BY 1 ORDER BY 2 DESC LIMIT 25;     -- التغطية الفعلية
```
**الحكم:** غياب جداول مالية (`salary_records`, `advances`, `treasury_transactions`) من النتيجة الأخيرة = تدقيقها غير مُسجَّل أو مُشذَّب.

### V-15 · إعدادات Supabase Auth

خارج المستودع كليًا: حدود brute force · مدة صلاحية التوكن · إلزام تأكيد البريد · سياسة كلمة المرور · MFA.
**كيف:** لوحة Supabase → Authentication → Providers / Rate Limits / Policies.
**لماذا يهمّ:** لا حدّ معدّل على تسجيل الدخول في كود التطبيق ⇒ الحماية من brute force تعتمد **كليًا** على إعدادات Supabase.

### V-16 · فحص تاريخ git للأسرار

فحصت الملفات المتتبَّعة **حاليًا** ووجدتها نظيفة ✅. لكن سرًّا commit ثم حُذف يبقى في التاريخ.

```bash
gitleaks detect --source . --log-opts="--all" --report-path gitleaks.json
# أو بلا أدوات:
git log -p --all | grep -nE 'eyJ[A-Za-z0-9_-]{30,}|sbp_[a-f0-9]{40}|sk-[A-Za-z0-9]{20,}|gsk_[A-Za-z0-9]{20,}'
```
**الحكم:** أي `service_role` key في التاريخ = **P0** — يجب تدوير المفتاح فورًا (لا يكفي حذف الـ commit).

---

## ٤. 🟢 يحتاج تحققًا بصريًا (UI/UX)

| # | البند | كيف |
|---|---|---|
| V-17 | W-085 · الجداول على الهاتف | فتح `/salaries` · `/motorcycles` · `/orders` بعرض 375px والتأكد من: لا تمرير أفقي على `<body>` · مؤشر تمرير مرئي · لا قصّ لأعمدة حاسمة |
| V-18 | W-089 · RTL | `grep -rnoE '\b(ml\|mr\|pl\|pr)-[0-9]' --include=*.tsx` ثم مراجعة كل نتيجة |
| V-19 | W-084 · «٣ بطاقات متساوية» | فحص بصري للوحة التحكم مقابل `DESIGN.md:32` |
| V-20 | الحالات الفارغة | لكل شاشة رئيسية: هل الحالة الفارغة إرشادية (`DESIGN.md:25`) أم «لا بيانات»؟ |
| V-21 | التباين اللوني | فحص WCAG AA على الألوان في `app/styles/index.css` |
| V-22 | نطاق `UndoContext` | مُركَّب في `App.tsx:94` — لكن أين يُستخدم فعلًا؟ |

---

## ٥. ما لم أستطع تشغيله ولماذا

| ما | السبب | البديل |
|---|---|---|
| اختبارات E2E (Playwright) | تحتاج dev server + مشروع Supabase حقيقي + بيانات اعتماد. **ولا أستخدم بيانات اعتماد إنتاجية** | راجعت الـ specs السبعة ثابتًا (`12`) |
| `supabase db reset` (تطبيق الـ ٢٤٠ migration من صفر) | يحتاج Docker + Supabase CLI | `npx supabase start && npx supabase db reset` على جهاز مطوّر |
| أي اختبار هجومي حيّ | قيد صريح في التكليف: SAST فقط | إعادة إنتاج السيناريوهات في بيئة محلية معزولة |
| `npm audit fix` | لا أعدّل تبعيات قبل موافقة · و`react-router-dom` قد يُدخل breaking change | المرحلة ١٥ من الخطة |
| `npm run analyze` | يفتح متصفحًا تفاعليًا (`open: true`) | `ANALYZE=true npm run build` ثم فتح `dist/stats.html` يدويًا |
| جرد `EXECUTE format()` في كل الـ ٩١ دالة | قرأت الدوال الحرجة فقط | `SELECT proname FROM pg_proc WHERE prosrc ILIKE '%EXECUTE%'` ثم مراجعة كل نتيجة |

---

## ٦. قائمة تحقق مرتَّبة للتنفيذ

**اليوم الأول (كله قراءة فقط · آمن على الإنتاج):**

- [ ] **V-11** — قياس الانحراف المالي بالريال ← *أهم استعلام في المراجعة*
- [ ] **V-01** — بصمات دوال الرواتب وصلاحياتها ← *قد ينقلب إلى P0*
- [ ] **V-03** — هل أي bucket تخزين عام؟ ← *قد ينقلب إلى P0*
- [ ] **V-02** — مطابقة دالة الرواتب في الإنتاج
- [ ] **V-12** — هل رواتب معتمدة تغيّرت فعلًا؟
- [ ] **V-10** — مطابقة سياسات RLS الفعلية
- [ ] **V-06** — النسخ الاحتياطي: موجود؟ مُجرَّب؟

**اليوم الثاني:**

- [ ] V-04 (`db-max-rows`) · V-05 (فهارس FK) · V-09 (صلاحيات الجداول)
- [ ] V-13 (خصومات مُحيت) · V-14 (سجل التدقيق)
- [ ] V-07 (بيانات E2E) · V-08 (FastAPI) · V-15 (إعدادات Auth)
- [ ] V-16 (تاريخ git) ← *يمكن تشغيله بالتوازي*

**بعد ذلك:** V-17 → V-22 (بصري، غير عاجل)

---

## ملاحظة على أثر هذه النتائج على تقييمات الملخص التنفيذي

التقييمات في `00_EXECUTIVE_SUMMARY_AR.md` مبنية على الـ ١٠٤ نتيجة المؤكَّدة. **نتائج هذا الملف قد تُخفّض بعضها:**

| إن ثبت | التقييم المتأثر | الأثر |
|---|---|---|
| V-01 (بصمة رواتب مكشوفة) | الأمان ٥٫٥ | ← ~٤٫٠ · ويُضاف بند P0 |
| V-03 (bucket عام يحتوي PII) | الأمان ٥٫٥ | ← ~٤٫٠ · ويُضاف بند P0 |
| V-06 (لا نسخ احتياطي فعلي) | جاهزية الإنتاج ٤٫٥ | ← ~٣٫٠ · **القرار قد ينقلب إلى «غير صالح»** |
| V-11 (انحراف مالي كبير) | التقييم العام ٦٫٠ | يعتمد على الرقم — انحراف كبير على صفوف كثيرة يستوجب إعادة تقييم القرار |
| V-16 (سرّ في تاريخ git) | الأمان | ← تدوير مفاتيح فوري |

**بالعكس:** إن ثبت أن V-01 و V-03 نظيفان وأن النسخ الاحتياطي مُجرَّب، فتقييم الأمان يرتفع إلى ~٦٫٥ وجاهزية الإنتاج إلى ~٥٫٥.
