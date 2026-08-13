# ١٢ — فجوات الاختبار واستراتيجية الاختبار

> **الأساس:** تشغيل فعلي لكل مجموعات الاختبار + تحليل نطاق تقرير التغطية بسكربت كتبته (المخرجات في `16_COMMANDS_AND_RESULTS.md` §٤–٥).

---

## ١. ما يوجد فعلًا

| المجموعة | الأمر | النتيجة الحقيقية |
|---|---|---|
| Vitest (وحدة + تكامل) | `npm run test -w frontend` | ✅ **٩٧ ملفًا · ١١٤٨ اختبارًا · كلها ناجحة** · 43.7s |
| التغطية | `npx vitest run --coverage --maxWorkers=2` | ✅ 72.27% stmts · 57.85% branch · 72.96% funcs · 76.38% lines |
| التغطية (بالإعداد الافتراضي) | `npm run test:coverage` | 🔴 **فشل** — ١٤ انهيار worker · ٢ timeout · 746s |
| Node (تحقّق المدخلات) | `node --test server/lib/requestValidation.test.js` | ✅ ٦ ناجحة |
| Node (سكربتات baseline) | `node --test scripts/baseline/*.test.mjs` | ✅ ٢١ ناجحة |
| Node (تاريخ الـ migrations) | `node --test scripts/check-migration-history.test.mjs` | ✅ ٥ ناجحة |
| Python | `python -m unittest test_smoke -v` | ✅ ١٢ ناجحة |
| E2E (Playwright) | `npx playwright test` | ⚠️ **لم أشغّله** — يحتاج بيانات اعتماد حقيقية |

**١١٤٨ اختبارًا ناجحًا ليس رقمًا صغيرًا.** المشكلة ليست في عدد الاختبارات بل في **أين** هي.

---

## ٢. 🔴 [W-093] الرقم المُعلَن للتغطية (72.27%) يقيس ٣٦٪ من الكود فقط

- **التصنيف:** Testing
- **الخطورة:** **High**
- **الأولوية:** **P1**
- **الثقة:** Confirmed (تحليل `coverage-final.json` بسكربت + معايرة)
- **المكان:** `frontend/vitest.config.ts:23-42`

### الدليل

`vitest.config.ts` **لا يضبط `coverage.all`**. مع مزوّد v8، الملفات التي لا يستوردها أي اختبار **تُحذف من التقرير كليًا** — لا تُحسب كـ 0% بل تُحذف من المقام.

```
=== SCOPE ===
source files (non-test):          395
files in coverage report:         144
files ABSENT from report (0%):    251  (63.5%)
```

بمعايرة statements/code-line على الـ ١٤٤ ملفًا المقيسة (`0.402` عبارة لكل سطر) وتطبيقها على أسطر الملفات الغائبة:

```
covered statements                 : 5,126
statements in measured files       : 7,093
estimated statements in 251 absent : 16,781
estimated total statements         : 23,874

REPORTED coverage (measured subset): 72.27%
TRUE coverage (whole source tree)  : 21.47%
```

> **الرقم ٢١.٤٧٪ تقدير محسوب** بالمعايرة الموضّحة، لا مخرَج أداة. الرقم المؤكَّد من الأداة: **72.27% على ١٤٤ ملفًا من ٣٩٥**. النطاق الحقيقي **~٢١٪–٢٦٪**.

---

### ✅ تحديث: الرقم الحقيقي قِيس فعلًا (بعد تنفيذ الإصلاح)

فعّلت `coverage.all: true` وأعدت التشغيل، فظهرت الأرقام الحقيقية:

```
$ npm run test:coverage        # بعد all: true
 Test Files  98 passed (98)
      Tests  1153 passed (1153)
   Duration  49.44s

All files          |    25.7 |    20.81 |    21.9 |   26.77 |
                     stmts     branch    funcs     lines
```

