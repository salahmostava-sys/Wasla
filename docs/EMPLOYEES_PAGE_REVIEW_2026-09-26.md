# مراجعة صفحة الموظفين — Employees Page Code Review

**التاريخ:** 2026-09-26
**طبيعة العمل:** مراجعة قراءة فقط (read-only) — لم يُعدَّل أي ملف مصدري أو إعدادي؛ هذا التقرير هو الملف الوحيد المنشأ.

## نطاق المراجعة

- **مراجعة عميقة (قراءة كاملة لكل ملف):** `frontend/modules/employees/pages/EmployeesPage.tsx`؛ hooks: `useEmployees.ts`, `useEmployeeTable.ts`, `useEmployeeTableView.ts`, `useEmployeeImport.ts`؛ components: `EmployeeActionsBar.tsx`, `EmployeeTable.tsx`, `EmployeeKPIs.tsx`, `EmployeePageDialogs.tsx`, `EmployeeProfile.tsx`, `EmployeeFormModal.tsx`, `EmployeeInlineEditors.tsx`, `table/EmployeeTableRenderers.tsx`, `table/EmployeeTableFilters.tsx`؛ lib/types/context: `lib/queryKeys.ts`, `lib/employeeUtils.ts`, `types/employee.types.ts`, `context/EmployeeTableContext.tsx`.
- **مراجعة خفيفة (تصفح والتحقق من ادعاءات محددة فقط):** `CommercialRecordsManager.tsx`, `components/add-modal/*`, `components/profile/*`، والبنية المشتركة: `frontend/shared/hooks/useEmployees.ts`, `frontend/shared/hooks/useMonthlyActiveEmployeeIds.ts`, `frontend/shared/lib/employeeVisibility.ts`, `frontend/shared/hooks/usePagePresence.ts`, `frontend/shared/hooks/useRealtimePostgresChanges.ts`, `frontend/shared/lib/logger.ts`, `frontend/shared/hooks/usePersistentState.ts`, `frontend/shared/lib/sortTableIndicators.ts`, `frontend/services/employeeService.ts`.
- **خارج النطاق:** `EmployeeTiersPage.tsx` و `components/tiers/*` (صفحة مستقلة)، `frontend/e2e/*.spec.ts` (تُذكر كسياق تغطية فقط)، backend/SQL، و `ai-backend`.

**المنهجية:** مراجعة ساكنة عبر خمسة محاور — الصحة، القراءة والبساطة، البنية، الأمان، الأداء — مدعومة بأوامر قياس فعلية (`vitest` / `eslint` / `typecheck`). كل ملاحظة تحمل وسم خطورة (**حرج** / **مطلوب** / **اختياري** / **ملاحظة**) مع موضع `file:line` واقتباس من الكود.

## الملخص التنفيذي

صفحة الموظفين في وضع صحي جيد عمومًا مع ديون بنيوية قابلة للحصر: الاختبارات (200 اختبار في 29 ملفًا)، وESLint، وtypecheck كلها نظيفة تمامًا، وطبقة الخدمة محصّنة تحصينًا يُحسب لها (allowlist للتحرير السريع، وحرس حذف عبر RPC، وتنقية LIKE ومسارات التخزين)، ولا توجد أي ثغرة XSS أو ملاحظة بمستوى **حرج** يمنع الشحن — أي لا فقدان بيانات فعليًا ولا ثغرة أمنية مفتوحة.

في المقابل، المراجعة وجدت: (1) ميزة "تغيير الحالة مع التاريخ" مبنية بالكامل عبر خمسة ملفات لكنها غير قابلة للوصول إطلاقًا لأن زنّادها مفقود؛ (2) مسار الاستيراد يُسقط التواريخ غير القابلة للتحليل بصمت ويمرّر قيم enum غير المعروفة كنص خام إلى قاعدة البيانات؛ (3) الصفحة تحتفظ بنسخة محلية موازية لبيانات الخادم فتنقسم الواجهة (الجدول محدّث والـ KPI قديم حتى يصل refetch)؛ (4) تبويب KPI يستقبل القائمة المرشّحة شهريًا فيعرض بطاقات "هروب/إنهاء خدمة" شبه صفرية بينما يوجد فعليًا موظفون بهذه الحالات؛ (5) كل استيراد يطلق جلبًا مزدوجًا/ثلاثيًا عبر 20 جذر استعلام، وتعطيل structural sharing يجعل كل حدث realtime يعيد رسم الجدول كله. البنود الخمسة هذه كلها قابلة للإصلاح بجهد محدود ومحددة بدقة في المحاور أدناه.

## الأدلة — نتائج أوامر القياس

كل الأوامر التالية نُفِّذت من `D:\Wasla\frontend` بتاريخ المراجعة نفسه، وسجّلت الخروج الفعلي لا المتوقع:

| الأمر | النتيجة الفعلية |
|---|---|
| `npx vitest run modules/employees` | نجاح كامل: **29 ملف اختبار passed (29)**، **200 اختبار passed (200)**، 0 failed، 0 skipped، الخروج exit code 0، المدة 14.64s |
| `npx eslint modules/employees` | نظيف تمامًا: لا مخرجات، **0 errors / 0 warnings**، exit code 0 |
| `npm run typecheck` (`tsc -b --force`) | نجاح على مستوى المشروع كاملًا: exit code 0، لا أخطاء داخل وحدة employees ولا خارجها |

ملاحظات من مخرجات vitest (لا تؤثر على النتيجة): تحذيرات `act(...)` وتحذيرات `<Item> with non-plain text contents ... Please add a 'textValue' prop` ظهرت في stderr في `modules/employees/components/tiers/TierEditableTable.test.tsx` (خارج نطاق هذه المراجعة) وفي حالة واحدة داخل `modules/employees/components/EmployeeTable.inlineEditing.test.tsx` — وهي تحذيرات جودة اختبارات تستحق المتابعة لاحقًا لكنها ليست فشلًا.

الاختبارات تغطي أجزاء واسعة من الوحدة (200 اختبار في 29 ملفًا)، لكن النتائج الثلاثة النظيفة لا تلغي الملاحظات البنيوية أدناه: فالأدوات تقيس ما تقيسه الاختبارات والمحللات، ولا تقيس تصميم الحالة أو جودة حدود الوحدات.

## الملاحظات حسب المحاور

كل ملاحظة أدناه مرتّبة داخل محورها بالأولوية، وكل اقتباس أُخذ من الملف كما هو.

