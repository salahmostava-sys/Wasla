# كل المشاكل — فحص نوفمبر 2026

الملف ده فيه **كل** المشاكل اللي الفحص لقاها، مش أهم 10 بس.

- **الجزء الأول (هنا):** 64 مشكلة متحقق منها، كل واحدة بمكانها والأداة اللي لقيتها وإيه الحل، ومترتبين بالخطورة.
- **الجزء التاني:** [ISSUES-APPENDIX.md](ISSUES-APPENDIX.md)، فيه القوايم الكاملة سطر سطر من الأدوات: **1,976 سطر في 21 قسم** (كل export مش مستخدم، كل دالة معقدة، كل تكرار، كل مخالفة تنسيق، ...).
  لما المشكلة هنا تقول "(A8)" مثلاً، يبقى القايمة الكاملة بتاعتها في القسم A8 في الملحق.

**درجات الخطورة:**

| الدرجة | المعنى |
|---|---|
| **P1** | لازم تتصلح قبل أي نشر (وصولية، أمان، بنية مكسورة) |
| **P2** | الدفعة الجاية (أداء، صحة، تكرار مؤثر) |
| **P3** | تنضيف وتلميع |

**عمود "في الخطة":** رقم المهمة في [PLAN.md](PLAN.md) (T1…T12) أو المسار (Track T / U / P). "—" معناها إنها لسه ملهاش مهمة.

**ملخص العدد:**

| الدرجة | عدد المشاكل |
|---|---:|
| P1 | 4 |
| P2 | 29 |
| P3 | 31 |
| **الإجمالي** | **64 مشكلة** |

ومعاهم **1,976 بند** تفصيلي في الملحق.

---

## P1 — لازم قبل النشر

| # | المشكلة | المكان | الأداة | الحل باختصار | في الخطة |
|---:|---|---|---|---|---|
| 1 | التركيز بالكيبورد مش باين على الأزرار والـ Checkbox والـ Radio والـ Switch. السبب: `outline-none` في Tailwind 4 بيلغي `focus-visible:outline-2`. **اتأكد في المتصفح** (WCAG 2.4.7) | `frontend/shared/components/ui/button.tsx`، `checkbox.tsx`، `radio-group.tsx`، `switch.tsx` | impeccable، playwright-cli | `outline-hidden` بدل `outline-none` + اختبار متصفح للتركيز | T1 |
| 2 | حقول النص ملهاش حلقة تركيز ولا لون الحد بيتغير. `focus-within:` بيستنى `data-focus-within`، وReact Aria مش بيحطه | `frontend/shared/components/ui/field-chrome.ts:30-32` | impeccable، webapp-testing | `data-[focused]:` بدل `focus-within:` + نقل 6 overrides | T2 |
| 3 | سياسة CSP بتسمح بسكربتات من أي `*.vercel.app` و`*.supabase.co`، وأي حد يقدر يرفع سكربت هناك. نفس الكلام في `connect-src` | `vercel.json` (header ‏Content-Security-Policy) | security-and-hardening | الدومينات بالظبط بدل `*` | T3 |
| 4 | دورة استيراد ثابتة: ملف الوقود بيستورد من الـ webhook، والـ webhook بيستورد من ملف الوقود | `server/lib/telegramFuelImport.js:3` ↔ `server/lib/telegramWebhook.js:22` | fallow | نقل `sendTelegramMessage` لـ `telegram/core/client.js` | T5 |

## P2 — الدفعة الجاية