| المقياس | المُعلَن قبل الإصلاح | **الحقيقي** | الفارق |
|---|---|---|---|
| العبارات (statements) | 72.27% | **25.70%** | ×2.8 مبالغة |
| الفروع (branches) | 57.85% | **20.81%** | ×2.8 |
| الدوال (functions) | 72.96% | **21.90%** | ×3.3 |
| الأسطر (lines) | 76.38% | **26.77%** | ×2.9 |

**تقييم دقّة تقديري:** قدّرت ٢١.٤٧٪ وأعلنت نطاقًا **«~٢١٪–٢٦٪»**. الرقم الفعلي **٢٥.٧٪** — داخل النطاق المُعلَن، وتقديري المركزي كان **متحفّظًا** (أقل من الواقع بـ ٤ نقاط) لأن معايرة statements/سطر بالغت في تقدير عدد العبارات في الملفات الغائبة. **النطاق كان صحيحًا والاتجاه صحيحًا.**

**والأهم:** الاستنتاج لم يتغيّر — الرقم المُعلَن كان يبالغ **بنحو ثلاثة أضعاف**، والحدّ ٥٠٪ كان يمرّ على مقام مُقتطَع.

**الحدود الجديدة** مضبوطة تحت الأرقام الحقيقية مباشرة (٢٥ / ٢٠ / ٢١ / ٢٦) فأصبحت البوابة صادقة لا تجميلية. وأُضيف في `vitest.config.ts` تعليق يمنع رفعها بتضييق `include`.

### والحدّ في CI يمرّ لأن المقام خاطئ

```ts
// vitest.config.ts:36-41
thresholds: { statements: 50, branches: 50, functions: 50, lines: 50 },
```

الحدّ ٥٠٪ يُقاس على الـ ١٤٤ ملفًا وحدها ⇒ يمرّ بمريح، بينما التغطية الحقيقية نصفه. **نفس فئة الخلل في بوابة `typecheck`** (W-066): بوابة خضراء تقيس شيئًا غير الذي يعتقده القارئ.

### الإصلاح

```ts
// frontend/vitest.config.ts
coverage: {
  provider: 'v8',
  reporter: ['text', 'json', 'json-summary', 'html', 'lcov'],
  // بلا all:true تُحذف الملفات غير المستوردة من المقام،
  // فيبدو الرقم أعلى بثلاثة أضعاف من الحقيقة.
  all: true,
  include: ['app/**/*.{ts,tsx}', 'modules/**/*.{ts,tsx}', 'shared/**/*.{ts,tsx}', 'services/**/*.ts'],
  exclude: [
    'node_modules/', 'vitest.setup.ts', '**/*.d.ts', '**/*.config.*',
    '**/mockData', '**/__mocks__', '**/__tests__', '**/types.ts',
    'services/supabase/types.ts',            // مولَّد
    'e2e/**', '**/*.test.*',
  ],
  thresholds: {
    // تُضبط على القيمة الحقيقية بعد all:true ثم تُرفع تدريجيًا
    statements: 20, branches: 20, functions: 20, lines: 20,
  },
},
```
**⚠️ ترتيب مهم:** تفعيل `all: true` **وحده** سيُسقط الرقم إلى ~٢١٪ فيفشل حدّ الـ ٥٠٪ ويُحوِّل CI إلى أحمر. لذا: (١) تفعيل `all: true` (٢) خفض الحدّ إلى الرقم الحقيقي (٣) رفعه ٥٪ كل sprint.

---

## ٣. 🔴 [W-094] وحدة الرواتب: ٣٢ ملفًا بلا أي تغطية — بما فيها طبقة الحفظ والاعتماد

- **الخطورة:** **High** · **الأولوية:** **P0** · **الثقة:** Confirmed
- **الوصف:** من الـ ٢٥١ ملفًا الغائبة، **٣٢ في `modules/salaries`** — وهي الوحدة الأخطر ماليًا:

