# كل المشاكل — فحص نوفمبر 2026

الملف ده فيه **كل** المشاكل اللي الفحص لقاها، مش أهم 10 بس.

- **الجزء الأول (هنا):** 103 مشكلة متحقق منها، كل واحدة بمكانها والأداة اللي لقيتها وإيه الحل، ومترتبين بالخطورة.
  - من 1 لـ 64: من الفحص الأول.
  - من 65 لـ 103: من المراجعة المعمارية (`improve-codebase-architecture`)، وهتلاقيهم في قسم لوحدهم آخر الملف.
- **الجزء التاني:** [ISSUES-APPENDIX.md](ISSUES-APPENDIX.md)، فيه القوايم الكاملة سطر سطر من الأدوات: **1,976 سطر في 21 قسم** (كل export مش مستخدم، كل دالة معقدة، كل تكرار، كل مخالفة تنسيق، ...).
  لما المشكلة هنا تقول "(A8)" مثلاً، يبقى القايمة الكاملة بتاعتها في القسم A8 في الملحق.

**درجات الخطورة:**

| الدرجة | المعنى |
|---|---|
| **P1** | لازم تتصلح قبل أي نشر (وصولية، أمان، بنية مكسورة) |
| **P2** | الدفعة الجاية (أداء، صحة، تكرار مؤثر) |
| **P3** | تنضيف وتلميع |

**عمود "في الخطة":** رقم المهمة في [PLAN.md](PLAN.md) (من T0.1 لـ T6.8) أو المسار (Track S6 / S7 / F3 / F7 / U / DB). "—" معناها إنها لسه ملهاش مهمة، وكلها P3 أو مستنية قرار.

**ملخص العدد:**

| الدرجة | الفحص الأول | المراجعة المعمارية | الإجمالي |
|---|---:|---:|---:|
| P1 | 4 | 1 | **5** |
| P2 | 29 | 22 | **51** |
| P3 | 31 | 16 | **47** |
| **الإجمالي** | **64** | **39** | **103 مشكلة** |

ومعاهم **1,976 بند** تفصيلي في الملحق.

---

## P1 — لازم قبل النشر

| # | المشكلة | المكان | الأداة | الحل باختصار | في الخطة |
|---:|---|---|---|---|---|
| 1 | ✅ اتصلحت (T1.1، كوميت b5917285). التركيز بالكيبورد مش باين على الأزرار والـ Checkbox والـ Radio والـ Switch. السبب: `outline-none` في Tailwind 4 بيلغي `focus-visible:outline-2`. **اتأكد في المتصفح** (WCAG 2.4.7) | `frontend/shared/components/ui/button.tsx`، `checkbox.tsx`، `radio-group.tsx`، `switch.tsx` | impeccable، playwright-cli | `outline-hidden` بدل `outline-none` + اختبار متصفح للتركيز | T1.1 |
| 2 | حقول النص ملهاش حلقة تركيز ولا لون الحد بيتغير. `focus-within:` بيستنى `data-focus-within`، وReact Aria مش بيحطه | `frontend/shared/components/ui/field-chrome.ts:30-32` | impeccable، webapp-testing | `data-[focused]:` بدل `focus-within:` + نقل 6 overrides | T1.2 |
| 3 | سياسة CSP بتسمح بسكربتات من أي `*.vercel.app` و`*.supabase.co`، وأي حد يقدر يرفع سكربت هناك. نفس الكلام في `connect-src` | `vercel.json` (header ‏Content-Security-Policy) | security-and-hardening | الدومينات بالظبط بدل `*` | T1.7 |
| 4 | دورة استيراد ثابتة: ملف الوقود بيستورد من الـ webhook، والـ webhook بيستورد من ملف الوقود | `server/lib/telegramFuelImport.js:3` ↔ `server/lib/telegramWebhook.js:22` | fallow | نقل `sendTelegramMessage` لـ `telegram/core/client.js` | T5.1 |

## P2 — الدفعة الجاية