| # | المشكلة | المكان | الأداة | الحل باختصار | في الخطة |
|---:|---|---|---|---|---|
| 5 | 12 دورة استيراد في تليجرام اتكسرت بـ `await import()` كحل مؤقت بدل ما التصميم يتصلح (A1) | `server/lib/domains/telegram.js:1491,1568,1572`، `telegramRiderSelfService.js:939,1749`، `telegram/operations.js:70` | fallow | فك تليجرام لموديول واحد | Track T |
| 6 | دورة استيراد في الصلاحيات: الـ lib بتستورد من الـ hook والـ hook بيستورد من الـ lib | `frontend/shared/hooks/usePermissions.ts:9` ↔ `frontend/shared/lib/effectivePermissions.ts:9` | fallow | نقل `DEFAULT_PERMISSIONS` و`AppRole` لـ `shared/constants` | T6 |
| 7 | أعقد دالة في المشروع: cyc 111، cog 159، 419 سطر، و44 شرط ورا بعض | `server/lib/telegramWebhook.js:497` (`processTelegramUpdate`) | fallow، clean-code-guard | dispatcher وكل نوع رسالة في دالة لوحده | Track T |
| 8 | دالة معقدة: cyc 38، cog 39 | `server/lib/domains/telegram.js:1470` (`executeTelegramAction`) | fallow | dispatcher | Track T |
| 9 | تليجرام متوزع على 3 أماكن، وفيه ملفات ضخمة: 2047 و1657 و1076 سطر | `server/lib/telegramRiderSelfService.js`، `server/lib/domains/telegram.js`، `server/lib/telegramWebhook.js` | graphify، codebase-design | نقل لـ `server/lib/telegram/rider/` والملفات القديمة تبقى barrels | Track T |
| 10 | جدول الطلبات: الـ memo مكسور، لأن `visibleApps` و`dayArr` بيتعملوا من جديد كل render و`toggleExpand` من غير `useCallback` | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:156-159,225` | webperf | `useMemo` و`useCallback` | Track P (P-1) |
| 11 | جدول الطلبات بيرسم كل مندوب × 31 خلية مرة واحدة من غير virtualization | `frontend/modules/orders/components/OrdersGridTable.tsx:182-296` | webperf | صف عليه memo + `@tanstack/react-virtual` | Track P (P-2) |
| 12 | ملفات الـ assets المتسمية بالـ hash عليها `max-age=0, must-revalidate`، وHTML عليه `no-store` (بيمنع bfcache) | `vercel.json` (`/assets/(.*)` و`/((?!api/\|assets/).*)`) | webperf | `immutable` لسنة للـ assets، و`no-cache` للـ HTML | Track P (P-3) |
| 13 | placeholder صفحة الدخول بلون النص نفسه، فالحقول باينة متملية | `frontend/modules/auth/pages/LoginPage.tsx:66,111` | impeccable | شيل `placeholder:text-foreground` + قاعدة ui-audit | T4 |
| 14 | دالة الـ RPC بتاخد `any` وبتقرا كل حقل بتهجئتين، ولو الشكل اتغير بترجع dashboard فاضي من غير ما تقول (cyc 77) | `frontend/services/performanceService.ts:228` (`mapRpcToDashboardResponse`) | clean-code-guard، code-review | schema بـ zod + تسجيل الخطأ | — |
| 15 | حساب أول وآخر يوم في الشهر متكرر 9 مرات، ومن غير أي تحقق من الصيغة قبل ما يتبعت لاستعلام **حذف** | `frontend/services/bulkDeleteService.ts:9,29,50`، `orderService.ts:113,167,185,347`، `shiftService.ts:113` (والنسخة الجاهزة مخفية في `financeService.ts:54`) | fallow، clean-code-guard | `getMonthBounds` مشتركة بتحقق | T9 |
| 16 | المتصفح بيمسح من `daily_orders` مباشرة، معتمد بالكامل على RLS، ومفيش اختبار pgTAP لسياسات الجدول ده | `frontend/services/bulkDeleteService.ts`، `supabase/` | security-and-hardening | اختبار pgTAP (مذكور مفتوح في CODE_HEALTH) | — |
| 17 | `npm run audit:ui` رجع فيه أخطاء بعد ما كان صفر: 1 error و22 warning (A11) | error: `frontend/shared/components/SummaryMetricCard.tsx:44`. warnings: `autocomplete.tsx:66,69,77`، `date-field.tsx:128,144,145`، `dropdown-menu.tsx:199,272,276`، `field-chrome.ts:30,54`، `modal-shell.tsx:197`، `popover.tsx:104,112`، `select.tsx:205,209,220`، `sheet.tsx:48,49`، `SettingsHubPage.tsx:118,130`، `switch.tsx:78` | impeccable (audit:ui) | `<Skeleton>`، خصائص منطقية، transform | T12 (+T1/T2) |
| 18 | ظل على الأعمدة الثابتة في الجدول، وDESIGN.md مانع الظل على الأسطح | `frontend/modules/orders/components/OrdersGridTable.tsx:141,203,307` | fallow styling، impeccable | استثناء مكتوب أو خط رفيع (قرار D3) | — |
| 19 | الطبقات مقلوبة: الخدمات بتستورد types من الموديولات | `frontend/services/leaveService.ts:14`، `ordersSpreadsheetService.ts:4`، `salaryDraftService.ts:3`، `treasuryService.ts:4` | codebase-design | الـ types تتنقل لـ `services/types` + قاعدة lint | T7 |
| 20 | موديول الرواتب بقى "إله": موديولات تانية بتستورد مفاتيح الكاش بتاعته مباشرة | `advances/components/ResidencyFinesPanel.tsx:19`، `orders/components/ShiftsTabWrapper.tsx:14`، `orders/hooks/useSpreadsheetGrid.ts:22`، `settings/pages/SalarySchemesPage.tsx:18` | codebase-design | `invalidatePayrollQueries` مشتركة | T8 |
| 21 | `isAdministrativeJobTitle` (فكرة بتاعة الموظفين) قاعدة في الرواتب، والوقود بيستوردها من هناك | `frontend/modules/salaries/lib/salaryUtils.ts`؛ بتستخدمها `fuel/types/fuel.types.ts:2` و`fuel/hooks/useFuelPage.ts:14` | codebase-design | نقل لـ `shared/lib/employeeVisibility.ts` | T8 |
| 22 | صفحة مخططات الرواتب في الإعدادات بتستورد 6 حاجات من موديول الرواتب، يعني هي فعلياً صفحة رواتب | `frontend/modules/settings/pages/SalarySchemesPage.tsx:18-37` | codebase-design | تتنقل لموديول الرواتب وتتربط من الإعدادات | — |
| 23 | `express-rate-limit` مستخدم في دالة Vercel ومش متعرّف في الـ package بتاع الـ root | `api/_requestGuard.js:3` | knip، fallow | إضافته لـ dependencies في الـ root | T11 |
| 24 | 5 ملفات اختبار عمرها ما بتتشغل، لأن مفيش سكربت npm بيناديها | `scripts/database/acl-remediation.test.mjs`، `create-schema-only-evidence.test.mjs`، `prepush-pending-attribution.test.mjs`، `schema-only-recovery.test.mjs`، `validate-backup-restore.test.mjs` | fallow | سكربت `test:db-scripts` | T11 |
| 25 | الخطوط جاية بـ `@import` من Google جوه CSS، فبتمشي سلسلة من 4 خطوات قبل ما الخط يظهر، ووزن 300 مطلوب ومش مستخدم | `frontend/app/styles/index.css:12` | webperf | `<link>` في index.html أو استضافة ذاتية، وشيل وزن 300 | Track P (P-4) |
| 26 | جدول الحضور من غير memo للصفوف ولا virtualization، فأي ضغطة أو حرف بيعيد رسم الجدول كله | `frontend/modules/attendance/components/MonthlyRecord.tsx:432-470` | webperf | صف عليه memo + `useDeferredValue` | Track P (P-5) |
| 27 | `.limit(1000)` من غير صفحات، فلما الجدول يعدي 1000 صف التبويب هيعرض بيانات ناقصة من غير ما يقول | `frontend/services/violationService.ts:116` (بيستخدمه `RentalViolationChargesTab.tsx:78`) | webperf، code-review | `.range()` عن طريق `fetchAllPages` | Track P (P-6) |
| 28 | دالة حساب راتب الموظف: cyc 49 و179 سطر، في ملف 1108 سطر | `frontend/modules/salaries/lib/salaryDomain.ts:482` (`buildEmployeeSalaryRow`) | fallow، clean-code-guard | تقسيمها لخطوات | — |
| 29 | مكوّن خلايا الراتب: cyc 55 وcog 67، منطق وعرض مع بعض | `frontend/modules/salaries/components/SalaryRowCells.tsx:66` | fallow، code-review | فصل المنطق عن العرض | — |
| 30 | **441 دالة فوق حد التعقيد** (89 critical و115 high). أبرزهم بعد اللي فوق: `inPageAudit` (`frontend/e2e/ui-review/inPageAudit.ts:37`، cyc 80)، `buildEmployeeDefaultValues` (`addEmployee.utils.tsx:209`، cyc 59)، `printReport` (`scripts/database/prepush-gate.mjs:554`، cyc 52)، `VehicleFormModal` (cyc 35)، `SalaryTableHeader` (cyc 34)، `UsersAndPermissions` (cog 60)، `Salaries` (cog 71) (A8) | القايمة كاملة في الملحق A8 | fallow health | التقسيم بالتدريج، والأولوية للبؤر الساخنة (A21) | — |
| 31 | 8 ثغرات متوسطة في الاعتماديات، كلهم جايين من exceljs ← archiver ← minimatch (ReDoS). **ممنوع `audit fix --force`** | `package-lock.json` | security-and-hardening | استنى تحديث exceljs؛ الخطر الفعلي قليل | — |
| 32 | ميزانية حجم الجافاسكريبت اترفعت كذا مرة، والفاضل منها 6KB بس، فأي حزمة جديدة هتكسر الـ CI | `scripts/check-frontend-bundle.mjs:9-30` | webperf | تحليل build بـ `ANALYZE=true` وتقليل الحد | Track P (P-7) |
| 33 | **55 استعلام** `select('*')` أو `select()` من غير أعمدة، بيجيبوا بيانات زيادة ومنها بيانات شخصية (A13) | زي `frontend/services/advanceService.ts:66`، `employeeService.ts:340`، `salaryService.ts:584`، `leaveService.ts:212-243` | webperf | أعمدة محددة في مسارات القوايم | Track P (P-6) |

## P3 — تنضيف وتلميع

| # | المشكلة | المكان | الأداة | الحل باختصار | في الخطة |
|---:|---|---|---|---|---|
| 34 | 3 خدمات صلاحيات ضحلة بتعمل حاجات شبه بعض | `frontend/services/permissionService.ts` (26 سطر)، `permissionsService.ts` (45)، `userPermissionService.ts` (104) | codebase-design | دمجهم (اتأجل قبل كده بسبب `vi.mock`) | — |
| 35 | 126 صفحة ومكوّن بينادوا الخدمات مباشرة من غير ما يعدّوا على الـ hooks | `frontend/modules/**/pages`، `**/components` | codebase-design | مراجعة واحدة واحدة، ونقل الـ mutations لـ hooks | — |
| 36 | `@tanstack/query-core` مستخدم في اختبار سيرفر ومش متعرّف | `server/lib/api-tests/dataApiRetryBudget.test.js:4` | knip، fallow | إضافته لـ devDependencies | T11 |
| 37 | اعتماديات زيادة في الـ root: `postcss` و`tailwind-merge` و`tailwindcss` متكررين مع الواجهة، و`override` لـ `postcss-selector-parser` مش بيطبق، و3 optionalDependencies بتاعة linux (اتأكد إن Vercel مش محتاجها) (A7) | `package.json:14-16,53-55,65` | knip، fallow | شيل اللي اتأكد إنه زيادة | T10 |
| 38 | ملف يتيم محدش بيستورده خالص | `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts` | knip، fallow | مسح | T10 |
| 39 | مكوّن مستخدم في الاختبارات بس | `frontend/shared/components/ui/bento-grid.tsx` | knip (production) | مسح أو توثيق | — |
| 40 | `orderService.getAll` محدش بيناديها، وعليها `.limit(1000)` | `frontend/services/orderService.ts:~158-164` | webperf، grep | مسح | T10 |
| 41 | `resetTimer` دالة في كلاس محدش بيستخدمها | `frontend/shared/lib/session/sessionManager.ts:106` | fallow | مسح | T10 |
| 42 | **164 export و75 type محدش بيستخدمهم** (A3، A4). أكتر الملفات: `MotorcycleInventoryRow.tsx:22-49` (11، 92% ميت)، `EmployeeTableFilters.tsx:21-188` (7، 88%)، `server/lib/telegram/controlCenter.js:194-246` (5)، `telegram/operations.js:61-139` (3)، `date-picker-range.tsx:32-61` (5) | القايمة كاملة في A3 وA4 | knip، fallow | شيلهم بعد `--trace` | T10 |
| 43 | دوال داخلية متصدّرة بس عشان الاختبارات توصلها | `server/lib/telegramRiderSelfService.js:1637` (`telegramRiderInternals`)، `server/lib/telegramFuelImport.js:438` (`telegramFuelImportInternals`) | codebase-design، fallow | تتحول لموديولات صغيرة ليها اختباراتها | Track T |
| 44 | نفس الحاجة متصدّرة بأكتر من اسم أو في أكتر من مكان: `AppRole` (`authService.ts:38` و`usePermissions.ts:192`)، `BestEmployeeResponse`، `employeeCitySummary`، `getDaysInMonth`، `ErrorBoundary\|default`، `loadExcelJS\|loadXlsx` (A5) | الملحق A5 | knip، fallow | اسم واحد ومكان واحد | — |
| 45 | **159 مجموعة كود متكرر** (2.96%). أبرزهم: الحذف الجماعي 8 مرات، دالة تطبيع النص في 7 ملفات (`employeeArabicTemplateImport.ts:52`، `employeeUtils.ts:21`، `orderService.ts:79`، `chunkLoadRecovery.ts:5`، `employeeTierExcel.ts:77`، `salaryValidation.ts:4`، `text.ts:9`)، `riderBatchReport.ts:86-107` ≈ `violationNoticeReport.ts:80-101`، `SalaryTableFooter.tsx:34-50` ≈ `SalaryTableHeader.tsx:40-51` (A9) | القايمة كاملة في A9 | fallow dupes | دمج اللي بيعبّر عن نفس المعلومة بس | T9 (جزء) |
| 46 | **216 قيمة Tailwind مكتوبة بإيد** بدل tokens. أكترهم: `border-[var(--ds-field-border)]` ×18، `bg-[var(--ds-field-bg)]` ×16، `min-h-[22px]` ×13، `max-h-[90vh]` ×12، `h-[38px]` ×10 (A10) | القايمة كاملة في A10 | fallow styling | tokens بأسماء في `tailwind.config.js` | T12 (جزء) |
| 47 | 41 كلاس CSS محدش بيستخدمه، أغلبهم من التصميم القديم الممنوع (glass وglow وhover-lift): `.glass-card`، `.ambient-glow-orb`، `.card-lift`، `.bg-noise`، `.ds-btn*`، `.metric-card`، ... | `frontend/app/styles/components.css:556,583,677` وغيرهم | fallow styling | مسح (إلا `no-print`/`print-*`) | T10 |
| 48 | `components.css` فيه 44 `!important` من 344 تعريف، و28 قاعدة فاضية، و43 selector معقد | `frontend/app/styles/components.css` | fallow styling | تنضيف | — |
| 49 | من 109 متغير CSS، فيه 57 محدش بيستخدمهم، و2 بيتستخدموا ومش متعرّفين | `frontend/app/styles/index.css`، `components.css` | fallow styling | مسح الزيادة وتعريف الناقص | — |
| 50 | أحجام الخط مكتوبة بـ rem وpt وpx مع بعض | ملفات CSS وقوالب الطباعة | fallow styling | rem بس (إلا الطباعة) | — |
| 51 | 106 نص فيهم `...` بدل `…` (A12) | زي `frontend/app/i18n/index.ts:14,16,78,82,173,323` | web-design-guidelines | تبديل حذر (من غير PowerShell) | — |
| 52 | صورة من غير `width`/`height`، فالصفحة بتتنطط وهي بتحمّل | `frontend/modules/settings/components/ProjectSettings.tsx:398` | web-design-guidelines | إضافة الأبعاد | — |
| 53 | "تذكرني" متعلّم عليها من الأول في صفحة الدخول (مشكلة على الأجهزة المشتركة) | `frontend/modules/auth/pages/LoginPage.tsx` | playwright-cli | قرار D5 | — |
| 54 | 46 كلاس `slate-*` قديم جنبهم `dark:` زيادة ملهاش لازمة (مربوطين بالـ tokens، فمش مخالفة ألوان) + 24 تنبيه `raw-palette` من ui-audit | `frontend/modules/settings/components/TelegramRequestsTable.tsx:109-121`، `TelegramCampaignsPanel.tsx`، `TelegramBotInspectorModal.tsx`، `EmployeeKPIs.tsx` | frontend-ui-engineering، audit:ui | tokens دلالية | — |
| 55 | ui-audit (info): 86 شبكة أعمدة ممكن ماتنهارش لعمود واحد تحت 768px، و42 "تلات كروت متساوية" (ممنوعة في DESIGN.md القسم 5)، و9 `animate-pulse`، و1 `z-index` مكتوب بإيد (A11) | القايمة كاملة في A11 | audit:ui | مراجعة كل حالة (فيه منهم مبرر) | — |
| 56 | 129 مكوّن أطول من 200 سطر (A19) | أكبرهم `SalarySlipTelegramSendPanel.tsx` (699) | frontend-ui-engineering | تقسيم وقت التعديل | — |
| 57 | 40 استخدام لـ `rounded-2xl`/`rounded-3xl`، وDESIGN.md بيقول نصف قطر الكروت 12px (A17) | زي `frontend/modules/auth/components/LoginVisual.tsx:78` | frontend-ui-engineering | مراجعة: مش كله غلط | — |
| 58 | 38 لون hex مكتوب جوه tsx، أغلبهم في قوالب الطباعة (مسموح) (A16) | `VehicleReportPage.tsx` (18)، `VehicleReportsTab.tsx` (12)، `AdvancePrintSlip.tsx` (7)، `ShiftsTab.tsx` (1) | grep | مراجعة اللي برة الطباعة | — |
| 59 | 7 أماكن في الخدمات بتقفل قاعدة `no-explicit-any` (A15) | زي `frontend/services/leaveService.ts:24` | code-review | types حقيقية | — |
| 60 | الاختبارات بتطبع 543 تحذير `act(...)` و327 كتلة stderr، فبتخبي أي تحذير حقيقي | أكترهم `AuthProvider` (16)، `LeaveTicketFields`، `LeaveRequestDialog` | code-review (vitest) | لف التحديثات بـ `act`/`waitFor` | — |
| 61 | حزمة Sentry Replay بتتحمّل في كل جلسة | `frontend/app/main.tsx:52` | webperf | تأجيلها لـ `requestIdleCallback` | — |
| 62 | أي تعديل في جدول الرواتب بيعيد رسم كل الصفوف الظاهرة | `frontend/modules/salaries/components/SalaryTable.tsx:476-486` | webperf | props لكل صف بدل state مشترك | — |
| 63 | 16 "ترابط خفي": ملفات بتتعدل مع بعض دايماً من غير ما يكون بينهم استيراد. مثلاً `telegramService.ts` (13 كوميت، 63%)، `routesManifest.ts`، `requestValidation.js`، `MaintenanceLogsTab.tsx` (A20) | القايمة كاملة في A20 | fallow health | خلّي الاعتماد صريح أو اجمع المنطق | — |
| 64 | أدوات ووثائق ناقصة: مفيش PRODUCT.md (impeccable)، و`.graphifyignore` ناقصه `.agents/` و`.design/` و`supabase/migrations/`، ومفيش اختبار عقد للتركيز (`focusContract`) زي اختبارات التباين والخطوط | الـ root، `frontend/app/styles/` | impeccable، graphify | `$impeccable init` (قرار D6)، تحديث الملف، اختبار تركيز | T10، T1 |

---

## حاجات اتفحصت وطلعت سليمة (عشان تبقى عارف إنها اتشافت)

- typecheck وlint نضاف. 733 اختبار سيرفر و3954 اختبار واجهة كلهم نجحوا.
- مفيش أسرار في الريبو، والتوكنات اللي في الاختبارات وهمية.
- webhook تليجرام بيقارن السر بـ `timingSafeEqual`، وCORS سياسة واحدة مشتركة.
- `dangerouslySetInnerHTML` = 0، و`transition-all` = 0، و`div/span` فيهم onClick = 0، و`onPaste` = 0، و`window.confirm` = 0.
- الخطوط Noto Sans/Kufi Arabic بس، والاتجاه RTL/LTR بيتقلب صح، ومفيش scroll أفقي على الموبايل.
- كل المسارات lazy، وexceljs وjspdf بيتحمّلوا وقت الحاجة، وجدول الرواتب عليه virtualization.
- الـ 5 أماكن اللي فيهم `catch {}` فاضي كلهم ليهم مبرر.

## اللي ماتفحصش (ممكن يبقى فيه مشاكل تانية)

- **الصفحات الداخلية في المتصفح:** محتاجة تسجيل دخول (قرار D2).
- **`improve-codebase-architecture`:** مقفول للتشغيل الآلي. اكتب `/improve-codebase-architecture` في رسالة لوحده وأنا أكمّل.
- **قياس أداء حقيقي** (Lighthouse/CrUX): الفحص كان من الكود بس.
- **قاعدة البيانات نفسها** (السياسات والـ migrations): برة نطاق الفحص ده.