### المحور 1: الصحة (Correctness)

**1.1 [مطلوب] مسار "تغيير الحالة مع التاريخ" (status-with-date) غير قابل للوصول — كود ميت عبر 5 ملفات**

البحث في `frontend/` عن `setStatusDateDialog` يُرجع 14 مطابقة كلها إما تعريف حالة أو تمرير props أو إعادة تعيين إلى `null` أو mocks في الاختبارات؛ لا يوجد أي موقع إنتاجي يُنشئ حمولة الحوار:

```ts
// frontend/modules/employees/pages/EmployeesPage.tsx:95
const [statusDateDialog, setStatusDateDialog] = useState<EmployeeStatusDateDialog | null>(null);
```
```ts
// frontend/modules/employees/hooks/useEmployeeTable.ts:146-147
const handleSaveStatusWithDate = async () => {
  if (!statusDateDialog) return;
```
```tsx
// frontend/modules/employees/components/EmployeePageDialogs.tsx:81
<Dialog open={!!statusDateDialog} onOpenChange={(open) => !open && setStatusDateDialog(null)}>
```

النتيجة: الحوار المبني كاملًا في `EmployeePageDialogs.tsx:81-119`، والدالة `handleSaveStatusWithDate` في `useEmployeeTable.ts:146-175`، وحالتا `statusDate`/`statusDateSaving` في `EmployeesPage.tsx:96-97` — كلها مسارات لا يمكن تنفيذها لأن زنّاد فتح الحوار مفقود. هذا يعني أن الميزة الموصوفة للصفحة (تغيير حالة الكفالة مع تحديد تاريخ الهروب/إنهاء الخدمة الذي يُكتب في `probation_end_date`) معطلة فعليًا.
**العلاج:** قرار منتج واحد من اثنين: (أ) إضافة زنّاد فعلي في قائمة إجراءات الصف (Actions) يمرر `{ emp, newStatus, label }` إلى `setStatusDateDialog`، أو (ب) حذف المسار كاملًا: الحوار من `EmployeePageDialogs.tsx`، والدالة والحالات في `EmployeesPage.tsx:95-97`، والحقول الميتة في `EmployeeTableContext.tsx:28-35`. ملاحظة تصنيف: إن كانت هذه الميزة ضمن المتوقع للصفحة فهذا الخلل يرقى إلى **حرج** وظيفي (ميزة مكتملة البناء لا يمكن تشغيلها)؛ أُبقي وسمها **مطلوب** لأن غياب الزنّاد قد يكون أثرَ قرار إزالة سابق لم يُنظَّف أثره، والتمييز بين الحالتين يحتاج قرار المنتج لا قرار المراجعة.

**1.2 [مطلوب] `page` لا يُقصّ عند انكماش البيانات — جدول فارغ مع وجود صفوف، وعدّاد نطاق متناقض**

```ts
// frontend/modules/employees/hooks/useEmployeeTableView.ts:71-75
const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
const paginated = useMemo(
  () => filtered.slice((page - 1) * pageSize, page * pageSize),
  [filtered, page, pageSize],
);
```

قيمة `page` لا تُقيّد أبدًا إلى `totalPages` عند تقلّص `filtered`. المكون `SimplePagination` المشترك يقصّ الصفحة **للعرض فقط**:

```tsx
// frontend/shared/components/ui/pagination.tsx:29-32
const clampedPage = React.useMemo(
  () => Math.max(1, Math.min(currentPage, totalPages)),
  [currentPage, totalPages]
);
```

بينما تقطيع البيانات أعلاه يستخدم `page` الخام. السيناريو القابل للتفجير بسهولة: حذف الصف الأخير في الصفحة الأخيرة — `handleDelete` يزيله من `data` محليًا (`useEmployeeTable.ts:184`)، فينكمش `filtered`، ويصبح `paginated = []`، فتظهر رسالة "لا نتائج / غيّر الفلاتر" (`EmployeeTable.tsx:252-263`) رغم وجود صفوف في الصفحات السابقة، بينما يعرض `SimplePagination` الصفحة الأخيرة الصالحة كنشطة. يظهر التناقض نفسه في العدّاد:

```tsx
// frontend/modules/employees/components/EmployeeTablePagination.tsx:15,19-20
export function EmployeeTablePagination({ page, setPage, pageSize, setPageSize, totalPages: _totalPages, filteredCount }: ...)
const rangeStart = Math.min((page - 1) * pageSize + 1, filteredCount);
const rangeEnd = Math.min(page * pageSize, filteredCount);
```

لاحظ أن `totalPages` يُمرَّر عبر الصفحة والسياق ثم يُستهلك هنا باسم `_totalPages` دون استخدام — دليل إضافي على أن القصّ لم يُنفَّذ في أي طبقة. المسار نفسه قابل للحدوث عبر realtime refetch يقلّص القائمة.
**العلاج:** القصّ في مصدر الحقيقة الواحد داخل `useEmployeeTableView` (مثل `const safePage = Math.min(page, totalPages)` قبل التقطيع، أو `useEffect` يعيد `page` إلى `totalPages`)، ثم استخدام `totalPages` فعليًا في `EmployeeTablePagination` أو حذفه من الـ props والسياق معًا.

**1.3 [ملاحظة] التحديث المتفائل على نسخة محلية معرّض للانسكاب فوقه refetch متزامن**

```tsx
// frontend/modules/employees/pages/EmployeesPage.tsx:131-133
useEffect(() => {
  setData(employeesData ?? []);
}, [employeesData]);
```
```ts
// frontend/modules/employees/hooks/useEmployeeTable.ts:121-123
applyPatch(id, updatePatch);
try {
  await employeeService.updateInlineEmployeeField(id, normalizedUpdate);
```

`saveField` يرسم التعديل في النسخة المحلية قبل اكتمال الحفظ؛ إذا وصل refetch (realtime عند `EmployeesPage.tsx:107-109` أو عودة التبويب عند السطر 152) خلال نافذة `await` وأعاد بيانات الخادم السابقة للتعديل، فسيستبدل التأثير عند السطر 131-133 التعديل المرئي، ولا يعود إلا عند حدث لاحق. الاحتمال منخفض والموقف يلتئم ذاتيًا، لكنه عرضٌ مباشر لنمط "نسخة محلية من بيانات الخادم" (انظر الملاحظة 3.1).
**العلاج:** يُحل جذريًا مع 3.1 (التحديث المتفائل على ذاكرة TanStack Query نفسها مع rollback في `onError`).