```
modules/salaries/pages/SalariesPage.tsx
modules/salaries/hooks/useSalaryPersistence.ts   ← 574 سطرًا · يكتب net_salary و is_approved
modules/salaries/hooks/useSalaryActions.ts
modules/salaries/hooks/useSalaryData.ts
modules/salaries/hooks/useSalaryDraft.ts
modules/salaries/hooks/useSalaryIO.ts
modules/salaries/hooks/useSalaryPrint.ts
modules/salaries/hooks/useWpsExport.ts            ← تصدير WPS البنكي الحكومي
modules/salaries/hooks/useBatchPdfExport.ts
modules/salaries/components/SalaryTable.tsx       ← 688 سطرًا · 12 خطأ TS · صيغة صافي #4
modules/salaries/components/SalaryTableCells.tsx
modules/salaries/components/SalaryActionsBar.tsx
modules/salaries/components/WpsExportDialog.tsx
modules/salaries/components/PayslipModal.tsx      ← صيغة صافي #5
modules/salaries/lib/buildSalarySlipHTML.ts
modules/salaries/lib/buildBatchSlipHTML.ts
modules/salaries/lib/salaryMergedPdf.ts
… و15 ملفًا آخر
```

**المُغطَّى في الوحدة: ٥ ملفات فقط** — أهمها `modules/salaries/lib/salaryDomain.ts` (٨٨٨ سطرًا مع ١٠٠٨ أسطر اختبار).

- **النتيجة العملية:** منطق الحساب البحت مُغطّى جيدًا ✅، أمّا **الحفظ والاعتماد والتصدير البنكي** فبلا تغطية إطلاقًا. وهذا يفسّر بدقة **لماذا لم يُكتشف W-043** (خمس صيغ لصافي الراتب): الصيغ الأربع غير المُغطَّاة كلها في ملفات غائبة عن التقرير.
- **الإصلاح:** أولوية الاختبارات الجديدة (§٦).

---

## ٤. فجوات أخرى مؤكدة

### [W-095] لا اختبار واحد لـ RLS ولا للصلاحيات على مستوى قاعدة البيانات

- **الخطورة:** **High** · **الأولوية:** **P0** · **الثقة:** Confirmed
- **الدليل:** بحثت في المستودع كله — لا `pgTAP` · لا `supabase/tests/` · لا اختبار يفتح اتصالًا بقاعدة ويتحقق من سياسة. الموجود: `supabase/oneoff/tenant_rls_smoke_tests.sql` و`phase_1_5_validation_checks.sql` — ملفان **يُشغَّلان يدويًا** خارج أي CI.
- **الأثر المباشر:** **كل** نتائج `04_SUPABASE_RLS_AUDIT_AR.md` (W-014 · W-015 · W-016 · W-017) كانت ستُلتقط باختبار RLS واحد. و«توحيد السياسات» في `20260606000007` أدخل ١٦ سياسة معطوبة بلا أن يمنعها شيء.
- **الإصلاح:** اختبارات RLS في CI (§٦.٢).

### [W-096] لا اختبار لطبقة أمن FastAPI

مسجَّل كـ W-062 في `09`. الاختبارات الاثنتا عشرة كلها تعمل في وضع **المصادقة معطّلة** (التحذير يُطبع في كل تشغيل)، ولا اختبار يغطي `verify_internal_key` ولا `check_rate_limit` ولا `_get_client_ip`.

### [W-097] `test:coverage` غير قابل للتشغيل بالإعداد الافتراضي

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** Confirmed
- **الدليل:**
  ```
  $ npm run test:coverage -w frontend   → exit 1
   Test Files  2 failed | 81 passed (83)
        Tests  2 failed | 863 passed (865)
       Errors  14 errors
     Duration  745.98s
  ```
  الأخطاء الـ ١٤ كلها `[vitest-pool]: Failed to start forks worker` / `Timeout waiting for worker to respond`. والفشلان اختباران استغرقا **٧٠٧ ثانية** بينما حدّهما ١٠ ثوانٍ ⇒ **تجويع موارد لا فشل منطقي**. نجح بـ `--maxWorkers=2` في ١٢٥ ثانية.
