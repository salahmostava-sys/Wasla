# 02 — الكود الميت (knip + fallow)

التاريخ: 2026-11-02 · وضع تقرير بس. ماتشغلش `--fix` ولا `fix` خالص.

## ملاحظات عن الأدوات

- **knip الإصدار 6 ماشتغلش.** خاصية Application Control في ويندوز حجبت ملفه الأصلي
  `@oxc-parser/binding-win32-x64-msvc/parser.win32-x64-msvc.node` (الرسالة كانت: "An Application Control policy has blocked this file").
  عشان كده استخدمت **knip الإصدار 5** بنفس الإعدادات (`docs/audits/knip.audit.json`). الإعدادات دي معمولة لإصدار 6،
  فشوية من نتايج "ملفات غير مستخدمة" والـ devDependencies بتطلع غلط (موضّحين تحت).
- **fallow الإصدار 3.38.1** اشتغل عن طريق `npx`. الأوامر اللي اتشغلت:
  - `dead-code` و`dupes` و`architecture`
  - `health --hotspots --targets` و`health --complexity`
  - `audit --base <أول كوميت>` عشان أطلّع تحليل التنسيقات على المشروع كله

  المشروع مفيهوش ملف إعدادات لـ fallow، فاشتغل بالإعدادات الافتراضية.
- الملفات الخام: `knip-default.txt` و`knip-production.txt` و`fallow-styling-summary.txt`. دي مخرجات الأدوات زي ما هي بالإنجليزي.
  ملف JSON الكامل بتاع fallow (حوالي 4MB) ماتحطّش في الريبو.

## الأرقام

| المقياس | knip (عادي) | knip (production) | fallow |
|---|---:|---:|---:|
| ملفات مش مستخدمة | 17 | 6 | 14 |
| exports مش مستخدمة | 166 | 391 | 164 |
| types مش مستخدمة | 3 | 4 | 75 |
| دورات استيراد | — | — | **14** |
| exports متكررة | 2 | 2 | 4 |

**الفرق بين "عادي" و"production":** في الوضع العادي الاختبارات بتتحسب استخدام. في production الاختبارات مش بتتحسب، فأي حاجة مستخدمة في الاختبارات بس بتظهر إنها مش مستخدمة.

**صحة الكود حسب fallow:**

| المقياس | القيمة |
|---|---|
| متوسط قابلية الصيانة | **89.2** من 100 |
| exports ميتة | 8.9% |
| ملفات ميتة | 1.1% |
| تكرار | **2.96%** (4,128 سطر متكرر في 159 مجموعة) |
| دوال أطول من 60 سطر | 29.5 لكل 1000 دالة |
| درجة التنسيقات (styling) | **78.4 (B)** |

## الملاحظات المؤكدة

### D-1 — 14 دورة استيراد، 13 منهم في تليجرام (خطورة عالية)

**دورة الاستيراد** معناها إن ملف (أ) بيستورد من (ب)، و(ب) بيستورد من (أ)، مباشرة أو عن طريق ملفات تانية. ده بيصعّب الفهم والاختبار، وساعات بيعمل باجات في ترتيب التحميل.

مصدرها أمر fallow `architecture`. graphify قال "مفيش" لأنه مش بيتتبع `await import()`.

- **دورة ثابتة (حقيقية):** `server/lib/telegramFuelImport.js:3` ↔ `server/lib/telegramWebhook.js:22`.
- **دورات اتكسرت بـ `await import()` كحل مؤقت.** يعني بدل ما يتحل التصميم، الاستيراد اتأجل لوقت التشغيل:
  - `server/lib/domains/telegram.js:1491,1568,1572` ← `telegram/controlCenter.js` ← `telegram/simulator.js` ← `telegramRiderSelfService.js` ← `domains/telegramCampaigns.js` ← ترجع لـ `domains/telegram.js`.
  - `telegramRiderSelfService.js:1749` ↔ `telegramWebhook.js:7`.
  - `telegram/operations.js:70` ← `telegramRiderSelfService.js`.
- **في الواجهة:** `shared/hooks/usePermissions.ts:9` ↔ `shared/lib/effectivePermissions.ts:9`.
  الـ lib بتستورد `DEFAULT_PERMISSIONS` ونوع `AppRole` من الـ hook. **الحل:** ننقلهم لـ `shared/constants` أو `shared/lib`.

**السبب الأساسي** هو نفسه S-1 (تليجرام ملوش موديول واحد): دوال مساعدة مشتركة زي `riyadhDate` و`callTelegramBotEnvelope` قاعدة جوه ملفات كبيرة بتستورد من بعض.

