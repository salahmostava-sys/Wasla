# نتيجة ترحيلات الإنتاج — 2026-11-05

**تنبيه: هذا الترحيل لم يمر عبر `npm run db:deploy:production`.** طبّقه المشغّل يدويًا في SQL Editor على مشروع Muhimmat (`plxpehtkabmfkdlgjyin`) وسجّل الإصدار بنفسه. لا نسخة احتياطية من البوابة ولا سجل تحت `.backups/`. الترحيل لا يعدّل صفوفًا (دوال وصلاحيات فقط).

- `20261105090000_leave_attendance_helpers_internal.sql` (PR #117)

## ما تغيّر

- `approve_leave_request` و`cancel_leave_request` أصبحتا `SECURITY DEFINER` بالجسم نفسه، وأول أمر فيهما ما زال فحص `has_permission`.
- `apply_leave_to_attendance` و`revoke_leave_from_attendance` لم يعد لأي دور API صلاحية تنفيذهما.

## التحقق بعد التطبيق (من المشغّل، على الإنتاج)

| الدالة | `prosecdef` | `authenticated` | `anon` |
|---|---|---|---|
| `apply_leave_to_attendance` | false | false | false |
| `approve_leave_request` | true | true | false |
| `cancel_leave_request` | true | true | false |
| `revoke_leave_from_attendance` | false | false | false |

وسجل `schema_migrations` يحوي `20261105090000`.

## ما لم يُنجز بعد: baseline الـ drift

اعتماد baseline جديد توقف عند البوابة (`db:baseline:review`): «T4 migration conflicts detected (2 unapproved)»، والمصدر ترحيل معلّق من PR #118 (`20261105120000_rls_initplan_permission_checks.sql`) غير مطبّق في الإنتاج وتعارضاته لم تُعتمد. هذه تعارضات تخص ذلك الترحيل ولا يحق لهذا التسجيل اعتمادها. لذلك يبقى `approvedHistoricalDriftBaseline` على `production-drift-baseline-20261104b-postdeploy.json` (حدّه `20261104160000`). المتوقع أن يظهر في `db:prepush` فرق جديد على `approve_leave_request` و`cancel_leave_request` (تغيّر `SECURITY DEFINER` وقوائم التنفيذ) حتى يُولَّد baseline جديد.

**الخطوة التالية:** بعد تطبيق ترحيل #118 (أو اعتماد تعارضاته من صاحبه) شغّل `db:baseline:review` ثم `db:baseline:approve` ليربط الحد `20261105090000`.