| # | المشكلة | المكان | الأداة | الحل باختصار | في الخطة |
|---:|---|---|---|---|---|
| 5 | 12 دورة استيراد في تليجرام اتكسرت بـ `await import()` كحل مؤقت بدل ما التصميم يتصلح (A1) | `server/lib/domains/telegram.js:1491,1568,1572`، `telegramRiderSelfService.js:939,1749`، `telegram/operations.js:70` | fallow | فك تليجرام لموديول واحد | T5.2–T5.4 |
| 6 | دورة استيراد في الصلاحيات: الـ lib بتستورد من الـ hook والـ hook بيستورد من الـ lib | `frontend/shared/hooks/usePermissions.ts:9` ↔ `frontend/shared/lib/effectivePermissions.ts:9` | fallow | نقل `DEFAULT_PERMISSIONS` و`AppRole` لـ `shared/constants` | T2.1 |
| 7 | أعقد دالة في المشروع: cyc 111، cog 159، 419 سطر، و44 شرط ورا بعض | `server/lib/telegramWebhook.js:497` (`processTelegramUpdate`) | fallow، clean-code-guard | dispatcher وكل نوع رسالة في دالة لوحده | T5.7 |
| 8 | دالة معقدة: cyc 38، cog 39 | `server/lib/domains/telegram.js:1470` (`executeTelegramAction`) | fallow | dispatcher | T5.8 |
| 9 | تليجرام متوزع على 3 أماكن، وفيه ملفات ضخمة: 2047 و1657 و1076 سطر | `server/lib/telegramRiderSelfService.js`، `server/lib/domains/telegram.js`، `server/lib/telegramWebhook.js` | graphify، codebase-design | نقل لـ `server/lib/telegram/rider/` والملفات القديمة تبقى barrels | T5.3 |
| 10 | جدول الطلبات: الـ memo مكسور، لأن `visibleApps` و`dayArr` بيتعملوا من جديد كل render و`toggleExpand` من غير `useCallback` | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:156-159,225` | webperf | `useMemo` و`useCallback` | T6.1 |
| 11 | جدول الطلبات بيرسم كل مندوب × 31 خلية مرة واحدة من غير virtualization | `frontend/modules/orders/components/OrdersGridTable.tsx:182-296` | webperf | صف عليه memo + `@tanstack/react-virtual` | T6.2 |
| 12 | ملفات الـ assets المتسمية بالـ hash عليها `max-age=0, must-revalidate`، وHTML عليه `no-store` (بيمنع bfcache) | `vercel.json` (`/assets/(.*)` و`/((?!api/\|assets/).*)`) | webperf | `immutable` لسنة للـ assets، و`no-cache` للـ HTML | T6.3 |
| 13 | placeholder صفحة الدخول بلون النص نفسه، فالحقول باينة متملية | `frontend/modules/auth/pages/LoginPage.tsx:66,111` | impeccable | شيل `placeholder:text-foreground` + قاعدة ui-audit | T1.8 |
| 14 | دالة الـ RPC بتاخد `any` وبتقرا كل حقل بتهجئتين، ولو الشكل اتغير بترجع dashboard فاضي من غير ما تقول (cyc 77) | `frontend/services/performanceService.ts:228` (`mapRpcToDashboardResponse`) | clean-code-guard، code-review | schema بـ zod + تسجيل الخطأ | T4.2 |
| 15 | حساب أول وآخر يوم في الشهر متكرر 9 مرات، ومن غير أي تحقق من الصيغة قبل ما يتبعت لاستعلام **حذف** | `frontend/services/bulkDeleteService.ts:9,29,50`، `orderService.ts:113,167,185,347`، `shiftService.ts:113` (والنسخة الجاهزة مخفية في `financeService.ts:54`) | fallow، clean-code-guard | `getMonthBounds` مشتركة بتحقق | T3.1، T3.2 |
| 16 | المتصفح بيمسح من `daily_orders` مباشرة، معتمد بالكامل على RLS، ومفيش اختبار pgTAP لسياسات الجدول ده | `frontend/services/bulkDeleteService.ts`، `supabase/` | security-and-hardening | اختبار pgTAP (مذكور مفتوح في CODE_HEALTH) | Track DB |
| 17 | `npm run audit:ui` رجع فيه أخطاء بعد ما كان صفر: 1 error و22 warning (A11) | error: `frontend/shared/components/SummaryMetricCard.tsx:44`. warnings: `autocomplete.tsx:66,69,77`، `date-field.tsx:128,144,145`، `dropdown-menu.tsx:199,272,276`، `field-chrome.ts:30,54`، `modal-shell.tsx:197`، `popover.tsx:104,112`، `select.tsx:205,209,220`، `sheet.tsx:48,49`، `SettingsHubPage.tsx:118,130`، `switch.tsx:78` | impeccable (audit:ui) | `<Skeleton>`، خصائص منطقية، transform | T4.5 (+T1.1/T1.2) |
| 18 | ظل على الأعمدة الثابتة في الجدول، وDESIGN.md مانع الظل على الأسطح | `frontend/modules/orders/components/OrdersGridTable.tsx:141,203,307` | fallow styling، impeccable | استثناء مكتوب أو خط رفيع (قرار D3) | T4.5 (D3) |
| 19 | الطبقات مقلوبة: الخدمات بتستورد types من الموديولات | `frontend/services/leaveService.ts:14`، `ordersSpreadsheetService.ts:4`، `salaryDraftService.ts:3`، `treasuryService.ts:4` | codebase-design | الـ types تتنقل لـ `services/types` + قاعدة lint | T2.2 |
| 20 | موديول الرواتب بقى "إله": موديولات تانية بتستورد مفاتيح الكاش بتاعته مباشرة | `advances/components/ResidencyFinesPanel.tsx:19`، `orders/components/ShiftsTabWrapper.tsx:14`، `orders/hooks/useSpreadsheetGrid.ts:22`، `settings/pages/SalarySchemesPage.tsx:18` | codebase-design | `invalidatePayrollQueries` مشتركة | T1.3 |
| 21 | `isAdministrativeJobTitle` (فكرة بتاعة الموظفين) قاعدة في الرواتب، والوقود بيستوردها من هناك | `frontend/modules/salaries/lib/salaryUtils.ts`؛ بتستخدمها `fuel/types/fuel.types.ts:2` و`fuel/hooks/useFuelPage.ts:14` | codebase-design | نقل لـ `shared/lib/employeeVisibility.ts` | T2.3 |
| 22 | صفحة مخططات الرواتب في الإعدادات بتستورد 6 حاجات من موديول الرواتب، يعني هي فعلياً صفحة رواتب | `frontend/modules/settings/pages/SalarySchemesPage.tsx:18-37` | codebase-design | تتنقل لموديول الرواتب وتتربط من الإعدادات | T2.4 |
| 23 | `express-rate-limit` مستخدم في دالة Vercel ومش متعرّف في الـ package بتاع الـ root | `api/_requestGuard.js:3` | knip، fallow | إضافته لـ dependencies في الـ root | T0.1 |
| 24 | 5 ملفات اختبار عمرها ما بتتشغل، لأن مفيش سكربت npm بيناديها | `scripts/database/acl-remediation.test.mjs`، `create-schema-only-evidence.test.mjs`، `prepush-pending-attribution.test.mjs`، `schema-only-recovery.test.mjs`، `validate-backup-restore.test.mjs` | fallow | سكربت `test:db-scripts` | T0.1 |
| 25 | الخطوط جاية بـ `@import` من Google جوه CSS، فبتمشي سلسلة من 4 خطوات قبل ما الخط يظهر، ووزن 300 مطلوب ومش مستخدم | `frontend/app/styles/index.css:12` | webperf | `<link>` في index.html أو استضافة ذاتية، وشيل وزن 300 | T6.4 |
| 26 | جدول الحضور من غير memo للصفوف ولا virtualization، فأي ضغطة أو حرف بيعيد رسم الجدول كله | `frontend/modules/attendance/components/MonthlyRecord.tsx:432-470` | webperf | صف عليه memo + `useDeferredValue` | T6.5 |
| 27 | `.limit(1000)` من غير صفحات، فلما الجدول يعدي 1000 صف التبويب هيعرض بيانات ناقصة من غير ما يقول | `frontend/services/violationService.ts:116` (بيستخدمه `RentalViolationChargesTab.tsx:78`) | webperf، code-review | `.range()` عن طريق `fetchAllPages` | T6.6 |
| 28 | دالة حساب راتب الموظف: cyc 49 و179 سطر، في ملف 1108 سطر | `frontend/modules/salaries/lib/salaryDomain.ts:482` (`buildEmployeeSalaryRow`) | fallow، clean-code-guard | تقسيمها لخطوات | — |
| 29 | مكوّن خلايا الراتب: cyc 55 وcog 67، منطق وعرض مع بعض | `frontend/modules/salaries/components/SalaryRowCells.tsx:66` | fallow، code-review | فصل المنطق عن العرض | — |
| 30 | **441 دالة فوق حد التعقيد** (89 critical و115 high). أبرزهم بعد اللي فوق: `inPageAudit` (`frontend/e2e/ui-review/inPageAudit.ts:37`، cyc 80)، `buildEmployeeDefaultValues` (`addEmployee.utils.tsx:209`، cyc 59)، `printReport` (`scripts/database/prepush-gate.mjs:554`، cyc 52)، `VehicleFormModal` (cyc 35)، `SalaryTableHeader` (cyc 34)، `UsersAndPermissions` (cog 60)، `Salaries` (cog 71) (A8) | القايمة كاملة في الملحق A8 | fallow health | التقسيم بالتدريج، والأولوية للبؤر الساخنة (A21) | — |
| 31 | 8 ثغرات متوسطة في الاعتماديات، كلهم جايين من exceljs ← archiver ← minimatch (ReDoS). **ممنوع `audit fix --force`** | `package-lock.json` | security-and-hardening | استنى تحديث exceljs؛ الخطر الفعلي قليل | — (تحديث exceljs) |
| 32 | ميزانية حجم الجافاسكريبت اترفعت كذا مرة، والفاضل منها 6KB بس، فأي حزمة جديدة هتكسر الـ CI | `scripts/check-frontend-bundle.mjs:9-30` | webperf | تحليل build بـ `ANALYZE=true` وتقليل الحد | T6.7 |
| 33 | **55 استعلام** `select('*')` أو `select()` من غير أعمدة، بيجيبوا بيانات زيادة ومنها بيانات شخصية (A13) | زي `frontend/services/advanceService.ts:66`، `employeeService.ts:340`، `salaryService.ts:584`، `leaveService.ts:212-243` | webperf | أعمدة محددة في مسارات القوايم | T6.6 |

## P3 — تنضيف وتلميع

| # | المشكلة | المكان | الأداة | الحل باختصار | في الخطة |
|---:|---|---|---|---|---|
| 34 | 3 خدمات صلاحيات ضحلة بتعمل حاجات شبه بعض | `frontend/services/permissionService.ts` (26 سطر)، `permissionsService.ts` (45)، `userPermissionService.ts` (104) | codebase-design | دمجهم (اتأجل قبل كده بسبب `vi.mock`) | Track F3 |
| 35 | 126 صفحة ومكوّن بينادوا الخدمات مباشرة من غير ما يعدّوا على الـ hooks | `frontend/modules/**/pages`، `**/components` | codebase-design | مراجعة واحدة واحدة، ونقل الـ mutations لـ hooks | — |
| 36 | `@tanstack/query-core` مستخدم في اختبار سيرفر ومش متعرّف | `server/lib/api-tests/dataApiRetryBudget.test.js:4` | knip، fallow | إضافته لـ devDependencies | T0.1 |
| 37 | اعتماديات زيادة في الـ root: `postcss` و`tailwind-merge` و`tailwindcss` متكررين مع الواجهة، و`override` لـ `postcss-selector-parser` مش بيطبق، و3 optionalDependencies بتاعة linux (اتأكد إن Vercel مش محتاجها) (A7) | `package.json:14-16,53-55,65` | knip، fallow | شيل اللي اتأكد إنه زيادة | T0.1، T2.5 |
| 38 | ملف يتيم محدش بيستورده خالص | `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts` | knip، fallow | مسح | T2.5 |
| 39 | مكوّن مستخدم في الاختبارات بس | `frontend/shared/components/ui/bento-grid.tsx` | knip (production) | مسح أو توثيق | T2.5 |
| 40 | `orderService.getAll` محدش بيناديها، وعليها `.limit(1000)` | `frontend/services/orderService.ts:~158-164` | webperf، grep | مسح | T2.5 |
| 41 | `resetTimer` دالة في كلاس محدش بيستخدمها | `frontend/shared/lib/session/sessionManager.ts:106` | fallow | مسح | T2.5 |
| 42 | **164 export و75 type محدش بيستخدمهم** (A3، A4). أكتر الملفات: `MotorcycleInventoryRow.tsx:22-49` (11، 92% ميت)، `EmployeeTableFilters.tsx:21-188` (7، 88%)، `server/lib/telegram/controlCenter.js:194-246` (5)، `telegram/operations.js:61-139` (3)، `date-picker-range.tsx:32-61` (5) | القايمة كاملة في A3 وA4 | knip، fallow | شيلهم بعد `--trace` | T2.5، T5.9 |
| 43 | دوال داخلية متصدّرة بس عشان الاختبارات توصلها | `server/lib/telegramRiderSelfService.js:1637` (`telegramRiderInternals`)، `server/lib/telegramFuelImport.js:438` (`telegramFuelImportInternals`) | codebase-design، fallow | تتحول لموديولات صغيرة ليها اختباراتها | T5.9 |
| 44 | نفس الحاجة متصدّرة بأكتر من اسم أو في أكتر من مكان: `AppRole` (`authService.ts:38` و`usePermissions.ts:192`)، `BestEmployeeResponse`، `employeeCitySummary`، `getDaysInMonth`، `ErrorBoundary\|default`، `loadExcelJS\|loadXlsx` (A5) | الملحق A5 | knip، fallow | اسم واحد ومكان واحد | T2.6 |
| 45 | **159 مجموعة كود متكرر** (2.96%). أبرزهم: الحذف الجماعي 8 مرات، دالة تطبيع النص في 7 ملفات (`employeeArabicTemplateImport.ts:52`، `employeeUtils.ts:21`، `orderService.ts:79`، `chunkLoadRecovery.ts:5`، `employeeTierExcel.ts:77`، `salaryValidation.ts:4`، `text.ts:9`)، `riderBatchReport.ts:86-107` ≈ `violationNoticeReport.ts:80-101`، `SalaryTableFooter.tsx:34-50` ≈ `SalaryTableHeader.tsx:40-51` (A9) | القايمة كاملة في A9 | fallow dupes | دمج اللي بيعبّر عن نفس المعلومة بس | T3.3 |
| 46 | **216 قيمة Tailwind مكتوبة بإيد** بدل tokens. أكترهم: `border-[var(--ds-field-border)]` ×18، `bg-[var(--ds-field-bg)]` ×16، `min-h-[22px]` ×13، `max-h-[90vh]` ×12، `h-[38px]` ×10 (A10) | القايمة كاملة في A10 | fallow styling | tokens بأسماء في `tailwind.config.js` | T4.5 |
| 47 | 41 كلاس CSS محدش بيستخدمه، أغلبهم من التصميم القديم الممنوع (glass وglow وhover-lift): `.glass-card`، `.ambient-glow-orb`، `.card-lift`، `.bg-noise`، `.ds-btn*`، `.metric-card`، ... | `frontend/app/styles/components.css:556,583,677` وغيرهم | fallow styling | مسح (إلا `no-print`/`print-*`) | T2.5، T4.7 |
| 48 | `components.css` فيه 44 `!important` من 344 تعريف، و28 قاعدة فاضية، و43 selector معقد | `frontend/app/styles/components.css` | fallow styling | تنضيف | T4.7 |
| 49 | من 109 متغير CSS، فيه 57 محدش بيستخدمهم، و2 بيتستخدموا ومش متعرّفين | `frontend/app/styles/index.css`، `components.css` | fallow styling | مسح الزيادة وتعريف الناقص | T4.7 |
| 50 | أحجام الخط مكتوبة بـ rem وpt وpx مع بعض | ملفات CSS وقوالب الطباعة | fallow styling | rem بس (إلا الطباعة) | T4.7 |
| 51 | 106 نص فيهم `...` بدل `…` (A12) | زي `frontend/app/i18n/index.ts:14,16,78,82,173,323` | web-design-guidelines | تبديل حذر (من غير PowerShell) | T4.6 |
| 52 | صورة من غير `width`/`height`، فالصفحة بتتنطط وهي بتحمّل | `frontend/modules/settings/components/ProjectSettings.tsx:398` | web-design-guidelines | إضافة الأبعاد | T4.6 |
| 53 | "تذكرني" متعلّم عليها من الأول في صفحة الدخول (مشكلة على الأجهزة المشتركة) | `frontend/modules/auth/pages/LoginPage.tsx` | playwright-cli | قرار D5 | — (D5) |
| 54 | 46 كلاس `slate-*` قديم جنبهم `dark:` زيادة ملهاش لازمة (مربوطين بالـ tokens، فمش مخالفة ألوان) + 24 تنبيه `raw-palette` من ui-audit | `frontend/modules/settings/components/TelegramRequestsTable.tsx:109-121`، `TelegramCampaignsPanel.tsx`، `TelegramBotInspectorModal.tsx`، `EmployeeKPIs.tsx` | frontend-ui-engineering، audit:ui | tokens دلالية | T4.5 |
| 55 | ui-audit (info): 86 شبكة أعمدة ممكن ماتنهارش لعمود واحد تحت 768px، و42 "تلات كروت متساوية" (ممنوعة في DESIGN.md القسم 5)، و9 `animate-pulse`، و1 `z-index` مكتوب بإيد (A11) | القايمة كاملة في A11 | audit:ui | مراجعة كل حالة (فيه منهم مبرر) | — |
| 56 | 129 مكوّن أطول من 200 سطر (A19) | أكبرهم `SalarySlipTelegramSendPanel.tsx` (699) | frontend-ui-engineering | تقسيم وقت التعديل | — |
| 57 | 40 استخدام لـ `rounded-2xl`/`rounded-3xl`، وDESIGN.md بيقول نصف قطر الكروت 12px (A17) | زي `frontend/modules/auth/components/LoginVisual.tsx:78` | frontend-ui-engineering | مراجعة: مش كله غلط | — |
| 58 | 38 لون hex مكتوب جوه tsx، أغلبهم في قوالب الطباعة (مسموح) (A16) | `VehicleReportPage.tsx` (18)، `VehicleReportsTab.tsx` (12)، `AdvancePrintSlip.tsx` (7)، `ShiftsTab.tsx` (1) | grep | مراجعة اللي برة الطباعة | — |
| 59 | 7 أماكن في الخدمات بتقفل قاعدة `no-explicit-any` (A15) | زي `frontend/services/leaveService.ts:24` | code-review | types حقيقية | T4.2 |
| 60 | الاختبارات بتطبع 543 تحذير `act(...)` و327 كتلة stderr، فبتخبي أي تحذير حقيقي | أكترهم `AuthProvider` (16)، `LeaveTicketFields`، `LeaveRequestDialog` | code-review (vitest) | لف التحديثات بـ `act`/`waitFor` | T4.8 |
| 61 | حزمة Sentry Replay بتتحمّل في كل جلسة | `frontend/app/main.tsx:52` | webperf | تأجيلها لـ `requestIdleCallback` | T6.8 |
| 62 | أي تعديل في جدول الرواتب بيعيد رسم كل الصفوف الظاهرة | `frontend/modules/salaries/components/SalaryTable.tsx:476-486` | webperf | props لكل صف بدل state مشترك | T6.8 |
| 63 | 16 "ترابط خفي": ملفات بتتعدل مع بعض دايماً من غير ما يكون بينهم استيراد. مثلاً `telegramService.ts` (13 كوميت، 63%)، `routesManifest.ts`، `requestValidation.js`، `MaintenanceLogsTab.tsx` (A20) | القايمة كاملة في A20 | fallow health | خلّي الاعتماد صريح أو اجمع المنطق | — |
| 64 | أدوات ووثائق ناقصة: مفيش PRODUCT.md (impeccable)، و`.graphifyignore` ناقصه `.agents/` و`.design/` و`supabase/migrations/`، ومفيش اختبار عقد للتركيز (`focusContract`) زي اختبارات التباين والخطوط | الـ root، `frontend/app/styles/` | impeccable، graphify | `$impeccable init` (قرار D6)، تحديث الملف، اختبار تركيز | T0.2، T1.1 (+D6) |

---

## مشاكل المراجعة المعمارية (65–103)

المصدر: `improve-codebase-architecture`. التفاصيل والرسومات في [raw/06-architecture-deepening.md](raw/06-architecture-deepening.md) وفي تقرير HTML.
عمود "المرشح" بيشاور على المرشح المعماري اللي بيحل المشكلة (S = سيرفر، F = واجهة).

### P1

| # | المشكلة | المكان | المرشح | الحل باختصار | في الخطة |
|---:|---|---|---|---|---|
| 65 | **الرواتب ممكن تتعرض بأرقام قديمة.** حفظ السلف مابيمسحش أي مفتاح كاش للرواتب، مع إن سياق الرواتب فيه السلف. وحفظ الطلبات مابيمسحش `preview`. كل مكان بيمسح مفاتيح مختلفة، وفيه تعليقين "FIX C3/C4" بيأكدوا إن ده حصل قبل كده | `frontend/modules/advances/components/AdvanceInlineEntry.tsx:102`، `AdvanceTransactionsModal.tsx:51,68`، `hooks/useAdvanceTable.ts:184`، `orders/hooks/useSpreadsheetGrid.ts:73-86`، `services/salaryDataService.ts:63` | F1 | `payrollMonthChanged` واحدة في module الرواتب | T1.3 |

### P2

| # | المشكلة | المكان | المرشح | الحل باختصار | في الخطة |
|---:|---|---|---|---|---|
| 66 | `/find` في جروب الأدمن على بوت المناديب بيرجّع **رقم الهوية والجوال**، ومحمي بـ chat id بس. نفس البيانات في بوت العمليات محتاجة actor + صلاحية `operations.riders.search` | `server/lib/telegramRiderSelfService.js:1996-1997`، `telegramWebhook.js:505-509`، `telegram/operations.js:177` | S4 | فحص actor + capability واحد للسطحين (قرار D7) | T5.6 |
| 67 | الموافقة على طلب مندوب ليها قاعدتين صلاحيات: تليجرام بيستخدم الصلاحية الفعلية، واللوحة بتستخدم الصفوف الصريحة بس | `server/lib/telegram/actors.js:244` قدام `server/lib/domains/telegram.js:125-134` | S2 | `reviewRiderRequest` واحدة | T5.5 |
| 68 | الموافقة من اللوحة مابتشيلش أزرار الموافقة/الرفض من رسالة الجروب، فالأزرار تفضل شغالة | `server/lib/telegramWebhook.js:631-647` (تليجرام بس) | S2 | `reviewRiderRequest` بتحدّث رسالة الجروب | T5.5 |
| 69 | أي أمر لوحة يعدّي التحقق وملوش فرع **بيبعت رسالة تليجرام** بدل ما يرجع خطأ | `server/lib/domains/telegram.js:1575` | S5 | جدول actions، والأمر المجهول يرجع 400 | T5.8 |
| 70 | `sendReservedAlert` بيعلّم أي خطأ "فشل"، حتى لو مش متأكدين إن الرسالة ماتبعتتش، فلو الـ cron اشتغل تاني ممكن نفس التنبيه يتبعت مرتين | `server/lib/telegramRiderSelfService.js:1497` | S1 | نتيجة "مش متأكد" (ambiguous) واضحة | T5.4 |
| 71 | 2 من 3 أماكن بتنزّل ملفات من تليجرام من غير timeout | `server/lib/telegramFuelImport.js:135`، `telegramRiderSelfService.js:1681` | S1 | `downloadFile` واحدة في `core/client.js` | T5.1 |
| 72 | 4 طرق للإرسال، و4 جداول لسجل التسليم، و3 طرق مختلفة للتبديل في الاختبارات (`fetchImpl` و`callBot` و`globalThis.fetch`) | `telegramWebhook.js:252`، `domains/telegram.js:318,352`، `domains/telegramSalarySlips.js:299,311`، `operations.js:113`، `executive.js:119`، `telegramRequestAuthorization.test.js:169`، `telegramAudience.test.js:111` | S1 | `telegram/outbound/` | T5.4 |
| 73 | seam الصلاحيات الجاهز محدش بيستخدمه غير الاختبارات (تعليقه بيقول "T2 migrates onto this" ومحصلش) | `server/lib/telegram/core/authorization.js:129,160,241` | S3 | توصيله في محادثة المندوب | T5.7 |
| 74 | "المندوب ده مؤهل؟" بيتقرر في 7 أماكن. ملف استيراد الوقود ناسخ `employeeVisibility` بإيده: الوقود بيستبعد `terminated` والـ webhook لأ | `server/lib/telegramWebhook.js:423,481`، `domains/telegram.js:599,706,827`، `domains/telegramSalarySlips.js:151`، `core/authorization.js:136`، `telegramFuelImport.js:148-163` | S3 | قاعدة أهلية واحدة | T5.7 |
| 75 | الصلاحيات على السيرفر ليها 4 تطبيقات مختلفة، فنفس المستخدم ممكن ياخد إجابات مختلفة | `server/lib/domains/ai.js:233`، `admin.js:154-184`، `telegram/actors.js:226-270`، `domains/telegram.js:166-192`، `payrollRole.js:9` | S6 | `permissions.can` بـ adapter-ين | Track S6 (قرار D8) |
| 76 | **باج:** "أقل مندوب في الشهر" بيعرض المندوب رقم 20 في الأحسن (`topPerformers.at(-1)`) بدل `lowPerformers[0]`. والمفتاح `['performance-dashboard', …]` مكتوب بإيد في 4 أماكن | `frontend/services/performanceService.ts:255-256,281`، `dashboard/pages/DashboardPerformancePage.tsx:45,60`، `attendance/components/MonthlyRecord.tsx:199`، `orders/hooks/useSpreadsheetGrid.ts:83` | F5 | تصليح السطر + مفتاح واحد | T1.4 |
| 77 | حساب الشهر inline 33 مرة. فيه أماكن بتعد الشهور من 0 وأماكن من 1. و"الأيام اللي فاتت" ليها 3 تطبيقات، والـ engine مابيقفلش على طول الشهر | `frontend/modules/dashboard/lib/performanceEngine.ts:349-367`، `DashboardTargetPacingCard.tsx:41-46`، `DashboardFleetCommitmentCard.tsx:382-392`، `finance/pages/FinancePage.tsx:126-127`، `attendance/pages/AttendancePage.tsx:45,96` + نسخ الخدمات | F2 | module شهر واحد | T3.1، T3.2 |
| 78 | قوالب الأدوار مكتوبة في الواجهة وفي قاعدة البيانات واتفرقوا قبل كده. حفظ المصفوفة ~23 upsert مش ذري. وتغيير الدور بيعدّي من غير `permissionService` | `frontend/shared/hooks/usePermissions.ts:27-153`، `settings/lib/usersAndPermissions.ts:270-295`، `settings/components/UsersAndPermissions.tsx:261`، `shared/lib/permissionUpserts.ts:5-27` | F3 | مصدر واحد + RPC ذري | Track F3 (قرار D9) |
| 79 | التنبيهات بتتترجم جوه `queryFn` والمفتاح مفيهوش اللغة، فلما تغير اللغة التنبيهات تفضل بالقديمة. وقايمة "ساب الشركة" فيها 6 حالات قدام 2 في `employeeVisibility` | `frontend/shared/lib/alertsBuilder.ts:46-49,219,348-389`، `shared/lib/queryKeys/alerts.ts:9-10`، `shared/lib/employeeVisibility.ts:13` | F4 | الـ builder يطلّع حقائق | T4.3 |
| 80 | ترحيل المصاريف: الصفحة بتكرر فحص قاعدة البيانات، وتسمية الشهر بتتبعت بلغة اللي ضغط | `frontend/modules/finance/pages/FinancePage.tsx:97-150` | F6 | الاعتماد على الـ RPC بس + لغة ثابتة | T4.4 |
| 81 | sorter عام بيعيد ترتيب صفوف `<tr>` اللي React بيملكها مباشرة في الـ DOM، وبيقارن بالنص المعروض | `frontend/shared/components/table/GlobalDataTableSorting.tsx:62-63,96`، `app/App.tsx:203` | F7 | الترتيب بالقيمة جوه الجدول المشترك | Track F7 |
| 82 | بعد ما تعمل طلب إجازة جديد، الطلب ممكن مايظهرش في تبويب الطلبات لحد 5 دقايق (بيتعمل refetch للأرصدة بس) | `frontend/modules/leaves/pages/LeavesPage.tsx:211-213`، `leaves/components/LeaveRequestsTable.tsx:50` | — | invalidation لمفتاح الطلبات | T1.5 |
| 83 | قايمة الكاش اللي بتتمسح بعد استيراد الموظفين مكتوبة بإيد (20 جذر)، وناقصها leaves وfinance وwallet وviolations وtreasury_* وshifts | `frontend/modules/employees/lib/queryKeys.ts:4-25` | — | إكمال القايمة + اختبار | T1.6 |
| 84 | تغيير حالة الموظف مابيحدّثش الحاجات المعتمدة عليها، مع إن الحالة بتحدد مين يظهر في شهر الرواتب | `frontend/modules/employees/hooks/useEmployeeTable.ts:149-176` | F1 | نداء `payrollMonthChanged` + `refreshDependentQueries` | T1.3 |
| 85 | تاريخ الخروج بيتحفظ في `probation_end_date`، والتنبيهات بتبني "نهاية فترة التجربة" من نفس الحقل | `frontend/modules/employees/hooks/useEmployeeTable.ts:157-159`، `shared/lib/alertsBuilder.ts:342` | — | قرار بيانات (D10) | — |
| 86 | `handleAddRow` لو فشل بيسيب promise rejection من غير ما حد يمسكه. والتصنيفات `'إيرادات'`/`'مصاريف'` محفوظة كنص عربي ثابت | `frontend/modules/finance/pages/FinancePage.tsx:107-118` | — | try/catch زي `saveEdit` | T4.4 |
| 87 | ملفات بتتعدل كتير ومن غير أي اختبار: `useSpreadsheetGrid`، `useSalaryData`، `useSalaryActions`، `useSalaryIO`، `useTreasury`، `SalariesPage`، `LeavesPage`، `AdvanceInlineEntry`، `ShiftsTabWrapper`. ومفيش غير 18 ملف اختبار بيتأكدوا من `invalidateQueries` | `frontend/modules/...` | F1 | اختبارات على الـ interface الجديد | T1.3 + كل مهمة |

### P3

| # | المشكلة | المكان | المرشح | في الخطة |
|---:|---|---|---|---|
| 88 | اسم كل أمر في لوحة تليجرام مكتوب في 4-5 أماكن (الواجهة، zod، خريطة الصلاحيات، الـ if-chain، controlCenter) | `frontend/services/telegramService.ts`، `server/lib/requestValidation.js:171`، `domains/telegram.js:46,160,1486-1490`، `controlCenter.js:261-282` | S5 | T5.8 |
| 89 | `handlers.js` بيعدّي الكلام بس، وبيصدّر دالتين للاختبارات بس. قايمة المسارات العامة مكتوبة مرتين، وكل ملف api بيفحص الـ method لوحده | `server/lib/handlers.js`، `server/index.js:82`، `api/_lib.js:163`، `api/telegram-webhook.js:2` | S7 | Track S7 |
| 90 | Express عليه حد عام 1000 طلب/15 دقيقة وVercel مفيهوش. وأرقام الـ rate limit مكتوبة inline في كل مكان (300/60، 20/60، 5/60، 5/300) | `server/index.js:62-68`، `domains/telegram.js:1620`، `telegramWebhook.js:839,935`، `operations.js:160` | S7 | Track S7 |
| 91 | رسايل للمناديب بنص عربي ثابت برة كتالوج الرسايل | `server/lib/telegramWebhook.js:476,486` | S3 | T5.7 |
| 92 | اللغة بتتختار بـ ternary inline بدل `resolveTelegramLocale` | `server/lib/telegram/simulator.js:58`، `executive.js:145` | — | T5.7 |
| 93 | دالة "النهارده/الشهر بتوقيت الرياض" مكتوبة 5 مرات في السيرفر | `server/lib/telegramRiderSelfService.js:329`، `telegram/alerts.js:76,112`، `executive.js:44`، `telegramFuelImport.js:28` | F2 | T5.2 |
| 94 | `chat_id` بيتحفظ String في مكان، والمكان التاني بيقول إن العمود BIGINT ويستخدم Number | `server/lib/telegramRiderSelfService.js:1427` قدام `domains/telegram.js:383` | S1 | T5.4 |
| 95 | `parseImportCommandText` متصدّرة مرتين: لوحدها وجوه `telegramFuelImportInternals` | `server/lib/telegramFuelImport.js:53,438` | — | T5.9 |
| 96 | كونسول الأدمن في بوت المناديب فيه نص الإحصائيات 3 مرات والبحث مرتين | `server/lib/telegramWebhook.js:693,727,784,766,827` | S4 | T5.6 |
| 97 | 6 من 8 مفاتيح كاش للإجازات مفيهمش user id (الـ `queryClient.clear()` عند الخروج بيقلل الخطر) | `frontend/modules/leaves/components/LeaveRequestsTable.tsx:50`، `LeaveLedgerDrawer.tsx:72`، `OpeningBalanceImport.tsx:53`، `hooks/useLeaveRequestData.ts:21,40,49` | — | T1.5 |
| 98 | `useSpreadsheetGrid` ناسخ مفاتيح `ordersQueryKeys` بإيده، و`useTreasury` بيبني المفاتيح inline حوالي 25 مرة | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:75-80`، `finance/hooks/useTreasury.ts` | F1 | T1.3، T4.4 |
| 99 | `useEmployeeActions` بياخد 20 parameter، منهم 10 setters، فالـ interface قد التنفيذ | `frontend/modules/employees/hooks/useEmployeeTable.ts:71-92` | — | — |
| 100 | فحص `netSalary < 0` مستحيل يتحقق (الصافي أقل حاجة صفر). والنوع في السطر 31 مكتوب بإيد | `frontend/modules/salaries/components/SalaryRowCells.tsx:31,245`، `lib/salaryDomain.ts:858` | — | T4.1 |
| 101 | "المتبقي = الصافي − التحويل" محسوب في 3 أماكن | `frontend/modules/salaries/components/PayslipModal.tsx:74`، `lib/buildBatchSlipHTML.ts:33`، `hooks/useSalaryTable.ts:11` | — | T4.1 |
| 102 | `DataTableActions` اسم تاني لـ `TableActions` وبس | `frontend/shared/components/table/DataTableActions.tsx` | — | T2.6 |
| 103 | تعليقات قديمة لسه بتتكلم عن HeroUI اللي اتشال، ومنها تعليق قاعدة الـ focus العامة | `frontend/app/styles/index.css:333`، `modules/apps/components/AppCard.tsx:123`، `e2e/ui-review/inPageAudit.ts:91,155` | — | T0.2 |

