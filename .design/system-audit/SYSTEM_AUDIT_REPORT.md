# تقرير فحص وصلة — ٤ أكتوبر ٢٠٢٦

أُنجز فحص الواجهة صفحة صفحة، وأُصلحت المشاكل المثبتة محليًا. غطى الفحص ٢٢ مدخلًا في جرد المسارات و٥٣ حالة صفحة أو تبويب، ثم ٤ تبويبات إضافية للصلاحيات والمخالفات، إضافة إلى تسجيل الدخول و١٣ رابط تحويل قديم و١٠ نوافذ إدخال. بعد طلب التنفيذ، أُضيفت إصلاحات حالة الحساب والصلاحيات وقفل الشهر وإلغاء الجلسات، وتوحيد ميزانية محاولات الطلبات، مع اختبارات معزولة ناجحة. [تقرير التنفيذ الأحدث](D:/Wasla/.design/system-audit/REMEDIATION_REPORT.md) يوضح النتائج وما لم يُطبق على قاعدة المشروع. الفحص الأمني المستقل الشامل يبقى غير مكتمل بسبب حد المراجعين؛ لا يوجد اعتماد أمني للنظام.

## نطاق الفحص وأدلته

- تشغيل البناء الفعلي في Chromium بعروض ٣٧٥ و٧٦٨ و١٢٨٠ بكسل، مع الوضع الداكن على الموبايل.
- المرور على الحالات الفارغة ثم بيانات اصطناعية تشمل أسماء عربية وإنجليزية طويلة، موظفين ومركبات وصيانة وفواتير ورواتب وإجازات ومعاملات مالية. عدد ٥٣ يشمل بعض التبويبات المكررة عبر مسارات مختلفة، وليس ٥٣ صفحة مستقلة.
- رصد أخطاء JavaScript، عناصر التحكم الخارجة عن مساحة الصفحة، والأزرار المرئية بلا اسم واضح؛ ثم مراجعة الصور بصريًا. أُضيفت صور أسفل الصفحات بعد تمرير منطقة المحتوى الفعلية بعرضي ٣٧٥ و١٢٨٠، بعد انتظار انتهاء حركات تغيير المقاس.
- فتح وإغلاق نوافذ إضافة الموظف والمنصة والسلفة والمركبة والتسليم والصيانة والفاتورة والإجازة والسكيمة والمستخدم، بثلاثة أحجام. لم تُحفظ سجلات حقيقية من المتصفح.
- محاكاة HTTP 503 للموظفين والتنبيهات والصيانة والمالية: ظهرت رسالة الخطأ وزر إعادة المحاولة، واستعادت الصفحات بياناتها بعد إصلاح الاتصال الاصطناعي. أخطاء 503 في هذا الاختبار متعمدة.
- مقارنة فاتورتين بسعري ٣٥ و٤٥ ر.س، والبحث عن أرخص عرض، ثم حالة البحث بلا نتائج. الاختبار نجح.

الخادم والمتصفح استخدما بيانات وحسابًا وهميين على loopback، مع اعتراض المصادقة ومنع الاتصالات الخارجية للخدمات، باستثناء تحميل الخطوط. لم تُعدل قاعدة الإنتاج، ولم تُرسل رسائل تيليجرام. نجاح العرض والاختبارات المعزولة لا يثبت نجاح الحفظ أو الدفع أو رفع الملفات على الخدمات الحقيقية، ولا زمن الأداء في الإنتاج. لم يُجر اختبار حمل أو محاكاة هجوم DOS على الإنتاج.

## الإصلاحات المنفذة