- **الأثر:** `npm run audit:frontend` (يتضمّن `test:coverage`) غير قابل للتشغيل. وخطوة `Tests` في `build.yml:42` معرّضة لنفس الهشاشة على runners محدودة.
- **الإصلاح:**
  ```json
  "test:coverage": "vitest run --coverage --maxWorkers=50%"
  ```
  أو في `vitest.config.ts`: `test: { maxWorkers: '50%', testTimeout: 20_000 }`.

### [W-098] اختبارات E2E المصادَق عليها لا تعمل في CI — ولا شيء يُبلّغ بذلك

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed (تحليل الإعداد)
- **الدليل:** `build.yml:75-78`:
  ```yaml
  - name: Run authenticated E2E tests
    if: env.E2E_DASHBOARD_EMAIL != '' && env.E2E_DASHBOARD_PASSWORD != ''
    run: npx playwright test --project=chromium
  ```
  لكن `playwright.config.ts:62-66` يشغّل الـ webServer بـ:
  ```ts
  env: { ...process.env, VITE_SUPABASE_URL: supabaseUrl, VITE_SUPABASE_PUBLISHABLE_KEY: supabaseKey }
  ```
  و`supabaseUrl` يرجع إلى قيمة احتياطية إن لم يُضبط المتغيّر:
  ```ts
  const E2E_FALLBACK_SUPABASE_URL = 'https://placeholder.supabase.co';
  ```
  و`build.yml` **لا يضبط** `VITE_SUPABASE_URL` ولا `VITE_SUPABASE_PUBLISHABLE_KEY` — يضبط بيانات الدخول فقط.
  ⇒ **إمّا** أن السرّين غير مضبوطين فالخطوة تُتخطّى صامتة (لا اختبار مصادَق يعمل)، **أو** أنهما مضبوطان فالتطبيق يشير إلى `placeholder.supabase.co` والدخول يفشل ⇒ CI أحمر. وبما أن CI أخضر، **الاحتمال الأول هو الواقع**: مجموعة E2E المصادَق عليها (`dashboard.spec.ts` · `employees.spec.ts` · `orders.spec.ts` · `salary.spec.ts`) **لا تعمل إطلاقًا**، بلا أي إشارة.
- **الأثر:** أربعة ملفات E2E تُعطي إحساسًا كاذبًا بوجود تغطية شاملة. والشرط الصامت (`if:`) يُخفي التخطّي.
- **الإصلاح:**
  1. ضبط `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` من secrets لمشروع Supabase **مخصّص للاختبار** (لا الإنتاج).
  2. استبدال التخطّي الصامت بإعلان صريح:
     ```yaml
     - name: Report skipped authenticated E2E
       if: env.E2E_DASHBOARD_EMAIL == ''
       run: echo "::warning::Authenticated E2E suite SKIPPED — E2E secrets are not configured."
     ```
- **⚠️ ملاحظة أمنية:** إن كانت بيانات الاعتماد هذه لمستخدم على **الإنتاج**، فذلك «استخدام بيانات إنتاج في الاختبار» — يُعالَج في `13`.

### [W-099] `mocks` قد تُخفي أخطاء حقيقية

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed (فحص الإعداد) · الأثر لكل اختبار يحتاج مراجعة
- **الدليل:** `vitest.config.ts:17-22`:
  ```ts
  env: {
    // Dummy Supabase credentials so client.ts doesn't throw during module init in tests.
    // Real network calls are always blocked by vi.mock('@services/supabase/client').
    VITE_SUPABASE_URL: 'https://test.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'test-anon-key',
  },
  ```
  التعليق صريح: **كل** نداءات Supabase مُستبدَلة. ⇒ لا اختبار واحد يتحقق من:
  - أن سياسة RLS ترفض فعلًا
  - أن أسماء الأعمدة صحيحة (وهذا سبب عدم اكتشاف W-019 — انحراف `types.ts`)
  - أن الـ RPC تُرجع الشكل المتوقّع
  - أن قيد `UNIQUE` يعمل
