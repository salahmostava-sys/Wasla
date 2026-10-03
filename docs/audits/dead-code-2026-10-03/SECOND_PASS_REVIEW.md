# Code review: الفحص الثاني للكود الميت — 2026-10-03

## Summary

استكمال الفحص باستخدام knip وclean-code-guard وcode-review-and-quality بعد دفعة التنظيف السابقة. هذه الدفعة فحص وتوثيق فقط؛ لم تتغير ملفات التطبيق أو الحزم.

أُعيد تشغيل Knip 6.39.0 بالنطاق المعتمد، ثم فُحصت التصديرات المتبقية باستخدام TypeScript compiler symbols لمراجع الملف نفسه، وبحث نصي في frontend/server/api/shared/scripts، مع مراجعة الحالات التي تشمل إعادة التصدير أو أسماء متطابقة في وحدات مختلفة. النطاق JS/TS فقط؛ Python وSQL ليسا ضمن هذا التحليل.

| تصنيف التصديرات الـ129 | العدد |
| --- | ---: |
| لها مراجع داخل الملف، وتحتاج مراجعة export فقط | 94 |
| رموز داخلية بلا مستهلك حالي، مرشحة للتنظيف | 16 |
| واجهات توافق أو مساعدات اختبارات بلا مستهلك حالي | 9 |
| إعادة تصدير تحتاج مراجعة المصدر والواجهة | 9 |
| رمز داخل كود مولد يجب الاحتفاظ به | 1 |

وجود مراجع محلية لا يثبت أن الميزة كلها تصل إلى التطبيق؛ قد تقع داخل سلسلة غير مستخدمة. لكنه يمنع حذف جسم الدالة بناءً على إنذار export وحده. تحليل shorthand properties محسوب أيضًا، مثل getRoleDefaults داخل كائن permissionService، لذا صُحح تصنيف الحالة إلى استخدام محلي.

## Critical findings

لا توجد نتيجة حرجة مثبتة في نطاق فحص الكود الميت.

## Important findings

### 16 رمزًا داخليًا مرشحًا للتنظيف التالي

لم تظهر مراجع تنفيذية لهذه الرموز في النطاق، مع الاستثناءات والتفاصيل الموضحة أسفل الجدول:

| الملف والسطر | الرمز |
| --- | --- |
| `scripts/database/deploy-guard.mjs:22` | `BLOCKED_RAW_COMMANDS` |
| `frontend/shared/lib/employeeVisibility.ts:109` | `filterRetainedEmployeesForMonth` |
| `frontend/shared/lib/employeeVisibility.ts:166` | `filterVisibleEmployeesForSalaryMonth` |
| `frontend/shared/hooks/usePermissions.ts:183` | `useCan` |
| `frontend/modules/dashboard/lib/performanceEngine.ts:271` | `formatGrowthPct` |
| `frontend/modules/employees/lib/employeeColumns.ts:42` | `FAST_SKELETON_IDS` |
| `frontend/modules/employees/lib/employeeFieldValidation.ts:24` | `validateEmployeePhoneValue` |
| `frontend/modules/salaries/lib/salaryConstants.ts:4` | `PLATFORM_COLORS` |
| `frontend/modules/salaries/lib/salarySlipActions.ts:51` | `printSlipHTML` |
| `frontend/modules/settings/lib/usersAndPermissions.ts:311` | `getPermissionUpserts` |
| `frontend/shared/components/ui/steps.tsx:307` | `useCheckoutStepState` |
| `frontend/modules/employees/lib/employeeDates.ts:24` | `residencyStatusLabel` |
| `frontend/shared/components/table/GlobalTableFilters.tsx:34` | `createDefaultGlobalFilters` |
| `frontend/shared/components/table/GlobalTableFilters.tsx:68` | `GlobalTableFilters` |
| `frontend/modules/employees/components/profile/employeeProfile.utils.ts:53` | `residencyExpiryTextClass` |
| `frontend/modules/employees/components/profile/employeeProfile.utils.ts:60` | `healthInsuranceExpiryTextClass` |

