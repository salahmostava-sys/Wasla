# Code review: الفحص الثالث للكود الميت — 2026-10-03

## Summary

استكمال فحص knip وclean-code-guard وcode-review-and-quality، مع تتبع مستقل لوصول التطبيق إلى الملفات عبر import/export والاستيراد الديناميكي ذي المسار الثابت، وفحص الأنواع المتبقية بهوية رموز TypeScript والبحث عن المراجع. لا توجد تعديلات على كود التطبيق في هذه الجولة.

## Critical findings

لا توجد نتيجة حرجة مثبتة في نطاق الكود الميت.

## Important findings

### سلسلة إضافية غير متصلة بالواجهة

`frontend/shared/lib/checkboxTriState.ts:2` لا يصل إليه التطبيق الحالي. المستهلك التنفيذي الوحيد هو `GlobalTableFilters.tsx:188`، وهو مكوّن غير مستخدم في الواجهة. المستهلك الآخر اختبار helper نفسه. هذا يوضح سبب عدم ظهور الملف في قائمة Knip للملفات غير المستخدمة: وجود مستهلك لا يثبت أن المستهلك يصل إلى التطبيق، خصوصًا مع وجود import type لنوع BranchKey من ملف المكوّن.

السلسلة المرشحة للتنظيف هي تنفيذ GlobalTableFilters ومساعده checkboxTriState، مع الاحتفاظ بـ BranchKey الذي يستورده employeeUtils.ts أو نقله إلى ملف أنواع مستخدم. الاختبارات تثبت عمل المساعد، لكنها لا تثبت تشغيله في المنتج.

```mermaid
flowchart LR
  E[employeeUtils.ts] -->|import type BranchKey| G[GlobalTableFilters.tsx]
  G -->|استدعاء محلي| C[checkboxTriState.ts]
  T[checkboxTriState.test.ts] -->|اختبار| C
```

### تحقق الوصول إلى ملفات الواجهة

تم مسح **586 ملف مصدر** داخل app/modules/shared/services، ووُجد مسار استيراد من app/main.tsx إلى **570 ملفًا**. الملفات الـ16 الأخرى تنقسم إلى:

- 8 ملفات تعريف أنواع فقط، مستخدمة في import type؛ يحتفظ بها.
- ملف أنواع Supabase المولد، يتضمن Constants لكنه مستخدم أساسًا كمصدر أنواع؛ يحتفظ به.
- 7 ملفات تحتوي تنفيذًا لا يصل إلى الواجهة: الملفات الخمسة السابقة، GlobalTableFilters.tsx ومساعده checkboxTriState.ts.

هذا تحليل محافظ؛ يعامل الاستيرادات العادية كمراجع تنفيذية حتى لو كان TypeScript قد يحذفها لاحقًا لأنها تستخدم للأنواع فقط. يميز الاستيرادات الصريحة للأنواع وإعادة تصديرها، ويتتبع الاستيراد الديناميكي بمسار نصي ثابت. لا يثبت انتهاء الحاجة التجارية إلى الميزة أو غياب مستهلك خارج المستودع.

### 14 تعريف نوع بلا استعمال حالي

| الملف والسطر | النوع |
| --- | --- |
| `frontend/shared/lib/employeeVisibility.ts:14` | `ExcludedSponsorshipStatus` |
| `frontend/services/dashboardService.ts:15` | `AppOrderSummary` |
| `frontend/services/orderService.ts:15` | `DailyOrder` |
| `frontend/services/salaryDraftService.ts:7` | `SalaryDraft` |
| `frontend/modules/employees/types/employee.types.ts:49` | `SortField` |
| `frontend/modules/employees/types/employee.types.ts:50` | `EmployeeStatusFilter` |
| `frontend/modules/employees/lib/employeeKpiViewModel.ts:165` | `EmployeeKpiStats` |
| `frontend/modules/employees/lib/tierPageModel.ts:28` | `TierPageData` |
| `frontend/modules/fuel/lib/lastImportError.ts:78` | `LastImportError` |
| `frontend/modules/orders/types.ts:38` | `AppTargetRow` |
| `frontend/modules/salaries/lib/salaryUtils.ts:9` | `FastApprovedFilter` |
| `frontend/modules/violations/types/violation.types.ts:8` | `AssignmentJoinRow` |
| `frontend/shared/types/shifts.ts:3` | `DailyShift` |
| `frontend/shared/types/shifts.ts:24` | `AppWithWorkType` |

