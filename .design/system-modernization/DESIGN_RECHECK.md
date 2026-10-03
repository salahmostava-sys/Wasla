# إعادة فحص UI/UX — Wasla

التاريخ: 2026-10-03. المهارات: design-review وwebapp-testing وweb-design-guidelines.

## حالة الإصلاح

أُصلحت الملاحظات الخمس أدناه؛ أوصافها تسجل حالة ما قبل الإصلاح. التحسين الاختياري الخاص بوجهة نتيجة المركبة ما زال قائمًا.

| الملاحظة | النتيجة والتحقق |
|---|---|
| أخطاء الموظف | معرفات ثابتة للرسائل وaria-describedby وaria-invalid؛ تحقق فعلي بمخطط النموذج واختبار وصول للرسائل |
| أسماء الحقول | أسماء مترجمة صريحة للحقول، بما فيها IBAN والسجل التجاري؛ إزالة معرف عنوان مكرر |
| رد الدخول القديم | رقم نسخة للبيانات يتغير عند تعديلها؛ تجاهل خطأ النسخة القديمة مع استمرار عرض خطأ البيانات التي لم تتغير |
| اختيار الشهر | 44×44px تحت 768px وحلقة تركيز مرئية؛ وضع غلاف إدخال HeroUI المخفي خارج تدفق التخطيط يمنع التجاوز الأفقي |
| الإنجليزية | اتجاه html يتبع dir الخاص باللغة ومحاذاة خيارات Select باستخدام text-start؛ الاتجاه المقاس ltr |

أدلة ما بعد الإصلاح: [recheck-fix-verification.json](recheck-fix-verification.json) ولقطات [recheck-fixes](screenshots/recheck-fixes/). أُعيد فحص المكونات بالمقاسات الثلاثة في الوضعين، دون تجاوز أفقي أو أخطاء JavaScript. الصفحات الداخلية الكاملة لم تُختبر لعدم توفر جلسة دخول. صفحة الاختبار المؤقتة أزيلت بعد التحقق.

الاختبارات الجديدة: تغيير البريد أو كلمة المرور أثناء الطلب، بقاء خطأ المحاولة دون تعديل البيانات، أسماء الحقول، وربط أخطاء المخطط بالحقول. اختبارات الواجهة: **362 ملفًا، 3501 اختبار ناجح**. فحص الأنواع وLint الصارم والبناء نجحت، وكذلك اختبارا الدخول في Playwright.

## النطاق والنتيجة

فُحصت صفحة الدخول الفعلية، والمكونات الفعلية للبحث العام واختيار الشهر والتبويبات والبيانات الأساسية للموظف داخل صفحة اختبار مؤقتة تستخدم مزودات التطبيق الفعلية. فُحصت المقاسات 1280×800 و768×1024 و375×812، والوضعان الفاتح والداكن للمكونات. صفحة الاختبار لا تثبت سلامة تخطيط نافذة الموظف أو الصفحات الداخلية كاملة؛ هذه الصفحات تتطلب جلسة دخول غير متاحة. لم تُحفظ بيانات. كود الإنتاج لم يُعدّل أثناء التشخيص، ثم عُدّل في مرحلة الإصلاح بناءً على طلب المستخدم.

نجحت الاختبارات المركزة: 4 ملفات، 27 اختبارًا. لم تظهر أخطاء JavaScript غير معالجة أو تجاوزات أفقية في سيناريوهات المكونات المفحوصة. الحالات التالية ليست مغطاة بالكامل بهذه الاختبارات، وثبتت بفحص المتصفح والمصدر.

## ملاحظات الجولة قبل الإصلاح

### 1. [P1] أخطاء نموذج الموظف غير مرتبطة بالحقول لقارئ الشاشة

المصدر: `frontend/modules/employees/components/add-modal/AddEmployeeComponents.tsx:31` و`:35`، واستخداماته في `EmployeeBasicInfoStep.tsx`.

بعد تشغيل التحقق الفعلي بمخطط النموذج على القيم الافتراضية، تظهر رسالة «الاسم مطلوب»، لكن حقل `employee-name` لا يحمل `aria-invalid` أو `aria-describedby` أو `aria-errormessage`. المكون F يعرض رسالة نصية بدون معرف يربطها بالحقل. المستخدم الذي يتنقل بين الحقول بقارئ الشاشة لا يحصل على حالة الخطأ ورسالتها عند الحقل.

الإصلاح المقترح: معرف ثابت لرسالة كل حقل، وربط الرسالة بالحقل وإضافة حالة invalid عند وجود الخطأ. اختبار التحقق الفعلي والوصول إلى رسالة الخطأ من الحقل.

الدليل: [employee-validation-mobile.png](screenshots/recheck/employee-validation-mobile.png)، و[recheck-extra.json](recheck-extra.json).

### 2. [P2] أسماء بعض حقول الموظف تستخدم المثال بدل اسم الحقل

المصدر: `frontend/modules/employees/components/add-modal/EmployeeBasicInfoStep.tsx:100` و`:170` و`:317`.

لقطات شجرة الوصول تثبت أن المسمى الوظيفي يُعلن باسم «مثال: مندوب توصيل، محاسب، مشرف...»، ومعرف التليجرام باسم «مثال: 6325368626»، وIBAN باسم `SA0000000000000000000000`. هذه الأسماء تحجب التسميات المرئية المرتبطة باستخدام htmlFor. حقل الاسم الكامل يحتفظ باسم صحيح؛ المشكلة ليست في جميع الحقول.

الإصلاح المقترح: ربط المدخلات بالتسميات المرئية باستخدام aria-labelledby أو اسم صريح مترجم؛ عدم استخدام placeholder كاسم وصول عند وجود تسمية.