- getPermissionUpserts هنا هو wrapper داخل usersAndPermissions.ts؛ التنفيذ المشترك في shared/lib/permissionUpserts.ts مستخدم ويجب الاحتفاظ به. تطابق الاسم لا يعني حذف النسخة المشتركة.
- GlobalTableFilters لا يُستخدم كمكوّن. employeeUtils.ts يستورد BranchKey من الملف باستخدام import type، لذلك لا يُحذف الملف كله. hasActiveGlobalFilters له مرجع محلي داخل المكوّن غير المستخدم؛ يمكن مراجعته ضمن تنظيف هذه السلسلة.
- مسار الطباعة الحالي يستعمل exportSlipPDF في PayslipModal.tsx؛ printSlipHTML مسار قديم منفصل بلا استدعاءات.
- useCan ليس هو usePermissions ولا permissionActions.can؛ هذه الأجزاء الأخرى مستخدمة. وكذلك validateEmployeePhoneValue لا يعني إزالة بقية التحقق من الهاتف.

### 9 رموز توافق أو اختبار تحتاج مراجعة الواجهة

لا توجد مراجع استخدام حالية، لكن التعليقات أو البنية تشير إلى واجهات توافق أو مساعدات للاختبارات. ليست نتائج نوصي بحذفها آليًا:

| الملف والسطر | الرمز |
| --- | --- |
| `server/lib/telegramRiderSelfService.js:44` | `riderSelfServiceKeyboard` |
| `server/lib/telegramRiderSelfService.js:45` | `riderSelfServiceCommands` |
| `server/lib/telegram/core/riderMenu.js:112` | `riderMenuAction` |
| `server/lib/telegram/core/riderMenu.js:183` | `riderMenuLabels` |
| `server/lib/telegram/core/riderMenu.js:224` | `riderCommandNames` |
| `server/lib/telegram/management.js:500` | `TELEGRAM_MANAGEMENT_ROLES` |
| `server/lib/telegram/core/botRoles.js:94` | `roleAllowsChatType` |
| `frontend/shared/components/table/DataTableActions.tsx:4` | `DATA_TABLE_IMPORT_MAX_BYTES` |
| `server/lib/telegramFuelImport.js:438` | `telegramFuelImportInternals` |

### 9 حالات إعادة تصدير

إزالة إعادة التصدير لا تستلزم حذف التنفيذ الأصلي أو مستدعيه. بعض هذه الرموز مستخدم محليًا في المصدر، وبعضها يعيد تصدير واجهة من وحدة أخرى:

| الملف والسطر | الرمز |
| --- | --- |
| `frontend/services/salaryService.ts:21` | `MAX_SALARY_APPROVAL_BATCH_SIZE` |
| `frontend/shared/hooks/usePermissions.ts:192` | `can` |
| `frontend/modules/fuel/lib/fuelSpreadsheetImport.ts:23` | `inferFirstHolderBeforeRecords` |
| `frontend/shared/components/ui/badge.tsx:104` | `badgeVariants` |
| `frontend/shared/components/ui/dialog.tsx:130` | `DialogClose` |
| `frontend/modules/vehicles/lib/import/index.ts:5` | `findColIndex` |
| `frontend/shared/components/ui/sheet.tsx:130` | `SheetFooter` |
| `frontend/modules/salaries/lib/salaryPdfLoaders.ts:7` | `loadExcelJS` |
| `frontend/modules/orders/components/ShiftsTab.tsx:674` | `ATTENDANCE_LABELS` |

### الملفات الخمسة غير المتصلة بتطبيق الإنتاج