---

## حاجات اتفحصت وطلعت سليمة (عشان تبقى عارف إنها اتشافت)

- typecheck وlint نضاف. 733 اختبار سيرفر و3954 اختبار واجهة كلهم نجحوا.
- مفيش أسرار في الريبو، والتوكنات اللي في الاختبارات وهمية.
- webhook تليجرام بيقارن السر بـ `timingSafeEqual`، وCORS سياسة واحدة مشتركة.
- `dangerouslySetInnerHTML` = 0، و`transition-all` = 0، و`div/span` فيهم onClick = 0، و`onPaste` = 0، و`window.confirm` = 0.
- الخطوط Noto Sans/Kufi Arabic بس، والاتجاه RTL/LTR بيتقلب صح، ومفيش scroll أفقي على الموبايل.
- كل المسارات lazy، وexceljs وjspdf بيتحمّلوا وقت الحاجة، وجدول الرواتب عليه virtualization.
- الـ 5 أماكن اللي فيهم `catch {}` فاضي كلهم ليهم مبرر.
- `enforceEarlyRequest` بيتنادى مرتين في Express (`server/index.js:75` و`api/_lib.js:76`)، لكنه مش ضار، لأن الحارس بيتخطى الطلب اللي اتقبل قبل كده (`api/_requestGuard.js:99`).

