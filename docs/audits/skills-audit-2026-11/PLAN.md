# خطة إصلاح وصلة — نسخة التنفيذ الدقيقة (بعد المراجعة المعمارية)

> **للوكلاء اللي هينفذوا:** لازم تستخدم skill ‏`superpowers:subagent-driven-development` (الأفضل) أو `superpowers:executing-plans` وتنفذ مهمة مهمة بالترتيب. الخطوات مكتوبة كـ checkbox (`- [ ]`) عشان المتابعة.
>
> **الحالة (تحديث 2026-11-03):** اتنفذت **T0.1 و T0.2 و T1.1 و T1.2 و T1.3 و T1.4 و T1.5 و T1.6 و T1.8** بطريقة subagent-driven (وكيل منفّذ ثم مراجع مستقل)، والكوميتات في تاريخ الفرع. **T1.7 (CSP) واقفة على D1.** **والمرحلة 2 كلها (T2.1 لـ T2.6) اتنفذت** بنفس الطريقة، وفي الآخر مراجعة شاملة على أقوى موديل. **والمرحلة 3 كلها (T3.1 لـ T3.3) اتنفذت** بنفس الطريقة. **والمرحلة 4 كلها (T4.1 لـ T4.8، الصحة والتنضيف) اتنفذت** بنفس الطريقة، ومتابعاتها (#137 لـ #142) في ISSUES.md. **والمرحلة 5 كلها (T5.1 لـ T5.9، تليجرام على السيرفر) اتنفذت** بنفس الطريقة، وفي الآخر مراجعة شاملة على أقوى موديل، والتفاصيل ومتابعاتها (#124 لـ #136) في ISSUES.md. **والمرحلة 6 كلها (T6.1 لـ T6.8، الأداء) اتنفذت** بنفس الطريقة (5 دفعات ومراجعة شاملة على أقوى موديل)، ومتابعاتها (#143 لـ #149) في ISSUES.md. **والمرحلة 7 (تنضيف المشاكل المفتوحة، 4 دفعات) اتنفذت**، وبعدها قرارات #126 (صلاحيات من الواجهة بس، migration مكتوب مش مطبّق) وT1.7 (CSP) اتنفذوا، وتفاصيلها ومتابعاتها (#150 لـ #154) في ISSUES.md. باقي المسارات (S6 وF3 وU) وT1.7 لسه ماتنفذتش وبتستنى موافقتك. القرارات اللي أنا خدتها مبدئياً معلّم عليها **(قراري)**، والقرارات اللي محتاجاك (D1–D11) في آخر الملف، وكل مهمة معتمدة على قرار مكتوب جنبها كده.

**الهدف:** نقفل الـ 103 مشكلة اللي في [ISSUES.md](ISSUES.md) في مهام صغيرة. كل مهمة بتتراجع لوحدها، ليها اختبار بيفشل الأول، وأمر تحقق نتيجته معروفة.

**الطريقة:**
- **المرحلة 0 + 1:** حاجات بتأثر على المستخدم دلوقتي (الوصولية، أرقام الرواتب، الأمان).
- **المرحلة 2 + 3:** البنية والتكرار.
- **المرحلة 4:** الصحة والتنضيف.
- **المرحلة 5:** فك تليجرام على السيرفر في 9 خطوات صغيرة، وكل خطوة بتسيب `npm run test:server` أخضر.
- **المرحلة 6:** الأداء.
- **مسارات محتاجة spec وحوار:** S6 وS7 وF3 وF7 وTrack U وTrack DB.

**التقنيات:** React 18/19 + TypeScript + Vite 7، Tailwind CSS v4، React Aria Components، React Query 5، Supabase، Node ESM (Express + دوال Vercel). الاختبارات: Vitest (الواجهة)، `node:test` (السيرفر)، Playwright (المتصفح).

**المرجع:**
- [ISSUES.md](ISSUES.md): المشاكل المترقمة، وكل مهمة هنا بتقول بتقفل أنهي أرقام.
- [ISSUES-APPENDIX.md](ISSUES-APPENDIX.md): القوايم الكاملة.
- [raw/06-architecture-deepening.md](raw/06-architecture-deepening.md): المرشحين المعماريين.

---

## قيود عامة (بتنطبق على كل مهمة)

1. **ممنوع** `npm audit fix --force`، لأنه بيرجّع exceljs لإصدار أقدم وبيبوّظ الإكسل.
2. **ممنوع** تعدّل `.tsx` بالجملة بـ PowerShell `-replace`، لأنه بيبوّظ العربي. استخدم أداة Edit، أو سكربت Node بيقرا ويكتب `utf8`.
3. **ممنوع** كلاسات ألوان Tailwind الخام، وممنوع خطوط غير Noto Sans Arabic / Noto Kufi Arabic. لازم `contrastContract.test.ts` و`typographyContract.test.ts` و`interNumerals.test.ts` يفضلوا خضر.
4. **ممنوع** رجوع HeroUI أو Radix أو cmdk. ده ممنوع بقاعدة lint في `frontend/eslint.config.js:27-89`.
5. **ممنوع** تعدّل migration اتطبق على الإنتاج (`supabase/migration-policy.json`). أي تغيير في قاعدة البيانات يبقى migration جديد.
6. **ممنوع** تمسح حاجة على أساس knip أو fallow من غير ما تشغّل الأول `npx --yes fallow dead-code --trace <file>:<export>`.
7. **البوابة بعد كل مهمة:** كل الأوامر دي لازم تخلص بـ EXIT 0. الأرقام الحالية: سيرفر 733/733، واجهة 3954/3954 في 422 ملف.

   ```bash
   npm run test:server
   npm run typecheck -w frontend
   npm run lint -w frontend
   npm run test -w frontend
   npm run audit:ui
   ```

8. **ممنوع** تقلل عدد الاختبارات أو تعمل `skip` لاختبار عشان البوابة تعدّي.
9. **الكوميت:** كوميت واحد لكل مهمة، بالرسالة المكتوبة في المهمة، وفي آخرها سطر `Co-Authored-By` اللي بيستخدمه الريبو.

## نقط المراجعة (حالات ممكن تعدّي من الاختبارات، واختبارها جوه المهمة)

| # | الحالة | المهمة اللي بتختبرها |
|---|---|---|
| R1 | التركيز في الوضع الداكن: حلقة التركيز لازم تكون واضحة 3:1 على الخلفية الداكنة (WCAG 1.4.11) | T1.1 بيشتغل على الثيمين |
| R2 | الرواتب بعد حذف سلفة، مش بس بعد إضافتها | T1.3 فيه اختبار للحذف |
| R3 | حدود الشهر عند السنة الكبيسة وديسمبر والصيغة الغلط | T3.1 |
| R4 | أمر لوحة تليجرام مجهول **ماينفعش** يبعت رسالة | T5.8 |
| R5 | تكرار إرسال التنبيه لو النتيجة "مش متأكد" | T5.4 |
| R6 | اللي بيستورد من المسارات القديمة (ومنها `vi.mock`) يفضل شغال لحد آخر خطوة في المرحلة 5 | كل مهام المرحلة 5، وT5.9 بتشيل الـ barrels في الآخر |

---

## ترتيب التنفيذ ومين معتمد على مين

```
T0.1 → T0.2
T1.1 → T1.2 → T1.8            (الواجهة: التركيز ثم قواعد ui-audit)
T1.3 → T1.6                   (الرواتب ثم استيراد الموظفين)
T1.4, T1.5, T1.7(D1)          (مستقلين)
T2.1 … T2.6                   (مستقلين عن بعض، بعد المرحلة 1)
T3.1 → T3.2 → T3.3
T4.1 … T4.8                   (T4.5 بعد T1.1/T1.2)
T5.1 → T5.2 → T5.3 → T5.4 → T5.5 → T5.6(D7) → T5.7 → T5.8 → T5.9   (بالترتيب، إجباري)
T6.1 → T6.2 ; T6.3 … T6.8     (مستقلين)
```

**ممكن يشتغلوا بالتوازي:** المرحلة 5 (سيرفر) مع المراحل 1–4 (واجهة)، لأنهم مش بيلمسوا نفس الملفات. **ماتشغلش** مهمتين على نفس الملف في نفس الوقت.

---

## المرحلة 0 — تجهيز

### T0.1: تعريف الاعتماديات وتشغيل الاختبارات اليتيمة
**بتقفل:** #23، #24، #36، وجزء من #37

**الملفات:**
- تعديل: `package.json` في الـ root:
  - ضيف `"express-rate-limit"` لـ `dependencies` بنفس المدى اللي في `server/package.json:16` (`^8.5.2`).
  - ضيف السكربت ده:
    ```json
    "test:db-scripts": "node --test scripts/database/acl-remediation.test.mjs scripts/database/create-schema-only-evidence.test.mjs scripts/database/prepush-pending-attribution.test.mjs scripts/database/schema-only-recovery.test.mjs scripts/database/validate-backup-restore.test.mjs"
    ```
- تعديل: `server/package.json`، ضيف `"@tanstack/query-core"` لـ `devDependencies` بنفس إصدار الواجهة (شوفه في `package-lock.json`).
- تعديل: `scripts/ci-local.mjs`، ضيف `npm run test:db-scripts` لقايمة الأوامر جنب `test:migrations`.

- [ ] **الخطوة 1:** شغّل `npm run test:db-scripts`. سجّل النتيجة في رسالة الكوميت. **لو فيه اختبار فشل ماتعملوش skip:** وقّف المهمة وافتح مشكلة جديدة بالاسم والخطأ.
- [ ] **الخطوة 2:** شغّل `npm install` (من غير `audit fix`)، وبعدها `npx --yes fallow dead-code --unused-deps --format json --quiet`. المتوقع: `unlisted_dependencies` مافيهاش `express-rate-limit` ولا `@tanstack/query-core`.
- [ ] **الخطوة 3:** البوابة (القيد 7).
- [ ] **الخطوة 4: كوميت** `chore(deps): declare what api/ and server tests import; run orphan db-script tests`

### T0.2: تعليقات قديمة وإعداد graphify
**بتقفل:** #103، وجزء من #64

**الملفات:**
- تعديل: `frontend/app/styles/index.css:333`: صحح التعليق. **(قراري)** النص المقترح:
  `/* [data-rac] and [data-slot] controls draw their own focus ring (see shared/components/ui); this fallback covers native elements only. */`
- تعديل: `frontend/modules/apps/components/AppCard.tsx:123`: شيل الإشارة لـ HeroUI واكتب السبب الحالي (React Aria Select).
- تعديل: `frontend/e2e/ui-review/inPageAudit.ts:91,155`: شيل `heroui` من الـ regex والتعليق.
- تعديل: `.graphifyignore`: ضيف السطور دي:
  ```
  .agents/
  .design/
  supabase/migrations/
  graphify-out/
  ```

- [ ] **الخطوة 1:** عدّل. شغّل `grep -rni heroui frontend/app frontend/modules frontend/shared frontend/e2e`. المتوقع: 0 نتيجة غير ملفات الاختبار ومنع الـ lint (`eslint.config.js`).
- [ ] **الخطوة 2:** البوابة.
- [ ] **الخطوة 3: كوميت** `chore: drop stale HeroUI comments; scope graphify to app code`

---

## المرحلة 1 — اللي بيأثر على المستخدم دلوقتي (P1)

### T1.1: حلقة تركيز ظاهرة على الأزرار والعناصر المشتركة
**بتقفل:** #1، وجزء من #64 (`focusContract`)

**الملفات:**
- تعديل: كل `outline-none` اللي في نفس سلسلة الكلاسات مع `focus-visible:outline-*` في:
  - `frontend/shared/components/ui/button.tsx`
  - `frontend/shared/components/ui/checkbox.tsx`
  - `frontend/shared/components/ui/radio-group.tsx`
  - `frontend/shared/components/ui/switch.tsx`
- إنشاء: `frontend/e2e/focus-visible.spec.ts`.
- تعديل: `frontend/playwright.config.ts:40`، ضيف `'focus-visible.spec.ts'` لـ `testMatch` بتاع مشروع `public`.

- [ ] **الخطوة 1: اكتب الاختبار.** جوه `test.describe('keyboard focus is visible', …)`، لكل `theme` من `['light','dark']`:
  - `page.addInitScript((t) => localStorage.setItem('theme', t), theme)`
  - `page.goto('/login')`
  - `page.keyboard.press('Tab')` مرتين.
  - المتوقع:
    ```ts
    expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).not.toBe('none')
    expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineWidth)).toBe('2px')
    ```
  - اسم الاختبار: `` `${theme}: tabbed button shows an outline` ``
- [ ] **الخطوة 2:** شغّل:
  ```bash
  npx playwright test --project=public focus-visible
  ```
  في `frontend/`. المتوقع: **FAIL** (`outlineStyle` = `none`).
- [x] **الخطوة 3 (اتنفذت، وتصحيح للخطة):** في الأربع ملفات اتشال `outline-none` وأضيف `focus-visible:outline-solid` (و`group-focus-visible:outline-solid` في الـ toggles) جنب `focus-visible:outline-2`.
  - **تصحيح:** الخطة كانت بتقول `outline-hidden`، لكن في Tailwind 4.3.3 اللي عندنا `outline-hidden` كمان بيحط `outline-style: none`، وبيلغي `focus-visible:outline-2` زي `outline-none` بالظبط. اتأكدنا بالمتصفح (الاختبار فضل أحمر بعد `outline-hidden`). النمط الصح: `focus-visible:outline-2 focus-visible:outline-solid`.
- [ ] **الخطوة 4:** شغّل الاختبار تاني. المتوقع: **PASS**. بعدها البوابة.
- [ ] **الخطوة 5: كوميت** `fix(ui): restore visible keyboard focus on shared buttons and toggles`

### T1.2: حلقة تركيز على حقول النص بتاعة React Aria
**بتقفل:** #2

**الملفات:**
- تعديل: `frontend/shared/components/ui/field-chrome.ts:25-35` (`NATIVE_FIELD`) والتعليق اللي في `:27`.
- تعديل: الأماكن اللي بيطلّعها الأمر ده (6 أماكن):
  ```bash
  grep -rn "focus-within:ring-0\|focus-within:border" frontend/modules frontend/shared --include=*.tsx
  ```
- تعديل: `frontend/e2e/focus-visible.spec.ts`.

- [ ] **الخطوة 1: ضيف اختبار** اسمه `` `${theme}: focused text field shows a ring` ``:
  - روح لـ `/login` واضغط Tab تلات مرات (لحد الإيميل).
  - المتوقع: `boxShadow` لـ `input[name=email]` مايساويش `'none'`، ومافيهوش `rgba(0, 0, 0, 0) 0px 0px 0px 0px` بس.
  - والمتوقع كمان: `borderColor` مايساويش `'rgb(123, 137, 163)'`.
- [ ] **الخطوة 2:** شغّل. المتوقع: **FAIL**.
- [ ] **الخطوة 3:** بدّل في `NATIVE_FIELD`:

  | قبل | بعد |
  |---|---|
  | `focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary` | `data-[focused]:ring-2 data-[focused]:ring-primary/20 data-[focused]:border-primary focus:ring-2 focus:ring-primary/20 focus:border-primary` |

  - `data-[focused]` لحقول React Aria، و`focus:` للحقول العادية.
  - وانقل الـ 6 overrides لنفس الشكل: `data-[focused]:ring-0 focus:ring-0` وما شابه.
- [ ] **الخطوة 4:** شغّل الاختبار و`npm run audit:ui`. المتوقع:
  - الاختبار **PASS**.
  - تحذيرات `focus-outline-removed` على `field-chrome.ts:30,54` تختفي.
- [ ] **الخطوة 5:** البوابة.
- [ ] **الخطوة 6: كوميت** `fix(ui): focus ring on React Aria text fields`

### T1.3: "شهر الرواتب اتغير" في مكان واحد (المرشح F1)
**بتقفل:** #65، #20، #84، وجزء من #87 و#98

**الواجهة (Interface):** إنشاء `frontend/modules/salaries/lib/payrollFreshness.ts`:
```ts
import type { QueryClient } from '@tanstack/react-query';
/** A payroll input for `month` (YYYY-MM) changed: context and preview refetch; preparation/full-data follow via their updatedAt keys. */
export function payrollMonthChanged(queryClient: QueryClient, uid: string, month: string): Promise<void>;
/** A payroll input that can affect any month changed (advances, fines, schemes, employee status). */
export function payrollChangedForAllMonths(queryClient: QueryClient, uid: string): Promise<void>;
```

**التنفيذ:**
- `payrollMonthChanged`:
  ```ts
  Promise.all([
    invalidateQueries({ queryKey: salaryQueryKeys.context(uid, month) }),
    invalidateQueries({ queryKey: salaryQueryKeys.preview(uid, month) }),
  ])
  ```
- `payrollChangedForAllMonths`:
  ```ts
  invalidateQueries({ queryKey: salaryQueryKeys.all(uid) })
  ```
- المفاتيح من `frontend/modules/salaries/lib/queryKeys.ts`.

**الملفات اللي هتتعدل (call sites):**

| الملف:السطر | قبل | بعد |
|---|---|---|
| `modules/orders/hooks/useSpreadsheetGrid.ts:81` | `invalidateQueries({ queryKey: salaryQueryKeys.context(uid, monthKey) })` | `payrollMonthChanged(queryClient, uid, monthKey)` (ده بيضيف `preview` اللي كان ناقص) |
| `modules/orders/components/ShiftsTabWrapper.tsx:116-117` | سطرين context + preview | `payrollMonthChanged(queryClient, uid, globalMonth)` |
| `modules/salaries/hooks/useSalaryPersistence.ts:182-189` | جسم `refetchPayrollState` | `() => payrollMonthChanged(queryClient, uid, selectedMonth)` |
| `modules/salaries/hooks/useSalaryPersistence.ts:610-613` | invalidate context | `payrollMonthChanged(queryClient, uid, selectedMonth)` وشيل تعليق FIX C4 |
| `modules/salaries/hooks/useSalaryIO.ts:127-130` | invalidate context | `payrollMonthChanged(queryClient, uid, selectedMonth)` وشيل تعليق FIX C3 |
| `modules/advances/pages/AdvancesPage.tsx:~141` (الـ argument `refetchAdvancesData` لـ `useAdvanceTable`) | `refetchAdvancesData` | `refetchAdvancesAndPayroll` معرّفة في الصفحة: `useCallback(() => Promise.all([refetchAdvancesData(), payrollChangedForAllMonths(queryClient, uid)]), [...])` + `const queryClient = useQueryClient()` |
| `modules/advances/components/ResidencyFinesPanel.tsx:89` | `invalidateQueries({ queryKey: salaryQueryKeys.all(uid) })` | `payrollChangedForAllMonths(queryClient, uid)` |
| `modules/settings/pages/SalarySchemesPage.tsx:182` | نفس الكلام | `payrollChangedForAllMonths(queryClient, uid)` |
| `modules/employees/hooks/useEmployeeTable.ts:149-176` (بعد نجاح تغيير الحالة) | مفيش | `await payrollChangedForAllMonths(queryClient, uid)` (#84). الـ uid من `useAuthQueryGate` زي باقي الـ hooks |

- **قاعدة lint:** تعديل `frontend/eslint.config.js`، `no-restricted-imports` بتمنع `@modules/salaries/lib/queryKeys` برة `modules/salaries/**`، بالرسالة:
  `"Use payrollMonthChanged / payrollChangedForAllMonths from @modules/salaries/lib/payrollFreshness."`
- **الاختبار:** `frontend/modules/salaries/lib/payrollFreshness.test.ts`.

- [ ] **الخطوة 1: اكتب الاختبارات** بـ `new QueryClient()` حقيقي، وزرع بـ `setQueryData` للمفاتيح دي:
  - `salaryQueryKeys.context('u1','2026-10')`
  - `.preview('u1','2026-10')`
  - `.context('u1','2026-11')`
  - `['orders','u1']`

  الاختبارات:
  - `payrollMonthChanged invalidates context and preview of that month only`: المتوقع `getQueryState(key)?.isInvalidated === true` للاتنين بتوع 2026-10، و`false` لـ 2026-11 ولـ `['orders','u1']`.
  - `payrollChangedForAllMonths invalidates every salary key of the user only`: المتوقع كل مفاتيح `'salaries','u1'` بقت invalidated، و`['salaries','u2','context','2026-10']` و`['orders','u1']` لأ.
- [ ] **الخطوة 2:** شغّل:
  ```bash
  npx vitest run modules/salaries/lib/payrollFreshness.test.ts
  ```
  المتوقع: **FAIL** (الملف مش موجود).
- [ ] **الخطوة 3:** نفّذ الملف.
- [ ] **الخطوة 4: ضيف قاعدة الـ lint الأول.** شغّل `npm run lint -w frontend`. المتوقع: **FAIL** على `ResidencyFinesPanel.tsx` و`ShiftsTabWrapper.tsx` و`useSpreadsheetGrid.ts` و`SalarySchemesPage.tsx` بالظبط.
- [ ] **الخطوة 5:** عدّل الأماكن اللي في الجدول.
- [ ] **الخطوة 6: اختبار انحدار للسلف (R2).** في `frontend/modules/advances/hooks/useAdvanceTable.test.tsx` (موجود):
  - اختبار `deleting an employee's advances refreshes payroll`: اعمل mock لـ `@modules/salaries/lib/payrollFreshness`، ونادي `handleDeleteEmployeeAllAdvances`.
  - المتوقع إن الـ `refetchAdvancesData` اللي اتبعت اتنادى.
  - واختبار في `AdvancesPage` (لو موجود)، أو اختبار وحدة لـ `refetchAdvancesAndPayroll`، يتأكد إن `payrollChangedForAllMonths` اتنادى بـ `('u1')`.
- [ ] **الخطوة 7:** البوابة. والأمر ده المتوقع يرجّع سطور `modules/salaries/` بس:
  ```bash
  grep -rn "salaryQueryKeys" frontend/modules --include=*.ts* | grep -v "/salaries/"
  ```
- [ ] **الخطوة 8: كوميت** `fix(payroll): one freshness entry point; advances and status changes refresh payroll`

### T1.4: باج "أقل مندوب في الشهر" + مفتاح لوحة الأداء
**بتقفل:** #76

**الملفات:**
- تعديل: `frontend/services/performanceService.ts:281`:

  | قبل | بعد |
  |---|---|
  | `const lowRiderMonth = topPerformers.at(-1) ?? null;` | `const lowRiderMonth = lowPerformers[0] ?? null;` |

  `lowPerformers` معرّفة في `:256` (مترتبة من الأقل).
- إنشاء: `frontend/modules/dashboard/lib/queryKeys.ts`:
  ```ts
  export const dashboardQueryKeys = { performance: (uid: string, month: string) => ['performance-dashboard', uid, month] as const };
  ```
- تعديل: `dashboard/pages/DashboardPerformancePage.tsx:45,60`، `attendance/components/MonthlyRecord.tsx:199`، `orders/hooks/useSpreadsheetGrid.ts:83`، عشان يستخدموا `dashboardQueryKeys.performance(...)`.
- الاختبار: `frontend/services/performanceService.test.ts`.

- [ ] **الخطوة 1: اختبار يفشل.** اسمه `lowPerformerMonth is the lowest rider of the month, not the 20th best`:
  - ابني `raw.riderLeaderboard` فيه 25 مدخل: `employeeId: 'e1'…'e25'` و`totalOrders: 250 - i*10` (يعني e25 هو الأقل).
  - نادي الدالة العامة اللي بتستخدم `mapRpcToDashboardResponse` (نفس الطريقة اللي الاختبارات الموجودة بتنادي بيها).
  - المتوقع: `result.summary.lowPerformerMonth?.employeeId` يساوي `'e25'`.
- [ ] **الخطوة 2:** شغّل:
  ```bash
  npx vitest run services/performanceService.test.ts
  ```
  المتوقع: **FAIL** (`'e20'`).
- [ ] **الخطوة 3:** صلّح السطر وانقل المفاتيح.
- [ ] **الخطوة 4:** شغّل الاختبار **PASS**، وبعدها البوابة. والأمر ده المتوقع يرجّع `modules/dashboard/lib/queryKeys.ts` بس (و`employees/lib/queryKeys.ts` كاسم root):
  ```bash
  grep -rn "'performance-dashboard'" frontend/modules frontend/services --include=*.ts* | grep -v test
  ```
- [ ] **الخطوة 5: كوميت** `fix(dashboard): lowest rider of the month uses the low-performer ranking`

### T1.5: طلبات الإجازة تظهر على طول + مفاتيح فيها المستخدم
**بتقفل:** #82، #97

**الواجهة:** إنشاء `frontend/modules/leaves/lib/queryKeys.ts`:
```ts
export const leaveQueryKeys = {
  all: (uid: string) => ['leaves', uid] as const,
  requests: (uid: string) => ['leaves', uid, 'requests'] as const,
  ledger: (uid: string, employeeId: string) => ['leaves', uid, 'ledger', employeeId] as const,
  employeesForImport: (uid: string) => ['leaves', uid, 'employees-for-import'] as const,
  employeesForRequest: (uid: string) => ['leaves', uid, 'employees-for-request'] as const,
  types: (uid: string) => ['leaves', uid, 'types'] as const,
  holidays: (uid: string) => ['leaves', uid, 'holidays'] as const,
  balances: (uid: string) => ['leaves', uid, 'balances'] as const,
  activePolicy: (uid: string) => ['leaves', uid, 'active-policy'] as const,
};
```

**الملفات:**
- تعديل: `leaves/components/LeaveRequestsTable.tsx:50`، `LeaveLedgerDrawer.tsx:72`، `OpeningBalanceImport.tsx:53`، `hooks/useLeaveRequestData.ts:21,40,49`، `hooks/useLeaveBalances.ts:21,29`. الـ uid في كل مكان من `authQueryUserId(useAuthQueryGate().userId)`.
- تعديل: `leaves/pages/LeavesPage.tsx:211-213`. في `onCreated` ضيف:
  ```ts
  queryClient.invalidateQueries({ queryKey: leaveQueryKeys.requests(uid) })
  ```
  جنب `refetch()`.
- تعديل: `frontend/shared/lib/queryKeys/accountScoped.test.ts`، ضيف عيلة `leaveQueryKeys` لاختبار `keeps every sensitive cache family distinct between authenticated users`.

- [ ] **الخطوة 1: اختبارات تفشل.**
  - في `accountScoped.test.ts`: المتوقع `leaveQueryKeys.requests('a')` ≠ `leaveQueryKeys.requests('b')`.
  - في `frontend/tests/leavesLocalization.test.tsx` (أو اختبار جديد `LeavesPage.test.tsx`): بعد `onCreated` المتوقع إن `invalidateQueries` اتنادى بـ `{ queryKey: ['leaves','u1','requests'] }`.
- [ ] **الخطوة 2:** شغّل. المتوقع: **FAIL**.
- [ ] **الخطوة 3:** نفّذ.
- [ ] **الخطوة 4:** البوابة. والأمر ده المتوقع يرجّع 0 سطر:
  ```bash
  grep -rn "queryKey: \['leaves'" frontend/modules --include=*.ts* | grep -v test
  ```
- [ ] **الخطوة 5: كوميت** `fix(leaves): show new requests immediately; scope leave caches by user`

### T1.6: قايمة الكاش بعد استيراد الموظفين
**بتقفل:** #83

**الملفات:**
- تعديل: `frontend/modules/employees/lib/queryKeys.ts:4-25`. ضيف الجذور دي:
  `'leaves'`، `'finance'`، `'wallet'`، `'violations'`، `'treasury_balances'`، `'treasury_transactions'`، `'treasury_accounts'`، `'treasury_categories'`، `'treasury_apps'`، `'shifts'`، `'residency-fines'`
- الاختبار: `frontend/modules/employees/lib/queryKeys.test.ts` (جديد).

- [ ] **الخطوة 1: اختبار** `employee import refreshes every root that projects employee data`:
  - المتوقع: `EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS` فيها كل جذر من الـ 11 اللي فوق (`expect.arrayContaining`).
  - وكمان `refreshQueriesAfterEmployeeImport(qc)` بيعمل invalidate لـ `['wallet','u1']`.
- [ ] **الخطوة 2:** شغّل. المتوقع: **FAIL**.
- [ ] **الخطوة 3:** نفّذ.
- [ ] **الخطوة 4:** شغّل **PASS**، وبعدها البوابة.
- [ ] **الخطوة 5: كوميت** `fix(employees): refresh leaves, finance, wallet, violations, treasury and shifts after import`

### T1.7: تضييق سياسة أمان المحتوى (CSP)
**بتقفل:** #3 · **معتمدة على:** D1

**الملفات:**
- تعديل: `vercel.json`، الـ header ‏`Content-Security-Policy`.
- الاختبار: `server/lib/api-tests/vercelRouting.test.js`.

- [ ] **الخطوة 1: اختبار يفشل.** اسمه `CSP allows only named script origins`. افصل الـ CSP على `;`، وبعدها:
  - **`script-src`:** المتوقع مافيهوش `https://*.vercel.app` ولا `https://*.supabase.co`، وفيه `'self'` و`https://browser.sentry-cdn.com` و`https://www.googletagmanager.com`.
  - **`connect-src`:** المتوقع مافيهوش `*.supabase.co`، وفيه `https://<ref>.supabase.co` و`wss://<ref>.supabase.co` (`<ref>` من D1).
- [ ] **الخطوة 2:** شغّل:
  ```bash
  node --test server/lib/api-tests/vercelRouting.test.js
  ```
  المتوقع: **FAIL**.
- [ ] **الخطوة 3:** عدّل `vercel.json`. وفي `connect-src` بدّل `https://*.vercel.app` بدومين المعاينة من D1.
- [ ] **الخطوة 4:** شغّل **PASS**، وبعدها البوابة.
- [ ] **الخطوة 5: تحقق يدوي** على preview deploy: سجّل دخول، وافتح لوحة التحكم والرواتب والطلبات. المتوقع: console مفيهوش `Content Security Policy`.
- [ ] **الخطوة 6: كوميت** `security(csp): drop wildcard script and connect origins`

### T1.8: placeholder الدخول + قاعدتين في ui-audit
**بتقفل:** #13

**الملفات:**
- تعديل: `frontend/modules/auth/pages/LoginPage.tsx:66` و`:111`، شيل `placeholder:text-foreground` بس.
- تعديل: `scripts/ui-audit/rules.mjs`، قاعدتين جداد بخطورة `error`:
  - `placeholder-ink-override`: النمط `/\bplaceholder:text-(foreground|\[#)/`.
  - `focus-outline-v4`: سلسلة كلاسات فيها `\boutline-none\b` و`focus-visible:outline-\d` مع بعض.
- الاختبار: `scripts/ui-audit/ui-audit.test.mjs`.

- [ ] **الخطوة 1: اختبارين.**
  - `placeholder-ink-override flags placeholder:text-foreground`: على fixture `className="placeholder:text-foreground"`، المتوقع finding بـ `rule === 'placeholder-ink-override'`.
  - `focus-outline-v4 flags outline-none next to focus-visible:outline-2`: على fixture `className="outline-none focus-visible:outline-2"`، المتوقع finding. وعلى `"outline-hidden focus-visible:outline-2"` المتوقع 0.
- [ ] **الخطوة 2:** شغّل `npm run test:ui-audit`. المتوقع: **FAIL**.
- [ ] **الخطوة 3:** نفّذ القاعدتين وصلّح LoginPage.
- [ ] **الخطوة 4:** شغّل `npm run test:ui-audit` و`npm run audit:ui`. المتوقع: **PASS**، و`error` = 0 من القاعدتين (لأن T1.1 خلصت قبلها).
- [ ] **الخطوة 5: كوميت** `fix(login): placeholder ink; ui-audit guards for v4 focus and placeholder overrides`

---

## المرحلة 2 — البنية: دورات واتجاه الاعتماد

### T2.1: كسر دورة الصلاحيات (الـ hook ↔ الـ lib)
**بتقفل:** #6

**الملفات:**
- إنشاء: `frontend/shared/constants/permissionDefaults.ts`. انقل فيه من `frontend/shared/hooks/usePermissions.ts`:
  - `export const DEFAULT_PERMISSIONS`
  - `export type AppRole`
  - `export type PagePermission`
- تعديل: `usePermissions.ts`، ضيف السطر ده عشان التوافق:
  ```ts
  export { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/constants/permissionDefaults';
  ```
- تعديل: `frontend/shared/lib/effectivePermissions.ts:9`، يستورد من `@shared/constants/permissionDefaults`.
- تعديل: `frontend/services/permissionService.ts:8`، نفس الكلام (#19 جزئياً).

- [ ] **الخطوة 1:** شغّل:
  ```bash
  npx --yes fallow architecture --format json --quiet
  ```
  المتوقع: الدورة `usePermissions.ts ↔ effectivePermissions.ts` موجودة.
- [ ] **الخطوة 2:** انقل وعدّل.
- [ ] **الخطوة 3:** شغّل `fallow architecture`. المتوقع: الدورة اختفت، وعدد `circular_dependencies` = 13. وبعدها البوابة.
- [ ] **الخطوة 4: كوميت** `refactor(permissions): move role defaults out of the hook to break a cycle`

### T2.2: الخدمات تبطّل تستورد من الموديولات
**بتقفل:** #19

**الملفات:**
- انقل الـ types دي، والملفات القديمة تعيد التصدير (`export type { … } from '@services/types/…'`):

  | من | إيه | لـ |
  |---|---|---|
  | `modules/leaves/types/leave.types.ts` | اللي `services/leaveService.ts:14` بيستورده | `frontend/services/types/leave.ts` |
  | `modules/orders/types` | `App`، `Employee`، `EmployeeAppAssignmentRow` | `frontend/services/types/orders.ts` |
  | `modules/salaries/types/salary.types.ts` | `SalaryDraftPatch` | `frontend/services/types/salaryDraft.ts` |
  | `modules/finance/types/treasury.ts` | `TreasuryAccount`، `TreasuryCategory`، `TreasuryTransaction`، `TreasuryAccountBalance` | `frontend/services/types/treasury.ts` |

- تعديل: `frontend/eslint.config.js`. ضيف block لـ `files: ['services/**/*.ts']` فيه `no-restricted-imports` بـ `patterns: ['@modules/*']`، والرسالة:
  `"services/ sits below modules/: move the type to services/types."`

- [ ] **الخطوة 1:** ضيف القاعدة. شغّل `npm run lint -w frontend`. المتوقع: **FAIL** بـ 4 أخطاء بالظبط في الأربع ملفات.
- [ ] **الخطوة 2:** انقل الـ types.
- [ ] **الخطوة 3:** البوابة.
- [ ] **الخطوة 4: كوميت** `refactor(services): own their row types; forbid services→modules imports`

### T2.3: `isAdministrativeJobTitle` تروح لمكان الموظفين
**بتقفل:** #21

**الملفات:**
- انقل الدالة من `frontend/modules/salaries/lib/salaryUtils.ts` لـ `frontend/shared/lib/employeeVisibility.ts`، جنب `isInventoryJobTitle` (`:30`).
- `salaryUtils.ts` يعيد التصدير.
- عدّل `modules/fuel/types/fuel.types.ts:2` و`modules/fuel/hooks/useFuelPage.ts:14` عشان يستوردوا من `@shared/lib/employeeVisibility`.
- انقل اختباراتها (لو موجودة في `salaryUtils.test.ts`) لـ `employeeVisibility.test.ts`.

- [ ] **الخطوة 1:** انقل.
- [ ] **الخطوة 2:** البوابة. والأمر ده المتوقع يرجّع 0:
  ```bash
  grep -rn "@modules/salaries" frontend/modules/fuel
  ```
- [ ] **الخطوة 3: كوميت** `refactor(employees): job-title classification lives with employee visibility`

### T2.4: صفحة مخططات الرواتب تروح لموديول الرواتب
**بتقفل:** #22 · **(قراري)** الرابط في الإعدادات يفضل زي ما هو.

**الملفات:**
- `git mv frontend/modules/settings/pages/SalarySchemesPage.tsx frontend/modules/salaries/pages/SalarySchemesPage.tsx`، ومعاه اختباره لو موجود.
- عدّل import المسار في `frontend/app/App.tsx` (الـ `lazy(() => import(...))`) و`frontend/app/routesManifest.ts` لو فيه مسار ملف.
- `settings/pages` يفضل فيه barrel بيعيد التصدير لو فيه حد بيستورده.

- [ ] **الخطوة 1:** انقل.
- [ ] **الخطوة 2:** البوابة. والأمر ده المتوقع يرجّع 0:
  ```bash
  grep -rn "@modules/salaries" frontend/modules/settings --include=*.tsx
  ```
  (لو `PayslipTemplateContent.tsx:7` لسه بيستورد المحرر، ده مسموح وسجّله في رسالة الكوميت.)
- [ ] **الخطوة 3: كوميت** `refactor(salaries): salary schemes page belongs to the salaries module`

### T2.5: دفعة كود ميت (بعد التأكد)
**بتقفل:** #37، #38، #39، #40، #41، #42، والـ CSS بتاع #47

**الملفات.** قبل كل بند شغّل `npx --yes fallow dead-code --trace <file>:<export> --format json --quiet`، وسجّل الدليل في رسالة الكوميت. أي بند ليه مستهلك، سيبه.

| البند | الإجراء |
|---|---|
| `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts` | مسح |
| `frontend/shared/components/ui/bento-grid.tsx` + اختباره | مسح **(قراري:** مستخدم في الاختبار بس) |
| `orderService.getAll` (`frontend/services/orderService.ts:~156-164`) | مسح الـ method |
| `resetTimer` (`frontend/shared/lib/session/sessionManager.ts:106`) | مسح |
| exports الملفات اللي fallow قال إنها ميتة 88-100%: `MotorcycleInventoryRow.tsx:22-49`، `EmployeeTableFilters.tsx:21-188`، `VehicleColumnFilterControl.tsx` | خلّيهم غير متصدّرين (شيل `export`) **لو مستخدمين في نفس الملف**، وامسحهم لو لأ |
| `frontend/app/styles/components.css`: `.glass-card` (556)، `.ambient-glow-orb` (583)، `.card-lift` (677)، `.bg-noise`، `.metric-card`، `.ds-btn`، `.ds-btn--*`، `.ds-card`، `.micro-glass-header`، `.chart-card*`، `.icon-box*`، `.tailcard`، `.stats-grid`، `.cards-grid`، `.ds-section-header`، `.ds-section-body`، `.ds-toolbar`، `.ds-control`، `.ds-table-surface`، `.ds-chip`، `.table-wrapper`، `.ta-th-center`، `.ta-td-center`، `.filter-bar`، `.btn-responsive`، `.animate-fade-in-rtl`، `.theme-toggle`، `.offline-indicator`، `.chat-widget` | مسح بعد ما `grep -rnw '<class>' frontend api server` يرجّع 0 برة `components.css`. **سيب** `no-print` و`keep-print` و`print-*` |
| root `package.json:14-16`: `postcss`، `tailwind-merge`، `tailwindcss` | شيل بس لو `npm ls tailwindcss -w frontend` بيلاقي النسخة بتاعة الواجهة |
| override `postcss-selector-parser` (`package.json:65`) | شيل بس لو `npm ls postcss-selector-parser` بيوضح إن مفيش حد بيعتمد عليه. **لو فيه شك سيبه** |

- [ ] **الخطوة 1:** اتتبّع وامسح.
- [ ] **الخطوة 2:** شغّل `npm run build` (بيشمل `audit:bundle`)، وبعدها البوابة.
- [ ] **الخطوة 3:** شغّل `npx --yes fallow dead-code --format json --quiet`. المتوقع: `unused_files` و`unused_exports` و`unused_class_members` قلّوا بنفس عدد اللي اتمسح بالظبط.
- [ ] **الخطوة 4: كوميت** `chore: remove verified dead code and legacy CSS`

### T2.6: exports متكررة واسم بديل
**بتقفل:** #44، #102

**الملفات:**
- `frontend/shared/components/table/DataTableActions.tsx`: بدّل كل `import … DataTableActions` بـ `TableActions`، وامسح الملف. قايمة الأماكن من:
  ```bash
  grep -rln DataTableActions frontend
  ```
- `AppRole`: يتصدّر من `@shared/constants/permissionDefaults` بس (بعد T2.1). شيله من `frontend/services/authService.ts:38` وخلّي `authService` يستورده.
- `ErrorBoundary`: سيب export واحد، الـ named. بدّل الـ default imports.
- `loadExcelJS|loadXlsx` في `frontend/shared/lib/xlsx.ts`: سيب `loadExcelJS` بس، وبدّل اللي بيستخدموا `loadXlsx`.
- `BestEmployeeResponse` و`employeeCitySummary` و`getDaysInMonth`: مكان واحد لكل واحد (شوف الملحق A5).

- [ ] **الخطوة 1:** عدّل.
- [ ] **الخطوة 2:** البوابة. وشغّل `fallow dead-code`. المتوقع: `duplicate_exports` = 0.
- [ ] **الخطوة 3: كوميت** `refactor: one name and one home per export`

---

## المرحلة 3 — module شهر العمل والتكرار (المرشح F2)

### T3.1: module شهر العمل
**بتقفل:** #15، و#77 (الأساس)

**الواجهة:** إنشاء `frontend/shared/lib/businessMonth.ts`:
```ts
export type MonthKey = string; // 'YYYY-MM'
export function parseMonthKey(key: string): { year: number; month: number }; // month 1-12; throws RangeError unless /^\d{4}-(0[1-9]|1[0-2])$/
export function monthBounds(key: MonthKey): { from: string; to: string };     // 'YYYY-MM-01' .. 'YYYY-MM-DD'
export function daysInMonth(key: MonthKey): number;
export function shiftMonth(key: MonthKey, delta: number): MonthKey;
export function elapsedDaysInMonth(key: MonthKey, today: Date): number;      // 0 before the month, daysInMonth after it, capped
```
**التنفيذ:** بتعتمد على `monthEndISO` الموجودة في `frontend/shared/lib/formatters.ts:126` (متختبرة بتوقيت الرياض).

**الاختبار:** `frontend/shared/lib/businessMonth.test.ts`

| الحالة | المتوقع |
|---|---|
| `monthBounds('2028-02')` | `{from:'2028-02-01', to:'2028-02-29'}` |
| `monthBounds('2026-02')` | `.to === '2026-02-28'` |
| `monthBounds('2026-12')` | `.to === '2026-12-31'` |
| `parseMonthKey('2026-1')` | يرمي `RangeError` |
| `parseMonthKey('2026-13')` | يرمي `RangeError` |
| `shiftMonth('2026-12', 1)` | `'2027-01'` |
| `shiftMonth('2026-01', -1)` | `'2025-12'` |
| `elapsedDaysInMonth('2026-10', new Date('2026-11-15T10:00:00+03:00'))` | `31` (مقفول على طول الشهر) |
| `elapsedDaysInMonth('2026-11', new Date('2026-11-15T10:00:00+03:00'))` | `15` |
| `elapsedDaysInMonth('2026-12', new Date('2026-11-15T10:00:00+03:00'))` | `0` |

- [ ] **الخطوة 1:** اكتب الاختبارات. شغّل:
  ```bash
  npx vitest run shared/lib/businessMonth.test.ts
  ```
  المتوقع: **FAIL**.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** شغّل **PASS**، وبعدها البوابة.
- [ ] **الخطوة 4: كوميت** `feat(shared): business month module with Riyadh-safe bounds`

### T3.2: نقل حسابات الشهر لـ `businessMonth`
**بتقفل:** #15، #77

**الملفات:**
- **الخدمات:** `services/financeService.ts:54` (احذف `getMonthBounds` الخاصة)، `bulkDeleteService.ts:9,29,50`، `orderService.ts:113,167,185,347`، `shiftService.ts:113`، `employeeActivityService.ts:11,15`، والباقي اللي بيطلّعه:
  ```bash
  grep -rn "new Date(Number(year), Number(month), 0)" frontend/services
  ```
- **الواجهة:**
  - `modules/orders/lib/dateMonth.ts:4,29`: `getDaysInMonth` يبقى `daysInMonth`، وبيعيد التصدير.
  - `modules/finance/pages/FinancePage.tsx:126-127` → `shiftMonth`.
  - `modules/dashboard/lib/performanceEngine.ts:349-367`، `DashboardTargetPacingCard.tsx:41-46`، `DashboardFleetCommitmentCard.tsx:382-392` → `elapsedDaysInMonth`.
  - `modules/attendance/pages/AttendancePage.tsx:45,96` → `monthBounds`/`daysInMonth`. **انتبه:** الصفحة دي بتعد الشهور من 0.

- [ ] **الخطوة 1:** قبل أي تعديل، ضيف اختبار في `performanceEngine.test.ts` اسمه `pacing never counts more elapsed days than the month has`: لما today بعد آخر الشهر، المتوقع إن الأيام اللي فاتت = طول الشهر.
- [ ] **الخطوة 2:** شغّل. المتوقع: **FAIL** (الـ engine مش مقفول).
- [ ] **الخطوة 3:** عدّل كل مكان.
- [ ] **الخطوة 4:** البوابة. والأمرين دول المتوقع يرجّعوا 0 (ماعدا `businessMonth.ts` و`formatters.ts`):
  ```bash
  grep -rn "new Date(Number(year), Number(month), 0)" frontend/services
  ```
  ```bash
  grep -rnE "new Date\([^)]*, *0\)\.getDate\(\)" frontend/modules frontend/shared --include=*.ts*
  ```
- [ ] **الخطوة 5: كوميت** `refactor: route month arithmetic through businessMonth; cap pacing elapsed days`

### T3.3: الحذف الجماعي وتطبيع النص
**بتقفل:** #45 (أبرز المجموعات)

**الواجهة:** في `frontend/services/dailyOrdersDelete.ts` (جديد):
```ts
export function deleteDailyOrdersInMonth(filter: { employeeId?: string; appId?: string }, month: MonthKey, label: string): Promise<number>
```
- **التنفيذ:** `supabase.from('daily_orders').delete({count:'exact'})`، وبعدها `.eq` لكل فلتر موجود، و`.gte/.lte` من `monthBounds`. ولو فيه خطأ: `throw toServiceError(error, label)`.
- **الاستخدام:** `bulkDeleteService.deleteEmployeeMonth` و`deleteEmployeeAppMonth` و`deleteAppMonth` يبقوا سطر واحد. ونفس الكلام في `orderService.ts:113-117,167-179,185-192,347-358` و`shiftService.ts:113-124` (على جدولها).
- **تطبيع النص:** الدالة المكررة في 7 ملفات تتوحّد في `frontend/shared/lib/text.ts:9` (المصدر). الباقيين يستوردوها:
  - `employeeArabicTemplateImport.ts:52`
  - `employeeUtils.ts:21`
  - `orderService.ts:79`
  - `chunkLoadRecovery.ts:5`
  - `employeeTierExcel.ts:77`
  - `salaryValidation.ts:4`

  **اقرا كل واحدة الأول:** لو فيه اختلاف في السلوك، سيبها وسجّل ده.
- **الاختبار:** `frontend/services/dailyOrdersDelete.test.ts` بـ mock لـ `@services/supabase/client`:
  - `filters by employee and month bounds`: المتوقع `.eq('employee_id','e1')` و`.gte('date','2026-02-01')` و`.lte('date','2026-02-28')`.
  - `rejects a malformed month before calling Supabase`: `'2026-2'` يرمي `RangeError`، والمتوقع إن `delete` ماتناداش.

- [ ] **الخطوة 1:** اكتب الاختبارات. المتوقع: **FAIL**.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** شغّل **PASS**، وبعدها البوابة. وشغّل `fallow dupes`. المتوقع: مجموعة bulkDelete/orderService/shiftService ومجموعة الـ normalize اختفوا.
- [ ] **الخطوة 4: كوميت** `refactor(services): one month-scoped daily-orders delete; one text normaliser`

---

## المرحلة 4 — الصحة والتنضيف

### T4.1: صافي الراتب والمتبقي
**بتقفل:** #100، #101

**الملفات:**
- إنشاء: في `frontend/modules/salaries/lib/salaryDomain.ts`، export جديد:
  ```ts
  export const remainingAfterTransfer = (net: number, transfer: number): number => net - transfer;
  ```
  **(قراري:** نفس السلوك الحالي من غير تقريب جديد.)
- تعديل: `components/PayslipModal.tsx:74`، `lib/buildBatchSlipHTML.ts:33`، `hooks/useSalaryTable.ts:11`، عشان يستخدموه.
- تعديل: `components/SalaryRowCells.tsx:245`، شيل `${c.netSalary < 0 ? 'text-destructive' : ''}`.
- تعديل: `components/SalaryRowCells.tsx:31`، النوع يبقى `ReturnType<typeof computeSalaryRow>`.

- [ ] **الخطوة 1:** ضيف اختبار في `salaryDomain.test.ts` اسمه `remainingAfterTransfer subtracts the transfer`: المتوقع `(1000, 400) → 600` و`(0, 0) → 0`.
- [ ] **الخطوة 2:** عدّل.
- [ ] **الخطوة 3:** البوابة.
- [ ] **الخطوة 4: كوميت** `refactor(salaries): one remaining-after-transfer rule; drop impossible negative-net branch`

### T4.2: عقد RPC لوحة الأداء (المرشح F5)
**بتقفل:** #14، #59 (الجزء الخاص بالخدمة)

**الملفات:**
- تعديل: `frontend/services/performanceService.ts:228-300`. ضيف:
  ```ts
  const PerformanceRpcSchema = z.object({...})
  ```
  بالـ camelCase بس، **(قراري:** الشكل اللي الـ RPC بيرجّعه فعلاً. اتأكد من آخر migration للـ RPC في `supabase/migrations`، ودوّر على اسم الدالة اللي بتناديها الخدمة).
- `mapRpcToDashboardResponse(raw: unknown)`:
  - `const parsed = PerformanceRpcSchema.safeParse(raw)`
  - لو فشل: `logError('[Performance] RPC shape mismatch', parsed.error)` وبعدها `throw toServiceError(...)` **بدل** ما يرجّع dashboard فاضي.
- شيل fallbacks الـ snake_case وتعليقات `eslint-disable no-explicit-any` في الملف.
- الاختبار: `services/performanceService.test.ts`:
  - fixture JSON حقيقي (انسخه من رد RPC في بيئة اختبار، أو ابنيه من الـ schema).
  - `mismatched RPC shape is an error, not an empty dashboard`: المتوقع `rejects.toThrow()`.

- [ ] **الخطوة 1:** اختبار يفشل.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** البوابة. والمتوقع: `grep -n "no-explicit-any" frontend/services/performanceService.ts` = 0.
- [ ] **الخطوة 4: كوميت** `fix(dashboard): validate the performance RPC once; fail loudly on shape drift`

### T4.3: التنبيهات كحقائق (المرشح F4)
**بتقفل:** #79

**الملفات:**
- تعديل: `frontend/shared/lib/alertsBuilder.ts:219`. القايمة تبقى من `employeeVisibility`:
  - **(قراري:** نعمل export لـ `LEFT_COMPANY_SPONSORSHIP_STATUSES` في `frontend/shared/lib/employeeVisibility.ts` بالـ 6 قيم: `'absconded','expired','terminated','inactive','canceled','final_exit'`، و`EXCLUDED_SPONSORSHIP_STATUSES` في `:13` تفضل زي ما هي للظهور).
  - **اكتب في الكوميت إن ده قرار ليك تراجعه (D11).**
- الـ builder بيحط `labelKey` و`labelVars` بدل `description` و`entityName` المترجمين (`:348-389,446,455`)، و`modules/alerts/lib/alertsViewModel.ts` بيترجم وقت العرض.
- **(قراري، أبسط بديل)** لو ده كبير على مهمة واحدة: ضيف `i18n.language` لمفتاح `alertQueryKeys` في `frontend/shared/lib/queryKeys/alerts.ts:9-10`، وتتعمل invalidation في `LanguageContext.tsx:24`.
- الاختبار: `alertsBuilder.test.ts` اسمه `alerts carry facts, not translated text`. المتوقع: `alert.labelKey` موجود، و`alert.description` = `undefined`. (أو في البديل: المفتاح فيه `'ar'`/`'en'`.)

- [ ] **الخطوة 1:** اختبار يفشل.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** البوابة.
- [ ] **الخطوة 4: كوميت** `fix(alerts): labels follow the current language`

### T4.4: المالية: الترحيل وإضافة الصف ومفاتيح الخزينة
**بتقفل:** #80، #86، و#98 (useTreasury)

**الملفات:**
- تعديل: `frontend/modules/finance/pages/FinancePage.tsx:97-150`. شيل فحص "اترحّل قبل كده" اللي في الصفحة، والصفحة تعتمد على `copied` اللي راجع من `carryOverExpenses`. وتسمية الشهر تتبعت دايماً بالعربي **(قراري،** عشان تبقى زي الـ migration `20261011000000_finance_carry_over_atomic.sql:38-44`).
- تعديل: `FinancePage.tsx:107-118` (`handleAddRow`): `try/catch` بنفس شكل `saveEdit`، و`toast.error` + `logError`.
- إنشاء: `frontend/modules/finance/lib/queryKeys.ts` فيه `treasuryQueryKeys = { balances(uid, …), transactions(uid, …), accounts(uid), categories(uid), apps(uid) }`، **بنفس شكل** المفاتيح الحالية بالظبط. وتعديل `useTreasury.ts` يستخدمها.
- الاختبار: `FinancePage.test.tsx`:
  - `a failed add shows an error and does not throw`: المتوقع `toast.error` اتنادى، ومفيش unhandled rejection.
  - `carry over trusts the RPC result`: المتوقع `getByMonth` ماتناداش قبل الترحيل.

- [ ] **الخطوة 1:** اختبارات تفشل.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** البوابة.
- [ ] **الخطوة 4: كوميت** `fix(finance): trust the carry-over RPC; handle add failures; name treasury keys`

### T4.5: `audit:ui` يرجع صفر + tokens للحقول
**بتقفل:** #17، #46 (أكتر قيمتين)، #54 (جزء)، #18 (معتمد على D3)

**الملفات:**
- `frontend/shared/components/SummaryMetricCard.tsx:44`: `<span className="block h-7 w-14 animate-pulse rounded bg-muted" …/>` يبقى `<Skeleton className="h-7 w-14" />` من `@shared/components/ui/skeleton`.
- `frontend/modules/settings/pages/SettingsHubPage.tsx:118,130` و`frontend/shared/components/ui/sheet.tsx:48-49`: الاتجاه الفيزيائي يبقى منطقي (`left`→`start`، `right`→`end`، `ml/mr`→`ms/me`، `pl/pr`→`ps/pe`).
- `frontend/shared/components/ui/switch.tsx:78`: `transition-[margin-inline-start]` يبقى `transition-transform`، والحركة تبقى `translate-x-*` مع `rtl:-translate-x-*`.
- `frontend/tailwind.config.js`: في `theme.extend.colors` ضيف:
  ```js
  field: { DEFAULT: 'var(--ds-field-border)', bg: 'var(--ds-field-bg)' }
  ```
  وبعدها سكربت Node بـ UTF-8 يبدّل في `frontend/modules` و`frontend/shared`:

  | قبل | بعد | العدد |
  |---|---|---:|
  | `border-[var(--ds-field-border)]` | `border-field` | 18 |
  | `bg-[var(--ds-field-bg)]` | `bg-field-bg` | 16 |

- `frontend/modules/settings/components/TelegramRequestsTable.tsx:109-121`، `TelegramCampaignsPanel.tsx`، `TelegramBotInspectorModal.tsx`، `employees/components/EmployeeKPIs.tsx`: `bg-slate-100 dark:bg-slate-800` يبقى `bg-muted`، و`text-slate-900 dark:text-slate-100` يبقى `text-foreground`، و`text-slate-500` يبقى `text-muted-foreground`.
- **D3:** `OrdersGridTable.tsx:141,203,307`: يا نشيل `shadow-[…]` ونحط `border-e-2 border-border` بس (موجود أصلاً)، يا نكتب استثناء في `DESIGN.md` القسم 4.

- [ ] **الخطوة 1:** شغّل `npm run audit:ui` وسجّل نقطة البداية.
- [ ] **الخطوة 2:** عدّل.
- [ ] **الخطوة 3:** شغّل `npx vitest run app/styles` (اختبارات العقود) و`npm run audit:ui`. المتوقع: `0 error · 0 warning`.
- [ ] **الخطوة 4:** والأمر ده المتوقع يرجّع 0:
  ```bash
  grep -rn "border-\[var(--ds-field-border)\]\|bg-\[var(--ds-field-bg)\]" frontend/modules frontend/shared
  ```
- [ ] **الخطوة 5:** البوابة.
- [ ] **الخطوة 6: كوميت** `style: clear audit:ui findings; name the field tokens`

### T4.6: الكتابة والصور
**بتقفل:** #51، #52

**الملفات:**
- سكربت Node بـ UTF-8 بيبدّل `...` بـ `…` **جوه النصوص بس**. النصوص دي هي الـ 106 سطر اللي في الملحق A12، وأغلبها في `frontend/app/i18n/index.ts`. ماتلمسش spread operator (`...x`). وراجع الـ diff سطر سطر.
- `frontend/modules/settings/components/ProjectSettings.tsx:398`: ضيف `width={64} height={64}`.
- **انتبه:** `frontend/app/i18n/literalCatalog.ts` بيستخدم النص العربي كمفتاح. لو المفتاح العربي اتغير، لازم مفتاح الكتالوج يتغير بنفس الشكل. فيه اختبار كتالوج هيمسك أي نقص.

- [ ] **الخطوة 1:** عدّل.
- [ ] **الخطوة 2:** البوابة، ومنها اختبارات i18n.
- [ ] **الخطوة 3:** المتوقع: نفس أمر الـ grep اللي طلّع الملحق A12 يرجّع 0.
- [ ] **الخطوة 4: كوميت** `copy: use the ellipsis character; size the project logo`

### T4.7: تنضيف CSS
**بتقفل:** #48، #49، #50 (بعد T2.5)

**الملفات:**
- `frontend/app/styles/components.css`: شيل الـ 28 قاعدة الفاضية.
- كل `!important` ليه سبب يتكتب جنبه في تعليق، والباقي يتشال لو مش بيغير الشكل.
- `frontend/app/styles/index.css` و`components.css`: المتغيرين اللي بيتستخدموا ومش متعرّفين يتعرّفوا (أو الاستخدام يتشال). والـ 57 اللي محدش بيستخدمهم يتشالوا **بعد** ما `grep -rn -- "--<name>" frontend` يرجّع 0.

- [ ] **الخطوة 1:** قبل التعديل، شغّل:
  ```bash
  npx --yes fallow audit --base <root-commit> --format json --quiet
  ```
  وسجّل `css_analytics.summary`.
- [ ] **الخطوة 2:** عدّل.
- [ ] **الخطوة 3:** شغّل `fallow audit` تاني. المتوقع:
  - `empty_rules` = 0.
  - `custom_properties_undefined` = 0.
  - `important_declarations` أقل من القديم.
  - `styling_health.score` أعلى من 78.4.
- [ ] **الخطوة 4:** البوابة، وبعدها تجربة بالعين على صفحة الدخول ولوحة التحكم، فاتح وداكن.
- [ ] **الخطوة 5: كوميت** `style: prune empty rules, unused custom properties and unexplained !important`

### T4.8: دوشة `act()` في الاختبارات
**بتقفل:** #60

**الملفات:**
- `AuthProvider` (16 تحذير)، واختبارات `LeaveTicketFields` و`LeaveRequestDialog` والباقيين اللي بيطلّعهم:
  ```bash
  npm run test -w frontend 2>&1 | grep -o "An update to [A-Za-z]* inside a test was not wrapped" | sort | uniq -c
  ```
- **الحل:** `await waitFor(...)` أو `await act(async () => …)` حوالين التحديث.
- **ممنوع** تسكت التحذير بـ `vi.spyOn(console,'error')`.

- [ ] **الخطوة 1:** سجّل العدد الحالي (543).
- [ ] **الخطوة 2:** صلّح.
- [ ] **الخطوة 3:** المتوقع: العدد = 0، و3954 اختبار أو أكتر ناجحين.
- [ ] **الخطوة 4: كوميت** `test: wrap async state updates; no act() warnings`

---

## المرحلة 5 — تليجرام على السيرفر (المرشحين S1–S5)، بالترتيب، وبعد كل خطوة `npm run test:server` أخضر

**قاعدة المرحلة:**
- أي دالة بتتنقل، الملف القديم يفضل يعيد تصديرها لحد T5.9.
- بعد كل مهمة شغّل الأمر ده وسجّل عدد الدورات في رسالة الكوميت. المتوقع إن العدد يقل أو يفضل زي ما هو، **عمره ما يزيد**:
  ```bash
  npx --yes fallow architecture --format json --quiet
  ```

**الشكل المستهدف (`server/lib/telegram/`):**

| Module | اللي هيتنقل فيه (من/سطر) |
|---|---|
| `core/client.js` | + `sendTelegramMessage` (webhook:252)، + `downloadFile(botToken, fileId, {fetchImpl})` بـ timeout (`fuelImport:132`، `rider:1672-1690`، `domains/telegram.js:1259-1270`) |
| `core/time.js` | `riyadhToday()` و`riyadhMonth()` (`rider:329`، `alerts.js:76,112`، `executive.js:44`، `fuelImport:28`) |
| `rider/orders.js` | `webhook:314,365,388,410` (`parseRiderAction`، `formatOrderReply`، `readRiderFigures`، `menuText`) |
| `rider/parse.js` | `rider:77-322`، `webhook:326,344` (parser واحد، و`isRealIsoDate` واحدة) |
| `rider/replies.js` | `rider:337-870,1315-1368` |
| `rider/submissions.js` | `rider:893-1312` |
| `rider/violations.js` | `rider:1370-1417`، `webhook:469` |
| `rider/alerts.js` | `rider:1418-1636` |
| `rider/conversation.js` | `webhook:276,283,295,421,836-922` → `handleRiderUpdate` |
| `rider/setup.js` | `webhook:146,164,176,187,192` |
| `outbound/audience.js` | `domains/telegram.js:502-632` |
| `outbound/notificationLog.js` | `domains/telegram.js:318-500`، `rider:1424-1446,1481-1502` |
| `requests/catalog.js` | `webhook:76`، `domains/telegram.js:115`، `rider:1640-1654` |
| `requests/notices.js` | `rider:873,920,1013,1069,1075,1085,1139,1183,1255` |
| `requests/review.js` | `rider:1656-1800`، `webhook:103,567-664`، `domains/telegram.js:125` |
| `operations/readModels.js` | `rider:1801-2047` |
| `operations/adminConsole.js` | `webhook:115,666-903` |
| `admin/actions.js` | `domains/telegram.js:46,1470` |

### T5.1: كسر الدورة الثابتة + تحميل الملفات بـ timeout
**بتقفل:** #4، #71

**الملفات:**
- نقل `sendTelegramMessage(botToken, chatId, text, options = {})` من `server/lib/telegramWebhook.js:252` لـ `server/lib/telegram/core/client.js`.
- `telegramWebhook.js:50` يبقى:
  ```js
  export { callTelegramBot, callTelegramBotEnvelope, TelegramWebhookError, sendTelegramMessage } from './telegram/core/client.js';
  ```
- `server/lib/telegramFuelImport.js:3` يستورد من `./telegram/core/client.js`.
- إنشاء في `core/client.js`:
  ```js
  export async function downloadTelegramFile(botToken, fileId, { fetchImpl = fetch, timeoutMs = TELEGRAM_DOCUMENT_TIMEOUT_MS } = {})
  ```
  بترجّع `{ bytes: Uint8Array, filePath: string }`، وبتستخدم `fetchTelegram` الموجودة (`core/client.js:34`) للخطوتين (`getFile` والتحميل).
- `telegramFuelImport.js:132-140` و`telegramRiderSelfService.js:1672-1690` و`domains/telegram.js:1259-1270` يستخدموها.
- الاختبار: `server/lib/telegram/core/client.test.js` (لو موجود، أو جديد):
  - `downloadTelegramFile aborts after the timeout`: `fetchImpl` بيرجّع promise مابيخلصش، و`timeoutMs: 10`. المتوقع: `rejects` بخطأ timeout.

- [ ] **الخطوة 1:** اختبار يفشل. شغّل:
  ```bash
  node --test server/lib/telegram/core/client.test.js
  ```
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** شغّل `npm run test:server`. المتوقع: 733 أو أكتر ناجحين. وشغّل `fallow architecture`. المتوقع: مفيش دورة فيها `telegramFuelImport.js`.
- [ ] **الخطوة 4: كوميت** `refactor(telegram): sendTelegramMessage and file download live in core client`

### T5.2: وقت الرياض وأوامر المندوب
**بتقفل:** #93، وجزء من #5

**الملفات:**
- إنشاء: `server/lib/telegram/core/time.js`، فيه `export function riyadhToday(now = new Date())` (بترجّع `'YYYY-MM-DD'`) و`export function riyadhMonth(now = new Date())` (بترجّع `'YYYY-MM'`). الاتنين بـ `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' })`.
- بدّل الخمس نسخ: `rider:329` (و`riyadhDate` تفضل re-export)، `alerts.js:76,112`، `executive.js:44`، `fuelImport:28`.
- إنشاء: `server/lib/telegram/rider/orders.js`، وانقل فيه `parseRiderAction` و`formatOrderReply` و`readRiderFigures` و`menuText` من `webhook:314,344,365,388,410`.
- `telegram/simulator.js:2` و`telegram/controlCenter.js:16` يستوردوا من `./rider/orders.js`.
- `domains/telegram.js:10` يستورد `riyadhDate` من `../telegram/core/time.js`.
- الاختبار: `core/time.test.js`:
  - `riyadhToday crosses midnight in Riyadh, not UTC`: `new Date('2026-11-01T21:30:00Z')`، المتوقع `'2026-11-02'`.
  - `riyadhMonth`: `new Date('2026-11-30T21:30:00Z')`، المتوقع `'2026-12'`.

- [ ] **الخطوة 1:** اختبارات تفشل.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** `test:server`. وفي `fallow architecture`، المتوقع إن الدورات اللي فيها `simulator.js` و`controlCenter.js` قلّت.
- [ ] **الخطوة 4: كوميت** `refactor(telegram): one Riyadh clock; rider order replies leave the webhook entry`

### T5.3: تقسيم `telegramRiderSelfService.js` حسب المفاهيم
**بتقفل:** #9، وجزء من #5

**الملفات:**
- انقل الأسطر زي ما الجدول فوق بيقول لـ:
  - `rider/parse.js` و`rider/replies.js` و`rider/submissions.js` و`rider/violations.js` و`rider/alerts.js`
  - `requests/notices.js` و`requests/review.js`
  - `operations/readModels.js`
- `telegramRiderSelfService.js` يبقى barrel بيعيد التصدير بس، بالأسماء الـ 35 بالظبط، ومعاهم `telegramRiderInternals`.
- الـ `await import` في `rider:939,1749,1785` و`operations.js:70,76` يبقوا static imports من الملفات الجديدة.

- [ ] **الخطوة 1:** قبل التعديل، شغّل الأمر ده واحفظ الأسماء في ملف مؤقت برة الريبو:
  ```bash
  node -e "import('./server/lib/telegramRiderSelfService.js').then(m=>console.log(Object.keys(m).sort().join('\n')))"
  ```
- [ ] **الخطوة 2:** انقل، وكل ملف جديد يعدّي `node --check`.
- [ ] **الخطوة 3:** شغّل نفس أمر `node -e`. المتوقع: نفس قايمة الأسماء بالظبط (`diff` فاضي).
- [ ] **الخطوة 4:** شغّل `npm run test:server`. المتوقع: نفس العدد ناجح.
- [ ] **الخطوة 5:** في `fallow architecture`، المتوقع: مفيش `await import` جوه `server/lib/telegram/**`. والأمر ده المتوقع يرجّع 0:
  ```bash
  grep -rn "await import(" server/lib/telegram server/lib/telegramRiderSelfService.js
  ```
  وأي ملف جديد طوله أقل من 600 سطر.
- [ ] **الخطوة 6: كوميت** `refactor(telegram): split rider self-service by concept behind a compatibility barrel`

### T5.4: module الرسايل الخارجة (S1)
**بتقفل:** #70، #72، #94، وباقي #5

**الواجهة:** `server/lib/telegram/outbound/notificationLog.js`:
```js
/** outcome: 'sent' | 'failed' | 'ambiguous'. 'ambiguous' keeps the claim so a re-run does not resend. */
export async function deliverOnce(adminClient, { claimKey, send }) // → { outcome, response? }
```
**التنفيذ:** claim ← `send()` ← settle. الخطأ بيتصنف بـ `isAmbiguousTelegramError` (`core/client.js:18`).

**الملفات:**
- انقل `domains/telegram.js:318-500` (`callSendMessage` و`postTelegramMessage` ودوال الـ claim/settle و`sendTelegramDelivery`) لـ `outbound/notificationLog.js`.
- انقل `domains/telegram.js:502-632` لـ `outbound/audience.js`.
- `rider:1424-1446,1481-1502` (`reserve/finish` و`sendReservedAlert`) يستخدموا `deliverOnce`.
- `chat_id` بيتكتب `Number(chatId)` في المكانين. **(قراري:** العمود BIGINT حسب `domains/telegram.js:383`).
- `domains/telegram.js:1491,1568,1572` يبقوا static imports.
- `handlers.js` يستورد `executeTelegramBroadcast` و`readTelegramAudience` من `outbound/`.
- الاختبار: `outbound/notificationLog.test.js`:
  - `an ambiguous send keeps the claim and is not resent` (R5): `send` بيرمي خطأ `isAmbiguousTelegramError(e) === true`، ونادي `deliverOnce` مرتين بنفس `claimKey`. المتوقع: `send` اتنادى **مرة واحدة**، و`outcome === 'ambiguous'`.
  - `a definite failure releases the claim`: خطأ 400، المتوقع `outcome === 'failed'`، والنداء التاني بيبعت.

- [ ] **الخطوة 1:** اختبارات تفشل.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** `test:server`. وفي `fallow architecture`، المتوقع إن الدورات اللي فيها `domains/telegram.js` اختفت.
- [ ] **الخطوة 4: كوميت** `refactor(telegram): one outbound delivery ledger with an ambiguous outcome`

### T5.5: مراجعة طلبات المناديب (S2)
**بتقفل:** #67، #68

**الواجهة:** `server/lib/telegram/requests/review.js`:
```js
export async function reviewRiderRequest(adminClient, { reviewer, requestId, decision, transport }) // → { status: 'approved'|'rejected'|'forbidden'|'not_found'|'already_resolved' }
```
`reviewer = { kind: 'telegram', telegramUserId } | { kind: 'dashboard', userId }`، والصلاحية للاتنين من نفس الدالة: `resolveRequestReviewer` بعد ما تتعمم.
**(قراري:** القاعدة هي الصلاحية الفعلية (`actors.js:244`) للطريقين.)

**الملفات:**
- `requests/catalog.js`: `RIDER_REQUEST_TYPES`، ومعاها `encodeReviewCallback(decision, requestId)` و`decodeReviewCallback(data)` بالبادئة `req:approve:` / `req:reject:`.
- `webhook:567-664` يبقى adapter بينادي `reviewRiderRequest`.
- `domains/telegram.js:1529` (أمر اللوحة) يبقى adapter بينادي نفس الدالة.
- **بعد القرار:** `reviewRiderRequest` بتعدّل رسالة الجروب وبتشيل الأزرار في الطريقين (اللي في `webhook:631-647` بيتنقل جواها).
- الاختبارات (`requests/review.test.js`)، والمطلوب يعدّوا على الـ interface:
  - `a dashboard reviewer with an effective (template) permission can approve`: المتوقع `status === 'approved'`.
  - `approving from the dashboard removes the group buttons`: `transport.editMessageReplyMarkup` اتنادى بـ `reply_markup: { inline_keyboard: [] }`.
  - `encode/decode round-trip`.
- انقل التأكيدات المناسبة من `telegramAdminGroup.test.js` و`telegramRequestAuthorization.test.js`.

- [ ] **الخطوة 1:** اختبارات تفشل.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** `test:server`.
- [ ] **الخطوة 4: كوميت** `fix(telegram): one rider-request review for bot and dashboard`

### T5.6: read models العمليات + كونسول الأدمن (S4)
**بتقفل:** #66، #96 · **معتمدة على:** D7

**الملفات:**
- `operations/adminConsole.js`: انقل `webhook:115,666-903`. نص الإحصائيات بيتعمل مرة واحدة (`renderDailyStats(stats, locale)`)، والبحث مرة واحدة (`renderRiderSearch(result, locale)`).
- **D7 (أ):** الكونسول بيطلب actor + `operations.riders.search` زي `operations.js:177` قبل `/find`. والرد بيخبي `national_id` و`phone` لو مفيش صلاحية `employees.view_sensitive`. **(قراري:** اسم الصلاحية يتأكد من `permissionPages.ts`).
- **D7 (ب):** الكونسول يتشال من بوت المناديب، وأوامره تتحول لبوت العمليات.
- الاختبار: `operations/adminConsole.test.js`:
  - `/find without an actor is refused`: المتوقع إن الرد مافيهوش رقم الهوية.
  - `/find with operations.riders.search returns the card`.

- [ ] **الخطوة 1:** اختبارات تفشل.
- [ ] **الخطوة 2:** نفّذ حسب D7.
- [ ] **الخطوة 3:** `test:server`.
- [ ] **الخطوة 4: كوميت** `fix(telegram): admin console uses the operations read models and capability check`

### T5.7: محادثة المندوب + الأهلية + اللغة (S3)
**بتقفل:** #7، #73، #74، #91، #92

**الواجهة:** `server/lib/telegram/rider/conversation.js`:
```js
export async function handleRiderUpdate({ adminClient, settings, update, transport, clock = () => new Date() }) // → { handled: boolean, reason? }
```

**الملفات:**
- `webhook:276-495,836-922` يتنقلوا جوه `handleRiderUpdate`.
- فحص الأهلية في `webhook:423,481` يبقى نداء واحد لـ `authorizeRiderScope` (`core/authorization.js:129`). **(قراري:** `terminated` غير مؤهل في كل مكان، زي الوقود.)
- `telegramFuelImport.js:148-163` يستخدم نفس الدالة بدل النسخة.
- `webhook:476,486`: النص العربي الثابت يتنقل لكتالوج الرسايل (`telegramT`) بمفتاح جديد بالعربي والإنجليزي.
- `simulator.js:58` و`executive.js:145`: `resolveTelegramLocale` بدل الـ ternary.
- `processTelegramUpdate` (`webhook:497`) يبقى dispatcher: يصنّف الشات وبعدين ينادي `handleRiderUpdate`، أو `adminConsole`، أو `reviewRiderRequest`.
- `simulator.js` بيبعت transport للقراءة بس (الـ stubs اللي في `:72-73`).
- الاختبارات:
  - `rider/conversation.test.js`:
    - `a terminated rider is refused in the rider's language`: المتوقع الرد بالإنجليزي لو `language: 'en'`، ومفيهوش عربي ثابت.
    - `an unlinked chat gets the link prompt`.
  - وانقل اختبارات المندوب المناسبة من `telegramWebhook.test.js` و`telegramRiderLocale.test.js` عشان يعدّوا على `handleRiderUpdate`.

- [ ] **الخطوة 1:** اختبارات تفشل.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** `test:server`. وشغّل `fallow health --complexity`. المتوقع: `processTelegramUpdate` قيمة cyc بتاعتها أقل من 15، ومفيش دالة في `rider/` فوق 20.
- [ ] **الخطوة 4:** والأمر ده المتوقع يرجّع 0 برة الاختبارات:
  ```bash
  grep -rn "authorizeRiderScope" server/lib --include=*.js | grep -v test
  ```
  يعني المتوقع ≥ 1 مكان حقيقي بيستخدمها.
- [ ] **الخطوة 5: كوميت** `refactor(telegram): rider conversation module on the authorization seam`

### T5.8: جدول أوامر لوحة تليجرام (S5)
**بتقفل:** #8، #69، #88

**الواجهة:** `server/lib/telegram/admin/actions.js`:
```js
export const TELEGRAM_ACTIONS = { [action]: { schema, permission, run } }
```
`schema` هنا هو الجزء الخاص بالأمر من الـ zod union اللي في `requestValidation.js:171`.

**الملفات:**
- `domains/telegram.js:46` (خريطة الصلاحيات) و`:160` (`REQUEST_SCOPED_ACTIONS`) و`:1470-1575` (`executeTelegramAction`) يتحولوا لنداء:
  ```js
  const entry = TELEGRAM_ACTIONS[action]; if (!entry) throw new TelegramWebhookError('Unknown action', 400)
  ```
- القايمة اللي في `controlCenter.js:261-282` و`domains/telegram.js:1486-1490` تتشال، وتبقى من الجدول.
- الاختبارات (`admin/actions.test.js`):
  - `every action has a schema, a permission and a runner` (اختبار جدول).
  - `an unknown action is a 400 and sends nothing` (R4): المتوقع `fetchImpl` ماتناداش.
  - `the frontend action list matches the table`: اقرا `frontend/services/telegramService.ts` بـ regex `action: '([a-z_]+)'`، والمتوقع إن كل اسم موجود في `TELEGRAM_ACTIONS`.

- [ ] **الخطوة 1:** اختبارات تفشل. أهمهم اختبار R4، لأنه بيثبت الباج الحالي.
- [ ] **الخطوة 2:** نفّذ.
- [ ] **الخطوة 3:** `test:server`.
- [ ] **الخطوة 4: كوميت** `fix(telegram): table-driven dashboard actions; unknown actions are rejected`

### T5.9: شيل الـ barrels والحاجات الداخلية
**بتقفل:** #43، #95، والباقي من الـ unused exports في `telegram/*` (#42)

**الملفات:**
- كل `import` من `telegramRiderSelfService.js` و`telegramWebhook.js` (برة ملفات الـ entry) يروح للملفات الجديدة. ومعاهم مسارات `vi.mock`/`mock.module` في الاختبارات.
- `telegramRiderSelfService.js` يتمسح. و`telegramWebhook.js` يفضل فيه الـ handler بس (`:925` و`:966` وdispatcher `:497`).
- `telegramRiderInternals` يتشال، والاختبارات تعدّي على `rider/replies.js`. **(قراري:** `expiryLine` تتختبر عن طريق `documentsReply`.)
- `telegramFuelImportInternals` يتشال، و`parseImportCommandText` يفضل export واحد.
- `handlers.js` يشيل `executeTelegramBroadcast` و`readTelegramAudience`، والاختبار `telegramAudience.test.js:4` يستورد من `outbound/`.
- الـ exports اللي fallow قال إنها ميتة في `controlCenter.js:194-246` و`operations.js:61-139` و`executive.js:54,119` تتشال لو مش مستخدمة بعد التقسيم.

- [ ] **الخطوة 1:** عدّل.
- [ ] **الخطوة 2:** `test:server`. والمتوقع في `fallow architecture` و`dead-code`:
  - `circular_dependencies` = 0.
  - مفيش unused exports في `server/lib/telegram/**`.
  - مفيش ملف في `server/lib/telegram*` فوق 800 سطر.
- [ ] **الخطوة 3:** حدّث `docs/TELEGRAM_PLATFORM.md` بخريطة الـ modules الجديدة، وشيل بند التقسيم من `docs/audits/CODE_HEALTH.md:24`.
- [ ] **الخطوة 4: كوميت** `refactor(telegram): remove compatibility barrels and test-only internals`

---

## المرحلة 6 — الأداء

| المهمة | بتقفل | التعديل | التحقق (المتوقع) | الكوميت |
|---|---|---|---|---|
| **T6.1** | #10 | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:156-159`: `visibleApps = useMemo(…, [sq.apps, platformFilter])`، `dayArr = useMemo(…, [days])`. و`:225`: `toggleExpand = useCallback(…)` | اختبار جديد `useSpreadsheetGrid.test.ts` (`renderHook` + `rerender` بنفس الـ props): `result.current.visibleApps` و`dayArr` و`toggleExpand` بنفس الـ reference (`toBe`) | `perf(orders): stable grid inputs so the memoised table can skip renders` |
| **T6.2** | #11 | `OrdersGridTable.tsx:182-296`: `OrdersGridRow = memo(…)` و`isWeekend[]` محسوبة مرة واحدة لكل شهر، وبعدها `useVirtualizer` من `@tanstack/react-virtual` بنفس إعداد `SalaryTable.tsx` (`overscan: 5`) | اختبار: 300 مندوب، المتوقع `container.querySelectorAll('tbody tr').length < 60` | `perf(orders): virtualise the orders grid rows` |
| **T6.3** | #12 | `vercel.json`: `/assets/(.*)` يبقى `public, max-age=31536000, immutable`، والـ HTML يبقى `no-cache` | **قبلها:** اختبار في `vercelRouting.test.js` اسمه `/assets/* never rewrites to index.html`، وبعدها اختبار القيم الجديدة | `perf(cache): immutable hashed assets; revalidated HTML` |
| **T6.4** | #25 | `frontend/app/styles/index.css:12`: شيل الـ `@import`، وفي `frontend/index.html` ضيف `<link rel="stylesheet" href="…family=Noto+Sans+Arabic:wght@400;500;600;700&family=Noto+Kufi+Arabic:wght@500;600;700&display=swap">` بعد سطور الـ preconnect (`:21-22`). وزن 300 اتشال | `typographyContract.test.ts` أخضر، و`grep -c "wght@300" frontend/index.html frontend/app/styles/index.css` يرجّع 0 | `perf(fonts): load Google Fonts from HTML; drop unused weight 300` |
| **T6.5** | #26 | `MonthlyRecord.tsx:432-470`: `MonthlyRecordRow = memo(…)` بـ props بسيطة، و`const deferredSearch = useDeferredValue(searchQuery)` | اختبار عدد الرسم: تعديل خلية بيعيد رسم صف واحد (`vi.fn` جوه الصف) | `perf(attendance): memoised rows and deferred search` |
| **T6.6** | #27، #33 | `frontend/services/violationService.ts:116`: `.limit(1000)` يبقى `fetchAllPages` (نفس الشكل اللي في `orderService.ts:140-151`). و`select('*')` يبقى أعمدة صريحة في مسارات القوايم، ونبدأ بـ `employeeService.ts:340` و`advanceService.ts:66` و`salaryService.ts:584` و`leaveService.ts:212-243` | اختبار بـ mock: 1500 صف على صفحتين، المتوقع إن الدالة ترجّع 1500. والأمر `grep -c "select('\*')"` في الأربع ملفات يرجّع 0 | `fix(services): page violation charges; select explicit columns on list paths` |
| **T6.7** | #32 | `ANALYZE=true npm run build -w frontend`، واختار أكبر module ممكن يتأجل. بعدها `totalJavaScriptGzipBytes` في `scripts/check-frontend-bundle.mjs` يقل للقيمة الجديدة + 10KB | `npm run build` أخضر | `perf(bundle): <what moved>; lower the total JS budget` |
| **T6.8** | #61، #62 | `frontend/app/main.tsx:52`: `lazyLoadIntegration('replayIntegration')` جوه `requestIdleCallback`. و`SalaryTable.tsx:476-486`: `isEditing={editingCell?.rowId === r.id}` بدل `editingCell` كله، و`approveAllPending` عن طريق الـ ref-stable wrapper الموجود | اختبار: تعديل خلية بيعيد رسم صف واحد | `perf: defer Sentry replay; salary rows re-render only when they change` |

---

## مسارات محتاجة spec وحوار قبل التنفيذ

- **Track S6 — الصلاحيات على السيرفر (#75)، معتمد على D8.** واجهة مقترحة `permissions.can(subject, key, field)` بـ adapter-ين (RPC `has_permission` للـ JWT، ونسخة service-role يتعمل لها اختبار تطابق مع SQL). محتاج حوار `/improve-codebase-architecture` على المرشح S6.
- **Track S7 — جدول المسارات (#89، #90).** جدول `{path, method, public, bodyLimit, handler}` يقراه `server/index.js` و`api/_lib.js`، وأرقام الـ rate limit تبقى ثوابت بأسماء، وقرار: هل Vercel يبقى عليه حد عام؟
- **Track F3 — قوالب الأدوار (#78، #34)، معتمد على D9.** القوالب تتقري من `role_permission_templates` عن طريق RPC (migration جديد)، والحفظ الذري RPC `save_permission_matrix(user_id, rows jsonb)`، واختبار pgTAP، والـ 3 خدمات يتدمجوا.
- **Track F7 — ترتيب الجداول (#81).** الترتيب بالقيمة جوه `shared/components/table`، والـ sorter بتاع الـ DOM (`GlobalDataTableSorting.tsx`) يتشال بعد ما الـ 27 صفحة تتنقل.
- **Track U — الصفحات الداخلية في المتصفح، معتمد على D2.** `npm run test:ui-review` بحساب اختبار على مشروع غير الإنتاج.
- **Track DB — اختبار pgTAP لسياسات `daily_orders` (#16).** محتاج Docker و`npm run db:baseline-reset`.
- **حاجات ملهاش مهمة لسه (P3):** #28، #29، #30 (تقسيم الدوال المعقدة بالتدريج وقت ما الملف يتلمس)، #35، #53 (D5)، #55، #56، #57، #58، #63، #85 (D10)، #99. الـ 3 خدمات صلاحيات (#34) داخلين في Track F3.

## قرارات محتاجاك

| # | السؤال | بيوقف |
|---|---|---|
| D1 | دومينات الإنتاج والمعاينة بالظبط (مثلاً `wasla-*.vercel.app`)، والـ ref بتاع مشروع Supabase؟ | T1.7 |
| D2 | فيه مشروع Supabase غير الإنتاج فيه حساب اختبار؟ | Track U |
| D3 | ظل أعمدة جدول الطلبات: نكتب له استثناء في DESIGN.md، ولا نبدله بخط؟ | جزء من T4.5 — ✅ **القرار (2026-11-03): ب**، نكتب استثناء في DESIGN.md القسم 4 والشكل الحالي يفضل |
| D4 | سكربتات `scripts/database/fix_*.js` و`generate_rls*.js` و`profile-login.mjs`: نسيبها، ولا ننقلها لـ `archive/`؟ | — — ✅ **القرار: ننقلها لـ `archive/`** |
| D5 | "تذكرني" يفضل متعلّم عليه من الأول؟ | — — ✅ **القرار: يبقى غير متعلّم افتراضياً** |
| D6 | نعمل PRODUCT.md بـ `$impeccable init`؟ | — — ✅ **القرار: نعم**، بيتنفذ تفاعلياً معاك (أسئلة الأمر) |
| D7 | كونسول الأدمن في بوت المناديب: (أ) نخليه ونحط عليه فحص الصلاحية ونخبي الهوية والجوال، ولا (ب) نشيله وننقل أوامره لبوت العمليات؟ | T5.6 — ✅ اتنفذ (أ). و(ب) متابعة #128 |
| D8 | الصلاحيات على السيرفر: نوحّدها على قاعدة SQL (`has_permission`)؟ ده ممكن يغير مين يقدر يعمل إيه في AI والأدمن وتليجرام | Track S6 — ✅ **القرار: نعم**، كمسار مستقل بحوار تصميم الأول، مش جوه المرحلة 4 أو 6 |
| D9 | قوالب الأدوار: قاعدة البيانات هي المصدر الوحيد، والواجهة بتقرا منها؟ | Track F3 — ✅ **القرار: قاعدة البيانات هي المصدر الوحيد والواجهة بتقرا منها عن طريق RPC**، وشرطك: الصلاحيات تفضل بتتعدّل من الواجهة (الحفظ بيمر على RPC ذري، مفيش حاجة تتعمل من قاعدة البيانات يدوي) |
| D10 | تاريخ خروج الموظف: عمود جديد `exit_date`، ولا نفضل نستخدم `probation_end_date`؟ | #85 — ✅ **القرار: ب**، نفضل على `probation_end_date` (الالتباس باقي ومسجّل) |
| D11 | حالات "ساب الشركة" الـ 6 في التنبيهات، قدام الحالتين في الظهور: أنهي الصح؟ | جزء من T4.3 — ✅ **القرار: أ**، التنبيهات تستبعد الـ 6 حالات زي القوائم |

## تغطية المشاكل (كل رقم في ISSUES.md ليه مكان)

| المهمة | بتقفل |
|---|---|
| T0.1 | 23، 24، 36، 37 (جزء) |
| T0.2 | 103، 64 (جزء) |
| T1.1 | 1، 64 (جزء) |
| T1.2 | 2 |
| T1.3 | 20، 65، 84، 87 (جزء)، 98 (جزء) |
| T1.4 | 76 |
| T1.5 | 82، 97 |
| T1.6 | 83 |
| T1.7 | 3 |
| T1.8 | 13 |
| T2.1 | 6 |
| T2.2 | 19 |
| T2.3 | 21 |
| T2.4 | 22 |
| T2.5 | 37، 38، 39، 40، 41، 42، 47 (جزء) |
| T2.6 | 44، 102 |
| T3.1 | 15، 77 (الأساس) |
| T3.2 | 15، 77 |
| T3.3 | 45 |
| T4.1 | 100، 101 |
| T4.2 | 14، 59 |
| T4.3 | 79 |
| T4.4 | 80، 86، 98 |
| T4.5 | 17، 18، 46، 54 |
| T4.6 | 51، 52 |
| T4.7 | 47، 48، 49، 50 |
| T4.8 | 60 |
| T5.1 | 4، 71 |
| T5.2 | 93، 5 (جزء) |
| T5.3 | 9، 5 (جزء) |
| T5.4 | 70، 72، 94، 5 |
| T5.5 | 67، 68 |
| T5.6 | 66، 96 |
| T5.7 | 7، 73، 74، 91، 92 |
| T5.8 | 8، 69، 88 |
| T5.9 | 10 (الجزء الخاص بتليجرام)، 42 (جزء)، 43، 95 |
| T6.1 | 10 |
| T6.2 | 11 |
| T6.3 | 12 |
| T6.4 | 25 |
| T6.5 | 26 |
| T6.6 | 27، 33 |
| T6.7 | 32 |
| T6.8 | 61، 62 |
| مسارات | 16 (Track DB)، 34 و78 (Track F3)، 75 (Track S6)، 81 (Track F7)، 89 و90 (Track S7) |
| من غير مهمة (P3 أو قرار) | 28، 29، 30، 31، 35، 53، 55، 56، 57، 58، 63، 85، 99 |

**ملحوظة عن #31:** ثغرات exceljs مالهاش حل غير تحديث exceljs نفسه. **ماتعملش `--force`.** راقب إصدار exceljs الجديد.

## طريقة التنفيذ
لما توافق على الخطة، اختار طريقة:
- **Subagent-driven (أنصح بيها هنا):** وكيل جديد لكل مهمة، ومراجع جديد بعدها. المهام كتير (44 مهمة)، والمرحلة 5 كل خطوة فيها معتمدة على الـ interface اللي قبلها، فالمراجعة بعد كل مهمة بتمسك الغلط بدري.
- **Native:** أنا أنفّذ كل حاجة في الـ session دي، ومراجعة واحدة في الآخر. أسرع، بس مفيش مراجعة مستقلة غير في الآخر.