**1.4 [اختياري] لون "حلقة الحضور" حول الصف لا يُطبَّق أبدًا — الخاصية المخصصة تُكتب ولا يقرأها أحد**

```tsx
// frontend/modules/employees/components/EmployeeTable.tsx:275-276
className={`group border-b border-border/30 hover:bg-muted/20 transition-colors ${presenceUser ? 'ring-1 ring-inset' : ''}`}
style={presenceUser ? { '--ring-color': presenceUser.color, ringColor: presenceUser.color } as React.CSSProperties : undefined}
```

المتغير `--ring-color` لا تستهلكه أي قاعدة CSS في `frontend/` كله (البحث يعيد مطابقة واحدة فقط: هذا السطر نفسه)، و `ringColor` ليست خاصية CSS صالحة فتتجاهلها المتصفحات بصمت، بينما حلقة Tailwind `ring-1` تقرأ `--tw-ring-color`. النتيجة الصافية: كل الصفوف التي عليها "تحرير نشط" تظهر بحلقة بلون افتراضي واحد مهما اختلف المستخدم، واللون الفردي يظهر فقط في شارة الاسم داخل خلية التسلسل (`EmployeeTableRenderers.tsx:66-70`).
**العلاج:** إما `style={{ '--tw-ring-color': presenceUser.color }}` (بما يتوافق مع نسخة Tailwind المستخدمة) أو حذف سطر الـ style والاكتفاء بالشارة.

**1.5 [مطلوب] تبويب KPI يستقبل القائمة المرشّحة شهريًا بينما بطاقاته تقدّم إحصاءات على مستوى السجل الكامل — أرقام مضلّلة بنيويًا**

```tsx
// frontend/modules/employees/pages/EmployeesPage.tsx:79,297
allEmployees: _allEmployeesData,        // القائمة الكاملة تُفكك ثم تُهدر
...
<EmployeeKPIs allEmployees={employeesData} onSelectEmployee={setSelectedEmployee} />
```

`employeesData` هي الناتج المرشّح عبر `filterVisibleEmployeesInMonth` (`hooks/useEmployees.ts:31-34,37`)، أي أنها تحذف افتراضيًا كل موظف absconded/terminated بلا نشاط في الشهر الحالي، وكل inactive/ended كذلك، ومسميات المخزون. لكن نموذج KPI مبني ليستقبل السجل الكامل ويحسب منه التقسيمات:

```ts
// frontend/modules/employees/lib/employeeKpiViewModel.ts:39-41
const absconded = allEmployees.filter((employee) => employee.sponsorship_status === 'absconded');
const terminated = allEmployees.filter((employee) => employee.sponsorship_status === 'terminated');
const active = allEmployees.filter((employee) => !isExcludedFromOperationalStats(employee));
```

النتيجة: بطاقة "هروب" وبطاقة "انتهاء الخدمة" وبطاقة "غير نشط" و"منتهي" في `EmployeeKPIs.tsx:77-78,93-94` تعدّ فقط من لديهم طلبات في الشهر الجاري — أي أنها ستكون صفرًا أو أرقامًا شبه معدومة في الوضع الطبيعي بينما يوجد في القاعدة موظفون بهذه الحالات؛ وبطاقة "إجمالي الموظفين" تعدّ المرئي شهريًا لا السجل. الدليل على أن هذا انحراف لا قصد: الـ hook يوفّر القائمة الكاملة باسم `allEmployees`، والصفحة تفككها باسم `_allEmployeesData` ثم لا تستخدمها، واسم prop المكوّن نفسه `allEmployees`.
**العلاج:** تمرير القائمة الكاملة (المعروضة حاليًا باسم `_allEmployeesData`) إلى `EmployeeKPIs`؛ وإن كان القصد فعلًا حصر المؤشرات بالمرئي شهريًا فيجب عندئذٍ إعادة تسمية الـ prop وحذف بطاقات الحالات المستبعدة لأنها بلا معنى تحت هذا النطاق.

### المحور 2: القراءة والبساطة (Readability & Simplicity)

**2.1 [مطلوب] مسار "التصدير السريع" ميت بالكامل — نحو 60 سطرًا غير قابلة للتنفيذ**

`useEmployeeTable.ts` يُرجع `runFastExportWrapped` لكن الصفحة لا تُفكك إلا: `handleSort, saveField, handleSaveStatusWithDate, handleDelete, setColFilter, runExportDetailed, runTemplateDownload, runPrintDetailed` (`EmployeesPage.tsx:159-160`). البحث عن `runFastExportWrapped` في `frontend/` كله لا يجد سوى تعريفه وإرجاعه:

```ts
// frontend/modules/employees/hooks/useEmployeeTable.ts:354-361
const runFastExportWrapped = async () => {
  setActionLoading(true);
  try {
    await handleFastExport();
  } finally {
    setActionLoading(false);
  }
};
```

ومعه يموت كامل مسار `handleFastExport` (الأسطر 246-296): استدعاء `employeeService.exportEmployees`، وتسجيل التدقيق `action: 'employees.export'`. تبدأ الدالة أيضًا بثلاثة متغيرات لا معنى لها:

```ts
// frontend/modules/employees/hooks/useEmployeeTable.ts:247-249
const branch = undefined;
const search = undefined;
const status = undefined;
```

**العلاج:** حذف `handleFastExport` و `runFastExportWrapped` من الملف وحذف `runFastExportWrapped` من كائن الإرجاع (السطر 367)؛ إن كانت الميزة مطلوبة مستقبلًا فيُربط زر في `EmployeeActionsBar` بدل إبقاء مسار معطّل.

**2.2 [اختياري] ثلاثة حقول ميتة داخل `EmployeeTableContext`**

`EmployeeTableContextValue` يفرض تمرير `setStatusDateDialog` و `setStatusDate` و `refetchEmployees` (`EmployeeTableContext.tsx:28-35,47`)، والصفحة تمررها فعلًا (`EmployeesPage.tsx:344-345,350`)، لكن المستهلك الوحيد للسياق — `EmployeeDetailedTableInner` — لا يفكك أيًّا منها (`EmployeeTable.tsx:89-116`، والتحقق: `useEmployeeTable()` لا يُستدعى إلا في `EmployeeTable.tsx:116`). **العلاج:** حصر نوع السياق في الحقول المستهلكة فعليًا؛ هذا يقصّ 3 props من توقيع الصفحة ويمنع وهم "أن الجدول يحتاج هذه الحقول".

