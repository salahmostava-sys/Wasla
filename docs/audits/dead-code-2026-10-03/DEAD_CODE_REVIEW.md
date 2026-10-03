# Code review: dead code audit — 2026-10-03

> هذا هو تقرير الفحص الأولي قبل تعديل الكود. نتائج التنظيف اللاحق موثقة في `CLEANUP_RESULTS.md`، والنتائج الخام الجديدة في `knip-after-cleanup.json`.

## Summary

تم الفحص باستخدام **knip، clean-code-guard، code-review-and-quality**، مع ESLint ومراجعة المراجع يدويًا. لم يُحذف كود ولم تتغير ملفات الحزم. النتائج تخص JavaScript/TypeScript في الواجهة والخادم وAPI والمكتبة المشتركة والسكربتات؛ لا تشمل تحليل الكود الميت داخل Python أو SQL.

Knip 6.39.0 شُغّل بإعداد نقاط دخول المشروع وواجهات API والاختبارات والسكربتات المعروفة. خريطة graphify الموجودة استُخدمت كمرجع مساعد، وليست دليلًا مستقلًا على إمكانية الحذف.

| النتيجة الخام | الفحص الكامل | وضع الإنتاج |
| --- | ---: | ---: |
| ملفات مرشحة | 7 | 7 |
| تصديرات بلا مستهلك خارجي في النطاق | 136 | 350 |
| أنواع مرشحة | 26 | 29 |
| تعريفات dependencies مرشحة | 3 | 4 |
| مجموعات تصدير مكرر | 2 | 2 |
| استيرادات غير محلولة | 0 | 0 |

هذه أعداد الأداة قبل استبعاد الإنذارات الكاذبة. **ليست أعداد دوال أو ملفات مؤكدة قابلة للحذف.** ESLint فحص 969 ملفًا: صفر أخطاء وصفر تحذيرات، وهذا لا ينفي الكود الميت بين الملفات.

## Critical findings

لا توجد نتائج حرجة مثبتة في نطاق هذا الفحص.

## Important findings

### 1. خمسة ملفات لا يصل إليها تطبيق الإنتاج الحالي

المراجع الموجودة اختبارات أو روابط داخل سلسلة التحليلات غير المتصلة بنقطة دخول التطبيق. هذه مرشحات لتنظيف ميزة قديمة أو لإعادة توصيلها، وليست مبررًا لحذف تلقائي.

| الملف | الملاحظة |
| --- | --- |
| `frontend/services/analyticsService.ts` | المستهلك الخارجي المباشر اختبار الخدمة؛ يستدعي سلسلة التنبؤ التالية. |
| `frontend/services/predictionService.ts` | مستخدم في الاختبارات وسلسلة التحليلات فقط. |
| `frontend/shared/lib/analytics/riderPredictionAnalytics.ts` | مستخدم في خدمة التحليلات واختباره. |
| `frontend/modules/violations/components/ViolationAdvanceStatusCell.tsx` | لا يوجد استعمال للمكوّن خارج اختباره. |
| `frontend/shared/components/ui/bento-grid.tsx` | لا توجد مراجع للمكوّنات خارج اختبارها. |

### 2. ثلاث دوال بلا مستدعين حاليين

البحث عن الرموز لم يجد استعمالًا تنفيذيًا خارج تعريفاتها:

| الملف والسطر | الرمز |
| --- | --- |
| `frontend/shared/lib/effectivePermissions.ts:56` | `hasStoredOverride` |
| `frontend/shared/lib/employeeVisibility.ts:220` | `filterAttendanceRosterEmployees` |
| `frontend/modules/salaries/lib/salarySlipActions.ts:138` | `exportSlipToBlob` |

يوجد تعليق تاريخي في الخادم يشير إلى `exportSlipToBlob`، لكنه ليس استدعاءً. تنظيف الدالة الأخيرة يحتاج مراجعة حزم تصدير PDF معها.

### 3. اعتماد غير مستخدم وتعريف حزمة زائد محتمل

- `server/package.json:18`: **lru-cache**، لم يظهر له import أو require في كود التطبيق الذي تمت مراجعته. مرشح مؤكد لإزالة تعريف الاعتماد بعد التحقق من البناء.
- `server/package.json:11`: تعريف **@supabase/supabase-js** زائد محتمل في workspace الخادم؛ المكتبة نفسها مستخدمة فعليًا في `api/_lib.js` ومعلنة في workspaces أخرى. يلزم التأكد من طريقة حزم ونشر الخادم قبل إزالة هذا التعريف.
- **html2canvas** ليس اعتمادًا غير مستخدم مؤكدًا: توثيق jsPDF المثبت يذكر تحميله ديناميكيًا لـ `pdf.html`، ويوجد إعداد له في `salarySlipActions.ts:180`. يُراجع مع `exportSlipToBlob` وجميع مسارات تصدير PDF.

