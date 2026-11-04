# خطة التحسين المرتّبة — Wasla — 2026-11-04

> مبنية على [`PROJECT_REVIEW_2026-11-04.md`](./PROJECT_REVIEW_2026-11-04.md). مصممة للتنفيذ بواسطة Codex على **خطوات صغيرة مستقلة**: كل مهمة = PR واحد، فيها اختبار رجعي يفشل قبل الإصلاح وينجح بعده.
>
> **قواعد عامة لكل المهام:**
> - ابدأ بـ `git worktree list` و`git -C <worktree> status --short` لكل worktree — في جلسات متوازية بتشتغل بتعديلات غير ملتزمة.
> - لا `npm audit fix --force` (بيكسر exceljs).
> - لا تعديل `.tsx` عربي عبر PowerShell `-replace` (بيعمل mojibake).
> - أي هجرة Supabase: ملف جديد فقط (لا تعديل هجرات قديمة)، ثم `npm run manifest:legacy-migrations` و`npm run test:migrations`، والتحقق بـ `npm run db:baseline-reset` (Docker، مهمة واحدة في المرة). **النشر للإنتاج خارج نطاق Codex** ويحتاج اعتماد صريح من المالك عبر `npm run db:deploy:production`.
>
> **مفتاح الجهد:** S ≤ نصف يوم · M = 1–2 يوم · L = 3–5 أيام.

---

## P0 — أمان وصلاحيات (ابدأ هنا)

### P0-1 · مواءمة API إدارة المستخدمين مع قاعدة "admin لـ Super Admin فقط" (F1)
- **التأثير:** عالٍ — يمنع admin عادي من إنشاء/ترقية admin أو الاستيلاء على حساب admin آخر.
- **الجهد:** S · **يعتمد على:** لا شيء.
- **الملفات:** `server/lib/domains/admin.js`, `server/lib/api-tests/adminRoleAssignment.test.js` (أو ملف اختبار جديد بجانبه).
- **التغيير:**
  1. لغير Super Admin: ارفض (403 برسالة تبدأ بـ `Only Super Admin can ` لتطابق `INTENDED_FORBIDDEN_PATTERN`) أي `role === 'admin'` في `create_user`/`update_user`.
  2. لغير Super Admin: ارفض أي إجراء (`update_user`, `update_password`, `delete_user`, `revoke_session`) على هدف يحمل دور `admin` في `user_roles` (وسّع `assertSuperAdminTargetProtected` أو أضف `assertAdminTargetProtected`).
  3. قرار منتج مطلوب (اسأل المالك): هل admin يقدر يعدّل حسابه الشخصي عبر هذا الـ API (R6)؟ الافتراض الآمن: منع `is_active:false` وتغيير الدور على النفس.
- **معايير القبول:**
  - اختبارات جديدة: admin عادي + `role:'admin'` → 403؛ admin عادي + هدف admin (update/password/delete/revoke) → 403؛ Super Admin لنفس الحالات → 200؛ admin عادي + هدف `hr` → 200.
  - `npm run test:server` أخضر.
  - تعليق السطر 12 في `20261028090100_admin_only_permission_management.sql` يصبح صحيحاً (لا تعدّل الهجرة؛ وثّق في `docs/PERMISSIONS.md`).

### P0-2 · ربط أوامر الإدارة في Telegram بهوية المرسل (F2)
- **التأثير:** عالٍ — يغلق استيراد بيانات بـ service_role وتسريب بيانات المناديب لأي عضو في الجروب.
- **الجهد:** M · **يعتمد على:** لا شيء (يفضَّل بعد P0-1 لنفس المراجع).
- **الملفات:** `server/lib/telegramWebhook.js` (`:504-509`, `:668`, `:744`, `:747+`, ومعالجات `/inspect` والأزرار السريعة)، `server/lib/telegramWebhook.test.js`.
- **التغيير:** قبل أي فرع `isAdmin` مميَّز، حلّ هوية `from.id` إلى مستخدم Wasla نشط بصلاحية مناسبة (أعد استخدام `resolveRequestReviewer` أو مثيلاً له: `fuel`/`employees` view/edit حسب الأمر). المرسل غير المرتبط يحصل على رد عام ثابت ولا يُنفَّذ شيء. استثناء `/id` يبقى كما هو.
- **معايير القبول:**
  - اختبار: مرسل غير مرتبط في جروب الإدارة يرسل مستند/`/import_fuel`/`/find` → لا استدعاء لـ `adminClient` للكتابة أو للبحث.
  - اختبار: مرسل مرتبط بصلاحية → السلوك الحالي محفوظ.
  - توثيق في `docs/TELEGRAM_PLATFORM.md` أن ربط حساب Telegram شرط لأوامر الإدارة (تغيير تشغيلي يجب إبلاغ الفريق به قبل النشر).