**2.3 [اختياري] تعليق ورسالة سجل تضلّان القارئ**

```tsx
// frontend/modules/employees/pages/EmployeesPage.tsx:107-109
useRealtimePostgresChanges('employees-page-realtime', REALTIME_TABLES_EMPLOYEES, () => {
  runSafe(refetchEmployees(), '[EmployeesPage] refetch on mount failed');
});
```

الرسالة تقول "refetch on mount" والسياق هو معالج تغييرات realtime. وكذلك التعليق فوق تأثير نسخ البيانات:

```tsx
// frontend/modules/employees/pages/EmployeesPage.tsx:129-133
// Employees excluded from operations stay visible only when they have orders
// in the current month; this is the same visibility rule used by linked pages.
useEffect(() => {
  setData(employeesData ?? []);
}, [employeesData]);
```

التعليق يشرح قاعدة الرؤية الشهرية بينما التأثير لا يفعل شيئًا من هذا — مجرد نسخ للمصفوفة. **العلاج:** تغيير الرسالة إلى شيء مثل `'[EmployeesPage] realtime refetch failed'` وحذف التعليق أو استبداله بجملة تصف النسخ فعلًا.

**2.4 [اختياري] تأثير دفاعي ميت واقتران هش بين تأثيري الرابط والحذف**

```tsx
// frontend/modules/employees/pages/EmployeesPage.tsx:200-205,214-218
useEffect(() => {
  if (!requestedEmployeeId || selectedEmployee === requestedEmployeeId) return;
  if (data.some((employee) => employee.id === requestedEmployeeId)) {
    setSelectedEmployee(requestedEmployeeId);
  }
}, [data, requestedEmployeeId, selectedEmployee]);
...
useEffect(() => {
  if (selectedEmployee && selectedEmp && !selectedEmpVisible) {
    setSelectedEmployee(null);
  }
}, [selectedEmployee, selectedEmp, selectedEmpVisible]);
```

بما أن `employeesData` مُرشّحة أصلًا عبر `filterVisibleEmployeesInMonth` (`hooks/useEmployees.ts:31-34`) التي تستخدم نفس الدالة `isEmployeeVisibleInMonth` التي يحسب منها `selectedEmpVisible`، فإن أي موظف موجود في `employeesData` هو بطبيعته "مرئي" — أي أن التأثير الثاني لا يمكن أن يعمل أبدًا في التوصيل الحالي. لكن إن تباعدت القاعدتان يومًا ما (تغيير الترشيح في الـ hook)، سيعيد التأثير الأول التحديد من الرابط بينما يحذفه الثاني في حلقة setState متقافئة. كما أن الحذف هنا لا ينظف بارامتر الرابط `?employee=` بعكس `closeEmployeeProfile` (السطور 207-212). **العلاج:** حذف التأثير الدفاعي 214-218 (شرط العرض في السطر 221 يغطي الحالة أصلًا)، وجعل تنظيف الرابط في مسار واحد مشترك.

**2.5 [ملاحظة] صادرات بلا مستهلك إنتاجي**

- `getEmployeePrimaryCity` (`lib/employeeUtils.ts:71-72`): لا يستدعيها سوى ملف اختبارها (`employeeUtils.test.ts`).
- `CITY_LABELS` و`STATUS_LABELS` و`SPONSORSHIP_LABELS` و`LICENSE_LABELS` (`types/employee.types.ts:70-82`): لا مطابقات لها في أي ملف آخر في `frontend/`؛ ملف الترجمة/العرض الفعلي هو `employeeCity.ts` ومفاتيح i18n.
- `allEmployees: _allEmployeesData` (`EmployeesPage.tsx:79`): تفكيك لمستخدم واحد بغرض إسكات linter فقط.

**العلاج:** حذف هذه الصادرات، أو نقل "المساعدات الخاصة بالاختبارات" إلى ملفات `*.test-utils.ts` صريحة.

**2.6 [ملاحظة] ملاحظات صغيرة متفرقة (مقتبسة كما هي، بلا توسع)**

- حقل البحث الرئيسي يحمل semantics خفية: فلتر عمود "اسم الموظف" يطابق في الحقيقة الاسم والاسم الإنجليزي ورقم الهوية والهوية معًا:
```ts
// frontend/modules/employees/lib/employeeUtils.ts:142-146
name: () =>
  matchesText(employee.name, filterValue) ||
  matchesText(employee.name_en, filterValue) ||
  (employee.national_id ?? '').includes(filterValue) ||
  (employee.phone ?? '').includes(filterValue),
```
سلوك مفيد للمستخدم لكنه غير موثق، وشريحة الفلتر النشط تعرضه تحت تسمية عمود الاسم فقط.
- تعليق `useEmployees` المشترك يقول "Data is cached for 60 seconds" بينما الكود `staleTime: 5 * 60_000` (`frontend/shared/hooks/useEmployees.ts:9,40`) — خمس دقائق لا دقيقة.
- في `lib/employeeImport.ts` يُستدعى `await loadImportModule()` داخل حلقة الدفعات (السطر 55) بدل رفعه خارجها مع استدعاء السطر 13؛ كما تُنسب أخطاء الدفعات إلى أرقام الصفوف بمطابقة **اسم الموظف** نصيًا (الأسطر 59-68) — والخدمة نفسها توثق أن موظفين قد يتشاركان الاسم (`employeeService.ts:185-187`)، فخطأ موظف مكرر الاسم قد يعرض رقم سطر خاطئ في التقرير (الرسالة نفسها تبقى صحيحة).

### المحور 3: البنية (Architecture)

**3.1 [مطلوب] الصفحة تستنسخ بيانات الخادم إلى `useState` محلي — مصدران للحقيقة ينتجان واجهة منقسمة**

```tsx
// frontend/modules/employees/pages/EmployeesPage.tsx:76
const [data, setData] = useState<Employee[]>([]);
// frontend/modules/employees/pages/EmployeesPage.tsx:131-133
useEffect(() => {
  setData(employeesData ?? []);
}, [employeesData]);
```

