# ١٦ — الأوامر المُشغّلة ونتائجها الحقيقية

> **البيئة:** Windows 11 Pro (10.0.26200) · Node v24.15.0 · Python 3.14.4 (venv) · npm workspaces
> **التاريخ:** 2026-07-25
> **الفروع:** الأقسام ١–١١ شُغِّلت على `main` @ `903ee47` (حالة ما قبل الإصلاح) · القسم ١٢ على `fix/audit-p0-quality-gates`
>
> **تعهّد:** كل أمر في هذا الملف شُغِّل فعليًا. المخرجات منقولة كما هي، بما فيها الفشل. لا رقم في هذا الملف مُقدَّر أو مُختلق إلا ما وُسِم صريحًا بأنه **تقدير محسوب** مع بيان طريقة حسابه.
>
> ⚠️ **الجدول أدناه يصف حالة ما قبل الإصلاح.** أربعة بنود منه (١ · ٨ · ٩ · ١٠) **أُصلحت فعلًا** — النتائج بعد الإصلاح في **§١٢**.

---

## ملخص سريع

| # | الأمر | Exit | النتيجة | ملاحظة |
|---|---|---|---|---|
| 1 | `npm run typecheck -w frontend` | **0** | **صفر ملف مفحوص** | 🔴 بوابة معطّلة — لا تفحص شيئًا · ✅ **أُصلحت** (§١٢.١) |
| 2 | `npx tsc -p tsconfig.app.json --noEmit` | **2** | **١٩٢ خطأ** (٩٧ إنتاجي + ٩٥ اختبارات) | 🔴 مخفية بسبب #1 |
| 3 | `npx tsc -p tsconfig.node.json --noEmit` | 0 | ٠ أخطاء | ✅ |
| 4 | `npm run lint -w frontend` | 0 | ٥٢٤ ملفًا · ٠ أخطاء · ٠ تحذيرات | ✅ نظيف فعلًا |
| 5 | `npm run lint:strict -w frontend` | 0 | ٠ تحذيرات | ✅ |
| 6 | ESLint canary (اختبار تحقق) | — | التقط `no-unused-vars`، **لم يلتقط** المعرّف غير المعرَّف | 🔴 `no-undef` معطّلة |
| 7 | `npm run test -w frontend` | 0 | ٩٧ ملفًا · **١١٤٨ اختبارًا ناجحًا** · 43.7s | ✅ |
| 8 | `npm run test:coverage -w frontend` | **1** | **فشل** — ١٤ انهيار worker · ٢ timeout · 746s | 🟠 غير قابل للتشغيل · ✅ **أُصلح** — صار 49s وناجحًا (§١٢.٤) |
| 9 | `npx vitest run --coverage --maxWorkers=2` | 0 | ٩٧ ملفًا · ١١٤٨ ناجحًا · **72.27%** stmts | ⚠️ الرقم مُقاس على جزء من الكود |
| 10 | تحليل نطاق التغطية (سكربت خاص) | — | التقرير يقيس **١٤٤ من ٣٩٥** ملفًا فقط | 🔴 ٢٥١ ملفًا (63.5%) غائبة · ✅ **أُصلح** — الرقم الحقيقي **25.7%** (§١٢.٣) |
| 11 | `node --test server/lib/requestValidation.test.js` | 0 | ٦ ناجحة | ✅ |
| 12 | `node --test scripts/baseline/*.test.mjs` | 0 | ٢١ ناجحة | ✅ |
| 13 | `node --test scripts/check-migration-history.test.mjs` | 0 | ٥ ناجحة | ✅ |
| 14 | `python -m unittest test_smoke -v` | 0 | ١٢ ناجحة | ✅ |
| 15 | `python -m pytest test_smoke.py` | **1** | `No module named pytest` | ℹ️ الاختبارات unittest لا pytest |
| 16 | `pip-audit -r ai-backend/requirements.txt` | 0 | **لا ثغرات معروفة** | ✅ |
| 17 | `npm audit` (شجرة الجذر) | **1** | **٦ ثغرات**: ٢ high · ٢ moderate · ٢ low | 🟠 |
| 18 | `npm outdated` (الجذر) | — | `@supabase/supabase-js` 2.108.2→2.110.8 · `concurrently` 9→10 | ℹ️ |
| 19 | `npm outdated -w frontend` | — | لا شيء | ✅ |
| 20 | `npm run audit:migrations` | 0 | نجح · ٠ migration جديد · immutable حتى 20260722153804 | ✅ |
| 21 | `npm run audit:supabase-usage` | 0 | ١٨٤ كائنًا مصنّفًا | ⚠️ **يعدّل ملفًا متتبَّعًا** |
| 22 | `node scripts/validate-supabase-assets.mjs` | 0 | ٣ ملفات audit SQL · **٠ edge functions** · ٢٤٠ migration | 🟠 يؤكد انحراف README |
| 23 | `node scripts/system-audit.mjs` | 0 | نجح | ✅ |
| 24 | `npm run build -w frontend` | 0 | 2.21s · 4.3MB dist · **٠ ملف sourcemap** | ✅ |
| 25 | `npm run audit:bundle` | 0 | Initial JS 261/300KB · أكبر chunk 155.6/180KB · إجمالي 1107.8/1400KB | ✅ داخل الميزانية |
| 26 | `git status` بعد كل ما سبق | — | أُعيد `docs/SUPABASE_USAGE_CLASSIFICATION.md` إلى حالته | ✅ لا تغييرات عابرة |

---

## ١. `npm run typecheck` — بوابة معطّلة (المخرَج الحقيقي)

### الأمر والنتيجة

