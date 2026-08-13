# ٠٢ — مراجعة جودة الكود

> **الأساس:** تشغيل كل بوابات الجودة (`16_COMMANDS_AND_RESULTS.md`) + تحليل آلي لرسم الاستيراد (٥٠٧ ملفات · ١٨٧٣ حافة) + كاشف تسريبات `useEffect` كتبته + قراءة الملفات الحرجة.

---

## ١. المقاييس الفعلية (كلها من تشغيل حقيقي)

| المقياس | القيمة | التقييم |
|---|---|---|
| ملفات TS/TSX | 522 (~85,827 سطرًا) | — |
| `tsc` strict mode | ✅ مُفعَّل (`strict: true` · `noImplicitAny: true`) | ✅ |
| **أخطاء TypeScript حقيقية** | **١٩٢** (٩٧ إنتاجي + ٩٥ اختبارات) — مخفية ببوابة معطّلة | 🔴 |
| `@ts-ignore` / `@ts-expect-error` | **٠** | ✅ ممتاز |
| `any` | 89 موضعًا | ⚠️ |
| `eslint-disable` | **١٧ فقط** (٧ `no-explicit-any` · ٦ `cognitive-complexity` · ٤ `exhaustive-deps`) | ✅ منضبط |
| **`NOSONAR`** | **٥٤٨** | 🔴 |
| ESLint (`--max-warnings=0`) | ✅ ٥٢٤ ملفًا · ٠ أخطاء · ٠ تحذيرات | ✅ |
| `console.log` | **٠** (logger مخصّص) | ✅ |
| `dangerouslySetInnerHTML` / `innerHTML` | **٠** | ✅ |
| **`catch {}` فارغة** | **٠** | ✅ |
| `catch` بتعليق فقط | 17 | ⚠️ مقبول (معظمها متعمَّد وموثَّق) |
| `useEffect` | 128 |  |
| **`useEffect` بتسجيل مستمع/مؤقّت بلا تنظيف** | **٠** | ✅ **ممتاز** |
| `addEventListener` / `removeEventListener` | 36 / 26 | ✅ الفرق مبرَّر (مستمعون على عناصر مؤقتة) |
| `setTimeout`/`setInterval` مقابل `clear*` | 43 / 27 | ✅ (كاشف التسريبات لم يجد أيًّا بلا تنظيف) |
| `toFixed` في ملفات مالية | 7 مواضع فقط (عرض) | ✅ |
| حساب بالهللات (cents) في المواضع المالية | ✅ موجود | ✅ |
| `TODO` / `FIXME` / `HACK` في TS/TSX | **٠** | ✅ |
| ملفات ميتة | 5 (837 سطرًا) | 🟡 W-008 |
| تبعيات دائرية | 4 | 🟡 W-007 |
| ثغرات التبعيات | 6 (2 high · 2 moderate · 2 low) | 🟠 W-041 |
| تبعيات غير مستخدمة | لم أفحص (`depcheck` غير مثبَّت) | Requires Verification |

### الحكم العام على جودة الكود

**أعلى بكثير من المتوسط لمشروع بهذا الحجم.** صفر `@ts-ignore` · صفر `catch` فارغة · صفر `console.log` · صفر `innerHTML` · صفر تسريب `useEffect` · صفر TODO — هذه مؤشرات انضباط حقيقي. المشكلة **ليست** في نظافة الكود المكتوب، بل في **بوابتين معطّلتين** تُخفيان ١٩٢ خطأ نوع، و**٥٤٨ `NOSONAR`** تُخفي ما لا أعرف حجمه.

---

## ٢. 🔴 [W-066] بوابة `typecheck` معطّلة — البند الأخطر في جودة الكود

- **التصنيف:** DevOps / Code Quality
- **الخطورة:** **Critical**
- **الأولوية:** **P0**
- **الثقة:** Confirmed (تشغيل فعلي — المخرَج في `16_COMMANDS_AND_RESULTS.md` §١)
- **المكان:** `frontend/tsconfig.json:24-32` · `frontend/package.json` (`typecheck`) · `.github/workflows/build.yml:35-36`

### الدليل