كل التعديلات تُكتب على النسخة المحلية فقط: التحرير السريع عبر `applyPatch` (`useEmployeeTable.ts:113-115`)، والحذف عبر `setData(d => d.filter(...))` (`useEmployeeTable.ts:184`)، بينما ذاكرة TanStack Query (`employeesData`) لا تتغير إلا بعد refetch. النتيجة الملموسة للمستخدم: بعد تعديل سطرٍ سريعًا (تغيير مدينة مثلًا) يبقى تبويب KPI يقرأ من `employeesData` —
```tsx
// frontend/modules/employees/pages/EmployeesPage.tsx:297
<EmployeeKPIs allEmployees={employeesData} onSelectEmployee={setSelectedEmployee} />
```
— فيعرض إحصاءاتٍ قديمة (توزيع المدن/الجنسيات...) حتى يصل حدث realtime (بعد debounce ثانيتين) ويعيد الجلب، في حين يعرض شريط الأدوات (`filtered.length`/`data.length` في السطر 277) الأرقام الجديدة فورًا. النمط نفسه هو أيضًا السبب الجذري لسباق 1.3. هذه مسؤوليات server-state تُدار يدويًا بينما المكتبة الموجودة أصلًا (`@tanstack/react-query` v5) مبنية لها.
**العلاج:** جعل `employeesData` المصدر الوحيد: تنفيذ التعديلات المتفائلة عبر `queryClient.setQueryData` على مفتاح `employees` مع rollback في `onError` (النمط القياسي)، وحذف `data`/`setData` والنسخة المستنسخة معهما؛ يختفي بذلك السباق والانقسام معًا.

**3.2 [مطلوب] وحدة الأنواع `types/employee.types.ts` تنجز عملًا زمنيًا (runtime) وتضيف طبقة توجيه بلا قيمة**

```ts
// frontend/modules/employees/types/employee.types.ts:7
// Re-export from lib for backward compatibility
export { processBulkImportRows } from '@modules/employees/lib/employeeImport';
```
```ts
// frontend/modules/employees/hooks/useEmployeeImport.ts:5
import { processBulkImportRows } from '@modules/employees/types/employee.types';
```

المستهلك الفعلي يستورد خط أنابيب الاستيراد (runtime) عبر ملف الأنواع، مع أن التعريف الحقيقي في `lib/employeeImport.ts:7`. الملف يحتوي فوق ذلك دوالّ تنفيذية كاملة (`calcResidency` السطور 63-68، `ALL_COLUMNS` 30-54، `dayColorByThreshold` 93-99، ...). هذا يربك حدود الوحدات: "types" يفترض أن تكون نقطة مرجعية للأنواع فقط.
**العلاج:** استيراد `processBulkImportRows` مباشرة من `@modules/employees/lib/employeeImport` في `useEmployeeImport.ts` وحذف سطر 7؛ نقل الدوال التنفيذية إلى `lib/` والإبقاء على `export type` فقط في ملف الأنواع.

**3.3 [اختياري] `calcResidency` مكررة حرفيًا في ملفين**

```ts
// frontend/modules/employees/lib/employeeUtils.ts:74-79 (خاصة، لخدمة matchesResidencyFilter)
const calcResidency = (expiry?: string | null) => {
  if (!expiry) return { days: null as number | null, status: 'unknown' as const };
  const days = differenceInDays(parseISO(expiry), new Date());
  ...
```
```ts
// frontend/modules/employees/types/employee.types.ts:63-68 (مُصدَّرة، يستهلكها EmployeeTable.tsx:268)
export const calcResidency = (expiry?: string | null) => {
  if (!expiry) return { days: null as number | null, status: 'unknown' as const };
  ...
```

نسختان متطابقتان منطقيًا لدالة حساسة (حساب أيام الإقامة يغذي التلوين والفلاتر) — أي تصحيح مستقبلي في واحدة سيغيب عن الأخرى.
**العلاج:** تصدير التعريف الواحد من `lib/employeeUtils.ts` (أو `lib/employeeDates.ts` مخصصة) واستيراده في المكانين، وحذف النسخة من ملف الأنواع.

**3.4 [اختياري] نوع `Employee` له منزلان "رسميان"**

النوع معرّف في `lib/employeeUtils.ts:8-44` وتُعيد وحدة الأنواع تصديره (`types/employee.types.ts:9`)، فيستورده بعض الكود من الأنواع (`EmployeesPage.tsx:36`) وبعضه من lib مباشرة (`EmployeeKPIs.tsx:4`). لا ضرر تقنيًا، لكنه يبدد ملكية النموذج المركزي للصفحة.
**العلاج:** اختيار منزل واحد (الأنظف: التعريف في `types/` والاستيراد منه في lib عند الحاجة) وتوحيد الاستيرادات.

**3.5 [اختياري] `EmployeeFormModal` غلاف تمرير (pass-through) بلا قيمة مضافة**

```tsx
// frontend/modules/employees/components/EmployeeFormModal.tsx:11-18
if (!open) return null;
return (
  <AddEmployeeModal
    onClose={onClose}
    editEmployee={editEmployee}
    onSuccess={onSuccess}
  />
);
```

الصفحة تركّب هذا المكوّن شرطيًا أصلًا (`{showAddModal && (...)}` في `EmployeesPage.tsx:232,357`)، أي أن `open` يكون دائمًا `true` عند التركيب وفرع `if (!open)` غير قابل للوصول؛ الغلاف كله لا يضيف سوى إعادة تسمية props فوق `AddEmployeeModal`.
**العلاج:** حذف الغلاف والاستيراد الكسول لـ `AddEmployeeModal` مباشرة في `EmployeesPage.tsx` (تصديره default فيناسبه `lazy(() => import(...))` كما يفعل السطر 39 مع `EmployeeProfile`)، أو الإبقاء عليه كحدّ للـ lazy chunk مع حذف الفرع الميت.

**3.6 [ملاحظة] نمطا استعلام متجاوران داخل الوحدة**

`EmployeeProfile.tsx:74-81` يستخدم `useQuery` خامًا مع تفعيل يدوي (`enabled`) ومعالجة خطأ يدوية، بينما بقية الوحدة تمر عبر `useAuthedQuery` الذي يوفر الاثنين. النتيجة الوظيفية سليمة لكنها مساران لنفس الغرض.
**العلاج:** التوحيد على `useAuthedQuery` ما أمكن، أو توثيق سبب الاستثناء محليًا.

**3.7 [اختياري] المساعد المشترك للفرز المحسّن للعربية بلا مستهلك إنتاجي، وفرز الموظفين يعيد اختراعه بمقارنة خام**