## اللي ماتفحصش (ممكن يبقى فيه مشاكل تانية)

- **الصفحات الداخلية في المتصفح:** محتاجة تسجيل دخول (قرار D2).
- **حوار التفاصيل (grilling) بتاع `improve-codebase-architecture`:** المراجعة نفسها خلصت، لكن الـ skill بيستنى تختار مرشح عشان يدخل في التفاصيل معاك.
- **قياس أداء حقيقي** (Lighthouse/CrUX): الفحص كان من الكود بس.
- **قاعدة البيانات نفسها** (السياسات والـ migrations): برة نطاق الفحص ده.

---

## حالة الإصلاح (تحديث بعد تنفيذ المرحلة 0 و1)

اتنفذت بطريقة subagent-driven: وكيل منفّذ بيكتب الاختبار الأول ويشوفه بيفشل، وبعدين وكيل مراجع مستقل. الكوميتات على الفرع `claude/skills-audit-52753a`، ولسه ماتعملش push.

| المشكلة | الحالة | الكوميت |
|---|---|---|
| #1 التركيز على الأزرار والـ toggles | ✅ اتصلحت (اختبار متصفح فاتح وداكن) | `b5917285`، `d9adb479` |
| #2 التركيز على حقول النص | ✅ اتصلحت، وحالة الخطأ بتحافظ على الحد الأحمر | `7f798cfc`، `b7e2b4b0` |
| #13 placeholder الدخول + قواعد ui-audit | ✅ اتصلحت، وقاعدتين جداد بيمنعوا رجوعها | `600d18ba` |
| #65 الرواتب بأرقام قديمة، و#20، و#84 | ✅ اتصلحت (حفظ وحذف السلف وتغيير حالة الموظف بيحدّثوا الرواتب) | `503c13c0` |
| #76 باج "أقل مندوب في الشهر" | ✅ اتصلحت | `e7988adf` |
| #82، #97 طلبات الإجازة ومفاتيح الكاش | ✅ اتصلحت | `eeffa217` |
| #83 كاش استيراد الموظفين | ✅ اتصلحت | `6eeaa4ba` |
| #23، #24، #36 اعتماديات واختبارات يتيمة | ✅ اتصلحت (46 اختبار بقوا بيتشغلوا في الـ CI) | `3077b9ff` |
| #103 تعليقات HeroUI القديمة + `.graphifyignore` | ✅ اتصلحت | `b43e4d62` |
| #3 CSP | ⏸ واقفة على D1 (دومينات الإنتاج والمعاينة) | — |

**الأرقام بعد التنفيذ:** اختبارات السيرفر 733 ✔، اختبارات الواجهة 3964 ✔ (كانت 3954)، اختبارات `ui-audit` 19 ✔، `typecheck` و`lint` نضاف، و`audit:ui` رجع من 22 تحذير لـ 20 (وفضل error واحد في `SummaryMetricCard.tsx:44` ده بتاع T4.5).

### مشاكل جديدة طلعت من مراجعة التنفيذ

| # | الخطورة | المشكلة | المكان |
|---:|---|---|---|
| 104 | P2 | **الرواتب لسه ممكن تفضل قديمة لحد 5 دقايق** لما يتغير حاجة بتدخل في حساب الراتب غير السلف والطلبات: الحضور، والوقود، وخصومات خارجية معتمدة، وتعديل بيانات الموظف (المدينة، الراتب الأساسي، ربط المنصات). `getMonthlyContext` بيقرا كل ده، لكن مفيش حد بينادي `payrollMonthChanged` بعد الكتابة فيهم. الحضور بيتحدّث بس لو صفحة الرواتب مفتوحة (realtime) | `frontend/services/salaryDataService.ts`، `frontend/modules/attendance/**`، `modules/fuel/**`، `modules/employees/hooks/useEmployeeTable.ts` |
| 105 | P3 | قاعدة lint بتمنع استيراد `salaryQueryKeys` برة موديول الرواتب مش شغالة على `shared/**` و`services/**` (الـ lint مقفول عليهم). مفيش حد بيستورده هناك دلوقتي، لكن الحماية مش كاملة | `frontend/eslint.config.js` |
| 106 | P3 | `date-field.tsx` بيستخدم حلقة تركيز `ring-primary/40` (باهتة)، يستاهل فحص تباين | `frontend/shared/components/ui/date-field.tsx:80,134,168` |
| 107 | P3 | `badge` و`overflow-menu` و`pagination` بيستخدموا `focus:` مع `ring` بدل `focus-visible:`، فالحلقة بتظهر مع الضغط بالماوس كمان | `frontend/shared/components/ui/` |
| 108 | P3 | `SalaryActionsBar.tsx:165` فيه `focus-within:bg-background` على `Input`، وده ميت (مش بيشتغل على عناصر React Aria) | `frontend/modules/salaries/components/SalaryActionsBar.tsx:165` |
| 109 | P3 | `frontend/shared/components/ui/sonner.tsx:8-36` فيه تعليق طويل لسه بيشرح ليه التوست مش مبني على HeroUI، وفي حاجة تاريخية تستاهل تحديث | `frontend/shared/components/ui/sonner.tsx` |