```json
// frontend/tsconfig.json
{
  "compilerOptions": { … },
  "files": [],                                   // ← لا ملفات مُدخلة
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
```

`tsc --noEmit` على هذا الملف يفحص **صفر ملف** ويعود دائمًا بـ exit 0. المشاريع في `references` تُفحص بـ `tsc -b` فقط.

```
$ npx tsc --noEmit                        # ما يشغّله npm run typecheck
→ exit=0 · صفر مخرجات

$ npx tsc -p tsconfig.app.json --noEmit   # المشروع الحقيقي
→ exit=2 · 192 خطأ

$ npx tsc -p tsconfig.node.json --noEmit
→ exit=0 · 0 أخطاء  ✅
```

### السلسلة الكاملة التي أسقطت الإنتاج

بوابة `typecheck` معطّلة **و** قاعدة `no-undef` معطّلة في ESLint (سلوك قياسي لـ typescript-eslint — أثبتُه بـ canary) **و** الملف المتأثر غير مغطّى باختبار **و** `esbuild` لا يفحص الأنواع أثناء البناء:

```
OrdersSpreadsheetToolbar.tsx يستخدم 5 أيقونات بلا import
  → tsc كان سيلتقطها … لكنه لا يُشغَّل فعلًا
  → ESLint لا يفحص هذه الفئة في TS
  → vitest لا يغطّي الملف
  → vite build ينجح (esbuild يحذف الأنواع ولا يتحقق)
  → ReferenceError: Download is not defined  في متصفح المستخدم
```

⇒ **لا توجد في المشروع أي بوابة تلتقط معرّفًا غير معرَّف.**

### الإصلاح المقترح (آمن تمامًا — لا يمسّ منطق الأعمال)

```diff
  // frontend/package.json
- "typecheck": "tsc --noEmit",
+ "typecheck": "tsc -b --force",
```

`tsc -b` (build mode) يحترم `references` ويفحص المشروعَين فعلًا. و`--force` يتجاوز الـ cache فلا يمر فحص ناقص.

> بديل أوضح لو فُضِّل التصريح: `"typecheck": "tsc -p tsconfig.app.json --noEmit && tsc -p tsconfig.node.json --noEmit"`.

**⚠️ الإصلاح سيُظهر ١٩٢ خطأ فورًا فيُحوِّل CI إلى أحمر.** لذا يُنفَّذ على خطوتين:
1. **الآن:** إصلاح الأمر + إضافة خطوة CI **غير حاجبة** (`continue-on-error: true`) لتصبح الأخطاء مرئية، مع تذكرة لكل مجموعة.
2. **بعد تصفير الأخطاء الإنتاجية (٩٧):** إزالة `continue-on-error` لتصبح البوابة حاجبة فعلًا.

وإضافة قاعدة ESLint تُغطّي الفجوة حتى ذلك الحين:

```js
// frontend/eslint.config.js — داخل rules
// tsc يلتقط هذه الفئة عادةً، لكن بوابة typecheck كانت معطّلة وسمحت
// بوصول ReferenceError إلى الإنتاج. القاعدة طبقة ثانية رخيصة.
"no-undef": "off",   // تبقى معطّلة (typescript-eslint) — والبديل:
"@typescript-eslint/no-unnecessary-condition": "off",
```
> ملاحظة صريحة: **لا توجد قاعدة ESLint بديلة موثوقة** لالتقاط المعرّفات غير المعرَّفة في TypeScript — `no-undef` معطّلة لسبب صحيح (تُنتج نتائج كاذبة على الأنواع العامة). الحل الحقيقي هو تشغيل `tsc` فعلًا. أسجّل ذلك بدل اقتراح قاعدة لا تعمل.

### اختبار يمنع الرجوع

```js
// scripts/typecheck-gate.test.mjs — يُشغَّل في CI
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';

test('the typecheck script actually fails on a type error', () => {
  const canary = 'frontend/modules/__typecheck_canary.ts';
  writeFileSync(canary, 'export const x: number = "not a number";\n');
  try {
    let failed = false;
    try {
      execFileSync('npm', ['run', 'typecheck', '-w', 'frontend'], { stdio: 'pipe' });
    } catch { failed = true; }
    assert.equal(failed, true,
      'npm run typecheck passed despite a deliberate type error — the gate is not wired up');
  } finally {
    rmSync(canary, { force: true });
  }
});
```