الدليل: [recheck-extra.json](recheck-extra.json).

### 3. [P2] رد الدخول القديم يضع خطأ على بيانات جديدة

المصدر: `frontend/modules/auth/hooks/useLoginForm.ts:139` و`:149` و`:168`.

ابدأ تسجيل الدخول، ثم عدّل البريد وكلمة المرور أثناء انتظار الرد، ثم أعد رد «بيانات غير صحيحة» للمحاولة القديمة. يظل تعديل الحقول متاحًا أثناء الطلب، وتظهر الرسالة القديمة ويصبح البريد الجديد aria-invalid=true. مسح الخطأ عند التعديل يعالج الخطأ الموجود بالفعل، لكنه لا يبطل نتيجة طلب ما زال قيد الانتظار.

الإصلاح المقترح: تجاهل نتائج المحاولة إذا تغيرت بياناتها، أو تعطيل تعديل الحقول أثناء إرسالها. تغطية تأخر الرد والتعديل أثناء الانتظار باختبار.

الدليل: [login-stale-error-mobile.png](screenshots/recheck/login-stale-error-mobile.png)، و[recheck-observations.json](recheck-observations.json). رد المصادقة حُوكي دون إرسال محاولة دخول فعلية.

### 4. [P2] اختيار الشهر يحتاج أهداف لمس أكبر ومؤشر تركيز مرئي

المصدر: `frontend/shared/components/Temporal/GlobalMonthPicker.tsx:38` و`:72`.

قياس أزرار السابق والتالي على عرض 375px هو 28×28px، أقل من هدف المشروع 44px للجوال. إدخال الشهر الشفاف يقبل تركيز لوحة المفاتيح، لكن غلافه opacity=0 ولا يظهر مؤشر تركيز على العنصر المرئي المحيط به؛ لا يستطيع المستخدم معرفة موضع التركيز.

الإصلاح المقترح: توسيع مساحة اللمس على الجوال إلى 44px، وإظهار حلقة focus-within على الحاوية المرئية لا على الإدخال الشفاف.

الدليل: [month-keyboard-focus-mobile.png](screenshots/recheck/month-keyboard-focus-mobile.png)، وملفا القياسات JSON.

### 5. [P2] القوائم المنبثقة تبقى RTL عند اختيار الإنجليزية

المصدر: `frontend/app/styles/index.css:288`، و`frontend/shared/components/ui/select.tsx:180` و`:202`.

بعد التحويل للإنجليزية يصبح html.dir=ltr، لكن قاعدة CSS العامة html { direction: rtl } تفرض الاتجاه العربي. قائمة Select المنقولة خارج حاوية الصفحة ترث RTL؛ خياري Orders وShifts ظهرا باتجاه rtl ومحاذاة يمين. المحاذاة text-right في المكون تعزز المشكلة. التحقق أُعيد مع HeroUiRootProvider الفعلي.

الإصلاح المقترح: جعل اتجاه html يتبع اللغة، واستخدام محاذاة منطقية text-start داخل الخيارات، مع الحفاظ على أي اتجاه صريح مطلوب للمحتوى.

الدليل: [select-english-mobile.png](screenshots/recheck/select-english-mobile.png)، و[recheck-extra.json](recheck-extra.json).

## تحسين أقل أولوية

**[P3] نتيجة بحث المركبة تفتح القائمة العامة:** `frontend/shared/components/GlobalSearch.tsx:57` يوجّه أي نتيجة مركبة إلى `/motorcycles` دون معرف أو مرشح للمركبة المختارة، بينما نتيجة الموظف تحمل معرفه. تم إثبات الرابط فقط؛ الوصول إلى صفحة المركبات بعد الدخول لم يُختبر. يُفضّل فتح المركبة أو تصفية قائمتها لتقليل إعادة البحث. الدليل: [search-vehicle-mobile.png](screenshots/recheck/search-vehicle-mobile.png).

## أدلة العرض والتحقق

لقطات ما بعد الإصلاح الفاتحة: [1280](screenshots/recheck-fixes/employee-controls-1280-light.png)، [768](screenshots/recheck-fixes/employee-controls-768-light.png)، [375](screenshots/recheck-fixes/employee-controls-375-light.png).

لقطات ما بعد الإصلاح الداكنة: [1280](screenshots/recheck-fixes/employee-controls-1280-dark.png)، [768](screenshots/recheck-fixes/employee-controls-768-dark.png)، [375](screenshots/recheck-fixes/employee-controls-375-dark.png).

الحالات التفاعلية بعد الإصلاح: [تعديل بيانات الدخول أثناء الطلب](screenshots/recheck-fixes/login-pending-edit-mobile.png)، [تركيز الشهر](screenshots/recheck-fixes/month-focus-mobile.png)، [القائمة الإنجليزية](screenshots/recheck-fixes/select-english-mobile.png).

لقطات الدخول: [1280](screenshots/recheck/login-1280.png)، [768](screenshots/recheck/login-768.png)، [375](screenshots/recheck/login-375.png).

لقطات المكونات الفاتحة: [1280](screenshots/recheck/controls-1280-light.png)، [768](screenshots/recheck/controls-768-light.png)، [375](screenshots/recheck/controls-375-light.png).

لقطات المكونات الداكنة: [1280](screenshots/recheck/controls-1280-dark.png)، [768](screenshots/recheck/controls-768-dark.png)، [375](screenshots/recheck/controls-375-dark.png).

المعايير المساندة: [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md)، وDESIGN.md الخاص بالمشروع. الأولوية الحالية: ربط أخطاء الموظف بالحقول، ثم أسماء الحقول، ثم حالات الدخول والشهر واتجاه الإنجليزية.
