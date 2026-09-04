# مراجعة صفحة الموظفين و UI/UX

التاريخ: 2026-09-04

## نطاق المراجعة

- صفحة القائمة: `frontend/modules/employees/pages/EmployeesPage.tsx`
- شريط الإجراءات، الجدول، الفلاتر، التعديل inline، مؤشرات الأداء
- نموذج إضافة/تعديل الموظف متعدد الخطوات
- ملف الموظف وتبويباته وأقسامه
- مكونات الجدول المشتركة، الترقيم، الخطوات، وأنماط الصفحة
- RTL، الاستجابة، لوحة المفاتيح، قارئ الشاشة، حالات التحميل/الفراغ/الخطأ، واتساق التصميم

## ما تم التحقق منه

- المتصفح المحلي يعمل على `/employees` ويعرض 56 موظفاً و50 صفاً في الصفحة.
- تم فحص عرض سطح المكتب 1280×800، وعرض الجوال 375×812، وعرض مضغوط 639×620.
- تم فتح عرض مؤشرات الأداء، ملف موظف، ونموذج إضافة موظف ثم إغلاقها دون حفظ أو تعديل بيانات.
- `npm run test -w frontend -- modules/employees`: 29 ملفاً و200 اختبار ناجح.
- `npm run typecheck -w frontend`: ناجح.
- `npm run lint -w frontend`: ناجح.

## الخلاصة

الصفحة قوية كأداة تشغيل داخلية: RTL واضح، كثافة مناسبة لسطح المكتب، الجدول غني بالفرز والفلاتر والتعديل inline، وملف الموظف يجمع السياق التشغيلي في مكان واحد. أكبر المخاطر ليست في الشكل الأساسي، بل في الوصول للجوال، كثرة الأعمدة/التبويبات، واتساق اللغة وحالات التفاعل.

## يجب إصلاحه قبل الاعتماد

### 1. تجربة الجوال والتمرير الأفقي

في عرض 375px يظهر الجدول كنافذة بعرض داخلي يقارب 3175px، ويُرى جزء محدود من الأعمدة دون إشارة واضحة إلى وجود تمرير أفقي. هذا يجعل بيانات الهوية والوثائق غير مكتشفة بسهولة. كما أن أزرار الفلاتر وإجراءات الصفوف والترقيم بحجم 28–32px تقريباً، أقل من هدف اللمس الموصى به 44px.

المواضع: `frontend/modules/employees/components/EmployeeTable.tsx:152-153`، `frontend/app/styles/index.css:487-504,655-683`، `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:196-210`، `frontend/shared/components/table/ColumnFilterPopover.tsx:30-75`، `frontend/shared/components/ui/pagination.tsx:147-199`.

الإجراء المقترح: إما تقديم بطاقة/قائمة جوال مختصرة، أو إبقاء الجدول مع تسمية `role="region"`، sticky للهوية/الاسم، مؤشر تمرير مرئي، وضبط كل عناصر التفاعل إلى 44px على الجوال.

### 2. تبويبات ملف الموظف غير مناسبة للجوال

ملف الموظف يعرض 9 تبويبات في `TabsList` مع `flex-wrap`. عند 375px تتحول إلى عدة صفوف وتدفع المحتوى أسفل الشاشة، كما أن زر العودة يظهر مضغوطاً. هذا يرفع تكلفة الوصول للتبويب ويصعّب معرفة التبويب الحالي.

المواضع: `frontend/modules/employees/components/EmployeeProfile.tsx:188-199`، `frontend/app/styles/index.css:487-490`.

الإجراء المقترح: استخدام `ResponsiveTabBar` الموجود في النظام أو قائمة تبويب واحدة قابلة للتمرير/Select على الجوال، مع إبقاء التبويب الحالي في عنوان الصفحة، ومزامنة التبويب مع URL حتى لا يضيع عند إعادة التحميل أو مشاركة الرابط.

### 3. فقدان البيانات غير المحفوظة في نموذج الإضافة/التعديل

إغلاق الـ Dialog يستدعي `onClose` مباشرة، حتى بعد ملء عدة خطوات. لا يوجد تحذير من فقدان البيانات عند الضغط على X أو الخلفية أو إلغاء النموذج.

الموضع: `frontend/modules/employees/components/AddEmployeeModal.tsx:106-107`.

الإجراء المقترح: تتبع dirty state، وإظهار AlertDialog صغير عند الإغلاق إذا كان النموذج غير محفوظاً، مع خيارين واضحين: متابعة التحرير / تجاهل التغييرات.