هذا الاختبار هو **الضمانة الحقيقية**: لا يتحقق من غياب الأخطاء بل من أن **البوابة تعمل**. ولو كان موجودًا لما وصل خطأ اليوم إلى الإنتاج.

---

## ٣. 🔴 [W-067] ٥٤٨ موضع `NOSONAR` — التحليل الساكن مكتوم على نطاق واسع

- **الخطورة:** **High** (كخطر منهجي، لا كثغرة مباشرة)
- **الأولوية:** **P1**
- **الثقة:** Confirmed (عدّ فعلي)
- **الوصف:** ٥٤٨ موضع `NOSONAR` في TS/TSX/JS/SQL. `NOSONAR` يكتم **كل** قواعد SonarQube على السطر بلا تحديد أي قاعدة ولا سبب.
- **لماذا هذا خطير:** SonarCloud مضبوط في CI (`build.yml:80-107`) لكن بـ `continue-on-error: true` ومشروط بوجود توكن ⇒ **لا يحجب أصلًا**. ومع ٥٤٨ كتمًا، حتى لو أصبح حاجبًا فلن يرى معظم ما يُفترض أن يراه.
- **أخطر ما لاحظته:** بعض الـ `NOSONAR` على أسطر **أمنية**:
  ```js
  // api/_lib.js:103
  const ALLOWED_ORIGINS = new Set((process.env.ALLOWED_ORIGINS || '') // NOSONAR
  // api/_lib.js:111
  res.setHeader('Access-Control-Allow-Origin', origin); // NOSONAR
  // server/index.js:29
  process.env.ALLOWED_ORIGINS || defaultOrigins // NOSONAR
  // ai-backend/main.py:198,203
  "http://localhost:3000,http://localhost:5173,http://localhost:5000" # NOSONAR
  allow_origins=ALLOWED_ORIGINS,  # NOSONAR
  ```
  ⇒ أسطر CORS — وهي بالضبط موضع W-036 (الثغرة التي وجدتها في `setCors`). **الكتم أخفى تحذيرًا كان محقًّا.**
  وفي SQL: `20260328221000_fleet_maintenance_logs_and_parts.sql` يضع `-- NOSONAR` على كل سطر تقريبًا، بما فيه أسطر `ENABLE ROW LEVEL SECURITY` و`CREATE POLICY`.

  > **ملاحظة منهجية مهمة:** هذه التعليقات الطرفية في SQL هي **بالضبط** ما أفسد أول تشغيل لمحلّل RLS الذي كتبته — فظهر جدول `maintenance_parts` كأنه بلا RLS. الكتم لم يُضلّل SonarQube فقط بل يُضلّل أي أداة تحليل تُكتب لهذا المستودع.
- **الإصلاح المقترح:**
  1. **حصر النطاق:** استبدال `NOSONAR` العام بـ `// NOSONAR(ruleKey) — سبب صريح` أو أفضل: `sonar.issue.ignore.multicriteria` في `sonar-project.properties` (مركزي ومراجَع).
  2. **إزالة الكتم عن الأسطر الأمنية أولًا** (CORS · الأصول · الرؤوس) ومعالجة ما يظهر.
  3. **تنظيف SQL:** إزالة `-- NOSONAR` من الـ migrations — لا قيمة لها هناك (Sonar لا يفحص SQL في هذا الإعداد) وضررها مؤكَّد على أدوات التحليل.
  4. **جعل SonarCloud حاجبًا** بعد التنظيف (إزالة `continue-on-error`).

---

## ٤. 🟠 تصنيف الـ ١٩٢ خطأ نوع