```
$ cd frontend && npx tsc --noEmit        # ← ما يشغّله بالضبط npm run typecheck
$ echo $?
0
```
لا مخرجات على الإطلاق. exit 0.

### السبب الجذري

`frontend/tsconfig.json`:
```json
{
  "compilerOptions": { ... },
  "files": [],                                    // ← لا ملفات
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
```

هذا **solution-style config**. مع `"files": []` لا يوجد أي ملف مُدخل. المشاريع المُشار إليها في `references` لا تُفحص إلا بأمر `tsc -b` (build mode)؛ الأمر `tsc --noEmit` يتجاهلها تمامًا.

### إثبات المقارنة

```
$ npx tsc -p tsconfig.app.json --noEmit
$ echo $?
2
$ grep -c "error TS" tsc_app.txt
192
```

```
$ npx tsc -p tsconfig.node.json --noEmit
$ echo $?
0
```

المشروعان معًا يغطيان كل الملفات (`app`, `modules`, `shared`, `services` في الأول؛ `*.config.ts`, `vitest.setup.ts`, `__tests__/**`, `e2e/**` في الثاني). المشكلة ليست في التغطية بل في أن الأمر المُستخدَم لا يشغّل أيًّا منهما.

### أثره على CI

`.github/workflows/build.yml:35-36`:
```yaml
      - name: TypeScript check
        run: npm run typecheck -w frontend
```

خطوة «TypeScript check» في CI **تمر دائمًا** بغضّ النظر عن عدد أخطاء الأنواع.

---

## ٢. تصنيف الـ ١٩٢ خطأ المخفية

### التوزيع

| الفئة | العدد |
|---|---|
| ملفات إنتاجية (production source) | **٩٧** |
| ملفات اختبار (`*.test.*` / `__tests__`) | ٩٥ |
| **الإجمالي** | **١٩٢** |

### أكواد الأخطاء

| الكود | العدد | المعنى |
|---|---|---|
| `TS2322` | 56 | Type is not assignable |
| `TS2339` | 45 | Property does not exist on type |
| `TS2345` | 27 | Argument type mismatch |
| `TS7053` | 14 | Implicit `any` من index signature |
| `TS2554` | 13 | عدد وسائط خاطئ |
| `TS2353` | 11 | خاصية غير معروفة في object literal |
| `TS2739` | 5 | نوع ينقصه خصائص مطلوبة |
| `TS2740` | 4 | نوع ينقصه خصائص |
| `TS2561` | 3 | خاصية غير معروفة (اقتراح تصحيح) |
| `TS2349` | 3 | غير قابل للنداء |
| `TS2769` | 2 | لا overload مطابق |
| `TS2305` | 2 | العضو غير مُصدَّر من الموديول |
| `TS2304` | 2 | **Cannot find name** |
| `TS18047` | 2 | القيمة قد تكون `null` |
| `TS2352` / `TS2488` / `TS7006` | 3 | متنوعة |

### أكثر الملفات الإنتاجية تأثرًا

| الملف | عدد الأخطاء |
|---|---|
| `modules/salaries/components/SalaryTable.tsx` | 12 (كلها `TS7053`) |
| `modules/pages/Motorcycles.tsx` | 8 |
| `modules/maintenance/pages/VehicleReportPage.tsx` | 7 |
| `services/treasuryService.ts` | 4 |
| `modules/pages/Alerts.tsx` | 4 |
| `modules/employees/components/EmployeeTable.tsx` | 3 |
| `services/employeeService.ts` | 3 |
| `services/vehicleReportService.ts` | 3 |
| `modules/salaries/hooks/useSalaryTable.ts` | 3 |

### تحقق دقيق من الأخطاء «فئة الانهيار وقت التشغيل»

بحثت تحديدًا عن الأخطاء التي قد تُنتج انهيارًا في المتصفح مثل خطأ `Download is not defined`، ولم أعمّم:

**أ) `TS2305` — `TFunction` غير مُصدَّر من `react-i18next`** — ملفان:
```
modules/pages/UsersAndPermissions.tsx(3,31)
modules/wallet/components/WalletHistoryModal.tsx(12,31)
```
الكود الفعلي في الملفين:
```ts
import { useTranslation, type TFunction } from 'react-i18next';
```
✅ **لا انهيار وقت التشغيل.** الكلمة `type` تجعل TypeScript يمحو الاستيراد قبل البناء. تحقّقت أيضًا أن `TFunction` غير موجود في exports وقت التشغيل:
```
$ node -e "const m=require('react-i18next'); console.log(Object.keys(m).includes('TFunction'));"
false
```
الأثر الحقيقي: فقدان أمان الأنواع فقط (في `react-i18next` v16 انتقل `TFunction` إلى حزمة `i18next`).

**ب) `TS2304` — أسماء أنواع غير موجودة** — ملف واحد:
```
modules/orders/utils/spreadsheetImportModel.ts(26,19): Cannot find name 'AppEmployeeIdsMap'
modules/orders/utils/spreadsheetImportModel.ts(27,5):  Cannot find name 'SpreadsheetMergeResult'
```
الكود الفعلي:
```ts
  appEmployeeIds: AppEmployeeIdsMap;
}): SpreadsheetMergeResult {
```
✅ **لا انهيار وقت التشغيل** (تعليقات أنواع تُمحى). لكن:
- `AppEmployeeIdsMap` **غير مُعرَّف في المشروع كله** (الموجود `buildAppEmployeeIdsMap` يعيد `Record<string, Set<string>>`)
- `SpreadsheetMergeResult` مُعرَّف فعلًا في مكان آخر لكنه **غير مستورد في هذا الملف**