```ts
// frontend/shared/lib/sortTableIndicators.ts:40-45
export function sortTableRows<T>(...): T[] {
  const collator = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });
  ...
```
```ts
// frontend/modules/employees/lib/employeeUtils.ts:206-207
if (va < vb) return sortDir === 'asc' ? -1 : 1;
if (va > vb) return sortDir === 'asc' ? 1 : -1;
```

`sortTableRows` (فرز locale-aware بالعربية مع معالجة null وتفكيك التساوي) لا يستدعيها أي كود إنتاجي — البحث في `frontend/` لا يجد سوى تعريفها وملف اختبارها (المستهلك الوحيد الآخر `sortArrowOrNeutral` في `violations/ViolationTable.tsx` وهو مساعد رموز لا فرز) — بينما جدول الموظفين يفرز الأسماء العربية عبر مقارنة وحدات الكود الخام في `sortEmployees`. التأثير المرئي على أسماء عربية خالصة محدود غالبًا، لكن الحروف المتغايرة (مثل ترتيب الهمزات) والمحتوى المختلط قد يظهر بترتيب غير محلي.
**العلاج:** إما استخدام نواة الـ collator المشتركة داخل `sortEmployees` (مع الحفاظ على سلوكها الخاص: إرسال غير النشطين للأسفل و`days_residency`)، أو حذف `sortTableRows` الميتة من المكتبة المشتركة — المهم زوال الازدواجية.

### المحور 4: الأمان (Security)

**4.1 [ملاحظة — إيجابي] طبقة الخدمة محصّنة تحصينًا جيدًا؛ يُحسب لها لا عليها**

`services/employeeService.ts` يطبق دفاعات ممتازة عند الحدود:

- قائمة سماح (allowlist) صريحة لحقول التحرير السريع مع رفض مُسجَّل لأي حقل خارجها:
```ts
// frontend/services/employeeService.ts:34-38
const INLINE_EDITABLE_EMPLOYEE_FIELDS = [
  'name_en',
  'city',
  'nationality',
] as const;
```
```ts
// frontend/services/employeeService.ts:86-88
if (typeof candidate.field !== 'string' || !isInlineEditableEmployeeField(candidate.field)) {
  return rejectInlineEmployeeUpdate(employeeId, candidate.field, 'field is not allowlisted');
}
```
- حذف موظف له سجلات تشغيلية محجوب عبر RPC مخصص مع رسالة موحدة:
```ts
// frontend/services/employeeService.ts:315-318
async deleteById(employeeId: string) {
  if (await employeeHasBlockingOperationalRecords(employeeId)) {
    throw new ServiceError(EMPLOYEE_DELETE_BLOCKED_MESSAGE);
  }
```
- البحث النصي يمر عبر `sanitizeLikeQuery` قبل `.ilike` (الأسطر 243-252)، ومسارات التخزين تُنقّى عبر `sanitizeStoragePath` مع فحص `..`/regex إضافي (الأسطر 469-481, 494-506)، و`replaceEmployeeApps` تستخدم نمط upsert-then-cleanup الموثق لتفادي فقدان البيانات (الأسطر 508-540).

**4.2 [مطلوب] حدود الاستيراد: التواريخ غير القابلة للتحليل تُسقط بصمت — بلا أي تنبيه للمستخدم**

```ts
// frontend/modules/employees/lib/employeeArabicTemplateImport.ts:103-105
function parseCellByDbKey(key: DbKey, raw: unknown): EmployeeArabicCell | undefined {
  if (isDateDbKey(key)) return parseExcelDate(raw) ?? undefined;
```

خلية تاريخ غير صالحة تُرجع `undefined`، ثم يُتخطى الحقل كليًا في `parseEmployeeDataRow` (الأسطر 160-165: `if (parsed !== undefined) obj[key] = parsed`) دون أي سجل. وفي مسار التحديث (`upsertEmployeeArabicRows` الأسطر 325-331) يُطابق الصف موظفًا موجودًا عبر `national_id` ثم يستدعي `updateEmployee` بحمولة لا تحتوي الحقل أصلًا — أي أن **قيمة التاريخ القديمة في قاعدة البيانات تبقى صامدة بصمت**: المستخدم يظن أن الاستيراد حدّث التاريخ بينما لم يحدث شيء، ولا يظهر أي خطأ ولا تحذير في تقرير الرفع. في مسار الإدراج يبقى الحقل `null` كأن المستخدم لم يكتبه.
**العلاج:** جمع تنبيهات لكل خلية مُسقطة (نوعها: تاريخ/enum/مبلغ) في `parseEmployeeDataRow` ورفعها إلى `headerWarnings`/`report.errors` بصيغة مثل "الصف N: تعذر تحليل تاريخ انتهاء الإقامة — تُركت القيمة السابقة"، بحيث يظهر المستخدم ما لم يُستورد فعلًا.

**4.3 [مطلوب] حدود الاستيراد: قيم enum غير المعروفة تعبر إلى قاعدة البيانات كنص خام**

```ts
// frontend/modules/employees/lib/employeeArabicTemplateImport.ts:109-115
const enumValue = parseEnumValue(key, raw);
if (enumValue !== undefined) return enumValue;
if (isQiwaMoneyKey(key)) {
  ...
}
return strVal(raw);
```

`parseEnumValue` (الأسطر 92-101) تعيد `undefined` لكل قيمة خارج القائمة المعروفة (مثل `'نشط'` بدل `'active'` في حقل `status`)، فيصل التنفيذ إلى `return strVal(raw)` — أي أن **النص الخام غير الصالح يُخزَّن في الصف ويُمرَّر كما هو** إلى `buildPayload` (الأسطر 275-278: ينسخ أي قيمة نصية غير فارغة) ومن ثم إلى `updateEmployee`/`createEmployee`. الحماية الوحيدة المتبقية هي قيود CHECK في قاعدة البيانات (خارج نطاق هذه المراجعة ولم يُتحقق منها)؛ فإن غابت القيود فسقط نص فاسد في حقل enum بصمت. للمقارنة: حقول المبالغ `qiwa_*` تُرفض صراحة برسالة عربية واضحة (`parseQiwaMoneyCell` الأسطر 219-231) — التحقق في نفس الملف لكن بمعيارين مختلفين.
**العلاج:** رفض الصف بخطأ صريح عند قيمة enum غير معروفة (بالقياس على `parseQiwaMoneyCell`)، أو أسقاطها مع تنبيه واضح — لا تمرير النص الخام.