- **مثال ملموس على ما فوّتته المحاكاة:** `services/maintenanceService.test.ts:42` يحاكي خطأ:
  ```ts
  tableResults.spare_parts = { data: null, error: { message: "Could not find the table 'public.maintenance_parts'" } };
  ```
  أي أن الاختبار يحاكي جدولًا مفقودًا — بينما الجدول **موجود** وله سياسات. المحاكاة تُثبِّت سلوكًا لا يطابق قاعدة البيانات.
- **الإصلاح:** ليس إزالة المحاكاة (هي صحيحة لاختبارات الوحدة) بل **إضافة طبقة تكامل** تعمل على قاعدة حقيقية محلية (§٦.٢). المحاكاة للوحدة، والقاعدة الحقيقية للتكامل.

### [W-100] لا اختبار يتحقق من عمل البوابات نفسها

- **الخطورة:** **High** · **الأولوية:** **P0** · **الثقة:** Confirmed
- **الوصف:** ثلاث بوابات معطّلة أو مضلّلة (`typecheck` W-066 · نطاق التغطية W-093 · E2E W-098) — **وما من اختبار واحد يتحقق من أن بوابة تعمل.**
- **هذه هي الفجوة الجذرية:** ١١٤٨ اختبارًا تتحقق من الكود، وصفر اختبار يتحقق من أن أدوات التحقق تعمل. ولو وُجد اختبار canary واحد لبوابة `typecheck` لما وصل خطأ `Download is not defined` إلى الإنتاج.
- **الإصلاح:** اختبارات meta (§٦.١) — أعلى نسبة قيمة/جهد في هذا التقرير كله.

---

## ٥. تقييم جودة الاختبارات القائمة

| المعيار | التقييم | الدليل |
|---|---|---|
| اختبارات تتحقق من نتيجة حقيقية | ✅ جيد | `salaryDomain.test.ts` (١٠٠٨ أسطر) يتحقق من قيم لا من snapshots |
| snapshots غير مفيدة | ✅ لم أجد إفراطًا | — |
| اختبارات flaky | ⚠️ اثنان (بسبب الموارد لا المنطق) | `UsersAndPermissions.test.tsx` · `useAlerts.test.tsx` |
| اعتماد على ترتيب التنفيذ | ✅ لم أجد | `vi.hoisted` مستخدم صحيحًا |
| عزل قاعدة البيانات | 🔴 لا قاعدة إطلاقًا | كل شيء محاكى (W-099) |
| MSW (محاكاة الشبكة) | ✅ موجود ومُعدّ (`shared/test/msw`, `tests/mocks`) | ✅ بنية جيدة غير مستغلَّة بالكامل |
| تغطية الفروع | ⚠️ 57.85% — الأدنى بين المقاييس | الفروع هي حيث تسكن الأخطاء |
| **`shared/lib/auth`** | 🔴 **٠٪ تغطية فروع** · ٥٠٪ عبارات | أخطر مجلد بأقل تغطية |
| `app/providers` | 🟠 39.5% فروع | `AuthContext` ٤٣١ سطرًا |
| `services/supabase` | 🟠 31% عبارات | — |

### [W-101] `shared/lib/auth` بتغطية فروع صفر

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** Confirmed (من تقرير التغطية)
- **الدليل:**
  ```
  shared/lib/auth   |      50 |        0 |      40 |      50 |
  ```
  المجلد يحتوي `authFailureBus.ts` — الناقل الذي يترجم أخطاء 401 من React Query إلى حالة «غير مصادَق» ويُخرج المستخدم. **صفر تغطية فروع** يعني أن منطق «هل هذا الخطأ يستوجب تسجيل الخروج؟» غير مُختبَر إطلاقًا.
- **الأثر:** فرع خاطئ هنا يُنتج إمّا خروجًا عشوائيًا عند أي خطأ شبكة (تجربة سيئة)، أو **عدم خروج عند 401 حقيقي** (مشكلة أمنية). و`isStrictUnauthenticatedError` (المستخدم في `App.tsx:58`) هو بالضبط الفرع غير المُختبَر.