### P0-3 · منع تغيير `status` في `leave_requests` خارج RPC الاعتماد (F3)
- **التأثير:** متوسط — يغلق تجاوز فصل الصلاحيات ويمنع اعتماد بدون خصم رصيد.
- **الجهد:** S–M · **يعتمد على:** لا شيء.
- **الملفات:** هجرة جديدة `supabase/migrations/<ts>_leave_requests_status_guard.sql`، اختبار pgTAP جديد `supabase/tests/leave_requests_status_guard.test.sql`.
- **التغيير:** trigger `BEFORE UPDATE` يرفض `NEW.status IS DISTINCT FROM OLD.status` إلا من داخل دوال الاعتماد/الرفض/الإلغاء (مثلاً عبر `set_config('wasla.leave_transition','on',true)` داخل الـ RPCs)، أو تضييق السياسة بـ `WITH CHECK (status = (SELECT status ...))`. راجع كل RPCs في `20260810130000_leave_request_actions.sql` ومسار الإلغاء من صاحب الطلب قبل الاختيار.
- **معايير القبول:** pgTAP: مستخدم `leaves.edit` بدون `approve` يحدّث الحالة → خطأ `42501`؛ RPC الاعتماد ما زال ينجح ويخصم الرصيد؛ `npm run test:migrations` و`db:baseline-reset` خضر.

### P0-4 · `salary-engine` يحترم مصفوفة صلاحيات `salaries` (F4)
- **التأثير:** متوسط.
- **الجهد:** S · **يعتمد على:** لا شيء.
- **الملفات:** `server/lib/domains/salary.js`, `server/lib/domains/payrollRole.js`, `api/_lib.js` (`requireRole`)، اختبار جديد.
- **التغيير:** استبدل فحص الدور بـ `callerClient.rpc('has_permission', { ... 'salaries', 'edit' })` (تحقق من توقيع الدالة الفعلي في الهجرات). علّم `requireRole` كـ deprecated أو احذفه لو بلا مستدعين.
- **معايير القبول:** finance مع `salaries.can_edit=false` → 403؛ finance بالقالب → 200؛ viewer بصف صريح `can_edit=true` → يتبع قرار المنتج (وثّقه).

---

## P1 — تحصين وتوحيد

### P1-1 · تضييق CSP (F5)
- **التأثير:** متوسط · **الجهد:** S · **الملفات:** `vercel.json`, `frontend/index.html` (لو فيه meta CSP).
- **التغيير:** احذف `https://*.vercel.app` و`https://*.supabase.co` من `script-src` (والـ `connect-src` استبدل `*.supabase.co` بنطاق المشروع الفعلي). احذف `X-XSS-Protection`. ابدأ بـ `Content-Security-Policy-Report-Only` في Preview لو في شك.
- **القبول:** E2E `public` و`chromium` خضر؛ لا أخطاء CSP في console على Preview deploy؛ Sentry وGA شغالين.

### P1-2 · حماية الأهداف في سياسة DELETE على `user_roles` (F6)
- **التأثير:** متوسط · **الجهد:** S · **يعتمد على:** P0-1 (نفس القاعدة).
- **التغيير:** هجرة جديدة تضيف لفرع admin: `role <> 'admin'`، استثناء صفوف Super Admin، استثناء `user_id = auth.uid()`، و`TO authenticated`.
- **القبول:** pgTAP في `admin_only_permission_management.test.sql` (أو ملف جديد): admin عادي يحذف دور admin آخر/Super Admin/نفسه → 0 صفوف.

### P1-3 · إلغاء الجلسات عند تعطيل الحساب (R1)
- **الجهد:** S · **الملفات:** `server/lib/domains/admin.js` (`handleUpdateUser`)، `adminSessionRevocation.test.js`.
- **القبول:** `update_user` بـ `is_active:false` يستدعي `admin_revoke_user_sessions` مرة واحدة؛ فشل الإلغاء يرجّع خطأ ولا يترك حالة نصف مطبّقة (أو يُسجَّل بوضوح).

### P1-4 · التحقق من R2 (profiles account-state) وR3 (presence)
- **الجهد:** S لكل منهما (تحقق) + S/M إصلاح لو ثبت.
- **القبول:** pgTAP لـ R2؛ اختبار Supabase محلي لـ R3 بمفتاح anon فقط. سجّل النتيجة في هذا الملف.

### P1-5 · مصدر حقيقة واحد للصلاحيات في Node
- **التأثير:** عالٍ على المدى المتوسط (يمنع تكرار F1/F2/F4) · **الجهد:** M · **يعتمد على:** P0-1..P0-4.
- **التغيير:** وحدة `server/lib/authz.js` تعرض `assertPermission(callerClient, key, action)` و`assertNotProtectedTarget(...)` تستدعي دوال الـ DB (`has_permission`, `has_settings_management_access`) بدل إعادة تنفيذها. انقل `resolveUserManagementAccess` و`assertTelegramPermission` إليها.
- **القبول:** لا يوجد فحص `role ===`/`roles.has(` للتفويض في `server/lib` خارج الوحدة (أضف اختبار grep-guard مثل `permission_matrix_gates.test.sql` لكن لـ JS).