| المشكلة | النتيجة بعد الإصلاح | التحقق |
|---|---|---|
| شريط الصيانة يضيق عند المقاسات المتوسطة | البحث والتاريخ وزر الإضافة يلتفون دون خروج عن الصفحة | صور ٣ أحجام وبيانات طويلة |
| تعديل وحذف كروت الصيانة يظهران عند التحويم فقط | الزران ظاهران للمس ولوحة المفاتيح | مراجعة الموبايل والفاتح والداكن |
| أسماء قطع الغيار الطويلة تدفع إجراءات الجدول خارج الإطار | جدول بعرض أدنى وتمرير أفقي يصل لكل الأعمدة والإجراءات | بيانات طويلة وصور موبايل |
| كروت أرشيف الفواتير تتسع خارج الشاشة | التفاف الاسم والوصف مع بقاء المبلغ واضحًا | مراجعة بيانات وفلاتر ومقارنة أسعار |
| قصّ الأرقام والعملات والعناوين في كروت الإحصاء | القيمة والوصف يلتفان دون حذف جزء من المبلغ | استهلاك الوقود وتقارير المركبات |
| عنوان سجل النشاطات يتكسر وسط الكلمة | تخطيط مرن يحتفظ بالعنوان وأزراره | عرض ٣٧٥ بكسل |
| الإعدادات تحتوي منطقة main داخل main | منطقة إعدادات مسماة داخل منطقة المحتوى الوحيدة | اختبار دلالات الصفحة |
| أزرار صورة الملف الشخصي وإظهار كلمات المرور بلا أسماء مميزة | أسماء واضحة لكل حقل، وحالة إظهار مرتبطة بالحقل الصحيح | اختبار النقر والحالة |
| تبديل عرض الرواتب بالأيقونات بلا اسم أو حالة | تسميات عربي/إنجليزي وحالة aria-pressed | اختبار تغيير العرض |
| أزرار إضافة الإيراد والمصروف غير مميزة | أسماء واضحة مستقلة | اختبار الصلاحيات وقيمة العملية |
| تحديث طلبات وحملات تيليجرام بلا اسم واضح | زر تحديث مسمى | اختبار إعادة التحميل ومراجعة المتصفح |
| حقول الصيانة والإجازة ومربعات النص لا ترتبط بعناوينها | ربط label بالحقل، ومعرفات تلقائية فريدة ومناسبة للحقول المتكررة | اختبارات اختيار الحقول باسمها |
| رسالة الدخول تعرض تفاصيل الخطأ الخام | رسالة عربية أو إنجليزية قابلة للفهم دون Error أو تفاصيل داخلية | اختبار الترجمتين وتعطل مصادقة المتصفح |
| إعداد إعادة المحاولة العام رقمي ويعيد حتى الأخطاء النهائية | استخدام سياسة المشروع: تمنع إعادة أخطاء 4xx ذات الحالة المعروفة والإلغاء، وتحد المحاولات الأخرى | ٤٦ اختبارًا لسياسة الاستعلامات والمصادقة والطلبات |
| قسيمة PDF مقبولة نظريًا لكن حد جسم طلب تيليجرام يمنعها | توحيد حد الملف ٣ MiB وحد Base64 والتحقق والخادم؛ إبقاء حدود المسارات الأخرى مستقلة | خادم Express حقيقي: قبول الحد، ورفض التجاوز والمسار غير المختص بـ413 |