**ملحوظة عن الخطة:** تصحيح مهم في T1.1، الخطة كانت بتقول استخدم `outline-hidden`، لكن في Tailwind 4.3.3 اللي عندنا ده كمان بيلغي الحلقة. النمط الصح `focus-visible:outline-2 focus-visible:outline-solid`، وده اللي اتطبّق، وقاعدة `focus-outline-v4` بقت بتمسك الاتنين (`outline-none` و`outline-hidden`).

### حالة المرحلة 2 (دورات واتجاه الاعتماد وكود ميت)

اتنفذت T2.1 لـ T2.6 بـ subagent-driven (منفّذ ثم مراجع مستقل لكل مهمة + مراجعة شاملة على أقوى موديل). الكوميتات من `8b20a778` لـ `0cf68ab7`.

| المشكلة | الحالة | الكوميت |
|---|---|---|
| #6 دورة الصلاحيات (hook ↔ lib) | ✅ اتصلحت، ودورات الاستيراد نزلت من 14 لـ 13 | `8b20a778`، `0cf68ab7` |
| #19 الخدمات بتستورد types من الموديولات | ✅ اتصلحت، وقاعدة lint بتمنعها حتى لـ type imports | `fb473db1`، `1e25b755` |
| #21 `isAdministrativeJobTitle` في الرواتب | ✅ اتنقلت لـ `employeeVisibility.ts` | `3ab27d5a` |
| #22 صفحة مخططات الرواتب في الإعدادات | ✅ اتنقلت لموديول الرواتب | `38bc3c80` |
| #39، #40، #41 (`bento-grid` و`orderService.getAll` و`resetTimer`)، وجزء من #37 و#42 و#47 | ✅ اتمسحوا بعد إثبات إنهم ميتين | `feb9c93f` |
| #38 `maintenanceStoredLabels.ts` | ⏸ فضل، وواقف على قرار i18n منك (#110 تحت) | — |
| #44، #102 exports متكررة و`DataTableActions` | ✅ اتصلحت (`duplicate_exports` = 0) | `d31a5a5a`، `3545c838` |

**الأرقام بعد المرحلة 2 (اتأكدت منها بنفسي على HEAD):** اختبارات السيرفر 733 ✔، اختبارات الواجهة 3962 ✔ (نزلت 3 لأن اختبارات `bento-grid` اتمسحت مع الملف)، `typecheck` و`lint` نضاف، `audit:ui` 1 error · 20 warning · 156 info (كان 162 info)، و`unused_exports` نزلت من 164 لـ 141.

**مهم:** كوميت `feb9c93f` اتعمل بـ `--no-verify` **مرة واحدة بإذنك**، لأن هوك الـ pre-commit ماكانش بيشتغل وقتها (git مش قادر يشغّل git تاني على الجهاز). فحص eslint بتاع الهوك اتشغّل يدوي على الملفات المتجهّزة وطلع نضيف، والمراجع الشامل أكد إن الهوك كان هيعدّي. باقي الكوميتات عدّت على الهوك عادي.

### مشاكل ومتابعات جديدة من تنفيذ المرحلة 2

| # | الخطورة | المشكلة | المكان |
|---:|---|---|---|
| 110 | P3 ✅ اتقفلت بقرارك (2026-11-03): الملف يفضل وفوقه تعليق يشرح ليه موجود | `maintenanceStoredLabels.ts` مفيش حد بيستورده، لكن علامات `tlKey` اللي فيه هي اللي مخلّية 7 مدخلات في `literalCatalog` "مستخدمة" واختبار `literals.test.ts` بيعتمد عليها. مسحه ممكن يضيّع ترجمات إنجليزي لقيم الصيانة المخزّنة بالعربي. القرار: نحافظ على الترجمات بطريقة تانية ونمسح الملف، ولا نسيبه | `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts` |
| 111 | P3 | بعد مسح الـ override بتاع `postcss-selector-parser` (كان باتش أمني، ومفيش حاجة بتعتمد عليه دلوقتي)، لو أي حزمة جديدة سحبت نسخة قديمة مفيش حاجة بتثبّتها على 7.1.6. يتضاف فحص `npm audit` في مهمة الاعتماديات الجاية | `package.json` |
| 112 | P3 | تأكيد لـ #105: الأنماط الأساسية بتاعة `no-restricted-imports` (أيقونات lucide بس، ومنع axios/swr/redux، وقاعدة `../../*`) مش شغالة على ملفات `shared/**` و`services/**`. الحل: إضافة `...baseRestrictedImportPatterns` لقاعدتين `@typescript-eslint/no-restricted-imports` في `eslint.config.js` (حوالي :291 و:315) | `frontend/eslint.config.js` |
| 113 | P3 | `date-picker-range.tsx` فيه نسخة `getDaysInMonth` مطابقة لنسخة `orders/lib/dateMonth.ts`. اتساب لأن `shared/` ممنوع يستورد من `modules/`. هتتحل مع `businessMonth` في T3.1 | `frontend/shared/components/ui/date-picker-range.tsx:57` |
| 114 | عملية | هوك `pre-commit` عطل فترة على الجهاز (git مش قادر يشغّل git). لو رجع، اتأكد من سياسة Application Control (نفس الحاجة اللي حجبت knip 6 قبل كده) | الجهاز |

---

### حالة المرحلة 3 (وحدة شهر العمل والتكرار)

اتنفذت T3.1 لـ T3.3 بـ subagent-driven (منفّذ ثم مراجع مستقل لكل مهمة، وجولة تصحيح في T3.3، ومراجعة شاملة على أقوى موديل، ودفعة تنضيف واحدة). الكوميتات من `ae729129` لـ `82b0b5dd`.

| المشكلة | الحالة | الكوميت |
|---|---|---|
| #15 حساب الشهر متكرر 9 مرات ومن غير تحقق قبل الحذف | ✅ اتصلحت: وحدة `businessMonth` واحدة بتحقق صارم، وكل الخدمات بتمر عليها | `ae729129`، `ef4f5d7d` |
| #77 حساب الشهر inline 33 مرة (الأيام اللي فاتت 3 تطبيقات) | ✅ اتصلحت (الأساس): الـ engine والكارتين على `monthPacing` واحدة بتوقيت الرياض | `ef4f5d7d` |
| #45 كود متكرر: الحذف الجماعي ودالة تطبيع النص | ✅ اتصلحت (الأبرز): `deleteDailyOrdersInMonth` واحدة، و`toCellText` واحدة بدل 5 نسخ | `d8f1bfc7`، `98233d8a` |
| #113 `getDaysInMonth` المتكررة في `date-picker-range` | ✅ اتقفلت (الـ export اتشال والدالة بقت داخلية) | `82b0b5dd` |

**الأرقام بعد المرحلة 3 (اتأكدت منها بنفسي على HEAD):** اختبارات السيرفر 733 ✔، اختبارات الواجهة 4005 ✔ (426 ملف، كانت 3962)، `typecheck` و`lint` نضاف، `audit:ui` 1 error · 20 warning · 156 info، دورات الاستيراد 13، `duplicate_exports` = 0، والتكرار نزل من 2.96% لـ 2.80% (159 مجموعة نسخ بقت 142). ومفيش ولا نسخة من `new Date(...,0).getDate()` متبقية في الخدمات.

**مهم: تغيير سلوك واحد مقصود ومعتمد.** في شاشة لوحة الأداء، لما تفتح **شهر مستقبلي**، كارت الـ pacing وكارت التزام الأسطول بقوا بيعرضوا 0 يوم فات و0% تقدم و0 متوقع لحد النهارده (كانوا بيعرضوا الشهر كله و100% والتارجت كامل). وكمان "النهارده" بقى يوم الرياض بدل توقيت الجهاز. المراجع الشامل أكد إنه صح ومقصود، وكل القسمة محمية من الصفر، وماحصلش أي تغيير في الشهر الحالي أو الماضي على جهاز بتوقيت الرياض.

**حماية جديدة في الحذف:** دالة حذف الطلبات الشهرية بقت بترفض أي فلتر فاضي، وأي id فاضي أو مسافات أو null، وأي شهر مش بصيغة `YYYY-MM`، **قبل** ما تلمس قاعدة البيانات. المراجع مسك إن النسخة الأولى كانت بتتجاهل id فاضي بصمت، وكان ده هيخلّي `deleteEmployeeAppMonth('', 'a1', m)` يمسح كل طلبات المنصة في الشهر. اتصلح بجولة تصحيح واتثبّت باختبارات.

### مشاكل ومتابعات جديدة من تنفيذ المرحلة 3