---

## ٦. استراتيجية الاختبار المقترحة

مرتَّبة بنسبة القيمة إلى الجهد، لا بالترتيب التقليدي للهرم.

### ٦.١ الطبقة صفر: اختبارات meta — تتحقق من أن البوابات تعمل (**الأولوية القصوى**)

أربعة اختبارات صغيرة تمنع كل فئة الأخطاء التي أسقطت الإنتاج:

```js
// scripts/gates.test.mjs — يُشغَّل في CI قبل أي شيء آخر
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync, readFileSync } from 'node:fs';

const run = (cmd, args) => {
  try { execFileSync(cmd, args, { stdio: 'pipe' }); return { ok: true }; }
  catch (e) { return { ok: false, out: String(e.stdout) + String(e.stderr) }; }
};

test('typecheck gate actually fails on a type error', () => {
  const f = 'frontend/modules/__gate_canary.ts';
  writeFileSync(f, 'export const x: number = "nope";\n');
  try {
    assert.equal(run('npm', ['run', 'typecheck', '-w', 'frontend']).ok, false,
      'typecheck passed despite a deliberate type error — the gate is not wired up');
  } finally { rmSync(f, { force: true }); }
});

test('typecheck gate actually fails on an undefined identifier', () => {
  // الفئة الحرفية التي أسقطت الإنتاج: أيقونة مستخدمة بلا import
  const f = 'frontend/modules/__gate_canary2.tsx';
  writeFileSync(f, 'export const C = () => <div>{NotImported}</div>;\n');
  try {
    assert.equal(run('npm', ['run', 'typecheck', '-w', 'frontend']).ok, false,
      'typecheck passed despite an undefined identifier');
  } finally { rmSync(f, { force: true }); }
});

test('coverage measures the whole source tree, not just imported files', () => {
  const cfg = readFileSync('frontend/vitest.config.ts', 'utf8');
  assert.match(cfg, /all:\s*true/,
    'coverage.all is not enabled — the reported percentage excludes untested files entirely');
});

test('every grantable permission key is actually enforced somewhere', async () => {
  // يمنع تكرار W-001 (المسار /wallet محروس بمفتاح مختلف)
  const { PERMISSION_PAGE_ENTRIES } = await import('../frontend/shared/constants/permissionPages.ts');
  const app = readFileSync('frontend/app/App.tsx', 'utf8');
  const SERVER_ONLY = new Set(['ai_analytics']);
  const unenforced = PERMISSION_PAGE_ENTRIES
    .map((e) => e.key)
    .filter((k) => !SERVER_ONLY.has(k) && !app.includes(`pageKey="${k}"`));
  assert.deepEqual(unenforced, [],
    `permission keys grantable in the UI but never used as a route guard: ${unenforced}`);
});
```

### ٦.٢ اختبارات RLS — الأعلى قيمة أمنية

تُشغَّل على قاعدة محلية (`npx supabase start && npx supabase db reset`):