حد قسيمة PDF هو ٣ MiB؛ تتحول إلى ٤ MiB من Base64 مع مساحة محدودة لبيانات JSON، تحت حد طلب الوظيفة البالغ ٤٫٥ MB. [توثيق Vercel الرسمي](https://vercel.com/docs/functions/limitations). الحد السابق ٥ MiB لم يكن قابلًا للمرور فعليًا عبر حد جسم الطلب ٢٥٦ KiB. لم يُختبر رفع حقيقي إلى تيليجرام أو Storage.

## الاختبارات النهائية

| الفحص | النتيجة |
|---|---|
| كامل اختبارات الواجهة بعد إصلاح رسالة الدخول | ٣٥٤٥ اختبارًا ناجحًا، ٣٦٧ ملفًا |
| اختبارات سياسة الاستعلامات بعد ربط الإعداد العام | ٤٦ ناجحة؛ ثم TypeScript وESLint وبناء جديد |
| كامل اختبارات الخادم بعد توحيد حدود PDF | ٦٥٩ ناجحة، دون فشل أو تخطٍ |
| TypeScript وESLint دون تحذيرات | ناجحان |
| بناء الواجهة | ناجح |
| ميزانية الحزم gzip | أول تحميل ٣٣٧٫٢ / ٦٠٠ KB؛ أكبر حزمة ٢٦٤٫٩ / ٢٧٠ KB؛ الإجمالي ١٦٠٥٫٧ / ١٦٥٠ KB |
| سلامة تاريخ migrations وgit diff | ناجحان، لا migrations جديدة |
| الجولة النهائية ذات البيانات الاصطناعية | ٥٣ حالة؛ صفر أخطاء تشغيل، صفر عناصر خارجة غير قابلة للتمرير، صفر أزرار مرئية بلا اسم وفق الفحص الآلي |
| نوافذ الإدخال وروابط التحويل | ١٠ نوافذ فتحت وأغلقت؛ ١٣ رابطًا انتقلت لوجهتها الصحيحة |

الجداول المالية واليومية العريضة تستخدم تمريرًا أفقيًا مقصودًا، وقد يظهر جزء من الجدول حتى يتم التمرير. الفحص الآلي يستثني هذا التمرير من التداخلات، وليس شهادة شاملة بمطابقة WCAG. مراجعة الألوان والوضع الداكن بصرية، دون قياس شامل لنسب التباين.

## الطلبات والأداء

الأعداد في جدول التغطية تشمل طلبات API عند تحميل صفحة من جديد، بما فيها المصادقة والإعدادات المشتركة؛ تستثني ملفات JavaScript والصور والخطوط. هي خط أساس ببيانات صغيرة، وليست تكلفة طلبات كل نقرة أو أحجام الإنتاج.

في جولة البيانات: لوحة التحكم ١٠، الموظفون ١٦، الحضور ١٥، الطلبات ١٨، الوقود ١٥، الرواتب ٢٦، المالية ١٢. في سيناريو التنقل بعد زيارة الصفحات مسبقًا، الانتقال من الموظفين إلى الطلبات ثم العودة إلى الموظفين أعاد استخدام الذاكرة المؤقتة ولم يرسل طلبات API جديدة. هذا يصف التنقل ببيانات دافئة فقط؛ لا يعني أن أول فتح لهذه الصفحات بلا طلبات.

نُفذ توحيد ميزانية المحاولات بعد هذه الجولة. المقارنة المعزولة بالمكتبات الفعلية أكدت نزول طلبات GET عند أخطاء JSON 503 و520 من ٨ إلى ٤، و403 من طلبين إلى طلب واحد؛ بقي 500 عند طلبين. حفظ حالة HTTP وعلامة المحاولات الداخلية في خطأ Data API يمنع طبقة الاستعلام من تكرار ميزانية SDK. الأعداد الطبيعية أعلاه لا تتغير بهذه المعالجة. فُحص أيضًا تجميع ٤٥ ألف سجل وهمي؛ صحة النتائج نجحت، ووسيط حسابات CPU نحو ٩٨ ملّي ثانية، دون قياس SQL أو الشبكة أو الرسم. [تفاصيل القياس وحدوده](D:/Wasla/.design/system-audit/REMEDIATION_REPORT.md).

## الأمان: نتائج إضافية مع فجوة معلنة

نجح تشغيل مراجعين مستقلين إضافيين من المصدر، ثم مراجع مستقل لبيئة التشغيل والنشر، واستؤنف المنسق وأعد تسعة تكليفات تغطي ٤٣ وحدة. بعد اكتمال مراجع البيئة، رُفضت محاولتان لإنشاء مراجع البحث التالي ومحاولتان لاستئناف المنسق برسالة `agent thread limit reached`. الحالة النهائية `incomplete`؛ السبب مسجل حرفيًا في بيانات التشغيل، وليس اختصارًا طوعيًا للوقت أو الميزانية.

[مهارة security-audit](C:/Users/MUHIMMAT/.agents/skills/security-audit/SKILL.md) تشترط “independent verification of `confirmed` records”. لا تكفي المراجعات المحددة لإتمام جولات البحث ونقاد التغطية والتحقق المستقل النهائي، لذلك لم تُرقّ الملاحظات إلى ثغرات مؤكدة ولم يُمنح النظام اعتمادًا أمنيًا.

| المرشح من قراءة المصدر في نقطة الفحص السابقة | التنفيذ اللاحق والتحقق المتبقي |
|---|---|
| تعديل الملف الشخصي قد يسمح للمستخدم المعطل بتغيير is_active | أُضيف شرط النشاط وحارس تغيير حالة الحساب، ونجحت حالات القاعدة الدنيا؛ يلزم تحقق مستقل وكتالوج ممثل قبل التطبيق |
| حذف صف الرفض الشخصي قد يعيد صلاحيات قالب الدور لمستخدم مفوض بالإعدادات | أُصلحت سياسة الحذف ونجح بقاء الرفض والصلاحية الناتجة؛ يلزم تحقق مستقل من الإصلاح الحالي |
| قفل الشهر يعتمد على العميل دون قيد مماثل ظاهر على daily_orders | أُضيفت حراسة SQL للإضافة والتعديل والحذف والنقل، ونجح اختبار قفل متزامن؛ الترحيل معلق |
| إلغاء الجلسة يمرر UUID إلى signOut الذي يتوقع JWT | أُضيفت RPC للمستخدم المستهدف ووقت إلغاء الجلسات، وفُحص تنظيف الواجهة؛ توافق المزود وامتيازات جداول Auth لم تثبت على كتالوج كامل |

المراجعان أبقيا السلاسل الأربع للتحقق دون درجة خطورة. واستبعدا اعتبار اختلاف دور admin في الـAPI ثغرة غير مقصودة: الاستثناء موثق في [قرار الصلاحيات](D:/Wasla/docs/permissions/SUPER_ADMIN_AUTHORIZATION.md:118). تغيير هذا القرار يحتاج حسم سياسة المنتج؛ الاختلاف وحده لا يثبت خللًا.

سجل الاستئناف يضم ٤٣ وحدة مؤجلة، ولم ينطلق أي مراجع بحث من التكليفات التسعة بسبب الحد. `findings.json` خالٍ لغياب التصنيف والتحقق الرسميين، وليس دليلًا على خلو النظام من الثغرات. اجتاز السجل وملف النتائج مدققي الصيغة الرسميين؛ هذا يثبت الصيغة فقط. النسخة السابقة ذات ٤٢ وحدة حُفظت في `security/history/initial-partial` وتبقى تاريخية.

في تنفيذ الإصلاحات اللاحق، استُخدم عزل Docker فعلي للشبكة والملفات والبيئة والموارد والوقت. نجحت ٦٦٤ حالة للخادم، و٢٨ حالة SQL في قاعدة دنيا، وأربع حالات لخدمة المصادقة وAuthProvider؛ TypeScript والـlint للملفات المعدلة نجحا. لم تُحفظ ملفات تشغيل من العزل عبر إجراء ترقية الأدلة الأمني، ولم يعمل مراجع مستقل على الإصلاحات الحالية. بناء الواجهة وVitest الكاملان بعد هذه التعديلات يحتاجان اعتماديات Linux الأصلية غير الموجودة محليًا. تفعيل بوابة البيانات وقواعد الإنتاج وإعدادات المزود والنشر ومقاومة DOS في الإنتاج لم تُثبت. مراجعة PDF المحددة واختباراته الوظيفية لا تعادل فحص خدمة فعلية.

[التقرير الأمني الحالي](D:/Wasla/.design/system-audit/security/REPORT.md)، [الفجوات المطلوبة](D:/Wasla/.design/system-audit/security/NEEDS-VALIDATION.md)، [سجل الوحدات](D:/Wasla/.design/system-audit/security/coverage-ledger.json)، [المراجعة الإضافية الأولى](D:/Wasla/.design/system-audit/security/independent-source-review.md)، [المراجعة الإضافية الثانية](D:/Wasla/.design/system-audit/security/focused-final-source-review.md). خطة الإرسال الكاملة محفوظة خارج المشروع لاستئناف المراجعة عند توفر سعة للمراجعين.

## المقترحات بالترتيب

1. استكمال تحقق الأمان المستقل في بيئة قاعدة معزولة، خصوصًا تعطيل الحسابات والصلاحيات وقفل الشهر وإلغاء الجلسات. هذه أعلى أولوية قبل وصف الحماية بأنها مكتملة.
2. التحقق من الترحيلين المعلقين في baseline كامل والمزود المعزول، ثم استخدام مسار النشر الرسمي؛ توحيد المحاولات نُفذ واختُبر بالفعل كما يوضح تقرير التنفيذ.
3. قياس p95 ووقت الاستعلام وحجم النتائج على بيانات ممثلة للإنتاج؛ إعطاء الرواتب والطلبات الأولوية لأنها الأعلى طلبات في هذه الجولة. جمع الطلبات في RPC أو تأخير تحميل التبويب يحتاج قياسًا وعقود صلاحيات واضحة أولًا.
4. جعل تبويبات تيليجرام على الموبايل قائمة اختيار مختصرة؛ التبويبات الحالية كلها تعمل لكن قائمة العشرة أقسام تدفع المحتوى لأسفل.
5. إضافة إشارة تمرير أفقي ثابتة للجداول العريضة وتدقيق لوحة المفاتيح والتباين بشكل مخصص؛ تحسن تجربة الموبايل دون ضغط البيانات في أعمدة غير مقروءة.

## أدلة قبل وبعد

- شريط الصيانة: [قبل على ٧٦٨](D:/Wasla/.design/system-audit/evidence/pop-before-maintenance-768.png)، [بعد](D:/Wasla/.design/system-audit/evidence/pop-final-maintenance-768.png).
- قطع الغيار على الموبايل: [قبل](D:/Wasla/.design/system-audit/evidence/pop-before-maintenance-inventory-375.png)، [بعد](D:/Wasla/.design/system-audit/evidence/pop-final-maintenance-inventory-375.png).
- أسماء الفواتير الطويلة: [قبل](D:/Wasla/.design/system-audit/evidence/pop-before-maintenance-invoices-375.png)، [بعد](D:/Wasla/.design/system-audit/evidence/pop-final-maintenance-invoices-375.png).
- [القيم المالية بعد الإصلاح](D:/Wasla/.design/system-audit/evidence/pop-final-fuel-375.png)، [سجل النشاطات](D:/Wasla/.design/system-audit/evidence/pop-final-settings-activity-375.png)، [الدخول على الموبايل](D:/Wasla/.design/system-audit/evidence/login-mobile.png).
- [مقارنة فاتورتين](D:/Wasla/.design/system-audit/evidence/compare-populated-375.png)، [نتائج باحث أفضل سعر](D:/Wasla/.design/system-audit/evidence/quote-populated-375.png).
- [دليل إعادة الفحص](D:/Wasla/.design/system-audit/tools/README.md)، [سجل التغطية المختصر](D:/Wasla/.design/system-audit/coverage-summary.json)، [نتيجة اختبارات الواجهة](D:/Wasla/.design/system-audit/frontend-tests-final.log)، [نتيجة اختبارات الخادم](D:/Wasla/.design/system-audit/server-tests.log).

التغييرات محلية في مجلد المشروع؛ لم يتم نشرها ضمن هذا الطلب. [رابط المعاينة المحلية](http://localhost:5173/login) يعمل مع خدمة الواجهة المحلية، والوصول إلى البيانات الفعلية يعتمد على الخادم وإعدادات المصادقة الخاصة بالمشروع.

## جدول التغطية التفصيلي

يُضاف أدناه سجل كل حالة مع عدد الطلبات ونتيجة الفحص ومجموعة الصور. «اجتاز» تعني حدود المتصفح والبيانات والأحجام المذكورة أعلاه، ولا تعني اعتماد كل عمليات الكتابة أو الأمان.

| # | الصفحة / التبويب | المسار | طلبات الفتح | النتيجة / التغيير | الصور |
|---|---|---|---|---|---|
| 1 | لوحة التحكم | `/` | 10 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-1.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-1.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-1.webp) |
| 2 | الموظفون | `/employees` | 16 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-1.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-1.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-1.webp) |
| 3 | الحضور والانصراف | `/attendance` | 15 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-1.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-1.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-1.webp) |
| 4 | الإجازات | `/leaves` | 13 | ربط عناوين حقول الطلب | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-1.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-1.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-1.webp) |
| 5 | التنبيهات | `/alerts` | 10 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-1.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-1.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-1.webp) |
| 6 | التطبيقات | `/apps` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-1.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-1.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-1.webp) |
| 7 | إعدادات المنصات | `/apps/settings` | 10 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-2.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-2.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-2.webp) |
| 8 | الطلبات | `/orders` | 18 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-2.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-2.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-2.webp) |
| 9 | المحفظة والعهد | `/orders?tab=wallet` | 10 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-2.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-2.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-2.webp) |
| 10 | استهلاك المناديب | `/fuel` | 15 | إصلاح قص العملات | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-2.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-2.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-2.webp) |
| 11 | المخالفات | `/violation-resolver` | 10 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-2.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-2.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-2.webp) |
| 12 | الاتصالات | `/employee-tiers` | 11 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-2.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-2.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-2.webp) |
| 13 | الرواتب | `/salaries` | 26 | تسمية تبديل العرض | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-3.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-3.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-3.webp) |
| 14 | مخططات الرواتب | `/settings?tab=schemes` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-3.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-3.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-3.webp) |
| 15 | السلف | `/advances` | 10 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-3.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-3.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-3.webp) |
| 16 | المصاريف والإيرادات | `/finance` | 12 | تسمية زري الإضافة | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-3.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-3.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-3.webp) |
| 17 | المركبات | `/motorcycles` | 13 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-3.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-3.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-3.webp) |
| 18 | توزيع المركبات | `/vehicle-assignment` | 13 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-3.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-3.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-3.webp) |
| 19 | الصيانة والمخزون | `/maintenance` | 11 | إصلاح التفاف الشريط وإظهار الإجراءات | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-4.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-4.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-4.webp) |
| 20 | تقرير المركبة | `/maintenance/vehicle-report` | 14 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-4.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-4.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-4.webp) |
| 21 | إعدادات النظام | `/settings` | 8 | منطقة محتوى رئيسية واحدة | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-4.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-4.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-4.webp) |
| 22 | الملف الشخصي | `/profile` | 9 | أسماء وحالة إظهار كلمة المرور | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-4.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-4.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-4.webp) |
| 23 | الطلبات shifts | `/orders?tab=shifts` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-4.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-4.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-4.webp) |
| 24 | الطلبات app-report | `/orders?tab=app-report` | 18 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-4.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-4.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-4.webp) |
| 25 | الطلبات summary | `/orders?tab=summary` | 18 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-5.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-5.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-5.webp) |
| 26 | الصيانة inventory | `/maintenance?tab=inventory` | 9 | إصلاح التمرير الأفقي | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-5.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-5.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-5.webp) |
| 27 | الصيانة invoices | `/maintenance?tab=invoices` | 9 | إصلاح التفاف الكروت | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-5.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-5.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-5.webp) |
| 28 | الصيانة vehicle-reports | `/maintenance?tab=vehicle-reports` | 10 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-5.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-5.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-5.webp) |
| 29 | الإعدادات company | `/settings?tab=company` | 9 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-5.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-5.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-5.webp) |
| 30 | الإعدادات telegram | `/settings?tab=telegram` | 11 | تسمية تحديث الطلبات والحملات | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-5.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-5.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-5.webp) |
| 31 | الإعدادات payslip | `/settings?tab=payslip` | 10 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-6.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-6.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-6.webp) |
| 32 | الإعدادات users | `/settings?tab=users` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-6.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-6.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-6.webp) |
| 33 | الإعدادات activity | `/settings?tab=activity` | 12 | إصلاح العنوان | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-6.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-6.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-6.webp) |
| 34 | الإعدادات profile | `/settings?tab=profile` | 9 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-6.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-6.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-6.webp) |
| 35 | حركة الخزينة والعهد | `/finance` | 18 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-6.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-6.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-6.webp) |
| 36 | ملخص البنود | `/finance` | 17 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-6.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-6.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-6.webp) |
| 37 | إعدادات الحسابات | `/finance` | 16 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-7.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-7.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-7.webp) |
| 38 | الأرصدة | `/leaves` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-7.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-7.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-7.webp) |
| 39 | مؤشرات الأداء | `/employees?view=kpi` | 16 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-7.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-7.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-7.webp) |
| 40 | البنزين | `/fuel` | 15 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-7.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-7.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-7.webp) |
| 41 | الكيلومترات | `/fuel` | 15 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-7.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-7.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-7.webp) |
| 42 | طلبات الإجازات | `/leaves` | 13 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-7.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-7.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-7.webp) |
| 43 | مقارنة الفواتير | `/maintenance?tab=invoices` | 9 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-8.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-8.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-8.webp) |
| 44 | باحث أفضل سعر | `/maintenance?tab=invoices` | 9 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-8.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-8.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-8.webp) |
| 45 | ملخص العمليات | `/settings?tab=telegram` | 11 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-8.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-8.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-8.webp) |
| 46 | سجل الإرسال | `/settings?tab=telegram` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-8.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-8.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-8.webp) |
| 47 | محاكي المندوب | `/settings?tab=telegram` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-8.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-8.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-8.webp) |
| 48 | العمليات والتنبيهات | `/settings?tab=telegram` | 14 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-8.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-8.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-8.webp) |
| 49 | وصول الإدارة التنفيذية | `/settings?tab=telegram` | 13 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-9.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-9.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-9.webp) |
| 50 | طلبات المندوبين | `/settings?tab=telegram` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-9.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-9.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-9.webp) |
| 51 | حملات تحديث البيانات | `/settings?tab=telegram` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-9.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-9.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-9.webp) |
| 52 | البث الجماعي والجمهور | `/settings?tab=telegram` | 12 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-9.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-9.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-9.webp) |
| 53 | إعدادات البوت والقوالب | `/settings?tab=telegram` | 11 | اجتاز الفحص المحدد | [موبايل](D:/Wasla/.design/system-audit/screenshots/contact-375-9.webp) / [مكتب](D:/Wasla/.design/system-audit/screenshots/contact-1280-9.webp) / [داكن](D:/Wasla/.design/system-audit/screenshots/contact-dark-9.webp) |