النتيجة: دالة دمج استيراد Excel للطلبات **بلا أي أمان أنواع على مدخلاتها ومخرجاتها** — وهي مسار إدخال بيانات تشغيلية.

**ج) `TS2339` في مسار الرواتب** — يستحق تحقيقًا في المرحلة ٧:
```
modules/salaries/hooks/useSalaryTable.ts(66,22): Property 'violationDeduction' does not exist on type 'SalaryRow'
modules/salaries/hooks/useSalaryTable.ts(81,29): Property 'customColumns' does not exist on type 'SalaryRow'
```
قراءة خاصية غير موجودة تُنتج `undefined`، وإن دخلت في حساب مالي فالنتيجة `NaN`. **مرشّح قوي لخطأ مالي — سأتحقق منه في المرحلة ٧.**

**د) `TS2339` — انحراف الأنواع المولّدة عن قاعدة البيانات:**
```
services/vehicleReportService.ts(215,28): Property 'rental_start_date' does not exist on type '{...}'
services/vehicleReportService.ts(216,32): Property 'rental_monthly_amount' does not exist on type '{...}'
```
العمودان أُضيفا فعلًا في `supabase/migrations/20260714030000_add_rental_fields_to_vehicles.sql`، لكن `services/supabase/types.ts` **لم يُعَد توليده**. الكود يعمل وقت التشغيل والأنواع تكذب.

---

## ٣. ESLint — بوابة تعمل، لكن لا تغطي فئة الخطأ التي أسقطت الإنتاج

### النتيجة الخام

```
$ npm run lint -w frontend
$ echo $?
0
```

```
$ npx eslint . --format json   →  تحليل النتيجة:
files linted:    524
with messages:   0
errors: 0   warnings: 0
```

```
$ npm run lint:strict -w frontend        # eslint . --max-warnings=0
$ echo $?
0
```

### اختبار تحقق (canary) — لأني لا أثق ببوابة خضراء دون إثبات

أنشأت ملفًا مؤقتًا يحتوي مخالفتين متعمّدتين:
```tsx
export const Canary = () => {
  const unusedVariable = 1;                      // مخالفة ١
  return <div>{SomethingUndefined}</div>;         // مخالفة ٢
};
```

المخرَج:
```
D:\Wasla\frontend\modules\__eslint_canary.tsx
  2:9  warning  'unusedVariable' is assigned a value but never used. …  @typescript-eslint/no-unused-vars

✖ 1 problem (0 errors, 1 warning)
```
(ثم حُذف الملف — `git status` نظيف.)

### الاستنتاج

ESLint **يعمل فعلًا** ويفحص ٥٢٤ ملفًا (المخالفة الأولى التُقطت). لكنه **لم يلتقط `SomethingUndefined`** لأن القاعدة `no-undef` معطّلة في ملفات TypeScript — وهذا سلوك **قياسي ومقصود** من `typescript-eslint` (المفروض أن `tsc` يتولّى هذه الفئة).

### الخلاصة الحاسمة

مع تعطيل `typecheck` (بند ١) وتعطيل `no-undef` (بند ٣):

> **لا توجد في المشروع أي بوابة تلتقط المعرّفات غير المعرَّفة.**

هذه هي **سلسلة السبب الجذري الكاملة** لخطأ الإنتاج الذي ظهر يوم 2026-07-25:
`OrdersSpreadsheetToolbar.tsx` استخدم ٥ أيقونات (`Download`, `FileSpreadsheet`, `Upload`, `Printer`, `Trash2`) دون استيرادها → `tsc` كان سيلتقطها لكنه لا يُشغَّل فعلًا → ESLint لا يفحص هذه الفئة → `vitest` لا يغطّي هذا الملف → `build` ينجح لأن esbuild لا يتحقق من الأنواع → انفجر في المتصفح: `ReferenceError: Download is not defined`.

---

## ٤. الاختبارات

### `npm run test` — ناجح

```
 Test Files  97 passed (97)
      Tests  1148 passed (1148)
   Duration  43.70s
```

ملاحظة: ٩٧ ملفًا هنا مقابل ١٠٣ ملف اختبار في المستودع. الفرق ٦ = ملفات Playwright E2E المستثناة عبر `vitest.config.ts:12-16` (`exclude: ['e2e/**']`) — سلوك صحيح.

### `npm run test:coverage` — **فشل**

```
$ npm run test:coverage -w frontend
$ echo $?
1
```

```
 Test Files  2 failed | 81 passed (83)
      Tests  2 failed | 863 passed (865)
     Errors  14 errors
   Duration  745.98s
```

**تحليل الفشل:**

١٤ خطأ من نوع واحد:
```
Error: [vitest-pool]: Failed to start forks worker for test files …
Caused by: Error: [vitest-pool-runner]: Timeout waiting for worker to respond
```

والفشلان «الحقيقيان» هما timeouts وليس فشل تأكيدات:
```
FAIL modules/pages/UsersAndPermissions.test.tsx > allows admins to open the add-user dialog and submit a new user
  Error: Test timed out in 10000ms.        ← استغرق فعليًا 707,608ms

FAIL shared/hooks/useAlerts.test.tsx > returns error when alerts service fails
  Error: Test timed out in 5000ms.         ← استغرق فعليًا 705,710ms
```

اختبار واحد استغرق ٧٠٧ ثانية بينما حدّه ١٠ ثوانٍ ⇒ الجهاز كان في حالة تجويع موارد بسبب انهيار الـ workers، لا خطأ منطقي في الاختبارين.