الفحص الجديد يؤكد نفس الملفات: analyticsService.ts وpredictionService.ts وriderPredictionAnalytics.ts وViolationAdvanceStatusCell.tsx وbento-grid.tsx. لها مراجع اختبارات أو روابط داخل سلسلة التحليلات نفسها، ولا يظهر لها ربط من نقطة دخول الواجهة. لم نجد import.meta.glob أو تحميلًا ديناميكيًا باسم متغير يفسر ربط هذه الملفات في الواجهة. قرار حذفها أو إعادة توصيل الميزة يحتاج حسم الاحتياج إليها.

### سكربتات قاعدة البيانات

السكربتات الستة أدوات توليد migrations بأسماء تاريخية ثابتة، ولا توجد لها نقطة تشغيل موثقة ضمن المراجع التي فحصناها. مخرجات أربعة منها ما زالت موجودة: fix_all_rls.js وgenerate_fk_indexes.js وgenerate_rls.js وgenerate_rls_v2.js. الملفان المتوقعان من fix_auth_role.js وfix_remaining_auth_uid.js لم يُعثَر عليهما تحت supabase. هذه قرائن على أدوات تاريخية، ولا تكفي لإثبات انتهاء الاحتياج. لم تُشغّل أي أوامر قواعد بيانات.

## Nits

- Constants في services/supabase/types.ts جزء من كود مولد؛ يحتفظ به ويُراجع مصدر التوليد بدل التنظيف اليدوي.
- إنذار lint-staged المتبقي سببه CR في اسم binary المقروء من hook Windows؛ الأداة مستخدمة فعلًا.
- تعريف Supabase في server/package.json قد يكون زائدًا حسب طريقة النشر؛ المكتبة نفسها فعالة.

## What's good

لا توجد استيرادات غير محلولة، والتغييرات السابقة اختفت من نتائج التصدير غير المستخدم. احتُفظ بـ fuelImportCore.d.ts الفعال، وبحزم PDF التي يستخدمها generateSalarySlipBlob.ts.

## Self-check coverage

Knip الكامل: 129 تصديرًا، 26 نوعًا، 7 ملفات و2 تعريف dependency مرشح؛ وضع الإنتاج: 343 تصديرًا، 29 نوعًا، 7 ملفات و3 تعريف dependency مرشح. هذه أرقام خام تشمل الحالات المعروفة الكاذبة: declaration file، fixture الاختبارات، html2canvas غير المباشر وtailwindcss-animate المستخدم أثناء البناء. عدد الملفات في عنوان compact يشير إلى صفوف الملفات، وليس بالضرورة عدد الرموز.

فحص المراجع المحلية يستخدم هوية رموز TypeScript، والبحث النصي يؤكد المراجع الظاهرة في ملفات المصدر. لا يضمن اكتشاف مستهلك خارجي خارج المستودع. ليست هذه مراجعة أمنية شاملة أو قياس أداء. لم تُعد الاختبارات لأن هذه الدفعة لا تعدّل التنفيذ؛ آخر دفعة تنظيف اجتازت 3501 اختبار واجهة و622 اختبار خادم وفحص الأنواع وESLint والبناء.

## ملفات الأدلة

- second-pass-symbols.json وsecond-pass-symbols.csv: تصنيف جميع التصديرات الـ129 مع أسطر المراجع المحلية.
- second-pass-candidate-references.json: المراجع النصية للرموز الـ26 بلا مراجع محلية.
- knip-second-production.json: نتيجة الإنتاج الجديدة.
- knip-after-cleanup.json: نتيجة الفحص الكامل الحالية؛ أُعيد التحقق منها بواسطة compact دون تغيير النتائج التنفيذية.

الدفعة التالية المقترحة هي الرموز الداخلية الـ16، مع إزالة الاستيرادات التي تخصها وحدها ثم فحص الأنواع والاختبارات والبناء. أما الملفات الخمسة وأدوات قاعدة البيانات وواجهات التوافق فتبقى مراجعة مستقلة بحسب احتياج المشروع.
