# مراجعة شاملة لمشروع Wasla — 2026-11-04

> **النطاق:** مراجعة وتخطيط فقط. لم يُعدَّل أي كود إنتاجي، ولم يُنفَّذ commit أو push أو deploy أو أي تغيير على قاعدة البيانات.
> **المرجع:** `main` عند `d8972d44` (شجرة العمل نظيفة عند البدء).
> **خطة التنفيذ المرتبطة:** [`IMPROVEMENT_PLAN_2026-11-04.md`](./IMPROVEMENT_PLAN_2026-11-04.md)

---

## 1. الملخص التنفيذي

المشروع في حالة **ناضجة وجيدة هندسياً** بشكل عام: طبقة API مُحصّنة (CORS موحّد، حدود حجم الطلب، rate limiting مشترك، مقارنة أسرار بزمن ثابت، رسائل خطأ منقّاة)، و733 اختبار server ناجحة، وtypecheck نظيف، ونظام هجرات Supabase محمي ببوابات fail-closed واختبارات pgTAP، وتوثيق غزير.

لكن فيه **فجوة أساسية متكررة**: قواعد الصلاحيات مكتوبة في أكثر من مكان (RLS في Postgres، ومنطق Node بمفتاح `service_role`، وبوت Telegram)، و**المسارات اللي بتستخدم `service_role` بتتجاوز RLS ومش بتطبّق نفس القواعد**. أهم 4 مشاكل مُتحقَّق منها من المصدر:

| # | المشكلة | الخطورة المقدَّرة | الحالة |
|---|---|---|---|
| F1 | API إدارة المستخدمين يسمح لـ admin عادي (مش Super Admin) يمنح دور `admin` ويعدّل/يحذف/يغيّر باسورد حسابات admin تانية — بعكس قاعدة الـ DB الصريحة | **عالية** | مُتحقَّق من المصدر |
| F2 | أي عضو في جروب الإدارة على Telegram يقدر يرفع ملفات بنزين/كيلومترات (كتابة بـ service_role) ويبحث في بيانات المناديب الشخصية — التحقق بـ chat id بس، مش بهوية المرسل | **عالية/متوسطة** (حسب التحكم في عضوية الجروب) | مُتحقَّق من المصدر |
| F3 | مستخدم عنده `leaves.write` من غير `leaves.approve` يقدر يعمل `PATCH status='approved'` مباشرة عبر PostgREST ويتخطى RPC الاعتماد (وخصم الرصيد) | **متوسطة** | مُتحقَّق من المصدر (مش منفَّذ) |
| F4 | `salary-engine` بيتحقق بالدور فقط (`admin`/`finance`) ويتجاهل مصفوفة صلاحيات `salaries` (منع صريح لا يُحترم) | **متوسطة** | مُتحقَّق من المصدر |

وكمان: CSP بيسمح بـ `script-src https://*.vercel.app https://*.supabase.co` وده بيلغي جزء كبير من حماية CSP ضد XSS (F5)، وسياسة DELETE على `user_roles` مش بتحمي الأهداف (F6).

**التوصية:** أول موجة تنفيذ (P0) تكون لـ F1 وF2 وF3 وF4 — كلها إصلاحات صغيرة ومحصورة، ولكل واحدة اختبار رجعي واضح. بعدها توحيد مصدر الحقيقة للصلاحيات في الـ Node (P1).

---

## 2. المنهجية والتغطية

### ما تم فعلاً
- قراءة تعليمات المشروع: `CLAUDE.md` (عام)، مهارة `code-review-and-quality`، ذاكرة المشروع، تقارير التدقيق الأمني السابقة (`~/security-audit-skill/Wasla/run-5`, `run-6`).
- **graphify:** الجراف الموجود (`graphify-out/GRAPH_REPORT.md`) مبني من commit `887b1cf5` — **قديم بـ 224 commit**. استُخدم فقط للملاحة (god nodes: `Button`, `getErrorMessage`, `cn`, `logError`, `useLanguage`, `useAuthQueryGate`)، وكل ادعاء في التقرير ده متحقق منه بقراءة المصدر الحالي مباشرة.
- قراءة كاملة أو مركّزة لـ: `api/_lib.js`, `api/_requestGuard.js`, `api/data.js`, `api/admin-update-user.js`, `server/index.js`, `server/lib/domains/{admin,dataGateway,salary}.js`, `server/lib/requestValidation.js`, أجزاء من `server/lib/telegramWebhook.js` (الـ gating والـ cron)، `ai-backend/main.py` (المصادقة وCORS)، `vercel.json`, `.github/workflows/{build,system-audit}.yml`, هجرات `20261028090100_admin_only_permission_management.sql`, `20260810120000_leave_management_system.sql`, `20260810130000_leave_request_actions.sql`, `20261028090000_leaves_role_templates.sql`، و`frontend/shared/lib/printing.ts` وما يستدعيه.
- مسح نصي في الـ frontend لمصارف XSS (`dangerouslySetInnerHTML`, `innerHTML`) وأي إشارة لـ `service_role`.
- إعادة التحقق من نتائج run-6 المفتوحة مقابل HEAD الحالي: **لا يوجد أي commit منذ `ad4dd918` لمس** `admin.js` أو `telegramWebhook.js` أو `supabase/migrations` — فالنتائج المفتوحة ما زالت قائمة.