**4.4 [ملاحظة] بوابات الصلاحيات متسقة مع إغفال واحد**

نقاط التقييد تعمل بصورة مزدوجة ومتسقة في معظمها: الاستيراد مخفي بلا `can_edit` (`EmployeeActionsBar.tsx:120: hideImport={!permissions.can_edit}`) ومرفوض في الـ hook نفسه (`useEmployeeImport.ts:56-63`)، والتحرير السريع مقيّد (`EmployeeTable.tsx:138: if (!permissions.can_edit) return display;`)، وقائمة الإجراءات تفصل `can_edit`/`can_delete` (`table/EmployeeTableRenderers.tsx:211-223`)، وزر التعديل في الملف الشخصي يُمرر فقط للمالك (`EmployeesPage.tsx:227`). الإغفال الوحيد الملاحظ: زر "اختبار تليجرام" في الملف الشخصي (`EmployeeProfile.tsx:109-121`) يظهر ويعمل لأي مشاهد بغض النظر عن `permissions.can_edit` رغم أنه يطلق فعلًا خارجيًا (رسالة تجريبية للموظف عبر `sendEmployeeTelegramTest`). **العلاج:** تقييد الزر بـ `onEdit`/`can_edit` نفسه أو توثيق سبب تركه متاحًا.

**4.5 [ملاحظة — إيجابي] لا ثقوب XSS في الوحدة**

لا وجود لأي `dangerouslySetInnerHTML` في `frontend/modules/employees/` (البحث: صفر مطابقات). كل محتوى المستخدم (أسماء، وظائف، أرقام، ملاحظات) يُعرض كأبناء نصية لـ React فتُهرَّب تلقائيًا، وروابط `mailto:` تمر عبر sanitizer React المعروف لـ `javascript:`، والألوان القادمة من قاعدة البيانات (`brand_color`, ألوان presence) تُعين عبر CSSOM كقيم مفردة فلا تسمح بحقن قواعد CSS إضافية. مسار الطباعة يمرر جدول DOM مبني بـ React إلى `printHtmlTable` — محتواه مهرّب أصلًا. هذا المحور نظيف.

### المحور 5: الأداء (Performance)

**5.1 [مطلوب] كل استيراد ملف يطلق جلبًا مزدوجًا (وحتى ثلاثيًا) لكل جذر استعلام نشط — 20 جذرًا**

```ts
// frontend/modules/employees/lib/queryKeys.ts:27-37
export async function refreshQueriesAfterEmployeeImport(queryClient: QueryClient) {
  await Promise.all(
    EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS.map((root) =>
      queryClient.invalidateQueries({ queryKey: [root] }),
    ),
  );
  await Promise.all(
    EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS.map((root) =>
      queryClient.refetchQueries({ queryKey: [root], type: 'active' }),
    ),
  );
}
```

في TanStack Query v5 يعيد `invalidateQueries` افتراضيًا جلب كل الاستعلامات النشطة المطابقة، أي أن `refetchQueries` الثانية تكرر نفس الجلب فيضاعف حركة الشبكة لكل استعلام نشط من جذور `EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS` العشرين (الأسطر 4-25) بعد كل استيراد ناجح. ويضاف ثالثًا أن `useEmployeeImport.ts:90-91` يستدعي `refetchEmployees()` صراحة قبل `refreshDependentQueries()` — والجذر `'employees'` داخل القائمة — فيمكن أن يُجلب مسار الموظفين ثلاث مرات في عملية واحدة. النمط نفسه يتكرر في `CommercialRecordsManager.tsx:116-122` (invalidate ثم `await refetch()`).
**العلاج:** حذف جولة `refetchQueries` الثانية كليًا (الإبطال يكفي)، والاستغناء عن `refetchEmployees()` الصريح لأن `'employees'` مشمول أصلًا في الجذور.

**5.2 [مطلوب] `useAuthedQuery` يعطّل structural sharing — كل refetch يصكّك مراجع جديدة فيعيد رسم الجدول كله**

```ts
// frontend/shared/hooks/useAuthedQuery.ts:48
structuralSharing: false,
```

المشاركة البنائية في TanStack Query (مفعّلة افتراضيًا) تعيد استخدام مراجع الكائنات غير المتغيرة بعد الجلب، فيبقى `data` مطابقًا مرجعيًا إن لم تتغير البيانات وتتخطى كل سلاسل memo إعادة الحساب. تعطيلها هنا يعني أن كل refetch — ولو أعاد نفس البيانات بايت ببايت — يصنع مصفوفة `Employee[]` جديدة بالكامل. على هذه الصفحة يتسلسل ذلك فورًا: `setData(employeesData ?? [])` (`EmployeesPage.tsx:132`) ثم إعادة حساب `uniqueVals`/`filtered`/`paginated` كلها (`useEmployeeTableView.ts:58-75`) ثم إعادة رسم الجدول بأكمله. وبما أن الصفحة تشترك في realtime عبر `useRealtimePostgresChanges` (`EmployeesPage.tsx:107-109`، بـ debounce افتراضي ثانيتين في `useRealtimePostgresChanges.ts:46`)، فكل تعديل من أي مستخدم على جدولي `employees`/`apps` يعني إعادة رسم كاملة حتى لو لم يمسّ التغيير أي صف معروض. يضاف أن `placeholderData` غائب تمامًا عن طبقة الاستعلامات المشتركة (لا مطابقات في `frontend/shared/`) فأي تغيير مفتاح — مثل تدوير الشهر في `useMonthlyActiveEmployeeIds.ts:13` — يعني وميض `undefined` لحظيًا.
**العلاج:** إزالة `structuralSharing: false` (أو تعليق يوثق سببًا قاهرًا لتعطيلها)، وإضافة `placeholderData: keepPreviousData` حيث تتغير المفاتيح فعليًا.

**5.3 [ملاحظة] `React.memo` على الجدول غير ذي أثر**

```tsx
// frontend/modules/employees/components/EmployeeTable.tsx:329-335
export const EmployeeDetailedTable = React.memo((props: Readonly<EmployeeDetailedTableProps>) => {
  return (
    <EmployeeTableProvider value={props}>
      <EmployeeDetailedTableInner />
    </EmployeeTableProvider>
  );
});
```