### P1-6 · تشغيل pgTAP على كل PR يلمس `supabase/`
- **الجهد:** M · **الملفات:** `.github/workflows/system-audit.yml`.
- **القبول:** PR يغيّر سياسة ويكسر pgTAP يفشل في CI. راقب زمن الـ job (Docker ~10 دقائق) — شغّله فقط عند `run_supabase == 'true'`.

---

## P2 — جودة وصيانة

| المهمة | التأثير | الجهد | الملفات | القبول |
|---|---|---|---|---|
| P2-1 توحيد Node في CI على 24 وحذف polyfill الـ WebSocket لو مبقاش لازم | منخفض | S | `.github/workflows/system-audit.yml:119`, `api/_lib.js:1-5` | كل الـ workflows على 24؛ `test:server` أخضر |
| P2-2 `cleanEnv` على `SUPABASE_SERVICE_ROLE_KEY` (R5) | منخفض | S | `api/_lib.js:34` | اختبار بقيمة محاطة بعلامات تنصيص |
| P2-3 تثبيت إصدارات ai-backend (`requirements.txt` → lock أو `==`) وتشغيل `pytest` كامل في CI | متوسط | S | `ai-backend/requirements.txt`, `system-audit.yml` | `test_security.py` و`test_request_limits.py` تعمل في CI |
| P2-4 تقسيم `telegramWebhook.js` إلى router + handlers لكل أمر مع gating مركزي | متوسط | L | `server/lib/telegramWebhook.js`, `server/lib/telegram/` | نفس الاختبارات خضر؛ لا دالة > ~150 سطر؛ كل أمر إداري يمر بـ gate واحد |
| P2-5 تقسيم `server/lib/domains/telegram.js` (1657 سطر) حسب الـ action | متوسط | L | نفس الملف | `barrel.test.js` وكل اختبارات telegram خضر |
| P2-6 حذف تعليقات `FIX #n` التاريخية واستبدالها بتعليقات "لماذا" قصيرة | منخفض | S | `api/_lib.js`, `server/index.js` | لا تغيير سلوك |
| P2-7 تحديث `graphify-out` (`graphify update .`) وإضافة ملاحظة الحداثة في README | منخفض | S | `graphify-out/` | الجراف مبني من HEAD |
| P2-8 فهرس توثيق واحد لحالة النظام والإطلاقات | منخفض | S | `docs/README.md` جديد أو `CURRENT_SYSTEM_STATUS.md` | روابط لكل سجل إطلاق وتدقيق |
| P2-10 أخطاء تشغيل workers في vitest (6 timeouts على Windows) | متوسط | S | `frontend/vitest.config.ts` | `vitest run` يخرج بـ exit 0 تلات مرات ورا بعض |
| P2-11 ثغرات `minimatch` اللي جاية من exceljs: `overrides` موجّهة، **ممنوع `--force`** | منخفض | S–M | `package.json` | `npm audit --omit=dev` نضيف، وكل ميزات Excel شغالة |
| P2-12 إضافة `pytest` لـ requirements التطوير في ai-backend | منخفض | S | `ai-backend/` | `python -m pytest` يشتغل من venv جديدة |
| P2-9 اختبار E2E لصلاحيات متعددة الأدوار (admin/hr/finance/viewer) على الصفحات الحساسة | متوسط | M | `frontend/e2e/` | سيناريو واحد على الأقل لكل دور |

---

## ترتيب التنفيذ المقترح والاعتماديات

```
P0-1 ─┬─> P1-2 ─┐
P0-2 ─┤         ├─> P1-5 ─> P2-4 / P2-5
P0-3 ─┤         │
P0-4 ─┘   P1-3 ─┘
P1-1, P1-4, P1-6, P2-1..P2-3, P2-6..P2-9  (مستقلة، أي ترتيب)
```

- P0-1..P0-4 مستقلة عن بعض ويمكن تنفيذها بالتوازي في worktrees منفصلة (مع مراعاة أن P0-3 وP1-2 هجرات — لا تشغّل Docker لهما بالتوازي).
- **P0-3 وP1-2 تحتاجان نشر إنتاج** بعد الدمج — قرار المالك وليس Codex.
- P0-2 تغيير تشغيلي (أعضاء الجروب غير المرتبطين هيبطلوا يقدروا يستوردوا) — بلّغ الفريق قبل النشر.

## تعريف "تم" لكل PR
1. اختبار رجعي جديد كان يفشل قبل التغيير.
2. `npm run test:server`، `npm run typecheck -w frontend`، `npm run lint:strict -w frontend`، `npx vitest run` (لو لمس الـ frontend)، و`npm run test:migrations` (لو لمس `supabase/`) — كلها خضر.
3. تحديث التوثيق المعني (`docs/PERMISSIONS.md`, `docs/TELEGRAM_PLATFORM.md`).
4. لا أسرار في الـ diff أو السجلات.