### ما لم يتم (حدود صريحة)
- **مش مراجعة سطر بسطر.** الـ frontend فيه ~1076 ملف TS/TSX و18 module؛ تمت مراجعة عيّنات ومسح بأنماط فقط.
- لم تُشغَّل اختبارات pgTAP (`supabase/tests/*.test.sql`) لأنها تحتاج Docker (`npm run db:baseline-reset`, ~10 دقائق) — ومذكرة المشروع بتحذّر من تشغيل مهام Docker بالتوازي.
- لم يُشغَّل Playwright E2E ولا build الإنتاج.
- لم يُتحقق من حالة الإنتاج (أعضاء جروب Telegram، صفوف الصلاحيات الفعلية، إعدادات Realtime).
- لم تتم مراجعة `.agents/`, `design-system/`, `artifacts/`, ولا منطق حساب الرواتب بالتفصيل (`salaryDomain.ts` 1108 سطر).

### نتائج الفحوص المحلية

| الأمر | النتيجة |
|---|---|
| `npm run test:server` | ✅ **733/733 pass** (~16 ث) |
| `npm run typecheck -w frontend` (`tsc -b --force`) | ✅ exit 0 |
| `npx eslint .` (frontend) | ✅ exit 0، صفر تحذيرات |
| `npx vitest run` (frontend) | ⚠️ **3828/3828 اختبار نجحوا (416 ملف)**، لكن exit 1 بسبب 6 أخطاء `[vitest-pool]: Failed to start forks worker … Timeout` (منها `salaryDomain.test.ts`, `formatters.test.ts`, `fuelService.test.ts`). على الأغلب سببها موارد الجهاز على Windows، مش فشل في اختبار. اتسجّلت كمهمة P2-10 |
| `npm run test:migrations` | ✅ 26/26 |
| `npm run audit:migrations` | ✅ نجح: 0 هجرات جديدة، immutable لحد `20261028090100` |
| `npm audit --omit=dev` | ⚠️ 8 ثغرات moderate، كلها غير مباشرة: `minimatch <11.0.1` عن طريق `exceljs → archiver/zip-stream/readdir-glob` و`rimraf`. الحل المقترح `--force` بينزّل exceljs لـ 4.1.1، **وده ممنوع** (شوف ذاكرة المشروع) |
| `pytest` (ai-backend, venv محلي) | ❌ ماتشغلش: `No module named pytest` في `ai-backend/venv` |

---

## 3. نقاط القوة

1. **تحصين طبقة API ممتاز:** `api/_originPolicy.js` مشترك بين Express وVercel؛ `api/_requestGuard.js` + `_sharedPermits.js` (burst limit، حد تزامن، rate limit مشترك في Postgres)؛ `_requestBodyLimits.js`؛ `helmet` و`x-powered-by` معطّل.
2. **التعامل مع الأسرار سليم:** مقارنة webhook وcron بـ `timingSafeEqual` (`server/lib/telegramWebhook.js:157-161`, `:1032`)؛ `hmac.compare_digest` على bytes في `ai-backend/main.py:233`؛ الـ ai-backend يرفض الإقلاع بدون `AI_INTERNAL_KEY` إلا بعلم صريح `AI_ALLOW_INSECURE`؛ توثيق الـ docs معطّل افتراضياً.
3. **تمييز صحيح بين 401 و503** عند فشل خدمة Auth (`api/_lib.js:83-91`) — بيمنع تسجيل خروج زائف للمستخدمين.
4. **تصنيف أخطاء الإدارة لا يسرّب رسائل PostgREST** (`classifyAdminError` في `server/lib/domains/admin.js:133`).
5. **Data gateway** (`server/lib/domains/dataGateway.js`): allowlist صارم للمسار، `redirect: 'error'`، حد 4MB للاستجابة، timeout، إلغاء عند انقطاع العميل، والهيدرز المُمرَّرة allowlist.
6. **انضباط الهجرات:** سياسة `DATABASE_CHANGE_POLICY.md`، بوابة `db:prepush`، drift baseline، سجلات إطلاق `PRODUCTION_MIGRATIONS_APPLIED_*`، و31 ملف pgTAP، واختبار حارس `permission_matrix_gates.test.sql` بيمنع رجوع سياسات `has_role` فقط.
7. **الإصلاح الكبير لـ run-5** (`20261027120000_permission_matrix_rls_gates.sql`) أغلق 9 مسارات "الدور يتجاوز المنع الصريح".
8. **XSS في الطباعة مُدار:** `printHtmlDocument` موثّق بأنه يتطلب `escapeHtml`، والمستدعي (`modules/alerts/lib/alertsReports.ts:39`) بيطبّقه؛ الباقي بيستخدم `printHtmlTable` (استنساخ DOM).
9. **CI غني:** typecheck + lint strict + coverage + اختبارات server + bundle audit + Playwright + Sonar + Codecov + system-audit بتصنيف التغييرات.