### 4. أسماء غير وصفية لعناصر الوصول

- أزرار قائمة الصفوف تُعلن لقارئ الشاشة كـ `⋮` فقط، بلا اسم الموظف أو معنى الإجراء.
- أزرار فلاتر رؤوس الأعمدة تعتمد على `title`، ولا تحمل `aria-label` واضحاً في DOM.
- حالات اختيار المدن والتحديد المتعدد ممثلة بصرياً داخل Buttons، لكن دون `aria-pressed` أو `aria-checked`.
- الجدول نفسه بلا `caption` أو `aria-label`، والحاوية القابلة للتمرير ليست منطقة مسماة.

المواضع: `frontend/modules/employees/components/table/EmployeeTableRenderers.tsx:192-205`، `frontend/shared/components/table/ColumnFilterPopover.tsx:25-35`، `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:63-101`، `frontend/modules/employees/components/EmployeeTable.tsx:152-153`.

الإجراء المقترح: أسماء محلية مثل «إجراءات أحسن علي محمد أمير»، `aria-pressed`/`aria-selected` للحالات، `caption` أو `aria-label` للجدول، و`role="region" aria-label="جدول الموظفين" tabindex="0"` للحاوية.

### 5. اتساق اللغة العربية/الإنجليزية

يوجد زر تبديل للإنجليزية، لكن أجزاء عديدة تبقى عربية أو إنجليزية ثابتة: عناوين نموذج الإضافة، زر الإلغاء/السابق، ملف الموظف، أقسام السلف والطلبات والرواتب، نصوص Steps لقارئ الشاشة، وأزرار الترقيم. كذلك توجد أرقام بتنسيق `en-US` وتواريخ بصيغة ثابتة.

المواضع: `frontend/modules/employees/components/AddEmployeeModal.tsx:86-114,153-157`، `frontend/modules/employees/components/EmployeeProfile.tsx:87-114,188-197,230-233`، `frontend/modules/employees/components/profile/EmployeeOrdersSection.tsx:42-108`، `frontend/modules/employees/components/profile/EmployeeProfileOverview.tsx:139`، `frontend/shared/components/ui/pagination.tsx:107,174,191`، `frontend/shared/components/ui/steps.tsx:135-143`.

الإجراء المقترح: نقل كل النصوص إلى i18n، تمرير اللغة الحالية إلى `Intl.NumberFormat` و`Intl.DateTimeFormat`، وترجمة أسماء التبويبات وحالات ARIA أيضاً.

### 6. حالة رفع الملفات غير معلنة دلالياً

شريط رفع التقارير يعرض النسبة بصرياً فقط؛ لا توجد `role="progressbar"` أو `aria-valuenow` أو منطقة live لتحديث اسم الموظف الجاري معالجته. المستخدم الذي يعتمد على قارئ الشاشة لا يعرف تقدم العملية.

الموضع: `frontend/modules/employees/components/EmployeeActionsBar.tsx:55-66,159-176`.

الإجراء المقترح: إضافة progressbar حقيقي، `aria-valuemin/max/now`، و`aria-live="polite"` لملخص التقدم والنتيجة النهائية.

## تحسينات مهمة لاحقاً

### الجدول والقائمة

- الكثافة ممتازة لمسح سريع على سطح المكتب، لكنها تجعل badges النصية ذات 8–9px صغيرة جداً؛ خصوصاً presence وplatform badges في `EmployeeTableRenderers.tsx:67-108`.
- الموظف بلا صورة يحصل على `null` بدلاً من avatar احتياطي، ما يسبب اختلافاً في محاذاة الاسم: `EmployeesViewParts.tsx:69-90`.
- الرمز `•` يستخدم كقيمة مفقودة في عدة خلايا. بصرياً وقارئ الشاشة، «غير متوفر» أو شرطة مع label أوضح.
- حقول IBAN والبريد طويلة جداً في العرض الموسع؛ يلزم truncation مقصود مع tooltip/نسخ واضح، لا الاعتماد على overflow فقط.
- `getContrastTextColor` يرجع أسوداً خالصاً في بعض الحالات، كما أن ألوان العلامات التجارية القادمة من البيانات تحتاج فحص contrast: `EmployeeTableFilters.tsx:28-42`.
- حالة view الرئيسية (`activeView`) محلية فقط ولا تنعكس في URL: `EmployeesPage.tsx:85,256-278`. الفلاتر المهمة والتبويب يجب أن تكون قابلة للمشاركة/الاستعادة.
- أضف `scope="col"` لرؤوس الأعمدة و`aria-busy` أثناء جلب البيانات، مع caption/وصف مختصر للجدول.