هذه مرشحات لتنظيف التعريفات نفسها، مع الاحتفاظ ببقية ملفات الخدمات والوحدات التي تحتويها. لم تظهر لها مراجع محلية بحسب رموز TypeScript، ولم يجد Knip مستهلكين خارجيين في نطاق الفحص الكامل.

تشابه الأسماء ليس دليل استعمال لنفس النوع: DailyOrder المستخدم في EmployeeProfile مصدره employeeProfile.types.ts، وليس services/orderService.ts. SalaryDraft الظاهر في useSalaryDraft.ts موجود داخل نصوص السجل، وليس استيرادًا للنوع. SortField الموجود في OrdersSummaryTable تعريف محلي مختلف عن نوع الموظفين.

### 9 حالات إعادة تصدير أنواع

| الملف والسطر | النوع |
| --- | --- |
| `frontend/services/permissionService.ts:62` | `PermissionMap` |
| `frontend/services/permissionService.ts:62` | `PagePermissionRow` |
| `frontend/services/permissionService.ts:64` | `PermissionAction` |
| `frontend/shared/hooks/usePermissions.ts:193` | `PermissionAction` |
| `frontend/modules/vehicles/lib/import/index.ts:7` | `MotorcycleColumnMap` |
| `frontend/modules/vehicles/lib/import/index.ts:8` | `MotorcycleColumnMapResult` |
| `frontend/modules/vehicles/lib/import/index.ts:15` | `MotorcycleRowValidation` |
| `frontend/shared/lib/nameMatching.ts:6` | `NameMatchSuggestion` |
| `frontend/shared/lib/nameMatching.ts:6` | `NameMatchingOptions` |

هذه نتائج تخص واجهة إعادة التصدير؛ لا يُحذف النوع الأصلي بناءً عليها. يلزم مراجعة مراجع المصدر قبل إزالة أي alias.

## Nits

Tables وEnums وCompositeTypes في services/supabase/types.ts أنواع مولدة: الاحتفاظ بها وعدم تنظيفها يدويًا. كذلك ملف fuelImportCore.d.ts المستخدم في حل الأنواع لا يدخل في قائمة حذف الملفات.

## What's good

المسارات الديناميكية ذات النصوص الثابتة في التطبيق محسوبة، ولم يُعتبر غياب الوصول التنفيذي إلى ملفات الأنواع دليلًا على موتها. فحص الرموز والمراجع النصية فصل الأنواع المتشابهة في الاسم عن هويتها الفعلية. تعززت نتيجة الملفات الخمسة السابقة بفحص مستقل للرسم البياني.

## Self-check coverage

هذه الجولة تغطي وصول ملفات الواجهة وأنواع JS/TS المبلغ عنها سابقًا، وتضيف helper واحدًا ضمن سلسلة غير متصلة. لا تشمل تدقيقًا جديدًا للـ Python أو SQL أو تحليل CSS غير المستخدم. لا توجد تغييرات تنفيذية تستلزم إعادة الاختبارات؛ آخر تنظيف اجتاز فحص الأنواع وESLint والبناء و3501 اختبار واجهة و622 اختبار خادم.

نتائج الفحص الثاني ما زالت مرجعًا للتصديرات: 16 رمزًا داخليًا مرشحًا، 94 تصديرًا له مراجع محلية، 9 إعادة تصدير، 9 واجهات توافق/اختبار ورمز مولد واحد. الأعداد الجديدة تخص الأنواع وسلسلة الملفات، ولا تُجمع معها باعتبارها ملفات أو ميزات مستقلة.

## ملفات الأدلة

- third-pass-runtime-graph.json: الملفات الممسوحة والملفات غير المتصلة ومراجعها التنفيذية ومراجع الأنواع.
- third-pass-types.json وthird-pass-types.csv: تصنيف الأنواع الـ26 وأسطر تعريفها.
- third-pass-type-text-references.json: المراجع النصية للأنواع الـ14 المرشحة.

الدفعة التالية المناسبة: تنظيف الرموز الداخلية الـ16 والأنواع الـ14، ومراجعة حذف تنفيذ GlobalTableFilters وcheckboxTriState مع إبقاء نوع BranchKey والتحقق من الاختبارات والبناء. لم يتم حذف شيء في هذا الفحص.
