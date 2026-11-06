# نتيجة ترحيلات الإنتاج — 2026-11-05 (الدفعة الثانية: RLS InitPlan)

**تنبيه: هذا الترحيل لم يمر عبر `npm run db:deploy:production`.** طُبّق من SQL Editor على مشروع Muhimmat (`plxpehtkabmfkdlgjyin`) ثم سُجّل بـ `supabase migration repair --status applied 20261105120000`. لا نسخة احتياطية من البوابة ولا سجل تحت `.backups/`. الترحيل يعيد كتابة تعبيرات سياسات RLS فقط ولا يعدّل صفوفًا.

- `20261105120000_rls_initplan_permission_checks.sql` (PR #118)

## ما تغيّر

سياسات RLS التي تستدعي `has_permission` أصبحت تُقيَّم مرة واحدة لكل عبارة (InitPlan) بدل مرة لكل صف. الفحص بعد التطبيق (قراءة فقط على الإنتاج): 248 من 249 سياسة `has_permission` ملفوفة؛ المستثناة الوحيدة `public.profiles.unified_delete_policy` عمدًا بسبب حارس التكرار (recursion guard). وسجل `schema_migrations` يحوي الإصدار بأوامره الأربعة كاملة.

## بوابة النشر وسجل الـ drift

بعد دمج PR #120 كان الترحيل معلّقًا وتعارضاته غير معتمدة، فلم تقبل البوابة baseline جديدًا. بعد تطبيقه وتسجيله اعتُمد baseline جديد `production-drift-baseline-20261105-postdeploy.json`: 176 إدخالًا (كان 178)، بصمة `38dfe5b82b3fd78a14d8c25d6827fdf61ed76783a768bc92e9116b8ca63db86f`، حدّه `20261105120000`، واعتمده المشغّل بنفسه من طرفيته.

الفرق عن baseline `20261104b`:

- زال `execute_acl` لـ `apply_leave_to_attendance` و`revoke_leave_from_attendance`: الإنتاج صار مطابقًا للـ replay بعد PR #117.
- تغيّر `execute_acl` لـ `approve_leave_request` و`cancel_leave_request` (سُحب `anon`، و`SECURITY DEFINER`): مقصود، من PR #117.
- تغيّر `using_expression` لسياستي `unified_select_policy` على `attendance_status_configs` و`user_permissions`: لفّ InitPlan من PR #118.

لا فرق غير ذلك.

## للمتابعة

- تشغيل `npm run db:prepush` النهائي (يحتاج اتصال قراءة بقاعدة الإنتاج وكلمة مرور تُدخلها أنت في طرفيتك) للتأكد من صفر معلّق وmatch للـ baseline.
- حساب `deducted_days` على الخادم ما زال قرار منتج.