---

## 4. النتائج المُتحقَّق منها (Verified from source)

> "مُتحقَّق من المصدر" = قرأت الكود الحالي وسلسلة الاستدعاء كاملة وشرط التفعيل واضح. **لم يُنفَّذ أي استغلال** ولا اختبار تكامل حي.

### F1 — API إدارة المستخدمين يخالف قاعدة "admin يمنحه Super Admin فقط" — **عالية**

**الدليل:**
- القاعدة في الـ DB: `supabase/migrations/20261028090100_admin_only_permission_management.sql:1-11` (التعليق) و`:93-143` — الـ INSERT/UPDATE على `user_roles` لغير Super Admin يشترط `role <> 'admin'` و`NOT EXISTS (... ur.role = 'admin')` على الهدف. التعليق في السطر 12 بيقول صراحة: *"server/lib/domains/admin.js applies the same rule"* — **وده غير صحيح**.
- `server/lib/requestValidation.js:7`: `roleSchema = z.enum(['admin', 'hr', 'finance', 'operations', 'viewer'])` — `admin` مسموح.
- `server/lib/domains/admin.js:222-227`: لغير Super Admin، الحماية الوحيدة هي `assertSuperAdminTargetProtected` (بتحمي Super Admin بس، مش أصحاب دور admin).
- `admin.js:36-39` و`:100-112`: الكتابة في `user_roles` بـ `supabaseAdmin` (service_role) → **RLS متجاوَز بالكامل**.

**شرط التفعيل:** مستخدم بدور `admin` + صلاحية `settings.can_edit` (افتراضية من القالب) يرسل:
- `{action:'create_user', role:'admin', ...}` → ينشئ admin جديد.
- `{action:'update_user', user_id:<admin آخر>, role:'viewer'}` → يخفّض admin آخر.
- `{action:'update_password', user_id:<admin آخر>, password:...}` → **استيلاء على حساب admin آخر**.
- `{action:'delete_user', user_id:<admin آخر>}`.

**الاختبارات:** `server/lib/api-tests/adminRoleAssignment.test.js` بيغطي بوابة settings بس؛ مفيش حالة `role:'admin'` من admin عادي ولا هدف يحمل admin.

### F2 — أوامر الإدارة في Telegram محمية بـ chat id فقط — **عالية/متوسطة**

**الدليل:** `server/lib/telegramWebhook.js:504-509` — `isAdmin = isAdminGroup || isAdminPersonal` محسوبة من `message.chat.id` فقط. ثم:
- `:668-669`: أي `message.document` في جروب الإدارة → `handleAdminFuelDocumentUpload` (استيراد يكتب بـ `adminClient`).
- `:744-745`: `/import_km`, `/import_fuel` → `handleAdminImportCommand`.
- `:747+`: `/find`, `/search`, `/rider` → `searchRiderForAdmin` → بطاقة بيانات المندوب (هوية/إقامة/جوال).

بالمقارنة، اعتماد الطلبات (`:581-585`) بيستدعي `resolveRequestReviewer` ويتحقق من هوية المرسل. **عدم اتساق داخل نفس الملف.**

**شرط التفعيل:** أي حساب Telegram عضو في جروب الإدارة (موظف سابق، حساب مخترق، شخص اتضاف بالغلط). الخطورة الفعلية تعتمد على مدى إحكام عضوية الجروب — غير متحقق منها.