| الكود | العدد | المعنى | التقييم |
|---|---|---|---|
| `TS2322` | 56 | نوع غير قابل للإسناد | معظمها فروق `null`/`undefined` |
| `TS2339` | 45 | خاصية غير موجودة | **بعضها انحراف سكيما حقيقي** — انظر أدناه |
| `TS2345` | 27 | نوع وسيط خاطئ | — |
| `TS7053` | 14 | `any` ضمني من فهرسة | كلها في `SalaryTable.tsx` |
| `TS2554` | 13 | عدد وسائط خاطئ | — |
| `TS2353` | 11 | خاصية غير معروفة في object literal | — |
| `TS2739`/`TS2740` | 9 | خصائص مطلوبة ناقصة | — |
| `TS2305` | 2 | العضو غير مُصدَّر | `TFunction` — لا أثر وقت التشغيل |
| `TS2304` | 2 | **Cannot find name** | أنواع غير مستوردة في مسار استيراد Excel |
| `TS18047` | 2 | قد يكون `null` | `DailyAppReportTab.tsx` |

### الثلاثة الأكثر دلالة (تحقّقت منها فرديًا)

**١. انحراف الأنواع المولّدة عن السكيما** — `TS2339`:
```
services/vehicleReportService.ts(215,28): Property 'rental_start_date' does not exist
services/vehicleReportService.ts(216,32): Property 'rental_monthly_amount' does not exist
```
العمودان **موجودان فعلًا** (`20260714030000_add_rental_fields_to_vehicles.sql`) لكن `services/supabase/types.ts` لم يُعَد توليده. ⇒ الكود يعمل والأنواع تكذب. (W-019)

**٢. خصائص ناقصة في مسار الرواتب** — `TS2339`:
```
modules/salaries/hooks/useSalaryTable.ts(66,22): Property 'violationDeduction' does not exist on type 'SalaryRow'
modules/salaries/hooks/useSalaryTable.ts(81,29): Property 'customColumns' does not exist on type 'SalaryRow'
```
قراءة خاصية غير موجودة تُنتج `undefined`؛ وإن دخلت حسابًا ماليًا فالنتيجة `NaN`. **هذا في نفس الملف الذي يحتوي إحدى صيغ صافي الراتب الخمس** (W-043).

**٣. أنواع غير مستوردة في استيراد Excel** — `TS2304`:
```
modules/orders/utils/spreadsheetImportModel.ts(26,19): Cannot find name 'AppEmployeeIdsMap'
modules/orders/utils/spreadsheetImportModel.ts(27,5):  Cannot find name 'SpreadsheetMergeResult'
```
`AppEmployeeIdsMap` **غير معرَّف في المشروع كله**. `SpreadsheetMergeResult` معرَّف لكن غير مستورد هنا. ⇒ دالة دمج استيراد الطلبات **بلا أمان أنواع على مدخلاتها ومخرجاتها**، وهي مسار إدخال بيانات تشغيلية تُغذّي الرواتب. لا انهيار وقت التشغيل (الأنواع تُمحى) لكن الحماية غائبة.

### [W-068] `SalaryTable.tsx` — ١٢ خطأ `TS7053` (فهرسة بـ `any` ضمني)

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** Confirmed
- **الوصف:** أكثر ملف تأثرًا بأخطاء الأنواع (١٢ من ٩٧)، وكلها من نوع واحد: فهرسة كائن بمفتاح نصي بلا `index signature` ⇒ النتيجة `any` ضمنيًا. الملف ٦٨٨ سطرًا، **بلا أي تغطية اختبار**، ويعرض أرقامًا مالية.
- **الأثر:** الفهرسة الضمنية تُسكت أخطاء المفاتيح الخاطئة. `row[someKey]` بمفتاح غير موجود يُرجع `undefined` بلا شكوى، وفي عمود مالي يُعرض كـ `NaN` أو صفر.
- **الإصلاح:** تعريف `index signature` صريح أو `Record<SalaryColumnKey, …>` مع نوع اتحاد للمفاتيح، فيصبح المفتاح الخاطئ خطأ ترجمة.

---

## ٥. 🟡 نتائج متوسطة ومنخفضة

### [W-069] ٨٩ موضع `any` — التصنيف