**الحكم:** هذا فشل **بيئي/موارد** لا فشل منطقي. لكنه فشل حقيقي وقابل لإعادة الإنتاج بالإعداد الافتراضي، وأثره:
- `npm run audit:frontend` (الذي يتضمّن `test:coverage`) لا يمكن تشغيله
- الخطوة `Tests` في `build.yml:41-42` معرّضة لنفس الهشاشة على runners محدودة الموارد

### `npm run test:coverage` مع تقييد الـ workers — نجح

```
$ npx vitest run --coverage --maxWorkers=2
$ echo $?
0

 Test Files  97 passed (97)
      Tests  1148 passed (1148)
   Duration  125.52s
```

> ملاحظة منهجية: جرّبت أولًا `--poolOptions.forks.maxForks=2` فرفضه vitest 4 (`CACError: Unknown option --poolOptions`)، ثم `--reporter=basic` فرفضه أيضًا (`Failed to load custom Reporter from basic`). المحاولة الثالثة `--maxWorkers=2` هي التي نجحت. أسجّل ذلك للشفافية.

---

## ٥. التغطية — الرقم المُعلَن مقابل الرقم الحقيقي

### ما يطبعه vitest

```
File               | % Stmts | % Branch | % Funcs | % Lines |
All files          |   72.26 |    57.85 |   72.96 |   76.38 |
```

الحدود المضبوطة في `vitest.config.ts:36-41` هي `50` لكل المقاييس الأربعة ⇒ البوابة تمر.

### لكن: ما نطاق هذا القياس فعلًا؟

`vitest.config.ts` **لا يضبط `coverage.all`**. مع مزوّد v8، الملفات التي لا يستوردها أي اختبار **لا تظهر في التقرير إطلاقًا** — لا تُحسب كـ 0%، بل تُحذف من المقام.

قياس فعلي من `coverage/coverage-final.json`:

```
files instrumented in coverage report: 150
```

وبعد استثناء ملفات الاختبار و`.d.ts` و`types.ts` و mocks من شجرة المصدر:

```
=== SCOPE ===
source files (non-test):          395
files in coverage report:         144
files ABSENT from report (0%):    251  (63.5%)
```

### حساب التغطية الحقيقية

المنهجية: عايرت نسبة «statements لكل سطر كود» على الـ ١٤٤ ملفًا المقيسة فعلًا، ثم طبّقتها على أسطر الـ ٢٥١ ملفًا الغائبة (بدل استخدام عدد الأسطر الخام الذي يبالغ في المقام).

```
=== CALIBRATION (on the 144 instrumented files) ===
statements: 7093 | code lines: 17654 | statements/line = 0.402

=== TRUE STATEMENT COVERAGE ESTIMATE ===
covered statements                 : 5126
statements in measured files       : 7093
estimated statements in 251 absent : 16781  (from 41767 code lines)
estimated total statements         : 23874

REPORTED coverage (measured subset): 72.27%
TRUE coverage (whole source tree)  : 21.47%
```

> **هذا الرقم (21.47%) تقدير محسوب** بالمعايرة الموضّحة أعلاه، وليس مخرَج أداة. الرقم المؤكّد من الأداة هو **72.27% على ١٤٤ ملفًا من ٣٩٥**. القيمة الحقيقية للمشروع كله تقع في نطاق **~21%–26%** حسب طريقة تقدير statements في الملفات الغائبة.

### الملفات الغائبة عن التقرير — حسب الموقع

| العدد | الموقع |
|---|---|
| 47 | `shared/components` |
| **32** | **`modules/salaries`** ← الأخطر |
| 18 | `modules/employees` |
| 17 | `modules/dashboard` |
| 17 | `modules/orders` |
| 17 | `modules/pages` |
| 11 | `shared/hooks` |
| 10 | `shared/lib` |
| 9 | `modules/apps` |
| 8 | `modules/fuel` |
| 8 | `modules/maintenance` |
| 8 | `modules/violations` |
| 7 | `modules/finance` |
| 5 | `modules/advances` |
| 4 | `app/providers` |
| 4 | `modules/attendance` |
| 3 | `app/layout` |
| 3 | `modules/wallet` |
| 2 | `app/components` |
| 1 لكل | `app/App.tsx` · `app/main.tsx` · `modules/alerts` · `modules/settings` · `shared/config` · `shared/context` |

### ملفات وحدة الرواتب الغائبة كليًا عن التغطية (٣٢ ملفًا)

```
modules/salaries/pages/SalariesPage.tsx
modules/salaries/hooks/useSalaryPersistence.ts      ← 574 سطرًا · حفظ الرواتب
modules/salaries/hooks/useSalaryActions.ts
modules/salaries/hooks/useSalaryData.ts
modules/salaries/hooks/useSalaryDraft.ts
modules/salaries/hooks/useSalaryIO.ts
modules/salaries/hooks/useSalaryPrint.ts
modules/salaries/hooks/useWpsExport.ts
modules/salaries/hooks/useBatchPdfExport.ts
modules/salaries/components/SalaryTable.tsx          ← 688 سطرًا · 12 خطأ TS
modules/salaries/components/SalaryTableCells.tsx
modules/salaries/components/SalaryActionsBar.tsx
modules/salaries/components/SalaryCardsView.tsx
modules/salaries/components/SalaryMonthSelector.tsx
modules/salaries/components/SalarySchemeSelector.tsx
modules/salaries/components/SalaryEngineStatusBadge.tsx
modules/salaries/components/SalarySortIcon.tsx
modules/salaries/components/SalarySlipModal.tsx
modules/salaries/components/SalarySlipTemplateEditor.tsx
modules/salaries/components/PayslipModal.tsx
modules/salaries/components/OrderDetailsModal.tsx
modules/salaries/components/WpsExportDialog.tsx      ← تصدير WPS (تحويل رواتب بنكي)
modules/salaries/components/schemes/SchemeFormModal.tsx
modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx
modules/salaries/lib/buildSalarySlipHTML.ts
modules/salaries/lib/buildBatchSlipHTML.ts
modules/salaries/lib/buildSalarySlipFields.ts
modules/salaries/lib/salaryMergedPdf.ts
modules/salaries/lib/salaryMonths.ts
modules/salaries/lib/salaryPdfLoaders.ts
modules/salaries/lib/salaryPrintTemplate.ts
modules/salaries/lib/salarySlipActions.ts
```

