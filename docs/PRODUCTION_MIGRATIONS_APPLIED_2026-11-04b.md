# نتيجة ترحيلات الإنتاج — 2026-11-04 (الدفعة الثانية: حماية الإجازات)

**تنبيه: هذه الترحيلات لم تمر عبر `npm run db:deploy:production`.** طُبّقت على مشروع Muhimmat (`plxpehtkabmfkdlgjyin`) عبر موصل Supabase (`execute_sql`، معاملة واحدة لكل ترحيل) بطلب مباشر من المشغّل. لم تؤخذ نسخة احتياطية من البوابة ولا يوجد سجل اعتماد تحت `.backups/`. الترحيلات هيكلية فقط (triggers ودوال وسياسة وقيود `NOT VALID`) ولا تعدّل أي صف.

- `20261104130000_leave_request_transition_guard.sql`
- `20261104140000_user_roles_delete_admin_guard.sql`
- `20261104160000_leave_ledger_cascade_and_finance_checks.sql`

سُجّلت الإصدارات في `supabase_migrations.schema_migrations` بأرقامها الصحيحة، وعمود `statements` يحمل إشارة إلى ملف المستودع بدل النص الكامل.

## الفحص قبل التطبيق (قراءة فقط)

صفر طلبات معتمدة بلا خصم، صفر قيود دفتر مشبوهة، صفر تصفيات سابقة، صفر صفوف تخالف قيود المبالغ، لا تعارض أسماء، ودوال الاعتماد `SECURITY INVOKER` كما في المستودع.

## ما تغيّر

- `leave_requests`: لا يتغير `status` ولا `deducted_days` ولا `employee_id` ولا يُدرج طلب معتمد إلا عبر دوال الاعتماد/الرفض/الإلغاء. الدوارات المقيّدة هي `authenticated` و`anon` فقط.
- `leave_ledger`: الإدخال المباشر لـ `opening` فقط (حد 365 ويحتاج `leaves.approve`)، والتصحيح عبر `add_leave_adjustment`، وقفل استشاري لكل موظف في التصفية والاعتماد والإلغاء.
- `user_roles`: حذف دور admin أو دور Super Admin لم يعد متاحًا لغير Super Admin.
- حذف موظف له سجل إجازات يعمل (الدالة `leave_ledger_block_mutation` صارت `SECURITY DEFINER` وتسمح بالحذف المتتالي فقط).
- قيود `CHECK` على المبالغ في `advances` و`external_deductions` و`employee_wallet_transactions` بحالة `NOT VALID`.

## التحقق بعد التطبيق (قراءة كتالوج)

التريجران موجودان، دوال الاعتماد/الرفض/الإلغاء تحمل العلم، التصفية تحمل القفل، `add_leave_adjustment` موجودة، سياسة حذف `user_roles` تتضمن الحماية، القيود الخمسة موجودة (`convalidated = false`)، والإصدارات الثلاثة مسجلة. لم تُجرَّب الدوال على بيانات الإنتاج؛ دليل السلوك هو pgTAP المحلي (36 ملفًا نجحت).

## بوابة النشر وسجل الـ drift

`db:prepush` أظهر 178 فرقًا مقابل 175 في baseline السابق. الفرق الإضافي هو `execute_acl` فقط على دوال جديدة (`add_leave_adjustment` و`leave_ledger_guard_insert` و`leave_requests_guard_transition`) وتغيّر بصمة `execute_acl` لـ `leave_ledger_block_mutation`: صلاحيات Supabase الافتراضية في الإنتاج مقابل إعادة التشغيل المحلية. لا فرق غير ذلك. اعتُمد baseline جديد `production-drift-baseline-20261104b-postdeploy.json` (178 إدخالًا، بصمة `7d4e56e4…6d19`).

## للمتابعة

- دالتا `apply_leave_to_attendance` و`revoke_leave_from_attendance`: اختبار `reconciliation_baseline` يشترط ألا تُنفَّذ من أدوار الـ API لكن الإنتاج يسمح بها، وبدونها تفشل دوال الاعتماد/الإلغاء في قاعدة تُبنى من الترحيلات. يحتاج قرارًا (جعلها `SECURITY DEFINER` أو تعديل الاختبار).
- `deducted_days` ما زال يأتي من العميل: قرار منتج.
- دوال الـ triggers الجديدة و`add_leave_adjustment` قابلة للتنفيذ من `anon` بحكم الإعداد الافتراضي؛ لا خطر فعلي (الـ triggers لا تُستدعى مباشرة، والدالة تفحص `has_permission`)، ويمكن سحبها لاحقًا بـ `REVOKE`.