تحديث بعد مراجعة مسار PDF الحالي: `generateSalarySlipBlob.ts` يستدعي `pdf.html` أيضًا؛ لذلك يجب الاحتفاظ بـ `html2canvas` و`jspdf` حتى بعد إزالة الدالة القديمة `exportSlipToBlob`.

### 4. تصديرات يمكن جعلها محلية، مع الاحتفاظ بالجسم

هذه أمثلة تحققنا أنها مستخدمة داخل الملف نفسه:

| الرمز | دليل الاستعمال المحلي |
| --- | --- |
| `readExcelWorkbook` | `frontend/shared/lib/xlsx.ts:167` |
| `buildEmployeeIndex` | `frontend/modules/fuel/types/fuel.types.ts:119` |
| `toCityLabel` | `frontend/modules/employees/lib/employeeUtils.ts:42` |
| `SalaryBreakdown` | `frontend/modules/salaries/components/SalaryTableCells.tsx:246` |

إزالة `export` قد تكون مناسبة؛ حذف التنفيذ سيكسر السلوك. بقية التصديرات في الجرد تحتاج مراجعة مماثلة. نتائج الإنتاج الإضافية قد تكون مستخدمة محليًا أو في الاختبارات فقط.

### 5. ستة سكربتات تشغيل تحتاج تحديد الاحتياج

لم نجدها ضمن نقاط الدخول المعروفة: `fix_all_rls.js`، `fix_auth_role.js`، `fix_remaining_auth_uid.js`، `generate_fk_indexes.js`، `generate_rls.js`، `generate_rls_v2.js` داخل `scripts/database/`.

هي أدوات تشغيل مستقلة، وغياب الاستيراد لا يثبت انتهاء الحاجة إليها. لم تُشغّل ولم تُحذف.

## Nits

- مجموعتا التصدير المكرر في `xlsx.ts` و`ErrorBoundary.tsx` تشملان aliases وتصديرًا named/default؛ لا تدلان وحدهما على كود ميت.
- الأنواع والتصديرات المولدة تحتاج مراجعة مصدر التوليد قبل أي تعديل، خصوصًا أنواع Supabase.

## What's good

- نقاط دخول API أُدرجت صراحة، فاستُبعدت إنذارات الفحص الافتراضي الخاطئة.
- `shared/fuelImportCore.d.ts` **مستخدم**: فحص TypeScript `resolveModuleName` للاستيراد `@core/fuelImportCore.js` أثبت أن الملف هو مصدر الأنواع. يجب الاحتفاظ به.
- `frontend/shared/test/authedQuerySetup.tsx` fixture للاختبارات، وظهوره كغير مستخدم في الإنتاج متوقع.
- `tailwindcss-animate` مستخدم في `frontend/tailwind.config.js:1` أثناء البناء؛ يحتفظ به رغم نتيجة وضع الإنتاج.
- `lint-staged` مستخدم في `.husky/pre-commit:20`. إنذار binary المتبقي سببه اسم يتضمن CR من نهاية سطر Windows، وليس أداة مفقودة.
- الحزم وملفات القفل وكود المشروع لم تتغير أثناء الفحص.

## Self-check coverage

تمت مراجعة نظافة الكود ونقاط الدخول والاعتمادات والمراجع التنفيذية مقابل الاختبارات، وتم فصل التصدير غير المستخدم عن التنفيذ المستخدم محليًا. لم يُجرَ تدقيق أمني شامل أو قياس أداء. التحقق اقتصر على التحليل وESLint؛ لا توجد تعديلات سلوكية تستلزم إعادة تشغيل مجموعة الاختبارات.

## Artifacts and reproduction

- `inventory.csv` و`inventory.json`: جرد من 408 صفوف، مع النطاق والتقييم ودليل المراجعة. القيمة `tool_candidate_requires_review` تعني أن النتيجة لم تُثبت يدويًا، فلا تُحذف تلقائيًا.
- `knip-full.json` و`knip-production.json`: النتائج الخام الكاملة.
- `knip.audit.json`: إعداد الفحص.
- `entry-evidence.json`: نقاط دخول السكربتات المستخرجة من أوامر المشروع.
- `eslint-summary.json`: ملخص ESLint.

من جذر المشروع:

```powershell
npx --yes knip@6.39.0 --config docs/audits/dead-code-2026-10-03/knip.audit.json --reporter json
npx --yes knip@6.39.0 --config docs/audits/dead-code-2026-10-03/knip.audit.json --production --reporter json
```

خروج Knip برمز 1 عند وجود نتائج متوقع. إعداد الإنتاج مبني على [توثيق Knip الرسمي](https://knip.dev/features/production-mode).

ترتيب التنظيف المقترح: الاعتماد `lru-cache` والدوال الثلاث المؤكدة، ثم التصديرات المحلية، ثم الملفات الخمسة بعد تحديد الاحتياج للميزات، وأخيرًا سكربتات قاعدة البيانات. كل دفعة تحتاج التحقق المناسب لها قبل الانتقال للتالية.