```sql
-- supabase/tests/rls.test.sql
BEGIN;
SELECT plan(12);

-- بيانات اختبار: مستخدم viewer بكل الصلاحيات مرفوضة
INSERT INTO auth.users (id, email) VALUES ('11111111-1111-1111-1111-111111111111','viewer@test.local');
INSERT INTO public.profiles (id, is_active) VALUES ('1111…1111', true);
INSERT INTO public.user_roles (user_id, role) VALUES ('1111…1111', 'viewer');

SET LOCAL role authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- W-014: بيانات المنشأة البنكية
SELECT is((SELECT count(*)::int FROM public.trade_registers), 0,
          'viewer must not read trade_registers (employer IBAN / MOL number)');
SELECT is((SELECT count(*)::int FROM public.salary_schemes), 0, 'viewer must not read salary schemes');
SELECT is((SELECT count(*)::int FROM public.pricing_rules),  0, 'viewer must not read pricing rules');

-- W-015: الدوام يغذّي الرواتب
SELECT is((SELECT count(*)::int FROM public.daily_shifts), 0, 'viewer must not read shifts');
SELECT throws_ok(
  $$INSERT INTO public.daily_shifts (employee_id, app_id, date, hours_worked)
    VALUES ('22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333','2026-07-15',8)$$,
  '42501', NULL, 'viewer must not insert shifts (they add money to salaries)');

-- W-016: قواعد الاحتساب المختلط
SELECT throws_ok($$UPDATE public.app_hybrid_rules SET shift_rate = 9999$$,
  '42501', NULL, 'viewer must not change hybrid shift_rate (affects every employee)');

-- W-017: تعداد المستخدمين
SELECT is((SELECT count(*)::int FROM public.profiles WHERE id <> '1111…1111'), 0,
          'viewer must not enumerate other users');

-- الأساسيات التي يجب أن تبقى محكمة (اختبار انحدار)
SELECT is((SELECT count(*)::int FROM public.salary_records),  0, 'viewer must not read salaries');
SELECT is((SELECT count(*)::int FROM public.advances),        0, 'viewer must not read advances');
SELECT is((SELECT count(*)::int FROM public.audit_log),       0, 'viewer must not read the audit log');
SELECT is((SELECT count(*)::int FROM public.treasury_transactions), 0, 'viewer must not read treasury');
SELECT throws_ok($$UPDATE public.user_roles SET role='admin' WHERE user_id='1111…1111'$$,
  '42501', NULL, 'no self privilege escalation');

SELECT * FROM finish();
ROLLBACK;
```

وفحص ساكن يعمل بلا قاعدة (رخيص، يُشغَّل على كل PR):

```js
// scripts/database/rls-invariants.test.mjs
test('no policy has a self-defeating OR branch', …);          // W-014
test('every table has RLS enabled', …);
test('no SECURITY DEFINER function lacks SET search_path', …);
test('no policy references user_metadata', …);
test('daily_shifts is at least as restricted as daily_orders', …);  // W-015
test('no function matching /salary|calculate/ is granted to anon or authenticated', …);  // W-055
```

### ٦.٣ اختبارات محرك الرواتب — الأعلى قيمة مالية

مجموعة الحالات الكاملة في `07_SALARY_ENGINE_AUDIT_AR.md` §٧. الأولوية:
1. **تكافؤ الصيغ** (§٧.٥ P1–P6) — يكشف W-043 مباشرة
2. **صمود الراتب المعتمد** (§٧.٤ C6–C8) — يكشف W-021 و W-044
3. الحالات الحدّية (§٧.٢ E1–E12)

### ٦.٤ اختبارات API (تكامل)

```js
// server/lib/handlers.test.js
test('salary-engine rejects operations role with 403', …);
test('salary-engine rejects unknown payload fields (strict schema)', …);
test('admin-update-user: delegate cannot grant the admin role', …);   // assertDelegateAllowed
test('admin-update-user: delegate cannot modify an admin account', …);
test('setCors rejects an unlisted origin', …);                        // W-036
test('setCors returns 503 in production when ALLOWED_ORIGINS is empty', …);
test('ai-chat rejects a client-supplied system message', …);          // W-033
test('ai tools never return national_id or phone', …);                // W-034
```

### ٦.٥ اختبارات أمن FastAPI

الستة المقترحة في `09_AI_BACKEND_AUDIT_AR.md` §W-062.

### ٦.٦ E2E

إصلاح W-098 أولًا (بيانات اعتماد مشروع اختبار)، ثم مسارات حرجة: تسجيل الدخول → لوحة التحكم · إدخال طلبات يومية · حساب راتب → اعتماد → طباعة كشف · تصدير WPS · إدارة مستخدم.

### ٦.٧ اختبارات انحدار أمني