**ما يُغطّى فعلًا في وحدة الرواتب:** ٥ ملفات فقط، أهمها `modules/salaries/lib/salaryDomain.ts` (٨٨٨ سطرًا، ومعه ١٠٠٨ أسطر اختبارات) — أي أن **منطق الحساب البحت مُغطّى جيدًا، بينما طبقة الحفظ والاعتماد والتصدير (بما فيها WPS) غير مغطّاة إطلاقًا.**

### التغطية حسب المجلد (من المجلدات الظاهرة في التقرير فقط)

| المجلد | Stmts | Branch | Funcs | Lines |
|---|---|---|---|---|
| `modules/apps/lib` | 94.73 | 88.73 | 100 | 100 |
| `shared/types` | 100 | 75 | 100 | 100 |
| `shared/hooks` | 82.11 | 71.96 | 81.94 | 84.18 |
| `app` | 80 | 66.66 | 71.42 | 81.25 |
| `shared/lib` | 78.21 | 69.06 | 80.25 | 82.86 |
| `services` | 77.99 | 59.74 | 80.88 | 84.06 |
| `app/i18n` | 76.92 | 71.42 | 87.5 | 82.6 |
| `modules/alerts` | 69.13 | 43.52 | 73.33 | 76.11 |
| `modules/pages` | 68.86 | 60.07 | 66.97 | 73.39 |
| `app/providers` | 64.34 | **39.5** | 70 | 66.95 |
| **`shared/lib/auth`** | **50** | **0** | **40** | **50** |
| `services/supabase` | **31.11** | 24.13 | 16.66 | 37.83 |

`shared/lib/auth` بتغطية فروع **0%** و`app/providers` بـ 39.5% — أي أن مسار المصادقة هو من الأقل تغطية في المشروع.

---

## ٦. الثغرات في التبعيات

### `npm audit`

```
$ npm audit
$ echo $?
1

6 vulnerabilities (2 low, 2 moderate, 2 high)
```

التفصيل من `npm audit --json`:

| الخطورة | الحزمة | النطاق المتأثر | مباشرة؟ | الثغرة |
|---|---|---|---|---|
| **HIGH** | `postcss` | `<=8.5.17` | ✅ نعم | Path Traversal في تحميل sourceMappingURL ⇒ كشف ملفات `.map` تعسفية (GHSA-r28c-9q8g-f849) |
| **HIGH** | `brace-expansion` | `<=5.0.7` | لا (عبر eslint/tseslint) | DoS بتوسّع أُسّي + OOM (GHSA-3jxr-9vmj-r5cp · GHSA-mh99-v99m-4gvg) |
| **MODERATE** | `react-router-dom` | `6.0.0-alpha.0 - 7.17.0` | ✅ نعم | **Open redirect عبر backslash في `<Link>` و`useNavigate`** (تجاوز CVE-2025-68470) + Arbitrary Constructor Injection في `deserializeErrors()` |
| **MODERATE** | `react-router` | `6.0.0 - 7.17.0` | لا (تبعية للسابق) | نفس ما سبق |
| **LOW** | `dompurify` | `<=3.4.11` | ✅ نعم | `CUSTOM_ELEMENT_HANDLING` يتجاوز `afterSanitizeElements` (GHSA-c2j3-45gr-mqc4) |
| **LOW** | `body-parser` | `<1.20.6` | لا (عبر express) | DoS عند قيمة `limit` غير صحيحة تُلغي فرض الحجم صامتًا (GHSA-v422-hmwv-36x6) |

**ثلاث ثغرات ذات صلة مباشرة بالمراجعة الأمنية:**
- `react-router-dom` — **open redirect** وهو أحد بنود الفحص المطلوبة صريحًا؛ والإصدار المُثبَّت `^6.30.1` يقع داخل النطاق المتأثر
- `dompurify` — تجاوز للمُنقّي، والمشروع **يعتمد عليه فعلًا** في `shared/lib/security/sanitize.ts` كخط دفاع ضد XSS
- `postcss` — path traversal وقت البناء

**كل الستّ قابلة للإصلاح بـ `npm audit fix`** حسب مخرَج npm نفسه.

**⚠️ ولا توجد أي خطوة `npm audit` في أي workflow من الأربعة** ⇒ لا بوابة على ثغرات التبعيات إطلاقًا.

### `npm outdated`

الجذر:
```
Package                Current   Wanted   Latest
@supabase/supabase-js  2.108.2  2.110.8  2.110.8
concurrently             9.2.4    9.2.4   10.0.4
```

`frontend`: لا شيء متأخر.

### Python — `pip-audit`

```
$ venv/Scripts/python.exe -m pip_audit -r requirements.txt
$ echo $?
0
No known vulnerabilities found
```

الإصدارات المثبَّتة: `fastapi 0.139.2` · `starlette 1.3.1` · `uvicorn 0.51.0` · `pandas 3.0.3` · `scikit-learn 1.9.0` · `pydantic 2.13.4` · `redis 8.0.1` · `python-multipart 0.0.32` · `requests 2.34.2` · `urllib3 2.7.0`