### نموذج الإضافة/التعديل

- `SectionTitle` عبارة عن `div` لا heading، رغم أن الأقسام تحمل معنى هيكلياً: `AddEmployeeComponents.tsx:10-15`.
- مدخلات كثيرة بلا `name` أو `autocomplete`، والهاتف يستخدم نصاً مع `inputMode` بدلاً من `type="tel"`. هذا يضعف autofill على الجوال: `EmployeeBasicInfoStep.tsx:73-375`.
- بعض الحقول تحمل `aria-label=" "` رغم وجود label مرتبط؛ الأفضل إزالة القيمة الفارغة أو إعطاء label حقيقياً حتى لا يحدث override في قارئات شاشة أخرى.
- رسائل الأخطاء موجودة، لكن ينبغي ربطها بـ `aria-describedby` و`aria-invalid` وتركيز أول خطأ عند الانتقال بين الخطوات.
- أزرار الاختيارات السريعة وأزرار footer في النموذج بين 28 و36px؛ زد مساحة اللمس على الجوال.
- `URL.createObjectURL(file)` لا يتم إبطاله بعد المعاينة: `AddEmployeeComponents.tsx:100`.

### ملف الموظف ومؤشرات الأداء

- تبويب الحضور يعرض رسالة ثابتة تقود المستخدم عملياً إلى صفحة أخرى؛ يفضّل جعله رابطاً صريحاً أو عرض ملخص حقيقي حتى لا يبدو كميزة غير مكتملة: `EmployeeProfile.tsx:230-233`.
- حالات loading في أقسام الملف نصية فقط (`جارٍ التحميل...`)؛ استخدم skeleton يحافظ على layout واستبدل `...` بـ `…`: `profile/EmployeeAppsSection.tsx:17`، `EmployeeAdvancesSection.tsx:35`، `EmployeeOrdersSection.tsx:30`، `EmployeeSalaryHistorySection.tsx:56`.
- رسم شريط الكفالة في KPI بصري بلا دلالة ARIA؛ أضف label يذكر النسب والقيم: `EmployeeKPIs.tsx:369-392`.
- بعض بطاقات KPI قابلة للنقر فقط عندما تكون القيمة غير صفرية؛ حافظ على affordance ثابت أو أضف شرحاً للحالة غير القابلة للنقر.
- حذف المستند يستخدم native `confirm` بينما بقية الصفحة تستخدم AlertDialog؛ وحّد النمط: `profile/EmployeeDocuments.tsx:45`.

## ما يعمل جيداً

- هرمية الصفحة واضحة: breadcrumb، عنوان، عدد النتائج، ثم view switch والـ toolbar.
- اتجاه RTL والتمييز اللوني الأساسي متسقان مع هوية لوحة التحكم.
- اسم الموظف قابل للفتح بالزر، والملف يملك زر عودة واضحاً.
- حذف الموظف محمي بتأكيد AlertDialog.
- الفرز والفلاتر والتعديل inline مبنية على عناصر تفاعلية قابلة للوحة المفاتيح، ويوجد undo/rollback في مسار التعديل.
- نموذج الإضافة منظم إلى خطوات، والـ Dialog مقيد الارتفاع وله منطقة تمرير داخلية.
- حالات القائمة الأساسية موجودة: loading، error مع retry، وempty state.
- build/typecheck/test/lint في النطاق الحالي سليمة؛ المشكلات أعلاه أساساً تحسينات وصول وتجربة وليست أخطاء compilation.

## ترتيب التنفيذ المقترح

1. إصلاح targets/labels/ARIA في الجدول والفلاتر وقائمة الصف، وإضافة scroll affordance.
2. إعادة تصميم تنقل ملف الموظف ونموذج الإضافة للجوال مع dirty guard.
3. إكمال i18n والتنسيق المحلي للتواريخ والأرقام وحالات ARIA.
4. تحسين loading/empty states، avatars الاحتياطية، دلالة القيم المفقودة، وتسريب object URLs.
5. إضافة اختبار E2E مصادق عليه للجوال؛ الاختبارات الحالية لا تغطي route المحمي لأن متغيرات `E2E_DASHBOARD_EMAIL` و`E2E_DASHBOARD_PASSWORD` غير متوفرة في البيئة.