اختبار واحد لكل نتيجة Critical/High مؤكَّدة، مربوط بمعرّفها:
```js
test('W-014: trade_registers is admin-only for SELECT', …);
test('W-015: daily_shifts writes require a role', …);
test('W-021: an approved salary survives recalculation', …);
test('W-031: the payslip iframe sandbox is effective', …);
test('W-032: WPS CSV neutralises formula injection', …);
test('W-043: all net-salary formulas agree', …);
```

### ٦.٨ ما لا أوصي به الآن

- **Visual regression** — مفيد لكن ليس قبل إصلاح الفجوات الوظيفية والأمنية.
- **Load tests** — مؤجّلة حتى إصلاح W-049 و W-075، فالنتائج ستكون بديهية (سيفشل) ولن تضيف معلومة.
- **Contract tests** — القيمة الأعلى منها ستأتي مجانًا من إعادة توليد `types.ts` وربطها ببوابة CI (W-019).

---

## ٧. خطة تنفيذ مقترحة

| المرحلة | العمل | الجهد | الأثر |
|---|---|---|---|
| **١** | ٤ اختبارات meta (§٦.١) + إصلاح `typecheck` + `maxWorkers` | صغير | **يمنع فئة الخطأ التي أسقطت الإنتاج** |
| **٢** | فحوص RLS الساكنة (§٦.٢ الجزء الثاني) — بلا قاعدة، رخيصة | صغير | يمنع تكرار W-014/W-015 |
| **٣** | اختبارات تكافؤ صيغ الرواتب (§٦.٣ بند ١) | متوسط | يكشف W-043 ويثبّت الإصلاح |
| **٤** | `all: true` + خفض الحدّ إلى الحقيقي ثم رفعه تدريجيًا | صغير | شفافية حقيقية |
| **٥** | اختبارات RLS على قاعدة محلية (§٦.٢) | كبير (يحتاج Docker في CI) | أعلى قيمة أمنية |
| **٦** | اختبارات API (§٦.٤) + أمن FastAPI (§٦.٥) | متوسط | — |
| **٧** | تغطية `useSalaryPersistence` و`SalaryTable` و`shared/lib/auth` | كبير | يسدّ أخطر الفجوات |
| **٨** | إصلاح E2E ثم توسيعها | متوسط | — |

---

## ٨. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-100** | لا اختبار يتحقق من أن البوابات نفسها تعمل — الفجوة الجذرية | **High** | **P0** | Confirmed |
| **W-094** | ٣٢ ملفًا في وحدة الرواتب بلا تغطية (منها الحفظ والاعتماد وWPS) | **High** | **P0** | Confirmed |
| **W-095** | صفر اختبار لـ RLS أو الصلاحيات على مستوى قاعدة البيانات | **High** | **P0** | Confirmed |
| **W-093** | التغطية المُعلَنة 72.27% تقيس ٣٦٪ من الكود · الحقيقي ~٢١٪ | High | P1 | Confirmed |
| W-097 | `test:coverage` غير قابل للتشغيل بالإعداد الافتراضي | Medium | P1 | Confirmed |
| W-101 | `shared/lib/auth` بتغطية فروع ٠٪ | Medium | P1 | Confirmed |
| W-098 | E2E المصادَق عليها لا تعمل في CI — تخطٍّ صامت | Medium | P2 | Confirmed |
| W-099 | المحاكاة الكاملة لـ Supabase تُخفي انحراف السكيما | Medium | P2 | Confirmed |
| W-096 | لا اختبار لطبقة أمن FastAPI (= W-062) | Medium | P1 | Confirmed |

### ✅ نقاط قوة الاختبارات

١١٤٨ اختبارًا ناجحًا · `salaryDomain.test.ts` بـ ١٠٠٨ أسطر تتحقق من قيم حقيقية · MSW مُعدّ · `vi.hoisted` مستخدم صحيحًا · اختبارات `requestValidation` تغطي حالات الرفض · اختبارات `check-migration-history` تمنع تعديل تاريخ الـ migrations · صفر اختبار محذوف لتمرير pipeline · صفر snapshot زائف.