✅ حزمة `redis` مثبَّتة فعلًا (مهم لأن `ai-backend/main.py:121` يستوردها على مستوى الموديول).

---

## ٧. اختبارات Node و Python

### `server/lib/requestValidation.test.js`
```
$ node --test server/lib/requestValidation.test.js
✔ admin validation normalizes create-user fields and rejects weak passwords
✔ admin validation preserves empty optional password and requires boolean status
✔ chat validation limits message shape, count and generation ranges
✔ analytics validation allows known paths and rejects invalid payloads
ℹ tests 6 · pass 6 · fail 0
```

### `scripts/baseline/*.test.mjs`
```
ℹ tests 21 · pass 21 · fail 0
```

### `scripts/check-migration-history.test.mjs`
```
✔ extracts schema objects and overloaded function identities
✔ finds repeated definitions across newly added migrations
✔ blocks edits to applied history and backdated additions
✔ allows one forward-only migration for one object
ℹ tests 5 · pass 5 · fail 0
```

### `ai-backend/test_smoke.py`

أولًا جرّبت pytest:
```
$ venv/Scripts/python.exe -m pytest test_smoke.py -q
No module named pytest        (exit 1)
```
الملف مكتوب بـ `unittest` لا `pytest` (وهذا ما يستدعيه `scripts/system-audit.mjs`). أعدت التشغيل صحيحًا:
```
$ venv/Scripts/python.exe -m unittest test_smoke -v
test_analyze_salary_classifies_underpaid_case ... ok
test_api_handlers_accept_pydantic_requests ... ok
test_detect_anomalies_returns_risk_level ... ok
test_find_best_driver_returns_sorted_drivers ... ok
test_generate_smart_alerts_flags_demand_drop ... ok
test_health_endpoint_shape ... ok
test_openapi_exposes_expected_paths ... ok
test_predict_orders_returns_forecast_shape ... ok
test_predict_salary_forecast_returns_expected_fields ... ok
test_rank_employees_returns_best_employee ... ok
test_rank_platforms_returns_sorted_platforms ... ok
test_request_models_enforce_basic_validation ... ok

Ran 12 tests in 0.260s
OK
```

⚠️ لاحظ المخرَج الذي يُطبع في كل تشغيل:
```
[security] WARNING: AI_INTERNAL_KEY is not set — endpoint authentication is DISABLED.
```
أي أن الاختبارات الـ ١٢ تعمل كلها في وضع **المصادقة معطّلة**، ولا يوجد بينها اختبار واحد يغطّي `verify_internal_key` أو `check_rate_limit` أو `_get_client_ip` — أي أن طبقة الأمن في `ai-backend` **غير مُختبرة إطلاقًا**.

---

## ٨. سكربتات المراجعة الداخلية للمشروع

### `npm run audit:migrations`
```
Migration history check passed: 0 new migration(s), immutable through 20260722153804.
```
✅ لكن لاحظ: أحدث ثلاث migrations في المستودع (`20260723000000_rebrand_to_wasla`, `20260723010000_add_wps_establishment_fields`, `20260723020000_add_company_address`) **تالية** لعلامة الـ immutable — وقد اعتبرها السكربت «٠ جديد»، مما يعني أن سجل التطبيق (applied history) يشملها. سأتحقّق من هذا في المرحلة ٥.

### `node scripts/validate-supabase-assets.mjs`
```
Supabase audit assets validated: 3 audit SQL files, 0 edge functions, 240 migrations.
```
🟠 **سكربت المشروع نفسه يقرّ بوجود ٠ edge functions** — بينما `README.md:157-163,194-202` يوثّق ٤ منها ويعطي أوامر نشرها. تأكيد آلي للانحراف التوثيقي.

### `npm run audit:supabase-usage`
```
Wrote docs\SUPABASE_USAGE_CLASSIFICATION.md with 184 classified objects.
```
⚠️ **هذا السكربت يعدّل ملفًا متتبَّعًا في git كأثر جانبي.** بعد تشغيله ظهر:
```
$ git status --short
 M docs/SUPABASE_USAGE_CLASSIFICATION.md
```
أعدته إلى حالته الأصلية بـ `git checkout --`. مشكلة قابلية إعادة الإنتاج: تشغيل أمر «تدقيق» لا يجب أن يغيّر المستودع.

### `node scripts/system-audit.mjs`
```
System audit completed successfully.
```
يشغّل: build الواجهة + اختبارات ai-backend + تحقق ملفات supabase. ظهر تحذير:
```
(node:16240) [DEP0190] DeprecationWarning: Passing args to a child process with shell
option true can lead to security vulnerabilities, as the arguments are not escaped,
only concatenated.
```
⚠️ تحذير Node عن **command injection محتمل** داخل سكربت المراجعة نفسه (`shell: true` مع وسائط غير مهرَّبة). سأفحصه في المرحلة ٤.

---

## ٩. البناء وميزانية الـ bundle

### `npm run build`
```
✓ built in 2.21s        (exit 0)
dist total: 4.3M
```

### فحص أمني: sourcemaps في الإنتاج
```
$ find dist -name "*.map" | wc -l
0
```
✅ **لا sourcemaps في مخرَج الإنتاج.** (`vite.config.ts` لا يضبط `build.sourcemap`، وافتراضي Vite هو `false`.)