### F3 — تجاوز RPC اعتماد الإجازة بتحديث مباشر للحالة — **متوسطة**

**الدليل:**
- `supabase/migrations/20260810120000_leave_management_system.sql:365-367`: `leave_requests_update` بيشترط `has_permission('leaves','write')` فقط، بدون قيد على عمود `status`.
- `20260810130000_leave_request_actions.sql:36-60`: مسار الاعتماد الرسمي بيشترط `has_permission('leaves','approve')` ويقفل الصف ويخصم الرصيد.
- لم أجد trigger في الهجرات اللاحقة بيمنع `NEW.status IS DISTINCT FROM OLD.status` لغير المعتمِد.

**شرط التفعيل:** مستخدم له صف صريح `leaves.can_edit=true, can_approve=false` (القوالب الافتراضية في `20261028090000` لا تُنتج هذا المزيج، لكن أي admin يقدر يضبطه من شاشة الصلاحيات) → `PATCH /rest/v1/leave_requests?id=eq.X {status:'approved'}` → اعتماد بدون صلاحية **وبدون خصم رصيد** (عدم اتساق بيانات).

### F4 — `salary-engine` يتجاهل مصفوفة صلاحيات `salaries` — **متوسطة**

**الدليل:** `server/lib/domains/salary.js:75-84` — يقرأ `user_roles` ويسمح لو `admin` أو `finance`، ثم يستخدم `getAdminClient()`. لا يستدعي `has_permission('salaries', ...)`. ده نفس نمط "role-only" اللي أصلحه `20261027120000` في الـ DB، لكنه باقٍ في طبقة Node.

**شرط التفعيل:** مستخدم `finance` عنده `salaries.can_edit=false` صريح → ما زال يقدر يشغّل محرك الرواتب. نفس الملاحظة تنطبق على أي مستدعٍ جديد لـ `requireRole` (`api/_lib.js:182`) و`server/lib/domains/payrollRole.js`.

### F5 — CSP يسمح بتحميل سكربتات من أي مشروع Vercel/Supabase — **متوسطة (تحصين)**

**الدليل:** `vercel.json` header `Content-Security-Policy`: `script-src 'self' blob: https://*.vercel.app https://*.supabase.co ...`. أي مهاجم يقدر ينشر JS على `attacker.vercel.app` أو storage عام في مشروع Supabase خاص بيه. لو حصل أي HTML injection مستقبلاً، الـ CSP مش هيمنع تحميل سكربت خارجي. كمان `X-XSS-Protection: 1; mode=block` مهمل في المتصفحات الحديثة (غير ضار).

### F6 — سياسة DELETE على `user_roles` لا تحمي الأهداف — **متوسطة**

**الدليل:** `20261028090100_admin_only_permission_management.sql:135-143` — فرع admin يشترط `has_permission('roles','delete')` و`has_role(admin)` فقط؛ **لا** يستثني صفوف Super Admin ولا صفوف admin الآخرين ولا صف المستدعي نفسه، بعكس سياسات INSERT/UPDATE في نفس الملف. (Super Admin محمي فعلياً بعمود `profiles.is_super_admin` لا بالدور، لكن حذف دور admin آخر ممكن.)

---

## 5. مخاطر وفرضيات غير مُتحقَّق منها (Needs validation)

| # | الموضوع | الدليل | ليه مش متأكد |
|---|---|---|---|
| R1 | تعطيل مستخدم (`is_active=false`) لا يلغي جلساته | `admin.js:85-97` لا يستدعي `admin_revoke_user_sessions` | RLS و`requireAuth` بيفحصوا `is_active_user`، فالأثر غالباً محدود لـ Realtime/Storage وروابط Telegram — يحتاج اختبار |
| R2 | `profiles` ما زال يقبل تعديل حالة الحساب من "مفوّض settings" | run-6 #3: `20261004114426…sql:66,82` | لم أعد قراءة السياسة؛ منقول من run-6 |
| R3 | Presence channel قد يكشف metadata لعميل anon | run-6 #7: `frontend/shared/hooks/usePagePresence.ts:118,133` | يعتمد على إعداد Realtime authorization في المشروع المنشور |
| R4 | امتلاء خريطة المفاتيح في `_requestGuard` يرجّع 503 لكل IP جديد | `api/_requestGuard.js:62` (`maxKeys=10_000`, نافذة 10 ث) | يحتاج 10k مفتاح مميز خلال 10 ث لكل instance؛ صعب عملياً مع ipKeyGenerator |
| R5 | `SUPABASE_SERVICE_ROLE_KEY` لا يمر عبر `cleanEnv` | `api/_lib.js:34` بعكس URL/ANON | لو اتحط بعلامات تنصيص في Vercel، الـ admin client يفشل؛ ومشتقات الـ gateway key تختلف |
| R6 | `admin.js` يسمح بـ `update_user`/`update_password` على حساب المستدعي نفسه (مثلاً `is_active:false` أو تخفيض دوره) | `admin.js:228` | تأثير ذاتي؛ لكن ممكن يقفل آخر admin بالغلط |
| R7 | مرآة صلاحيات Telegram (`assertTelegramPermission`) تقرأ الصف الصريح فقط | run-6 hardening notes | fail-closed، لكنها تمنع Super Admin ومستخدمي القوالب — عيب وظيفي محتمل |