### D-2 — ملفات يتيمة (متوسطة، اتأكد قبل ما تمسح)
- `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts`: مفيش أي حد بيستورده، ولا حتى اختبار. التلات أدوات متفقين على كده.
- `frontend/shared/components/ui/bento-grid.tsx`: مستخدم في الاختبارات بس (`--production`). مذكور قبل كده في CODE_HEALTH.
- `frontend/app/styles/testHelpers.ts` و`frontend/shared/test/authedQuerySetup.tsx`: أدوات اختبار، مفيش مشكلة.
- `scripts/profile-login.mjs` و`scripts/database/fix_*.js` و`generate_rls*.js`: أدوات تاريخية. CODE_HEALTH.md بيقول "ماتتمسحش أوتوماتيك"، فسيبهم.
- **اختبارات عمرها ما بتتشغل:** 5 ملفات في `scripts/database/*.test.mjs` مش داخلين في أي `npm run test:*`:
  - `acl-remediation.test.mjs`
  - `create-schema-only-evidence.test.mjs`
  - `prepush-pending-attribution.test.mjs`
  - `schema-only-recovery.test.mjs`
  - `validate-backup-restore.test.mjs`

  اتأكد إن الـ CI بيشغّلهم.

### D-3 — الاعتماديات (متوسطة)
- `express-rate-limit` مستخدم في `api/_requestGuard.js:3`، لكنه متعرّف في `server/package.json` بس. شغال حالياً بالصدفة عشان npm بيرفع الحزم للـ root، بس دالة Vercel اللي في الـ root معتمدة على حزمة مش متعرّفة عندها.
- `@tanstack/query-core` مستخدم في `server/lib/api-tests/dataApiRetryBudget.test.js:4` ومش متعرّف.
- `exceljs` بيطلع "غير متعرّف" عند fallow (الـ root معرّفه، والواجهة بتستخدمه). محتاج يتشاف مين بيستورده بالظبط.
- `package.json:14-16` في الـ root فيه `postcss` و`tailwind-merge` و`tailwindcss` كـ devDependencies مكررين مع الواجهة، ومش مستخدمين من الـ root.
- **نتايج غلط:** `tailwindcss-animate` و`tailwindcss-react-aria-components` مستخدمين فعلاً في `frontend/tailwind.config.js:1-2`، و`@supabase/supabase-js` في السيرفر نقطة مفتوحة معروفة في CODE_HEALTH.
- fallow لقى إعداد `override` واحد في `package.json` ماعادش بيطبق على حاجة.

### D-4 — exports مش مستخدمة في الإنتاج (قليلة لمتوسطة)
أعلى أهداف حسب fallow، مترتبين بنسبة الكود الميت في الملف:
- `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:22-49`: 11 export، 92% منهم ميتين.
- `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:21-188`: 7 exports، 88% ميتين.
- ملفات تليجرام:
  - `server/lib/telegram/controlCenter.js:194-246` (5)
  - `server/lib/telegram/operations.js:61-139` (3)
  - `server/lib/telegram/executive.js:54,119` (2)
- `frontend/shared/components/ui/date-picker-range.tsx:32-61`: 5 دوال تواريخ متصدّرين للاختبارات بس.
- دوال داخلية متصدّرة للاختبارات:
  - `telegramRiderInternals` (`server/lib/telegramRiderSelfService.js:1637`)
  - `telegramFuelImportInternals` (`server/lib/telegramFuelImport.js:438`)
- **exports متكررة (نفس الحاجة متصدّرة باسمين):**
  - `ErrorBoundary|default` (`shared/components/ErrorBoundary.tsx`)
  - `loadExcelJS|loadXlsx` (`shared/lib/xlsx.ts`)
  - وكمان `AppRole` و`BestEmployeeResponse` و`employeeCitySummary` و`getDaysInMonth`
- عضو كلاس مش مستخدم: `resetTimer` (`frontend/shared/lib/session/sessionManager.ts:106`).

### D-5 — التكرار (قليلة لمتوسطة)
- **الحذف الجماعي** متكرر 8 مرات: `frontend/services/bulkDeleteService.ts:8-60` (3 مرات)، `orderService.ts:113-358` (4 مرات)، `shiftService.ts:113-124`. مرشح قوي لدالة واحدة مشتركة.
- **دالة التطبيع (normalize)** نفسها في 7 ملفات:
  - `employees/lib/employeeArabicTemplateImport.ts:52`
  - `employees/lib/employeeUtils.ts:21`
  - `services/orderService.ts:79`
  - `shared/lib/chunkLoadRecovery.ts:5`
  - `shared/lib/employeeTierExcel.ts:77`
  - `shared/lib/salaryValidation.ts:4`
  - `shared/lib/text.ts:9`