### صور أسفل الصفحات

| المجموعة | الحالات حسب ترتيب الجدول | الموبايل | المكتب |
|---|---|---|---|
| 1 | 1–6 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-1.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-1.webp) |
| 2 | 7–12 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-2.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-2.webp) |
| 3 | 13–18 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-3.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-3.webp) |
| 4 | 19–24 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-4.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-4.webp) |
| 5 | 25–30 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-5.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-5.webp) |
| 6 | 31–36 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-6.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-6.webp) |
| 7 | 37–42 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-7.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-7.webp) |
| 8 | 43–48 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-8.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-8.webp) |
| 9 | 49–53 | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-375-9.webp) | [عرض](D:/Wasla/.design/system-audit/screenshots/contact-bottom-1280-9.webp) |


## مراجعة أربعة تبويبات إضافية

راجعنا مصفوفة الصلاحيات، ومراجعة وإسناد المخالفات، والمخالفات المرحلة، ومخالفات التأجير بعروض ٣٧٥ و٧٦٨ و١٢٨٠، والوضع الداكن للموبايل. ظهرت محتويات التبويبات الصحيحة دون أخطاء تشغيل أو عناصر تحكم خارجة غير قابلة للتمرير. هذه الجولة تضيف أربع حالات إلى الجرد الأساسي، فيصبح الإجمالي ٥٧ حالة واجهة، مع بقاء حدود البيانات الاصطناعية المذكورة أعلاه.

[صور الموبايل](D:/Wasla/.design/system-audit/screenshots/contact-pop-extra-375-1.webp) / [صور المكتب](D:/Wasla/.design/system-audit/screenshots/contact-pop-extra-1280-1.webp) / [صور الوضع الداكن](D:/Wasla/.design/system-audit/screenshots/contact-pop-extra-dark-1.webp). [تفاصيل الجولة](D:/Wasla/.design/system-audit/extra-tabs-coverage.json).