---

## 6. ملاحظات جودة وصيانة

- **ملفات ضخمة متعددة المسؤوليات:** `server/lib/domains/telegram.js` (1657 سطر)، `server/lib/telegramWebhook.js` (1076)، `frontend/services/telegramService.ts` (1015)، `modules/salaries/lib/salaryDomain.ts` (1108). الـ webhook بالذات بيخلط routing + gating + business logic في دالة واحدة طويلة، وده سبب مباشر لعدم اتساق F2.
- **تكرار منطق الصلاحيات في 3 أماكن** (RLS / Node / Telegram) بدون مصدر حقيقة واحد. `resolveUserManagementAccess` في `admin.js:154` بتعيد تنفيذ `has_settings_management_access()` يدوياً.
- **تعليقات "FIX #n" تاريخية** في `api/_lib.js` و`server/index.js` بتشير لقوائم إصلاح قديمة مش موجودة — ضوضاء.
- **عدم اتساق إصدار Node:** `package.json` يتطلب `^22.22.1 || >=24`، و`build.yml` يستخدم 24، لكن `system-audit.yml:119` يستخدم **20**. وفي `api/_lib.js:1-5` polyfill لـ WebSocket "لـ Node 20 على CI".
- **الجراف `graphify-out` قديم** بـ 224 commit؛ أي وكيل يعتمد عليه هيوصل لاستنتاجات قديمة.
- **مصادر توثيق متعددة للحالة** (`CURRENT_SYSTEM_STATUS.md`, `PRODUCTION_RELEASE_REVIEW_*`, `PRODUCTION_MIGRATIONS_APPLIED_*`) — يُنصح بفهرس واحد.
- **ai-backend:** `requirements.txt` يثبّت fastapi/starlette بنطاق ضيق، لكن `pandas`, `scikit-learn`, `uvicorn`, `redis`, `pydantic` بحد أدنى فقط (`>=`) — بناء غير قابل لإعادة الإنتاج. ومجلد `venv/` و`__pycache__/` موجودين داخل الشجرة (تأكد إنهم في `.gitignore`).
- **إصدارات Actions:** `actions/*@v4` على tags عائمة (third-party مثبتة على SHA — جيد).

---

## 7. فجوات التحقق والتغطية

1. **لا اختبارات رجعية** لـ F1 (role:admin من admin عادي)، F2 (مرسل غير مرتبط في جروب الإدارة)، F3 (PATCH status مباشر)، F4 (finance مع منع صريح).
2. **pgTAP لا يعمل في كل PR:** بيعمل ضمن `supabase-baseline-adoption.yml` (Docker)؛ `system-audit.yml` بيشغّل `test:migrations` فقط. تغيير سياسة RLS ممكن يعدّي PR بدون تنفيذ pgTAP.
3. **ai-backend:** اختبارات smoke فقط في CI عبر `system-audit.mjs`؛ `test_security.py` و`test_request_limits.py` غير واضح إنهم بيتشغلوا.
4. **لا اختبار تكاملي** يثبت أن قواعد Node تطابق قواعد RLS (contract test).
5. **E2E:** مشاريع `public` و`chromium` فقط؛ لا سيناريو صلاحيات متعدد الأدوار.

---

## 8. الملحق: الأوامر المُشغَّلة

```
git status --short ; git worktree list ; git log --oneline ad4dd918..HEAD -- <paths>
npm run test:server
npm run typecheck -w frontend      (tsc -b --force)
npx eslint .                       (frontend)
npx vitest run                     (frontend)
npm run test:migrations
npm run audit:migrations
npm audit --omit=dev
ai-backend/venv/Scripts/python.exe -m pytest -q
```

سجلات التشغيل الكاملة محفوظة مؤقتاً خارج المستودع (scratchpad الجلسة) ولم تُضَف للمستودع.