الصفحة تنشئ كائن props جديدًا كل رسم (قوائم وclosures جديدة في `EmployeesPage.tsx:324-354`) فلا ينجح المقارنة السطحية للـ memo أبدًا، وقيمة السياق `value={props}` تتغير هويتها كل رسم أيضًا فتُعاد رسم `Inner` بصرف النظر عن memo. الضرر صفر، لكن الكود يوحي بتحسين أداء لا يحدث.
**العلاج:** حذف memo، أو إن أريد تحسين فعلي فتجزئة السياق أو تثبيت القيمة بـ `useMemo` عند مصدر واحد.

## التوصيات مرتبة بالأولوية

1. **قرار المنتج حول مسار "الحالة مع التاريخ"** (1.1): إما وصل الزنّاد المفقود في قائمة إجراءات الصف أو حذف المسار كاملًا (الحوار + `handleSaveStatusWithDate` + الحالات + الحقول الميتة في السياق). هذا أكبر كتلة كود ميت/معطل في الوحدة.
2. **إصلاح حدود الاستيراد** (4.2, 4.3): تنبيهات صريحة للخلايا المُسقطة ورفض قيم enum غير المعروفة بدل تمرير النص الخام — الاستيراد هو أكبر مدخل بيانات غير موثوق في الصفحة.
3. **تمرير القائمة الكاملة إلى تبويب KPI** (1.5): تعديل سطر واحد في `EmployeesPage.tsx` (استخدام `allEmployees` بدل `employeesData`) يعيد البطاقات إلى معناها.
4. **تقصير `page` إلى `totalPages` في `useEmployeeTableView`** (1.2) مع استخدام `totalPages` في `EmployeeTablePagination` أو حذفه من الـ props.
5. **توحيد مصدر الحقيقة** (3.1 + 1.3): نقل التحرير المتفائل والحذف إلى ذاكرة الاستعلام عبر `queryClient.setQueryData` وrollback في `onError`، وحذف نسخة `data` المحلية.
6. **خفض هدر الجلب** (5.1): حذف جولة `refetchQueries` من `refreshQueriesAfterEmployeeImport` والاستغناء عن `refetchEmployees()` الصريح في `useEmployeeImport`.
7. **إزالة `structuralSharing: false`** من `useAuthedQuery` (5.2) إلا بسبب موثق — تحسين يمس التطبيق كله لا هذه الصفحة فقط.
8. **نظافة بنيوية** (3.2, 3.3, 2.1, 2.2): استيراد خط أنابيب الاستيراد من lib مباشرة، توحيد `calcResidency`، حذف مسار التصدير السريع الميت، وتقصير سياق الجدول من الحقول غير المستهلكة.
9. **عناصر أدنى** (2.3, 2.5, 1.4, 2.6): تصحيح رسالة السجل والتعليقات المضللة، حذف الصادرات بلا مستهلك، وإصلاح لون حلقة الحضور.

## حدود المراجعة

**ما تم التحقق منه:**
- قراءة كاملة (مراجعة عميقة) لكل ملفات النطاق العميق: `EmployeesPage.tsx`، hooks الأربعة، المكونات التسعة، و`lib/queryKeys.ts` و`lib/employeeUtils.ts` و`types/employee.types.ts` و`context/EmployeeTableContext.tsx`.
- قراءة خفيفة مع فتح ملفات للتحقق من ادعاءات محددة: `CommercialRecordsManager.tsx`، `lib/employeeArabicTemplateImport.ts`، `lib/employeeImport.ts`، `lib/employeeValidation.ts`، `lib/employeeKpiViewModel.ts`، والبنية المشتركة (`shared/hooks/useEmployees.ts`, `useAuthedQuery.ts`, `usePagePresence.ts`, `useRealtimePostgresChanges.ts`, `useMonthlyActiveEmployeeIds.ts`, `usePersistentState.ts`, `shared/lib/employeeVisibility.ts`, `shared/components/ui/pagination.tsx`) و`services/employeeService.ts`. `EmployeeFormModal.tsx` قُرئ كاملًا (19 سطرًا).
- أدلة قياس فعلية: `npx vitest run modules/employees` (29 ملفًا / 200 اختبار، كلها ناجحة)، `npx eslint modules/employees` (نظيف)، `npm run typecheck` (ناجح) — تفاصيلها في قسم الأدلة.
- كل اقتباس في هذا التقرير أُعيد التحقق من سطره في الملف نفسه قبل كتابته، وكل ادعاء "بلا مستهلك/بلا مطابقات" مبني على بحث نصي عبر `frontend/` كاملًا.

**ما لم يُتحقق منه:**
- لا تحقق زمن تشغيل (runtime) إطلاقًا: لا تشغيل للتطبيق، لا متصفح، لا e2e، لا قياس رسم فعلي (profiling)؛ كل ملاحظات الأداء استدلال ساكن من سلاسل الـ memo وإعادة الرسم.
- قيود CHECK في قاعدة البيانات لحقول enum (المفترض أن تحجز ملاحظة 4.3) لم تُفحص — backend/SQL خارج النطاق؛ التوصية تبقى صحيحة بغض النظر عنها (الرفع الصريح في الواجهة أدق من الاعتماد على قيد غائب).
- سلوك Supabase Realtime وPresence في الشبكة الحقيقية (زمن الوصول، فقدان الرسائل) لم يُختبر؛ ملاحظتا 1.3 و5.2 مبنيتان على الكود لا على قياس.
- ملفات `frontend/e2e/*.spec.ts` ذُكرت هنا كسياق تغطية فقط ولم تُراجع؛ اختبارات `modules/employees` نفسها وُثّقت نتائج تشغيلها لكن لم تُراجع جودة كل اختبار منها (فيما عدا التحذيرات المذكورة في قسم الأدلة).
- خارج النطاق كليًا: `EmployeeTiersPage.tsx` و`components/tiers/*` (صفحة أخرى)، backend/SQL وmigrations، `ai-backend`، وكل ما هو خلف واجهة `employeeService`.

**بيئة العمل:** Windows، والتنفيذ من `D:\Wasla\frontend`؛ لم تُعدَّل أي شيفرة — هذا التقرير هو الملف الوحيد المُنشأ، والملفات غير المُلتزم بها في المستودع (`DATABASE_CHANGE_POLICY.md`، `docs/FRONTEND_ARCHITECTURE.md`، `docs/SUPABASE_USAGE_CLASSIFICATION.md`) لم تُمس.