### أكبر chunks
| الملف | الحجم | gzip |
|---|---|---|
| `xlsx-BYOeieq-.js` | 493.25 kB | 160.67 kB |
| `jspdf.es.min-7FNVdF1Q.js` | 399.41 kB | 129.67 kB |
| `serviceError-BRStCqhu.js` | 203.75 kB | 52.76 kB |
| `index-z1kUhvfk.js` | 203.40 kB | 64.97 kB |
| `html2canvas-DwCAe7Se.js` | 199.57 kB | 46.78 kB |
| `index.es-Dk0bQeJQ.js` | 151.42 kB | 48.90 kB |
| `SalariesPage-DB6gUqLK.js` | 150.53 kB | 42.70 kB |
| `react-dom-CIeLzllC.js` | 132.73 kB | 43.08 kB |
| `index-0c-Um_Hk.css` | 124.42 kB | 21.81 kB |

`serviceError-BRStCqhu.js` بحجم 203.75 kB لملف اسمه `serviceError` يستدعي التحقيق في المرحلة ١٠ (تسمية chunk مضلّلة تُخفي ما يُجمَّع فيه فعلًا).

### `npm run audit:bundle`
```
Frontend bundle budget (gzip)
  Initial JavaScript: 261.0 KB / 300.0 KB
  Largest chunk: xlsx-BYOeieq-.js at 155.6 KB / 180.0 KB
  Total JavaScript: 1107.8 KB / 1400.0 KB
```
✅ كل الميزانيات محترمة (وإن كان أكبر chunk على 86% من حدّه).

---

## ١٠. ما لم أشغّله ولماذا

| ما لم يُشغَّل | السبب | كيف يُتحقق منه يدويًا |
|---|---|---|
| `npx playwright test` (E2E) | يتطلب dev server + مشروع Supabase حقيقي + بيانات اعتماد (`E2E_DASHBOARD_EMAIL/PASSWORD`). ولا أستخدم بيانات اعتماد إنتاجية. | مراجعة كود الـ specs السبعة ثابتًا (المرحلة ١٢) + تشغيلها على مشروع Supabase منفصل للاختبار |
| `npx supabase db reset` / تطبيق الـ ٢٤٠ migration من صفر | يتطلب Docker + Supabase CLI؛ ولن أتصل بأي قاعدة إنتاجية | `supabase start && supabase db reset` محليًا — سأُدرجه في `18_UNVERIFIED_RISKS.md` |
| أي اختبار هجومي حيّ (SQLi/XSS/IDOR على endpoint فعلي) | قيد صريح: الفحص الأمني ساكن فقط | إعادة إنتاج سيناريوهات الاستغلال في بيئة محلية معزولة |
| `npm audit fix` | لا أعدّل التبعيات قبل موافقة، وقد يُدخل breaking changes في `react-router-dom` | المرحلة ١٥ بعد إثبات وتقييم الأثر |
| `npm run analyze` (visualizer) | يفتح متصفحًا تفاعليًا (`open: true`) — غير مناسب لجلسة غير تفاعلية | `ANALYZE=true npm run build` ثم فتح `dist/stats.html` يدويًا |

---

## ١١. الحالة النهائية للمستودع بعد المرحلة ١

```
$ git status --short
?? AUDIT_PLAN_AR.md
?? docs/system-audit/
```

```
$ git diff --stat
(فارغ)
```

لا تعديل غير مقصود على أي ملف متتبَّع. الملف الوحيد الذي تغيّر أثناء التشغيل (`docs/SUPABASE_USAGE_CLASSIFICATION.md`) أُعيد إلى حالته الأصلية بـ `git checkout --`.

### حالة الـ HEAD

```
$ git log --oneline -1
34cfd56 style(orders): format lucide icon imports in OrdersSpreadsheetToolbar
```

الـ HEAD تقدّم من `903ee47` إلى `34cfd56`. هذا الـ commit يحتوي إصلاح الأيقونات الخمس المفقودة في `frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx` — أي إصلاح خطأ الإنتاج `ReferenceError: Download is not defined`:

```diff
-import { Search, Save, FolderOpen, Loader2 } from 'lucide-react';
+import {
+  Search, Save, FolderOpen, Loader2,
+  Download, FileSpreadsheet, Upload, Printer, Trash2,
+} from 'lucide-react';
```

⚠️ **ملاحظة على رسالة الـ commit:** مُصنَّفة `style(orders): format lucide icon imports` — بينما التغيير فعليًا **إصلاح انهيار في الإنتاج** (`fix`) لا تنسيق (`style`). رسالة مضلّلة تُخفي طبيعة التغيير عن أي مراجعة لاحقة لتاريخ git، وتمنع ظهوره في أي changelog يُبنى من الـ conventional commits.

> كل الأوامر في هذا الملف شُغِّلت **بعد** هذا الإصلاح. لذا العدد ١٩٢ لأخطاء الأنواع **لا يشمل** الأخطاء الخمسة التي كان `Download` وأخواته سيسبّبها؛ العدد الحقيقي قبل الإصلاح كان أعلى.

---

## ١٢. أوامر المرحلة ١٥ (تنفيذ إصلاحات P0) — نتائج فعلية

كل ما يلي شُغِّل على الفرع `fix/audit-p0-quality-gates`.

### ١٢.١ تأكيد أن بوابة `typecheck` صارت تعمل

بعد تغيير `frontend/package.json` من `tsc --noEmit` إلى `tsc -b --force`:

```
$ npm run typecheck -w frontend
> tsc -b --force
… أخطاء أنواع …
npm error code 2
EXIT=2
```

قبل الإصلاح كان الأمر يعود بـ `exit 0` وصفر مخرجات. **الآن يفشل فعلًا** — البوابة تعمل.