| # | الخطورة | المشكلة | المكان |
|---|---|---|---|
| 115 | P3 | "النهارده" محسوب بطريقتين: لوحة الأداء بقت على توقيت الرياض، وموديول الطلبات لسه على توقيت الجهاز. على جهاز بره الرياض قرب منتصف الليل الشاشتين ممكن يختلفوا في الشهر. يتحل بدالة "النهارده بتوقيت الرياض" واحدة في `businessMonth` | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:161`، `dateMonth.isPastMonth`، `OrdersSummaryTable.tsx:225-234`، `modules/apps/lib/appsModel.ts:113` |
| 116 | P3 | `appsModel.getMonthBounds` لسه بيحسب حدود الشهر وأيام الـ pacing بتوقيت الجهاز، فالشهر المستقبلي عنده لسه بيستخدم طول الشهر كله | `frontend/modules/apps/lib/appsModel.ts:110` |
| 117 | P3 | ``endOfMonth(new Date(`${m}-01`))`` بيتفسّر UTC فبيطلّع الشهر الغلط على أجهزة غرب UTC بس (الرياض سليم) | `frontend/services/dashboardService.ts:128,178,284,369`، `modules/fuel/hooks/useFuelPage.ts:60` |
| 118 | P3 | `pacingMonthKey` لما `monthYear` فاضي بتاخد الشهر الحالي بتوقيت الجهاز مش الرياض | `frontend/modules/dashboard/lib/performanceEngine.ts` |
| 119 | P3 | كارت الـ pacing بيكتب "الشهر انتهى" جنب "0 من N يوم" في الشهر المستقبلي. الصياغة قديمة بس بقت متناقضة أكتر، ويستاهل حالة "لسه ماابتدأش" | `frontend/modules/dashboard/components/DashboardTargetPacingCard.tsx:~102` |
| 120 | P3 | محلّلين متسامحين شبه بعض لصيغة `YYYY-M`: `normalizeMonthKey` في الـ engine وinline في `fuelAggregation.daysInMonthOf`. يتدمجوا في `tryParseMonthKey` في `businessMonth` | `performanceEngine.ts`، `fuelAggregation.ts` |
| 121 | P3 | `shiftMonth` مابتتأكدش إن `delta` عدد صحيح. مفيش حد بيبعت غير ±1 حالياً، فمفيش خطر فعلي | `frontend/shared/lib/businessMonth.ts` |
| 122 | P3 ✅ اتقفلت بقرارك (2026-11-03): نسيبها زي ما هي، السلوك مقصود | `orderService.safeUnknownText` سابتها لأنها بترجّع رسالة "خطأ غير معروف" بدل نص فاضي (سلوك مختلف عن `toCellText`). لو عايزهم واحد، لازم قرار عن الرسالة | `frontend/services/orderService.ts:80` |
| 123 | عملية | T3.3 اتكوميتت في كوميتين (المهمة + جولة التصحيح)، وقيد 9 في الخطة بيقول كوميت واحد لكل مهمة. يتعمل squash وقت الدمج لو القيد صارم | `d8f1bfc7` + `98233d8a` |

### حالة المرحلة 5 (تليجرام على السيرفر)

اتنفذت T5.1 لـ T5.9 بـ subagent-driven (منفّذ ثم مراجع مستقل لكل مهمة، وجولات تصحيح في T5.5 وT5.7، ومراجعة شاملة على أقوى موديل). الكوميتات من `c2051425` لـ `894aa398`.

| المشكلة | الحالة | المهمة |
|---|---|---|
| #43 / #95 ملف `telegramRiderSelfService.js` (2042 سطر) وbarrels التوافق | ✅ اتقسم لـ `telegram/rider|requests|operations|core|outbound|admin`، والـ barrel اتمسح | T5.3، T5.9 |
| #42 exports ميتة في `telegram/*` | ✅ صفر `unused_exports` في `server/lib/**` (كانت 163 على مستوى الريبو وبقت 105، ومفيهاش تليجرام) | T5.9 |
| دورات الاستيراد | ✅ 13 بقت **0** | T5.1 لـ T5.9 |
| #8 / #69 / #88 أمر مش معروف كان بيقع في إرسال رسالة مندوب | ✅ بقى 400 ومفيش حاجة بتتبعت، وجدول واحد `TELEGRAM_ACTIONS` (43 أمر) بالـ schema والصلاحية والـ runner | T5.8 |
| #66 / #96 كونسول الأدمن بيرد من غير صلاحية | ✅ `/find` محتاج حساب مربوط ونشط وصلاحية `operations.riders.search`، والهوية والتليفون مخبيين من غير صلاحية حساسة | T5.6 |
| #7 / #73 / #74 / #91 / #92 أهلية المندوب مكررة ونص عربي ثابت ولغة | ✅ قاعدة واحدة `authorizeRiderScope`، والـ `terminated` غير مؤهل، والنصوص في الكتالوج، و`resolveTelegramLocale` في الـ simulator والـ executive | T5.7 |
| قرار الطلب مكرر بين البوت واللوحة | ✅ دالة `reviewRiderRequest` واحدة وقاعدة صلاحية فعّالة واحدة | T5.5 |
| الإرسال بدون سجل موحد، ورد تليجرام الغامض كان بيتبعت تاني | ✅ `deliverOnce` بنتيجة `ambiguous`، ومفيش إعادة إرسال في نفس اليوم | T5.4 |

**الأرقام بعد المرحلة 5 (اتأكدت منها على HEAD):** اختبارات السيرفر 733 ← **828 ✔**، دورات الاستيراد 0، `processTelegramUpdate` تعقيده 12، وأكبر دالة تحت `rider/` 15، وملف `telegramWebhook.js` نزل من 1000+ لـ 533 سطر.

**تغييرات سلوك مقصودة ومعتمدة (محتاجة تعرفها):**
- **لوحة التحكم:** السوبر أدمن ومستخدمو دور admin من غير صف صلاحية صريح بقوا يقدروا يوافقوا/يرفضوا الـ 12 نوع طلب. الصف الصريح "ممنوع" لسه بيكسب على غيرهم.
- **تليجرام:** مراجع معاه صلاحية `attendance` بس بقى يقدر يوافق/يرفض أنواع الحضور التلاتة (check_in وcheck_out وattendance_correction). محدش خسر صلاحية كانت عنده.
- **المندوب `terminated`:** بقى مرفوض في رسايل البوت وتأكيد المخالفة (كان بيتخدم). الوقود زي ما هو.
- **كونسول الأدمن:** `/find` و`/search` و`/rider` بقوا بيطلبوا حساب مربوط وصلاحية. اللي مفيش له حساب مربوط (حتى لو في جروب الأدمن) بطّل يقدر يبحث.
- رد "غير مصرح" بقى ظاهر لمراجع خارج نطاق النوع، والمندوب الإنجليزي بقى بياخد ردود إنجليزية لتأكيد المخالفة، و`en-US` و`en-GB` في الـ executive بقوا إنجليزي.

### مشاكل ومتابعات جديدة من تنفيذ المرحلة 5

| # | الخطورة | المشكلة | المكان |
|---|---|---|---|
| 124 | P2 | ✅ **اتقفلت بقرارك (أ):** المندوب `terminated` (وكمان `absconded` في التنبيهات) مابقاش يستلم أي رسالة صادرة: البث والحملات وقسايم الرواتب وتنبيهات المخالفات، زي قاعدة البوت. اختبارات جديدة لكل مكان من التلاتة (831 ✔) | `outbound/audience.js`، `domains/telegramSalarySlips.js`، `rider/alerts.js` |
| 125 | P2 | **قرار منك:** لا يوجد مفتاح صلاحية `employees.view_sensitive` أصلاً. استخدمنا `employees.can_edit` كبديل مؤقت لإظهار الهوية والتليفون في `/find`. إضافة مفتاح حقيقي تحتاج migration | `telegram/operations/adminConsole.js:90` (`SENSITIVE_RIDER_DATA_PERMISSION`) |
| 126 | P2 | **قرار منك:** قالب الدور في الـ JS بيغطي `settings.admin` بس، وقالب قاعدة البيانات بيدّي `attendance.can_edit` لـ admin وhr. فمستخدم hr من غير صف صريح مرفوض في أنواع الحضور الـ 3 (أمان زيادة). تطابق قاعدة البيانات يوسّع الصلاحية | `telegram/actors.js:223-230` |
| 127 | P2 | أوامر الأدمن `/pending` و`/riders` (بتعرض chat ids) و`/stats` و`/import_km` و`/import_fuel` ورفع مستند الوقود لسه بتتحكم بمعرّف الشات بس، من غير حساب أو صلاحية | `operations/adminConsole.js:195-254`، `telegramFuelImport.js:89` |
| 128 | P2 | بوت العمليات (intent الموظف) بيعرض الهوية والتليفون لأي حد معاه `riders.search` من غير فحص الحساسية اللي في `/find`. وقرار D7(ب) (شيل الكونسول من بوت المناديب) لسه ماتنفذش | `telegram/operations.js`، `operations/readModels.js` |
| 129 | P2 | #68 لسه مفتوحة لمسار اللوحة: قرار من اللوحة مابيشيلش أزرار رسالة الجروب لأن مفيش مرجع محفوظ للإشعار (يحتاج عمود أو كتابة في سجل الإرسال، أي migration) | `requests/review.js` (`notice` اختياري) |
| 130 | P3 | `get_rider_requests` و`get_request_photo` بيعدّوا صفوف الصلاحية الصريحة بس، فالسوبر أدمن يقدر يقرر لكن مايقدرش يفتح الطابور في اللوحة | `domains/telegram.js:142-184` |
| 131 | P3 | الرد 5xx من تليجرام مع JSON فيه `ok:false` بيتعامل كفشل مؤكد، ممكن يكون غامض | `telegram/core/client.js:86` |
| 132 | P3 | صفوف التنبيه الغامضة (`delivery_state_unknown`) مفيش حاجة بتعرضها للمشغّل | `telegram/outbound/notificationLog.js` |
| 133 | P3 | `domains/telegram.js` لسه 1117 سطر (17 runner محقونين كـ `local` عشان مفيش دورة). يتنقلوا لـ `telegram/admin/` في مرحلة لاحقة | `server/lib/domains/telegram.js` |
| 134 | P3 | `formatNumber`/`formatDate` مكررين بسلوك مختلف شوية بين `rider/common.js` و`rider/orders.js`، و`actions.js` لسه بيستورد `configureTelegramRiderMenu` و`resolveTelegramWebhookOrigin` من ملف الـ entry (مكانهم `core/`) | `rider/orders.js:49`، `admin/actions.js:26` |
| 135 | P3 | تصغيرات: `controlCenter.executeControlCenterAction` بحث بدون `Object.hasOwn`، اختبار أسماء الواجهة في اتجاه واحد، تأكيد ضعيف في `notificationLog.test.js:69`، نص عربي ثابت لسه في `UNLINKED_KEYBOARD` و`/id` و`/inspect` وردود الكولباك، ومراجع قديمة لاسم الـ barrel في fixtures تاريخية | متفرقة |
| 136 | عملية | سلوك مقصود بدون تأكيد: تأخير رد الكولباك بتعديل رسالة الجروب (try/catch، جولة شبكة زيادة)، وكولباك `req:approve:` بمعرّف فاضي بقى يكمل للفرع التالي بدل رد "غير موجود" | `telegramWebhook.js`، `requests/catalog.js` |

### حالة المرحلة 4 (الصحة والتنضيف)

اتنفذت T4.1 لـ T4.8 بـ subagent-driven (منفّذ ثم مراجع لـ T4.2 وT4.5، ومراجعة المتحكم لـ T4.1 وT4.3 وT4.4 وT4.6، وجولة تصحيح في T4.5، ومراجعة شاملة على أقوى موديل). الكوميتات من `9732fe1d` لـ `eeb8043d` (وتصحيحات المراجعة الشاملة في كوميت لاحق).

| المشكلة | الحالة | المهمة |
|---|---|---|
| #100 / #101 قاعدة "المتبقي بعد التحويل" مكررة وفرع صافي سالب مستحيل | ✅ دالة `remainingAfterTransfer` واحدة، والفرع الميت اتشال (الصافي `Math.max(...,0)`) | T4.1 |
| #14 / #59 عقد RPC لوحة الأداء | ✅ مخطط zod صارم مطابق للـ SQL مفتاح مفتاح، والاختلاف بيرمي خطأ بدل لوحة فاضية | T4.2 |
| #79 التنبيهات بتفضل بلغتها القديمة بعد تغيير اللغة | ✅ اللغة بقت في مفتاح الاستعلام. (قرار D11 اتسجّل ثابت، ولا موظف جديد اتستبعد لأن الـ builder كان بيستبعد نفس الـ 6) | T4.3 |
| #80 / #86 / #98 المالية: الترحيل وإضافة الصف ومفاتيح الخزينة | ✅ الصفحة بتثق في نتيجة الـ RPC، والإضافة بتتعامل مع الفشل، و`treasuryQueryKeys` | T4.4 |
| #17 / #46 / #54 / #18 نتائج `audit:ui` وtokens الحقول | ✅ `audit:ui` بقى **0 error / 0 warning** (كان 1/20). tokens `border-field` و`bg-field-bg`. قرار D3: استثناء ظل الأعمدة الثابتة اتكتب في DESIGN.md §4 | T4.5 |
| #51 / #52 كتابة `...` وأبعاد الصورة | ✅ 106 نص (الملحق A12) + الصورة بقى لها أبعاد | T4.6 |
| #48 / #49 / #50 تنضيف CSS | ✅ جزئياً: شيلنا 7 متغيرات ميتة و4 `!important` وعرّفنا 2 ناقصين، وكل `!important` الباقي (45) جنبه سبب. القواعد "الفاضية" مش فاضية فعلاً (فيها `@apply` أو متغيرات)، فمتشالتش | T4.7 |
| #60 دوشة `act()` | ✅ مفيش ولا تحذير (اتأكدت بنفسي: 426 ملف و4026 اختبار)، الـ 543 القديمة اختفت من المراحل السابقة | T4.8 |

**الأرقام بعد المرحلة 4:** اختبارات السيرفر 831 ✔، اختبارات الواجهة 4026 ✔ في 426 ملف، `typecheck` و`lint` نضاف، `audit:ui` 0 error · 0 warning · 132 info.

**تغييرات سلوك:** (1) لو RPC لوحة الأداء رجّع شكل مختلف، اللوحة بتظهر خطأ مع زرار إعادة المحاولة بدل لوحة فاضية. (2) اسم الشهر المبعوت لترحيل المصاريف بقى بالعربي دايماً. (3) عناصر القوائم (select وmenu وautocomplete) بقى لها حلقة تركيز واضحة بلوحة المفاتيح. (4) سويتش `Switch` بقى يتحرك بمتغير اتجاه (`--dir-sign`) بدل margin.

### مشاكل ومتابعات جديدة من تنفيذ المرحلة 4

| # | الخطورة | المشكلة | المكان |
|---|---|---|---|
| 137 | P2 | مخطط RPC لوحة الأداء صارم، وماجرّبناهوش على قاعدة بيانات حية. أي تغيير مستقبلي في الـ SQL (مفتاح أو نوع) هيوقّف اللوحة. محتاج smoke check قبل النشر | `frontend/services/performanceService.ts` |
| 138 | P3 | تفصيلات: لوج مزدوج (`logError` و`toServiceError`)، رسالة الخطأ للمستخدم فيها اسم الـ RPC، `PerformanceRpcSchema` متصدّر من غير مستورد، و`summary.today` nullable لو اتبعت `p_today` | `performanceService.ts` |
| 139 | P3 | حوالي 150 نص تاني فيها `...` (زي `بحث...`) مش في الملحق A12، لسه بتستخدم ثلاث نقط | `frontend/app/i18n`، مكونات متفرقة |
| 140 | P3 | تغييرات جداول الرواتب والموظفين في T4.7 اتأكدت بالتحليل بس (مفيش دخول بحساب). محتاجة نظرة بالعين | `components.css` (`.salary-table`, `.employees-table`) |
| 141 | P3 | الحلقة الجديدة على عناصر القوائم اتأكدت بالكلاسات وسمات React Aria، مش بالعين. و`bg-slate-400 → bg-muted-foreground` أغمق في الفاتح، و`bg-card` في الوضع الداكن أغمق من الحاوية | `autocomplete.tsx`، `select.tsx`، `dropdown-menu.tsx`، `EmployeeKPIs.tsx`، `TelegramBotInspectorModal.tsx` |
| 142 | P3 | `import` في نص `salaryDomain.test.ts` بعد الاختبارات (تنسيق فقط). وصفوف الترحيل القديمة (من غير notes) اللي اتكتبت من واجهة إنجليزي قبل الـ RPC مش هتتطابق بالـ label | `salaryDomain.test.ts:1246`، `20261011000000_finance_carry_over_atomic.sql` |

### حالة المرحلة 6 (الأداء)

اتنفذت T6.1 لـ T6.8 بـ subagent-driven في 5 دفعات (A: T6.1+T6.2، B: T6.3+T6.4، C: T6.5+T6.8، D: T6.6، E: T6.7)، كل دفعة بمراجع مستقل، وجولتين تصحيح (دفعة A)، ومراجعة شاملة على أقوى موديل. الكوميتات من `10ff99ef` لـ `87838b7e`.

| المشكلة | الحالة | المهمة |
|---|---|---|
| #10 مدخلات جدول الطلبات بتتحسب من جديد كل رسمة | ✅ `visibleApps` و`dayArr` و`toggleExpand` ثابتين | T6.1 |
| #11 جدول الطلبات بيرسم كل المناديب | ✅ `OrdersGridRow` محفوظ، والصفوف بـ `useVirtualizer` (overscan 5)، وكل مندوب `<tbody>` لوحده. الطباعة بترسم كل الصفوف (`renderAllRows`). تخطيط الصفوف المتبادل اتصلّح بكلاس `grid-row-even` | T6.2 |
| #12 كاش الـ assets | ✅ `/assets/*` بقى `immutable` لسنة، والـ HTML `no-cache` | T6.3 |
| #25 الخطوط جاية من `@import` | ✅ `<link>` في `index.html`، وزن 300 اتشال، ورابط الطباعة اتطابق معاه (واختبار بيقارنهم) | T6.4 |
| #26 صفوف الحضور | ✅ `MonthlyRecordRow` محفوظ، والبحث `useDeferredValue`، و`gridData` بتعدّي على `replaceEqualDeep` | T6.5 |
| #27 / #33 رسوم المخالفات بحد 1000 و`select('*')` | ✅ الترقيم بـ `fetchAllPages` (كان بيقطع عند 1000)، وأعمدة صريحة في الموظفين (القائمة)، والسلف، والرواتب، والإجازات. `getById` في الموظفين والسلف فضلوا `select('*')` (صف واحد) | T6.6 |
| #32 حجم الـ bundle | ✅ جزئياً: باني تصدير Excel للرواتب بقى lazy عند الضغط، وميزانية `totalJavaScriptGzipBytes` نزلت 1665 → 1582 KB. **المكسب صغير**: الـ initial فضل 461.6 KB والإجمالي 1572 KB، لأن كل المكتبات الثقيلة كانت lazy أصلاً | T6.7 |
| #61 / #62 Sentry replay وصفوف الرواتب | ✅ الـ replay بيتحمّل في `requestIdleCallback`، وصف الرواتب بياخد `editingPlatform` بدل `editingCell` كله. (`approveAllPending` boolean فمفيش wrapper) | T6.8 |

**الأرقام بعد المرحلة 6:** اختبارات الواجهة 4042 ✔ في 431 ملف، السيرفر 833 ✔، `typecheck` و`lint` نضاف.

**تغييرات سلوك:** (1) جدول الطلبات بيرسم نافذة من المناديب بس (Ctrl+F مش هيلاقي اللي برا النافذة)، وفيه scroll داخلي بارتفاع `calc(100dvh - 12rem)`، والعنوان بقى ثابت. (2) رسوم المخالفات كانت بتتقطع عند 1000 صف وبقت بتتجاب كلها. (3) أخطاء أول ~5 ثواني من تحميل الصفحة مالهاش replay.

### مشاكل ومتابعات جديدة من تنفيذ المرحلة 6

| # | الخطورة | المشكلة | المكان |
|---|---|---|---|
| 143 | P2 | **فحص قبل النشر:** `curl -I <preview>/assets/does-not-exist.js`. لو الـ 404 شايل `immutable` يتحدد الهيدر على الملفات الموجودة بس. (`chunkLoadRecovery` بيخفف) | `vercel.json` |
| 144 | P2 | تخطيط جدول الطلبات (ارتفاع `12rem` تخمين، شريطين scroll، RTL، موبايل، التخطيط المتبادل) والخطوط ماتفحصوش في متصفح. لازم نظرة بالعين على `/orders` | `OrdersGridTable.tsx`، `components.css` |
| 145 | P3 | قرار: Sentry replay بيتحمّل بعد idle لحد 5 ثواني، فأخطاء الإقلاع المبكرة مالهاش replay. نقلل المهلة لـ 2000ms؟ | `frontend/app/main.tsx` |
| 146 | P3 | تنقل الكيبورد في الجدول: `scrollToIndex` ثم `requestAnimationFrame` واحد ممكن يفقد التركيز في القفزات الطويلة، ومفيش `scrollMargin` للـ thead، والتركيز بيضيع لو الصف خرج من النافذة. ومفيش اختبار لـ `handlePrint` ولا للـ 30 صف الاحتياطي | `OrdersGridTable.tsx`، `useSpreadsheetGrid.ts` |
| 147 | P3 | `previousGridRef` بيتكتب جوه `useMemo` وقت الرسم (غير نقي لكن آمن). الأنضف `select` في الاستعلام أو helper. ومفيش اختبار للتأجيل، واختبار الحضور مرتبط بـ `title` الزرار | `MonthlyRecord.tsx` |
| 148 | P3 | اختبار الترقيم مش بيتحقق من `.range()` ولا `.order('id')` ولا من لف `toServiceError`. و`salaryService` عنده حلقة `PAGE_SIZE` خاصة (~570) مش `fetchAllPages`، و`advanceService.getAll` بيجيب `advance_installments(*)`، و`getByEmployee` مفيش من بيناديها (يتحذف). وأعمدة جداول الإجازات اتطابقت مع الـ migrations مش مع قاعدة حية | `violationService.ts`، `salaryService.ts`، `advanceService.ts`، `leaveService.ts` |
| 149 | P3 | تفاصيل: اختبار الكاش القديم اتبدّل (ما فيش حارس لحالة chunk قديم)، اختبار "retired faces" بيمسح الـ CSS بس مش `index.html`، وregex منع `@import` بيطابق `url(` بس. وكمان مفيش اختبار لفشل تحميل chunk تصدير Excel، وعنوان كوميت T6.7 ممكن يوحي إن خفض الميزانية جه من التأجيل (هو تشديد سقف واسع). وقاعدة `@media print` العامة (`components.css` ~621) لسه `nth-child(even)` بس | `vercelRouting.test.js`، `typographyContract.test.ts`، `useSalaryIO.ts`، `components.css` |

### حالة المرحلة 7 (تنضيف المشاكل المفتوحة)

اتنفذت بـ subagent-driven في 4 دفعات، كل دفعة بمراجع مستقل (opus للسيرفر والصلاحيات)، وجولة تصحيح في الدفعة 2. الكوميتات من `d37c1af3` لـ `f25b56d3`، ومعاها 3 كوميتات بعد المرحلة 6: `c3fe6a95` (ارتفاع جدول الطلبات)، `b39f15a5` (نموذج المندوب وجدول الموظفين)، `53f5cced` (z-index هيدر الجداول).

| المشكلة | الحالة |
|---|---|
| D4 سكربتات قديمة | ✅ اتنقلت لـ `scripts/archive/` ومعاها README |
| D5 / #53 "تذكرني" | ✅ غير معلّمة افتراضياً (بتتحكم في حفظ الإيميل بس، الجلسة دايماً في `sessionStorage`) |
| #105 / #112 قواعد الـ lint على `shared` و`services` | ✅ القواعد بتشتغل هناك دلوقتي ومفيش مخالفات |
| #106 / #107 حلقات التركيز | ✅ `date-field` صلبة، و`badge` و`overflow-menu` و`pagination` و`date-picker-range` و`combobox` على `focus-visible`، والاختبار التعاقدي اتشدد |
| #108 / #109 / #142 | ✅ class ميت اتشال، تعليق `sonner` اتقصّر، imports الاختبار اتنقلت لفوق |
| #113 | ✅ كانت اتحلت أصلاً (`daysInMonth` المشترك) |
| #115 – #121 توقيت الرياض | ✅ "النهارده" وحدود الشهر في الطلبات والتطبيقات والـ pacing وتقرير التطبيقات اليومي و`TemporalContext`، و`tryParseMonthKey` واحد، و`shiftMonth` أعداد صحيحة، وكارت الـ pacing بيقول "لسه ما بدأش" للشهر المستقبلي |
| #104 رواتب قديمة | ✅ جزئياً: الحضور والوقود وتعديل الموظف بيعلّموا الرواتب إنها قديمة. الخصومات الخارجية مالهاش مسار كتابة في الواجهة |
| #128 / #130 / #131 / #135 | ✅ بوت العمليات يخفي الهوية والجوال بنفس قاعدة `/find`، والسوبر أدمن بيفتح طابور الطلبات، و5xx مع `ok:false` في `callTelegramBot` = غامض، وبحث `controlCenter` بـ `hasOwn` |
| #134 | ✅ جزئياً: `formatNumber`/`formatDate` اتوحّدوا. نقل استيراد `configureTelegramRiderMenu` ما اتعملش (مش بسيط) |
| #138 | ✅ جزئياً: `PerformanceRpcSchema` اتشال تصديره. اللوج المزدوج سيبناه (لحدثين مختلفين) |
| #139 | ✅ باقي نصوص `...` اتحوّلت لـ `…`، ما عدا النسخة العربية من `optionalNotePlaceholder` |
| #146 / #147 / #148 | ✅ تنقل الكيبورد يركّز بعد ما الصف يتحمّل ويراعي الهيدر، وبناء شبكة الحضور جوه الاستعلام، وترقيم الرواتب بـ `fetchAllPages` وحذف `getByEmployee` |
| #149 | ✅ جزئياً: اختبار الخطوط بيمسح `index.html` وبيمسك `@import` من غير `url()`. حارس الـ chunk القديم مش ممكن ثابت |
| #143 / #144 / #145 | ⏳ لسه: فحص `curl` على preview، ونظرة بالعين على `/orders` الحقيقية، وقرارك على مهلة Sentry replay. (ارتفاع الجدول وهيدره اتصلّحوا في `c3fe6a95` و`53f5cced`.) |

**الأرقام بعد المرحلة 7:** اختبارات الواجهة 4094 ✔ في 436 ملف، السيرفر 859 ✔، `typecheck` و`lint` نضاف، `audit:ui` 0 error · 0 warning · 132 info.

**تغييرات سلوك:** (1) شهر مستقبلي في الـ pacing بقى `daysPassed=1`، يعني الطلبات المدخلة مقدماً بتتوقّع ×عدد أيام الشهر. (2) `parseMonthKey` الصارم بيرمي على `YYYY-M` غير المتحشي (كان بيقرأ غلط في صمت). (3) بوت العمليات بيرد "مش موجود" على بحث بأرقام فقط لو ماعندكش الصلاحية الحساسة. (4) "تذكرني" مش معلّمة.

### مشاكل ومتابعات جديدة من تنفيذ المرحلة 7

| # | الخطورة | المشكلة | المكان |
|---|---|---|---|
| 150 | P2 | مسارات الإرسال التانية (`notificationLog.js` `callSendMessage`/`postTelegramMessage`، وإرسال المستندات، وحملات التحديث، و`callTelegramBotEnvelope`) لسه بتعتبر 5xx مع `ok:false` فشل مؤكد. في طلبات `daily_orders` ده بيحرّر الـ claim فممكن إرسال مكرر. يتوحّدوا على قاعدة "5xx = غامض" | `server/lib/telegram/outbound/notificationLog.js:105-141`، `telegramCampaigns.js:188` |
| 151 | P3 | **قرار منك:** كرت المندوب (`/find` وبوت العمليات) بيعرض اسم تيليجرام أو الـ chat id حتى من غير الصلاحية الحساسة | `formatAdminRiderCard` |
| 152 | P3 | قرار الإخفاء بيعتمد على اللي سأل، لكن الرد بيروح للجروب كله، فباقي الأعضاء بيشوفوا الأرقام | `/find`، بوت العمليات |
| 153 | P3 | الصفوف الغامضة (`delivery_state_unknown`) لسه مالهاش عرض للمشغّل (#132). اقتراح: عدّاد في إحصائيات اللوحة وكارت | `telegram_notification_logs`، `domains/telegram.js:667` |
| 154 | P3 | تفاصيل صغيرة: `optionalNotePlaceholder` العربي فيه `...`، و`deleteDailyMileage` مفيش من بيناديها، وتحويل `//` في strip التعليقات بتاع الاختبار التعاقدي ساذج، و`withDeviceTimeZone` بتنتظر `Promise` حقيقي بس، وعرض الصفوف برا نافذة الجدول لسه مش بيتلاقوا بـ Ctrl+F | `i18n/index.ts`، `fuelService`، `focusRing.contract.test.ts`، `shared/test/withDeviceTimeZone.ts` |

### قرارات اتنفذت بعد المرحلة 7 (دفعة 5)

| المشكلة | القرار / الحالة |
|---|---|
| #145 مهلة Sentry replay | ✅ **قرارك:** 2 ثانية (كانت 5) |
| #127 أوامر الأدمن في تيليجرام | ✅ **قرارك:** صلاحية لكل مجموعة. `/pending` و`/riders` و`/stats` وأزرارها = `operations.riders.search`، و`/import_km` و`/import_fuel` ورفع ملف الوقود = `fuel.can_edit`. الحساب لازم يكون مربوط ونشط (deny-by-default) |
| #151 اسم تيليجرام في كرت المندوب | ✅ **قرارك:** الـ chat id مخفي بدون الصلاحية الحساسة (`employees.can_edit`) واسم المستخدم ظاهر. اتطبّق كمان على قايمة `/riders` وزرار 🛵 (حكم من المتحكم، نفس البيانات) |
| #150 إرسال مكرر على 5xx | ✅ كل مسارات الإرسال المسجّلة (طلبات يومية، مخالفات، حملات، بث، مستندات السلف) بتعتبر 5xx مع `ok:false` غامض، من غير إعادة إرسال تلقائي. الباقي في #155 |
| D2 مشروع اختبار | ⏳ **قرارك:** مش دلوقتي. Track U واقف |

كوميتات الدفعة: `961a0019` لـ `76cd1201`. اختبارات السيرفر 927 ✔.

**تغييرات سلوك:** (1) مستخدم من غير صف صلاحية صريح لـ `fuel.can_edit` بيعتمد على قالب الدور بس، ومش هيقدر يستورد الوقود من تيليجرام (المراجع: مش lock-out حقيقي لأن الـ backfill والواجهة بيكتبوا صفوف صريحة). (2) رد الأدمن `/riders` بقى من غير chat id لغير اللي معاه `employees.can_edit`.

| # | الخطورة | المشكلة | المكان |
|---|---|---|---|
| 155 | P2 | **قرار منك:** `controlCenter.sendTracked/retryDelivery` و`alerts.js` بيسجّلوا 5xx والـ timeout كـ`failed` فالمشغّل يقدر يعيد الإرسال يدوي ويتبعت مرتين. تصليح بدون migration: عند الرد الغامض نسيب المحاولة في `sending` (تمنع `isTelegramDeliveryRetrySafe` الإعادة)، وده محتاج `callTelegramBotEnvelope` يرجّع الـ HTTP status | `controlCenter.js`، `alerts.js`، `core/client.js` |
| 156 | P3 | تقوية اختيارية: توسيع `ROLE_TEMPLATE_DEFAULTS` في `actors.js` ليغطي `fuel` (admin وfinance) و`employees.can_view` مع اختبار تطابق بالـ migration. وإرسال البث بيسجّل 5xx الغامض كـ`failed` عادي (ممكن `delivery_state_unknown`). و`sendRidersList` بيحل الـ actor مرتين | `actors.js`، `broadcast`، `adminConsole.js` |

### قرارات اتنفذت بعد دفعة 5 (صلاحيات من الواجهة + CSP)

| المشكلة | القرار / الحالة |
|---|---|
| #126 قوالب الأدوار | ✅ **قرارك:** الصلاحيات من واجهة البرنامج بس. القالب المخفي (في السيرفر JS وفي قاعدة البيانات) اتشال من قرارات الصلاحية: Super Admin + الصف الصريح، ومفيش صف = ممنوع. قالب التعبئة في الواجهة فضل كاقتراح بتعدّله. **migration جديد `20261104120000` مكتوب لكن مش مطبّق:** بيعمل backfill آمن الأول وبعدين يشيل الاعتماد على القالب. الفحص المسبق: `supabase/oneoff/role_template_fallback_precheck.sql` (قراءة بس). الكوميتات `f1a138a4` و`de06ce89` و`f59f105f` و`16193e73` و`880f4d62` و`8c72542c` |
| #3 CSP (T1.7 / D1) | ✅ اتنفذت (`83b5dc91`): شلنا `*.vercel.app` و`*.supabase.co` من `script-src` و`connect-src`، وسمّينا مضيف المشروع `plxpehtkabmfkdlgjyin` (https وwss وimg-src). **قيمة D1:** الإنتاج `muhimat.vercel.app`، والمعاينة `muhimmataltawseel-<hash>-salahmostava-sys-projects.vercel.app`. الـ ref مأخود من `.env.local` المحلي ولازم يتأكد في Vercel |

**الأرقام:** اختبارات السيرفر 937 ✔، الواجهة 4095 ✔، `test:migrations` 26/26.

**قبل ما تطبّق الـ migration (خطواتك أنت، مش هطبّقها):** (1) الفحص المسبق على الإنتاج (قراءة بس) وراجع الأقسام 1 و3 و6 و7 و8. (2) backup. (3) `SET lock_timeout='5s'` و`npm run db:prepush` محلياً (أول تشغيل لاختبارات pgTAP، محتاج Docker). (4) `npm run db:deploy:production`. (5) **بعدها** انشر السيرفر والواجهة. (6) الفحص المسبق تاني: القسم 1 = 0 و`has_permission_uses_template = false`. (7) ارفع `immutableThrough` و`forwardMigrationsAfterCutoff` في `supabase/migration-policy.json`. (8) من الشاشة، ادّي `app_settings` و`vehicle_report` لمن تريد (أدمن عادي مايقدرش يديها لنفسه).

**تغييرات سلوك:** (1) أي مستخدم من غير صف صريح بقى ممنوع (للمستخدمين الحاليين الـ backfill بيغطي). (2) شاشة الصلاحيات بتعرض الصفحة اللي ملهاش صف كمقفولة. (3) الـ backfill بيوسّع صلاحيات تيليجرام لحسابات كانت صلاحيتها قالب-فقط (قسم 7 و8 من الفحص بيعرضهم) — **قرار منك: تقبل التوسيع؟** (4) الواجهة بتخبّي/تظهر الصفحات بعد لحد 5 دقايق في متصفح المستخدم المعدّل لو على جهاز تاني (`staleTime`)، أما السيرفر وتيليجرام والقاعدة فبتطبّق فوراً.

| # | الخطورة | المشكلة | المكان |
|---|---|---|---|
| 157 | P2 | **فحص على preview:** `generateSalarySlipBlob.ts:38` بيحط `iframe.src` على `blob:` والـ CSP فيه `frame-src 'none'`. ده ممكن يكسر إرسال قسيمة الراتب PDF على تيليجرام (موجود قبل T1.7، ما اتغيّرش بيها). لو اتأكد، `frame-src blob:` أو تغيير الطريقة لـ `srcdoc` | `frontend/modules/salaries/lib/generateSalarySlipBlob.ts`، `vercel.json` |
| 158 | P3 | الـ CSP: شريط Vercel Live في المعاينة هيسجّل مخالفات (متوقع)، واختبار `CSP allows only named script origins` بيشترط `googletagmanager` رغم إن الكود مش بيستخدمه، و`VITE_MONITORING_ENDPOINT` (لو اتضبط) مش في `connect-src`، ومنطقة Sentry DSN مش متأكد منها | `vercel.json`، `vercelRouting.test.js` |
| 159 | P3 | تفصيلات الصلاحيات: قسم 8 في الفحص بيبالغ شوية (بيعدّ `can_view` كمان)، وقسم 7 مفيهوش صف لطابور طلبات الحضور بـ `attendance.can_view`، وفكرة `lock_timeout` ما اتحطّتش في الـ migration نفسه، وإعادة تشغيل الـ backfill يدوياً ترجّع مفاتيح اتمسحت. وقالب JS مش مغطّي `fuel` و`employees.can_view` (مش مهم بعد الإزالة) | `supabase/oneoff/…precheck.sql`، الـ migration |