- **الخطورة:** Medium · **الأولوية:** P2
- **الوصف:** ٨٩ موضعًا، منها ٧ فقط مكتومة بـ `eslint-disable-next-line @typescript-eslint/no-explicit-any` ⇒ الباقية إمّا في ملفات اختبار (القاعدة معطّلة لها في `eslint.config.js:113-118`) أو `as any` ضمن أنماط مسموحة.
- **التوصية:** فرز الـ ٨٩ إلى ثلاث فئات: (أ) في ملفات اختبار — مقبولة · (ب) على حدود خارجية (`xlsx`, `jspdf`) — تُستبدل بـ `unknown` + type guard · (ج) في منطق أعمال — تُصلح. الأولوية للفئة (ج) في مسار الرواتب والمال.

### [W-070] ٤ `eslint-disable react-hooks/exhaustive-deps`

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الوصف:** كتم قاعدة اعتماديات الـ hooks في ٤ مواضع. هذه القاعدة تحمي من **بيانات قديمة (stale closures)** — وهي أكثر مصدر لأخطاء «الرقم لا يُحدَّث» في React.
- **التوصية:** فحص كل موضع فرديًا. الحل الصحيح عادةً `useCallback`/`useRef` لا الكتم. أولوية عالية لأي موضع في مسار الرواتب أو المال.

### [W-071] ٦ `eslint-disable sonarjs/cognitive-complexity`

- **الخطورة:** Low–Medium · **الأولوية:** P2
- **الدوال المكتومة (الحدّ ١٥):**
  ```
  modules/employees/pages/EmployeesPage.tsx:66      const Employees = () => {
  modules/maintenance/pages/VehicleReportPage.tsx:374  const exportToExcel = async () => {
  modules/pages/Login.tsx:355                       function LoginFormSection(props) {
  services/attendanceService.ts:7                   getDailyAttendanceBase: async () => {
  services/vehicleReportService.ts:59               export async function getVehicleReport(...)
  ```
- **التوصية:** تفكيك بدل كتم. الأولوية لـ `services/attendanceService.ts` و`vehicleReportService.ts` (منطق بيانات) على مكونات الواجهة.

### [W-072] ٩٧ استخدامًا لـ `new Date()` بلا منطقة زمنية صريحة

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed (عدّ) · الأثر لكل موضع يحتاج فحصًا
- **الوصف:** النظام يخدم السعودية (`ar-SA`, UTC+3). `new Date()` في المتصفح يعطي التوقيت المحلي للجهاز، وعلى Vercel يعطي UTC. وقد أثبتُ حالة واحدة فعلية: `api/_aiTools.js:81-93` يستخدم `toISOString()` فيصبح «اليوم» يوم الأمس بين ٠٠:٠٠ و٠٣:٠٠ بتوقيت الرياض (W-042).
- **الأثر:** أي تجميع «يومي» أو «شهري» على حدود اليوم/الشهر معرّض للخطأ. وهذا يمسّ الطلبات اليومية والحضور — مُدخَلات الرواتب.
- **الإصلاح:** دالة مركزية واحدة:
  ```ts
  // shared/lib/dates.ts
  export const APP_TZ = 'Asia/Riyadh';
  /** التاريخ بصيغة YYYY-MM-DD بتوقيت التطبيق، لا بتوقيت الجهاز ولا UTC. */
  export const appToday = (d: Date = new Date()): string =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: APP_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d);
  export const appMonth = (d: Date = new Date()): string => appToday(d).slice(0, 7);
  ```
  ثم قاعدة ESLint تمنع `new Date()` المباشر في `services/` و`modules/*/lib/`. ويرتبط بـ W-026 (أعمدة `TIMESTAMP` بلا منطقة).

### [W-073] `catch` بتعليق فقط (١٧ موضعًا)

- **الخطورة:** Low · **الأولوية:** P3
- **الوصف:** صفر `catch {}` فارغة ✅ لكن ١٧ موضعًا فيها تعليق فقط. فحصت نماذج منها ووجدتها **متعمَّدة وموثَّقة** ومقبولة، مثل:
  ```ts
  // frontend/services/serverFunction.ts:40-42
  } catch {
    // لو الـ response مش JSON، نستخدم الرسالة الافتراضية
  }
  ```
  ```js
  // server/lib/handlers.js:426
  try { fnArgs = JSON.parse(toolCall.function.arguments || '{}'); } catch { fnArgs = {}; }
  ```