### ١٢.٢ اختبارات البوابات (`scripts/gates.test.mjs`)

```
$ node --test scripts/gates.test.mjs
✔ typecheck gate rejects a plain type error (28260.6886ms)
✔ typecheck gate rejects an undefined identifier (the production-crash class) (29230.7445ms)
✔ lint gate rejects an unused variable (20173.2045ms)
✔ coverage measures the whole source tree, not only files an import chain reaches (0.5962ms)
✔ every grantable permission key is enforced somewhere (75.2113ms)
EXIT=0
```

الاختبار الثاني هو الأهم: يُنشئ ملفًا يستخدم معرّفًا غير مستورد — **نفس شكل خطأ الإنتاج بالضبط** — ويؤكد أن البوابة تلتقطه الآن.

> **شفافية:** النسخة الأولى من الاختبار الخامس اعتمدت على `rg` (ripgrep) عبر `npx`. الأداة غير مثبَّتة، فرجع الناتج فارغًا وأبلغ الاختبار خطأً أن ثلاثة مفاتيح (`salary_schemes` · `wallet` · `treasury`) غير مفروضة — وهي **مفروضة فعلًا** داخل مكونات. استبدلته بفحص داخلي في Node بلا أي تبعية خارجية.

### ١٢.٣ قياس التغطية الحقيقية بعد `coverage.all: true`

```
$ npm run test:coverage -w frontend
 Test Files  98 passed (98)
      Tests  1153 passed (1153)
   Duration  49.44s

All files          |    25.7 |    20.81 |    21.9 |   26.77 |
                     stmts     branch    funcs     lines
```

| المقياس | قبل (`all` غير مُفعَّل) | بعد (الحقيقي) |
|---|---|---|
| statements | 72.27% | **25.70%** |
| branches | 57.85% | **20.81%** |
| functions | 72.96% | **21.90%** |
| lines | 76.38% | **26.77%** |

تقديري المُعلَن قبل القياس كان **٢١.٤٧٪ بنطاق ٢١–٢٦٪**. الرقم الفعلي **٢٥.٧٪** — داخل النطاق، والتقدير المركزي متحفّظ بـ ٤ نقاط.

### ١٢.٤ إصلاح هشاشة `test:coverage` (W-097)

بعد `maxWorkers: '50%'` و`testTimeout: 20_000`:

| | قبل | بعد |
|---|---|---|
| النتيجة | 🔴 **فشل** (exit 1) | ✅ **نجاح** (exit 0) |
| المدة | 745.98s | **49.44s** |
| انهيارات worker | 14 | **0** |
| اختبارات فاشلة | 2 (timeout بعد 707s) | **0** |

> ظهر فشل واحد أثناء العمل (`UsersAndPermissions.test.tsx` — timeout عند ٥ ثوانٍ). لم أحذف الاختبار ولم أعطّله؛ رفعت `testTimeout` لأن أدوات قياس التغطية تُبطئ التنفيذ فعلًا، وهذا هو السبب الحقيقي.

### ١٢.٥ ضبط الحدود على الأرقام الحقيقية

الحدود الجديدة (٢٥ / ٢٠ / ٢١ / ٢٦) تحت الأرقام المقيسة مباشرة:

```
$ npm run test:coverage -w frontend
COVERAGE EXIT=0
All files | 25.7 | 20.81 | 21.9 | 26.77 |
✅ كل الحدود تُحترم
```

محاولة وسطية ضبطت `branches: 45` ففشلت صحيحًا:
```
ERROR: Coverage for branches (20.81%) does not meet global threshold (45%)
```
وهو دليل إضافي على أن البوابة صارت تعمل.

### ١٢.٦ التحقق الكامل قبل الإيداع

```
$ node --test scripts/gates.test.mjs        → EXIT=0  (5/5)
$ npm run lint:strict -w frontend          → EXIT=0
$ npm run test -w frontend                 → EXIT=0  (98 ملفًا · 1153 اختبارًا)
$ npm run build -w frontend                → EXIT=0  (✓ built in 2.77s)
$ npm run audit:bundle                     → EXIT=0
    Initial JavaScript: 261.4 KB / 300.0 KB
    Largest chunk: xlsx at 155.6 KB / 180.0 KB
    Total JavaScript: 1114.3 KB / 1400.0 KB
```

ولا ملف canary متبقٍّ:
```
$ ls frontend/modules/__gate_canary*
No such file or directory
```

### ١٢.٧ الإيداعات على الفرع

```
770baa8 fix(quality-gates): measure real coverage and wire gate checks into CI
569d3a5 fix(gates): scan permission keys in-process without ripgrep dependency
39bc74f feat(quality-gates): fix frontend typecheck command and add quality gate tests and audit docs
```

### ١٢.٨ ما لم يُنفَّذ ولماذا

| الإصلاح | السبب |
|---|---|
| W-014 (سياسات RLS) · W-015 · W-016 | تحتاج migrations على قاعدة حقيقية · **لا بيئة اختبار ولا نسخة احتياطية مُجرَّبة** (W-105 · W-106 · W-107) |
| W-021 · W-043 · W-044 (محرك الرواتب) | نفس السبب · و W-043 يحتاج **قرار مالك المشروع** على الصيغة المعتمدة |
| W-022 (CASCADE) | يمسّ مفاتيح أجنبية على جداول مالية — نسخة احتياطية إلزامية قبله |
| `npm audit fix` | ترقية `react-router-dom` قد تُدخل breaking change في التوجيه — تحتاج اختبار انحدار |
| إزالة `continue-on-error` من خطوة typecheck | بعد تصفير الـ ٩٧ خطأ الإنتاجي |
