# نتيجة ترحيلات الإنتاج — 2026-11-05 (الدفعة الثالثة: حماية حذف الموظف)

**تنبيه: هذا الترحيل لم يمر عبر `npm run db:deploy:production`.** طبّقه المشغّل يدويًا في SQL Editor على مشروع Muhimmat (`plxpehtkabmfkdlgjyin`) وسجّل الإصدار بنفسه. لا نسخة احتياطية من البوابة ولا سجل تحت `.backups/`. الترحيل يضيف دالة وtrigger فقط ولا يعدّل صفوفًا.

- `20261105150000_employee_delete_operational_guard.sql` (PR #124)

## ما تغيّر (البند R-2 في تقرير الفحص)

فحص ما قبل الحذف `check_employee_operational_records` هو `SECURITY INVOKER` (وتثبّته `reconciliation_baseline`)، فالـ RLS تخفي السجلات عن مستخدم يملك صلاحية حذف الموظفين ولا يملك قراءة الرواتب والسلف والحضور والطلبات. كان الفحص يرجع `false`، والحذف يمر، والمفاتيح الأجنبية `ON DELETE CASCADE` تمسح سجلات الموظف. أُضيف trigger `BEFORE DELETE` على `employees` (`SECURITY DEFINER`، بلا EXECUTE لأي دور API) يرفض الحذف بالكود `23503` لجلسات `authenticated` و`anon` عند وجود طلبات أو سلف أو حضور أو تسكين مركبات أو رواتب. `service_role` وpostgres والترحيلات غير مقيّدين. الدور يُقرأ من `current_setting('role')` لأن `current_user` داخل دالة `SECURITY DEFINER` هو صاحب الدالة.

## الفحص قبل التطبيق (قراءة فقط)

المسار الوحيد الذي يحذف موظفين هو `employeeService.deleteById` في الواجهة بدور المستخدم بعد الفحص نفسه؛ لا الخادم ولا الـ API ولا بوت تيليجرام يحذف موظفين. على الإنتاج: الـ trigger غير موجود، والإصدار غير مسجّل، وعلى `employees` عند الحذف trigger واحد فقط (`audit_employees`). 87 من 112 موظفًا لهم سجلات، وسيحميهم الـ trigger.

## التحقق بعد التطبيق (من المشغّل، على الإنتاج)

| `prosecdef` | `authenticated` | `anon` | عدد الـ triggers |
|---|---|---|---|
| true | false | false | 1 |

والإصدار مسجّل في `schema_migrations`.

## بوابة النشر وسجل الـ drift

اعتمد المشغّل بنفسه من طرفيته baseline جديدًا `production-drift-baseline-20261105b-postdeploy.json`: 177 إدخالًا (كان 176)، بصمة `c5234770ff0dc1a00a2ea108cb41a734a09d0a94bed3e308b2bb42b34d480232`، حدّه `20261105150000`. الفرق الوحيد: إدخال `execute_acl` لدالة الـ trigger الجديدة `employees_block_delete_with_records` (ACL افتراضي من Supabase في الإنتاج مقابل إعادة التشغيل المحلية).

نتيجة `db:prepush` من المشغّل (قبل التزام ملف الـ baseline، فكانت شجرة العمل غير نظيفة): 0 ترحيلات معلّقة، `DRIFT BASELINE: MATCH` (177)، `NEW MATERIAL DRIFT: 0`، `UNKNOWN DRIFT: 0`، `LOCAL REPLAY: PASS`، `SQL/RLS TESTS: PASS`، والإخفاق الوحيد «Working tree is not clean».

## للمتابعة

- أعد `db:prepush` بعد دمج هذا التسجيل للتأكد من «SAFE TO PUSH».
- حساب `deducted_days` على الخادم ما زال قرار منتج.
