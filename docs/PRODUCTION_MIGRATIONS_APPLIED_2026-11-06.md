# نتيجة ترحيلات الإنتاج — 2026-11-06 (دفعة فحص الأداء)

طُبّقت عبر `npm run db:deploy:production` على مشروع Muhimmat (`plxpehtkabmfkdlgjyin`)، والـ push اكتمل. الدفعة تضيف فهارس ودوال فقط ولا تعدّل صفوفًا.

- `20261106100000_month_filter_indexes.sql`: 5 فهارس لفلاتر الشهر والتاريخ.
- `20261106100100_monthly_active_employee_ids_rpc.sql`: الدالة `get_monthly_active_employee_ids(text)`.
- `20261106100200_treasury_account_totals_rpc.sql`: الدالة `get_treasury_account_totals()`.
- `20261106100300_replace_daily_shifts_month_rpc.sql`: الدالة `replace_daily_shifts_month_for_app(text,uuid,jsonb)`.

الدفعة من PR #128. بصمتها `7323eb3aa0cb5d4ab11e50c58562c915d11b939d821760b5069cbe8e31a5093d`، ورأس الفرع عند النشر `09d7b429a5d90c4d0b8469f38aaf58a7618239d7`.

## البوابة

- **`db:prepush`:** إعادة التشغيل المحلية واختبارات SQL/RLS نجحت. `DRIFT BASELINE: MATCH` (177)، `NEW MATERIAL DRIFT: 0`، و0 تعارضات. الفرق المتوقع 8 كائنات بالضبط (5 فهارس و3 دوال).
- **تصنيف الخطورة HIGH:** سببه الوحيد أسطر `GRANT`/`REVOKE` على الدوال الجديدة. وضع الاستعادة `high_risk_schema_only`.
- **النسخة الاحتياطية:** دليل schema-only تحت `.backups/perf-audit-20261106/`، وهو مستبعد من git.
  - مصدره dump جديد للـ schema والبيانات من الإنتاج، وبيانات الـ dump بصيغة `--use-copy`. السبب أن الـ CLI الحالي يكتب البيانات INSERT افتراضيًا، والتحقق يقرأ COPY فقط.
  - الاستعادة في container معزول نجحت: `coreSchema` و`businessData` صحيحتان، و0 أخطاء تطبيق، و0 أخطاء غير معروفة.
- **الموافقة:** وافق المشغّل على الدفعة صراحةً («موافق» ثم «تطبيق المايجريشن و دمج الفروع مع main»).

## التحقق بعد التطبيق (قراءة فقط على الإنتاج)

| الدالة | `anon` EXECUTE | `authenticated` EXECUTE | `prosecdef` |
|---|---|---|---|
| `get_monthly_active_employee_ids` | false | true | false |
| `get_treasury_account_totals` | false | true | false |
| `replace_daily_shifts_month_for_app` | false | true | false |

الفهارس الخمسة موجودة، والإصدارات الأربعة مسجّلة في `schema_migrations`.

## سياسة الترحيلات وسجل الـ drift

- **سياسة الترحيلات:** `immutableThrough` تقدّم إلى `20261106100300`، والملفات الأربعة أُضيفت إلى `forwardMigrationsAfterCutoff`.
- **مرشّح الـ baseline:** `supabase/baseline/perf-audit.candidate.json`. يحتوي 180 إدخالًا (كان 177)، وبصمته `735b2eeee16b88554109d377c87f56de5b52d353771010da47b0d05a3cab7b17`.
  - الفرق ثلاثة إدخالات `execute_acl`، واحد لكل دالة جديدة: ACL افتراضي من Supabase في الإنتاج مقابل إعادة التشغيل المحلية.
  - بصمة الإنتاج نفسها معتمدة مسبقًا لـ 10 دوال أخرى.
- **الاعتماد:** اعتمده المشغّل من طرفيته إلى `production-drift-baseline-20261106-postdeploy.json`.
- **`db:prepush` النهائي:** 0 ترحيلات معلّقة، `DRIFT BASELINE: MATCH` (180)، `NEW MATERIAL DRIFT: 0`، `UNKNOWN DRIFT: 0`، `LOCAL REPLAY: PASS`، `SQL/RLS TESTS: PASS`، والتوصية «SAFE TO PUSH».

## للمتابعة

- البنود المؤجلة من فحص الأداء: H11 وM7 وM8 قرارات منتج، وH12 مقترح فقط.