- **التوصية:** مقبولة كما هي. الاستثناء الوحيد الذي يستحق التغيير هو `ai-backend/main.py:147` (`except redis.RedisError: pass`) لأنه يُخفي تعطّل بنية تحتية — مسجَّل كـ W-059.

---

## ٦. ✅ ما وجدته محكمًا في جودة الكود

| # | النقطة | الدليل |
|---|---|---|
| 1 | **صفر تسريب `useEffect`** | كاشف كتبته فحص كل الـ ١٢٨ `useEffect`: كل تسجيل مستمع/مؤقّت/اشتراك له `return` تنظيف |
| 2 | **صفر `@ts-ignore` / `@ts-expect-error`** | لا كتم لأخطاء الأنواع في الكود |
| 3 | **صفر `catch {}` فارغة** | لا ابتلاع صامت للأخطاء في TS |
| 4 | **صفر `console.log`** | `shared/lib/logger.ts` مع تنقية إلزامية |
| 5 | **صفر `dangerouslySetInnerHTML` / `innerHTML`** | سطح XSS مغلق في React |
| 6 | **صفر `TODO`/`FIXME`/`HACK`** في TS/TSX | لا دَين مؤجَّل مُعلَّق في الكود |
| 7 | **حساب مالي بالهللات** في المواضع الصحيحة | `salaryDomain.ts:226` `Math.round(totalSalary*100)` · `wpsExport.ts:72` `round2` |
| 8 | **وعي موثَّق بانحراف التقريب** | `salaryDomain.ts:490-492` تعليق يشرح لماذا لا يُقرَّب لكل منصة |
| 9 | **`.strict()` على كل مخططات Zod** | يمنع mass assignment بنيويًا |
| 10 | **حرّاس معماريون في ESLint** | `no-restricted-imports` يمنع مكتبات أيقونات/حالة بديلة |
| 11 | **`useAuthedQuery` / `useAuthedPagedQuery` / `useAuthQueryGate`** | نمط موحّد يمنع الاستعلام قبل جهوز المصادقة |
| 12 | **`Error Boundaries` في ثلاث طبقات** | `App.tsx:186` (جذر) · `:84` (لكل مسار) · `OrdersErrorBoundary` (وحدة) |
| 13 | **`ChunkRecoveryBootstrap` + `chunkLoadRecovery`** | تعافٍ من فشل تحميل chunk بعد نشر جديد — معالجة لمشكلة حقيقية في SPAs |
| 14 | **`withTimeout` على كل نداءات المصادقة** | لا تعليق لا نهائي |
| 15 | **تنقية إلزامية قبل التسجيل** | `sanitizeForLog` يحجب الأسرار ويزيل محارف التحكم |

---

## ٧. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-066** | بوابة `typecheck` معطّلة — تخفي ١٩٢ خطأ · وسبب انهيار الإنتاج | **Critical** | **P0** | Confirmed |
| **W-067** | ٥٤٨ `NOSONAR` — منها كتم على أسطر CORS الأمنية | High | P1 | Confirmed |
| W-068 | `SalaryTable.tsx` — ١٢ خطأ فهرسة ضمنية · ٦٨٨ سطرًا بلا تغطية | Medium | P1 | Confirmed |
| W-069 | ٨٩ موضع `any` تحتاج فرزًا | Medium | P2 | Confirmed |
| W-070 | ٤ كتم لـ `exhaustive-deps` (خطر بيانات قديمة) | Medium | P2 | Confirmed |
| W-071 | ٦ كتم لـ `cognitive-complexity` | Low–Medium | P2 | Confirmed |
| W-072 | ٩٧ `new Date()` بلا منطقة زمنية · حالة واحدة مُثبَتة | Medium | P2 | Confirmed |
| W-073 | ١٧ `catch` بتعليق فقط | Low | P3 | Confirmed (معظمها مقبول) |
| W-019 | انحراف الأنواع المولّدة عن السكيما | Medium | P2 | Confirmed |
| W-007 | ٤ تبعيات دائرية (إحداها تكسر حدود `shared`) | Medium | P2 | Confirmed |
| W-008 | ٥ ملفات ميتة (٨٣٧ سطرًا) | Low | P3 | Confirmed |