- `orders/lib/riderBatchReport.ts:86-107` شبه `violations/lib/violationNoticeReport.ts:80-101`.
- `salaries/components/SalaryTableFooter.tsx:34-50` شبه `SalaryTableHeader.tsx:40-51`.
- `supabase/types.ts` مولّد آلياً، تجاهله.

### D-6 — بؤر التعقيد (عالية للأولى، ومتوسطة للباقي)

**cyc** (التعقيد الدوري) = عدد المسارات المختلفة جوه الدالة، والمفروض ميزيدش عن 10. **cog** (التعقيد الإدراكي) = قد إيه الدالة صعبة على البني آدم يفهمها. **LOC** = عدد السطور.

| الدالة | cyc | cog | LOC |
|---|---:|---:|---:|
| `processTelegramUpdate` — `server/lib/telegramWebhook.js:497` | **111** | **159** | 419 |
| `mapRpcToDashboardResponse` — `frontend/services/performanceService.ts:228` | 77 | 48 | 182 |
| `buildEmployeeDefaultValues` — `employees/components/add-modal/addEmployee.utils.tsx:209` | 59 | 31 | 40 |
| `SalaryRowCells` — `salaries/components/SalaryRowCells.tsx:66` | 55 | 67 | 219 |
| `buildEmployeeSalaryRow` — `salaries/lib/salaryDomain.ts:482` | 49 | 31 | 179 |
| `executeTelegramAction` — `server/lib/domains/telegram.js:1470` | 38 | 39 | 107 |
| `VehicleFormModal` — `vehicles/components/VehicleFormModal.tsx:71` | 35 | 34 | 284 |
| `SalaryTableHeader` — `salaries/components/SalaryTableHeader.tsx:21` | 34 | 37 | 116 |

**البؤر الساخنة** (ملفات معقدة وبتتعدل كتير، يعني أكتر مكان بتتولد فيه الباجات):

| الملف | عدد الكوميتات |
|---|---:|
| `salaries/components/SalaryTable.tsx` | 46 |
| `maintenance/components/VehicleReportsTab.tsx` | 49 |
| `alerts/pages/AlertsPage.tsx` | 42 |
| `finance/pages/FinancePage.tsx` | 38 |
| `employees/components/table/EmployeeTableRenderers.tsx` | 38 |
| `salaries/lib/salaryDomain.ts` | 34 |

### D-7 — التنسيقات والخروج عن الـ Design Tokens (fallow styling، متوسطة)

فيه 328 ملاحظة:

| النوع | العدد |
|---|---:|
| قيم Tailwind "arbitrary" (قيمة مكتوبة بإيد زي `h-[38px]` بدل token جاهز) | 215 |
| selectors معقدة | 43 |
| أماكن فيها `!important` كتير | 22 |
| كلاسات CSS محدش بيستخدمها | 41 |
| قيم مكتوبة خام | 5 |

- **قيم متكررة المفروض تبقى tokens** (العدد = مرات الاستخدام):

  | القيمة | المرات |
  |---|---:|
  | `border-[var(--ds-field-border)]` | 18 |
  | `bg-[var(--ds-field-bg)]` | 16 |
  | `min-h-[22px]` | 13 |
  | `max-h-[90vh]` | 12 |
  | `h-[38px]` | 10 |

  أول اتنين متغيرات CSS موجودة أصلاً، ناقص بس يتعرّفوا في `tailwind.config.js` (مثلاً `border-field` / `bg-field`).
- **ظل على أسطح الجدول:** `frontend/modules/orders/components/OrdersGridTable.tsx:141,203,307` فيه `shadow-[4px_0_12px_-2px_rgba(...)]` على الأعمدة الثابتة.
  DESIGN.md (القسم 4 والقسم 8) بيقول إن "الطبقات العائمة بس هي اللي ليها ظل". ممكن يتبرر كإشارة إن الجدول بيتحرك بالعرض، بس محتاج يا استثناء مكتوب في DESIGN.md يا خط رفيع بداله.
- **CSS ميت** في `frontend/app/styles/components.css`: `.glass-card` (سطر 556)، `.ambient-glow-orb` (583)، `.card-lift` (677)، `bg-noise`، `metric-card`، `ds-btn*`، وحوالي 35 كلاس تاني محدش بيستخدمهم.
  دول بواقي التصميم القديم، والـ glass والـ glow ممنوعين في القسم 8. ده **غير** `no-print`/`print-*`، اللي بتستخدمهم قوالب الطباعة كنص.
- `components.css` فيه 44 `!important` من أصل 344 تعريف، و28 قاعدة فاضية.
- من 109 متغير CSS معرّف، 57 محدش بيستخدمهم، و2 مستخدمين ومش معرّفين.
- أحجام الخط مكتوبة بـ rem وpt وpx مع بعض (الـ pt في قالب الطباعة).
