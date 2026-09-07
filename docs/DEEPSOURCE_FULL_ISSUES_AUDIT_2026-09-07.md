# فحص كامل لنتائج DeepSource

## متابعة التنفيذ — 2026-09-08

- **تصحيح النطاق مطبّق:** أُضيف `**/.agents/**` ضمن `Excluded file patterns` من شاشة DeepSource > Settings > Code Review. تحققنا محليًا أن هذا المسار لا يدخل في البناء أو النشر، وأنه أدوات وإرشادات تطوير متتبعة فقط (477 ملفًا). بقي تحليل كود التطبيق وتحليل الأسرار مفعّلين.
- **تنبيه `SCT-1000`:** الفحص البنيوي المنقّح للسطر المشار إليه في اختبار قاعدة البيانات لم يجد قيمة اعتماد طويلة، أو مرجع متغير بيئة، أو بادئة مفتاح معروفة؛ وهو يطابق نمط assertion/regex لا قيمة credential. لا يزال هذا **مرشح false positive** إلى أن يؤكده التحليل التالي؛ لم يُعطّل فحص الأسرار ولم يُنشأ استثناء للقاعدة.
- **تصحيح محلل JavaScript مطبّق:** تغيّر `Module system` من `CommonJS` إلى `ES modules`. الدليل: 128 من 145 ملف JavaScript/MJS خارج `.agents/**` تستخدم `import`/`export`، وحزم `frontend` و`server` و`shared` تعلن `type: module`. عينات `JS-0833` الخمس كلها اجتازت `node --check`، لذلك لا يُبرر تعديلها كأخطاء syntax قبل رؤية نتيجة إعادة التحليل.
- **نتيجة إعادة التحليل:** بعد دفع commit التقرير إلى `main`، تعرض لوحة DeepSource **`2.7k` مشكلة نشطة** (رقم مقرب، بعد أن كان الجرد السابق `5,503`). البحث في النتائج الجديدة عن `JS-0833` لا يعيد أي قاعدة، أي اختفت مشكلة syntax العامة ذات الـ284 ظهورًا بعد تصحيح إعداد الـ modules.
- **تنبيه مهم:** مؤشر فئة `Security` أصبح `0`، لكنه لا يضم فئة `Secrets`. ما زالت `SCT-1000` ظاهرة كحالة Critical واحدة، لذا لا تُغلق ولا تُتجاهل تلقائيًا رغم الدليل القوي على أنها false positive. لم يُشغّل Autofix ولم يُعدّل كود التطبيق.

## النطاق والمنهجية

- **المصدر:** لوحة DeepSource الحية لمستودع `salahmostava-sys/Wasla`.
- **تاريخ الفحص:** 2026-09-07.
- **النطاق:** جميع صفحات `All issues` الأربع، وليس لقطة الشاشة فقط.
- **وحدة التحليل:** جُمعت الظهورات على مستوى القاعدة. استخرج الفحص 81 قاعدة فريدة و5,503 ظهورات.
- **التحقق من الأرقام:** تعرض الواجهة الإجمالي بصيغة مقربة (`5.6k`). حُسب الرقم الدقيق من أعداد الظهورات في بطاقات القواعد، مع قراءة العدد الكامل لقاعدة `JS-0067` من صفحة occurrences (`1,262` بدل العرض المختصر `1.3k`).
- **إزالة التكرار:** ظهرت `SCT-1000` و`SH-3014` و`SH-2046` في صفحتين بنفس العدد؛ احتسبت كل قاعدة مرة واحدة كي لا يُضخّم الإجمالي.
- **حماية البيانات:** لم يُنسخ أي نص سري أو قيمة credential من نتائج `Secrets` إلى هذا التقرير.
- **ما لم يحدث أثناء جرد 2026-09-07:** لم يُشغّل Autofix ولم يُعدّل كود أو إعداد تحليل. وتوثّق متابعة 2026-09-08 أعلاه تصحيحي النطاق وإعداد المحلل اللذين أُجريا لاحقًا.

## الملخص التنفيذي

المشكلة ليست 5 آلاف عيب مستقل؛ إنها **5,503 ظهورات ضمن 81 قاعدة**. معظمها (`4,505` أو 81.9%) مصنف `Anti-pattern` ومنخفض الشدة، بينما توجد **815 ظهورًا عالي الشدة** (`151 Critical` و`664 Major`) تحتاج فرزًا قبل أي إصلاح جماعي.

أهم قرار قبل البدء بالإصلاح هو ضبط **نطاق التحليل**. عينة من النتائج الحرجة والأمنية تأتي من `.agents/skills/**`، وهي تبدو أدوات مساندة متتبعة في المستودع، وهذا المسار مستثنى بالفعل من Sonar في `sonar-project.properties`. لا ينبغي استبعاد `.agents/**` من DeepSource إلا بعد تأكيد أنه غير مشحون أو منفذ في الإنتاج؛ لكن إبقاءه ضمن نفس SLA لكود التطبيق يجعل التقرير مضللًا.

## التوزيع حسب الفئة

| الفئة | الظهورات | النسبة | القراءة العملية |
|---|---:|---:|---|
| Anti-pattern | 4,505 | 81.9% | تحسينات صيانة وقابلية قراءة؛ تعالج بدفعات ولا تمنع النشر افتراضيًا |
| Bug risk | 983 | 17.9% | تحتاج triage وظيفي، خصوصًا القواعد الحرجة والكبيرة |
| Performance | 6 | 0.1% | صغيرة ومحددة |
| Secrets | 4 | 0.1% | تعامل كأولوية أمنية حتى يثبت أنها fixtures آمنة |
| Typecheck | 3 | 0.1% | فجوات typing صغيرة |
| Security | 2 | أقل من 0.1% | تحتاج مراجعة مسار ومحتوى قبل إغلاقها |
| **الإجمالي** | **5,503** | **100%** | **81 قاعدة فريدة** |

## التوزيع حسب الشدة

| الشدة | الظهورات | النسبة | الإجراء |
|---|---:|---:|---|
| Critical | 151 | 2.7% | فرز خلال نفس اليوم؛ لا تعني الشدة وحدها قابلية الاستغلال |
| Major | 664 | 12.1% | خطة إصلاح قصيرة المدى مع اختبارات |
| Minor | 4,688 | 85.2% | backlog منظم ومقسم حسب الملف أو القاعدة |

## التوزيع حسب المحلل

| المحلل | القواعد | الظهورات | الملاحظة |
|---|---:|---:|---|
| JS | 63 | 5,388 | 97.9% من الإجمالي؛ هو محور خطة المعالجة |
| SQL | 5 | 89 | معظمها في `supabase/oneoff/**` |
| PYL | 5 | 12 | عدد محدود؛ عينة منه في أدوات `.agents/**` |
| SCT | 2 | 4 | أسرار؛ تحتاج مراجعة يدوية دائمًا |
| SH | 2 | 4 | قابلية نقل وأمان shell، وعينتها في `.agents/**` |
| TYP | 1 | 3 | missing type hints |
| BAN | 2 | 2 | قواعد أمن Python، وعينتها في `.agents/**` |
| PTC | 1 | 1 | تنسيق Python |

## الأولويات الحقيقية

### P0 — مراجعة أمنية ونطاق التحليل

| القاعدة | الظهورات | الموقع أو العينة | الحكم الأولي | الإجراء |
|---|---:|---|---|---|
| `SCT-1000` | 1 Critical | `scripts/database/validate-backup-restore.test.mjs:126` | نتيجة في ملف اختبار؛ لا تزال تعامل كسر محتمل حتى التحقق | راجع القيمة محليًا دون نسخها إلى تذكرة عامة؛ إن كانت حقيقية ألغها/دوّرها ثم احذفها من التاريخ والنص |
| `SCT-A000` | 3 Minor | `.agents/skills/**` | أمثلة وإرشادات أدوات، وليست دليلًا على credential تشغيلي | راجع المسارات ثم استبعد tool content من SLA التطبيق إن كان غير تشغيلي |
| `BAN-B108` | 1 Major | `.agents/skills/webapp-testing/examples/element_discovery.py:37` | tool example يبدو خارج التطبيق | لا تعالج كخلل منتج قبل تأكيد النطاق؛ راجع استثناء التحليل |
| `BAN-B602` | 1 Major | `.agents/skills/webapp-testing/scripts/with_server.py:71-74` | tool script يبدو خارج التطبيق | لا تعالج كخلل منتج قبل تأكيد النطاق؛ راجع استثناء التحليل |

**قرار الفرز:** لا يُغلق `SCT-1000` باعتباره false positive لمجرد أنه في اختبار. يجب أولًا تأكيد أن القيمة fixture غير صالحة للاستخدام وغير مرتبطة ببيئة أو حساب حقيقي.

### P1 — صحة التحليل وصحة التنفيذ

| القاعدة | الظهورات | المسارات أو العينات | القراءة | الإجراء |
|---|---:|---|---|---|
| `JS-0833` | 284 Minor | `shared/fuelImportCore.js` وملفات `server/lib/telegram*` | عدد كبير من “Syntax error” في ملفات JavaScript حقيقية؛ قد يكون parser/config mismatch أو أخطاء فعلية | فرّق خمس عينات من التطبيق وملفات الاختبار قبل تعديل 284 ملفًا؛ تحقق من analyzer/ECMAScript configuration أولًا |
| `JS-0129` | 310 Major | `api/_lib.js:168` وعينات `.agents/**` | نتيجة كبيرة ومختلطة النطاق؛ في `api/_lib.js` يستدعى `logError` قبل تعريفه النصي | راجع الاستدعاء الفعلي؛ تحويل `logError` إلى function declaration أو نقله قبل الاستخدام يزيل الالتباس إن لم يتغير السلوك |
| `SQL-L029` | 56 Major | ستة ملفات، وعينتها `supabase/oneoff/**` | كلمات محجوزة مستخدمة كمعرفات | أعد تسمية المعرف أو اقتبسه صراحةً؛ تعامل مع migrations التاريخية كغير قابلة للتعديل حسب سياسة المشروع |
| `SQL-L027` | 2 Major | `supabase/oneoff/phase_1_5_validation_checks.sql` | مراجع SQL غير مؤهلة | أضف table/alias صريحًا ثم اختبر الاستعلام |
| `SQL-L013` | 20 Major | ثلاثة ملفات | expressions بلا aliases | أضف aliases واضحة في الاستعلامات غير التاريخية |
| `JS-0007` | 1 Major | ملف واحد | duplicate object key قد يغيّر السلوك عند التقييم | أصلحه قبل دمج أي تغيير متأثر |
| `JS-0026` | 1 Major | ملف واحد | control flow داخل `finally` يمكن أن يخفي خطأ أو return | راجع المسار واكتب اختبار regression |

### P2 — تحسينات عالية العائد لكن غير مانعة للنشر

| القاعدة | الظهورات | الملفات | السبب في ترتيبها |
|---|---:|---:|---|
| `JS-0067` | 1,262 | 442 | أكبر قاعدة؛ global-scope declarations، تشمل config وmocks؛ تقسم حسب الإنتاج/الاختبارات |
| `JS-R1005` | 948 | 319 | cyclomatic complexity؛ تبدأ بالملفات التنفيذية لا بالاختبارات |
| `JS-C1002` | 480 | 103 | أسماء قصيرة؛ تنظيف منخفض المخاطر لكن واسع |
| `JS-0246` | 441 | 13 | string concatenation؛ عدد كبير في ملفات قليلة، مرشح جيد لدفعات صغيرة |
| `JS-0339` | 84 | 25 | non-null assertions؛ غالبًا typing debt، وتعامل بحذر لأنها قد تخفي null حقيقيًا |
| `JS-0016` | 69 | 1 | nested declarations؛ ملف واحد، إصلاحه مركز |
| `JS-0123` | 68 | 2 | shadowing؛ إصلاح أسماء واضح وقابل للمراجعة |

العشر قواعد الأعلى حجمًا تمثل 4,259 ظهورًا (77.4% من الإجمالي)، ولذلك يجب معالجة **النطاق والـ rules الكبيرة** قبل فتح مئات تذاكر صغيرة.

## دليل التلوث بالنطاق

الفحص لم يخلط فقط بين كود التطبيق والاختبارات، بل شمل أدوات مدمجة في المستودع:

- `JS-0125` (42 Critical) و`JS-0043` (18 Critical) ظهرا في `.agents/skills/impeccable/**`.
- قواعد shell `SH-3014` و`SH-2046` ظهرت في `.agents/skills/deploy-to-vercel/**`.
- `BAN-B108` و`BAN-B602` ظهرا في `.agents/skills/webapp-testing/**`.
- ملف `sonar-project.properties` يستثني `.agents/**` من تحليل Sonar بالفعل.

هذا لا يجعل النتائج خاطئة؛ لكنه يعني أن **درجة الأولوية يجب أن تعتمد على ملكية المسار وقابلية الشحن**، لا على تسمية Critical/Major وحدها. بعد تأكيد أن `.agents/**` ليس جزءًا من المنتج أو صور النشر، يوصى بإضافة الاستثناء المكافئ إلى DeepSource وإعادة تشغيل التحليل قبل قياس انخفاض الدين الفني.

## سياسة Autofix

تظهر ميزة `Autofix` على 79 من 81 قاعدة، لكن لا يجوز تشغيلها على المستودع دفعة واحدة. التنفيذ الآمن:

1. أنشئ baseline من commit الحالي بعد ضبط نطاق التحليل.
2. طبّق Autofix على قاعدة واحدة ومجلد واحد في كل pull request.
3. راجع diff يدويًا، خصوصًا SQL وJavaScript التي قد يتغير فيها السلوك.
4. شغّل الاختبارات المرتبطة ثم الاختبارات الشاملة قبل الدمج.
5. لا تستخدم suppression إلا مع سبب، مالك، وتاريخ إعادة تقييم.

## ترتيب العمل المقترح

1. **اليوم نفسه:** تحقق من `SCT-1000`، ثم قرر رسميًا نطاق `.agents/**` في DeepSource.
2. **بعد ضبط النطاق:** حلّل خمس عينات من `JS-0833` للتأكد من صحة parser/configuration؛ لا تعدّل 284 ملفًا قبل ذلك.
3. **الدفعة الأولى:** `JS-0129` في كود التطبيق، ثم `SQL-L029` و`SQL-L027` و`JS-0007` و`JS-0026`.
4. **الدفعة الثانية:** `JS-0246` (13 ملفًا فقط) و`JS-0016` و`JS-0123`؛ تغييرات صغيرة ذات أثر واضح.
5. **الدفعات اللاحقة:** complexity وglobal scope وshort variable names، مع فصل الاختبارات عن كود الإنتاج.

## الفهرس الكامل للقواعد

> “الملفات” هو عدد الملفات الظاهر لكل قاعدة في DeepSource، وليس عدد ملفات فريدًا عبر كل التقرير. Autofix يعني أن الواجهة تعرض اقتراحًا للقواعد، لا أن تطبيقه آمن دلاليًا.

| القاعدة | الفئة | الشدة | الظهورات | الملفات | Autofix | الوصف |
|---|---|---|---:|---:|---|---|
| `JS-0323` | Anti-pattern | Critical | 90 | 21 | نعم | Detected usage of the any type |
| `JS-0043` | Anti-pattern | Critical | 18 | 1 | نعم | Invalid variable usage |
| `JS-0339` | Anti-pattern | Major | 84 | 25 | نعم | Found non-null assertions |
| `SQL-L013` | Anti-pattern | Major | 20 | 3 | نعم | Column expression without alias detected |
| `JS-W1041` | Anti-pattern | Major | 16 | 11 | نعم | Found complex boolean return |
| `JS-0454` | Anti-pattern | Major | 14 | 4 | نعم | Found invalid characters in markup |
| `JS-0357` | Anti-pattern | Major | 7 | 7 | نعم | Detected the use of variables before they are defined |
| `JS-0331` | Anti-pattern | Major | 5 | 4 | نعم | Found explicit type declarations |
| `JS-0424` | Anti-pattern | Major | 3 | 3 | نعم | Found unnecessary fragments |
| `SQL-L025` | Anti-pattern | Major | 2 | 1 | نعم | Unused table alias |
| `PTC-W0027` | Anti-pattern | Major | 1 | 1 | نعم | f-string used without any expression |
| `PYL-W0714` | Anti-pattern | Major | 1 | 1 | نعم | Exceptions are overlapping |
| `JS-0327` | Anti-pattern | Major | 1 | 1 | نعم | Detected the use of classes as namespaces |
| `JS-0067` | Anti-pattern | Minor | 1,262 | 442 | نعم | Prefer not to declare variables in global scope |
| `JS-R1005` | Anti-pattern | Minor | 948 | 319 | نعم | Function with cyclomatic complexity higher than threshold |
| `JS-C1002` | Anti-pattern | Minor | 480 | 103 | نعم | Found short variable name |
| `JS-0246` | Anti-pattern | Minor | 441 | 13 | نعم | Require template literals instead of string concatenation |
| `JS-0415` | Anti-pattern | Minor | 179 | 127 | نعم | Validation of JSX maximum depth |
| `JS-0098` | Anti-pattern | Minor | 124 | 32 | نعم | Void operators found |
| `JS-0321` | Anti-pattern | Minor | 117 | 56 | نعم | Detected empty functions |
| `JS-0066` | Anti-pattern | Minor | 114 | 46 | نعم | Found shorthand type coercions |
| `JS-W1042` | Anti-pattern | Minor | 99 | 56 | نعم | Found trailing undefined in function call |
| `JS-0090` | Anti-pattern | Minor | 86 | 1 | نعم | Usage of comma operators should be avoided |
| `JS-0119` | Anti-pattern | Minor | 52 | 3 | نعم | Initialization in variable declarations against recommended approach |
| `JS-0400` | Anti-pattern | Minor | 52 | 21 | نعم | Prefer boolean attributes notation in JSX |
| `JS-C1003` | Anti-pattern | Minor | 41 | 41 | نعم | Avoid using wildcard imports |
| `JS-0045` | Anti-pattern | Minor | 36 | 31 | نعم | Either all code paths should have explicit returns, or none of them |
| `JS-R1004` | Anti-pattern | Minor | 33 | 13 | نعم | Useless template literal found |
| `JS-0086` | Anti-pattern | Minor | 32 | 2 | نعم | Assignment operators should not be used in return statements |
| `JS-0320` | Anti-pattern | Minor | 27 | 23 | نعم | Detected the delete operator with computed key expressions |
| `JS-0105` | Anti-pattern | Minor | 19 | 7 | نعم | Class methods should utilize this |
| `JS-W1044` | Anti-pattern | Minor | 17 | 4 | نعم | Logical operator can be refactored to optional chain |
| `JS-0009` | Anti-pattern | Minor | 13 | 1 | نعم | Found empty block statements |
| `JS-0757` | Anti-pattern | Minor | 12 | 10 | نعم | Prefer that autoFocus prop is not used on elements |
| `JS-0052` | Anti-pattern | Minor | 10 | 7 | نعم | Detected the use of alert, confirm and prompt |
| `SQL-L044` | Anti-pattern | Minor | 9 | 9 | نعم | Unknown number of resulting columns |
| `JS-0117` | Anti-pattern | Minor | 8 | 5 | نعم | Prefer adding u flag in regular expressions |
| `JS-0333` | Anti-pattern | Minor | 7 | 2 | نعم | Detected usage of void type outside of generic or return types |
| `JS-0051` | Anti-pattern | Minor | 6 | 3 | نعم | Prefer that for-in loops should include an if statement |
| `JS-0047` | Anti-pattern | Minor | 5 | 3 | نعم | No default cases in switch statements |
| `JS-0102` | Anti-pattern | Minor | 5 | 2 | نعم | Prefer var declarations be placed at the top of their scope |
| `JS-0361` | Anti-pattern | Minor | 2 | 1 | نعم | Use for-of loop for array |
| `JS-0097` | Anti-pattern | Minor | 2 | 1 | نعم | Found unnecessary escape characters |
| `PYL-W0603` | Anti-pattern | Minor | 1 | 1 | نعم | global statement detected |
| `JS-0049` | Anti-pattern | Minor | 1 | 1 | نعم | Avoid square-bracket notation when accessing properties |
| `JS-0057` | Anti-pattern | Minor | 1 | 1 | نعم | Found empty functions |
| `JS-0106` | Anti-pattern | Minor | 1 | 1 | نعم | Default parameters should be defined at the last |
| `JS-0115` | Anti-pattern | Minor | 1 | 1 | نعم | Prefer the usage of regular expression literals over the RegExp constructor |
| `JS-0125` | Bug risk | Critical | 42 | 2 | نعم | Found the usage of undeclared variables |
| `JS-0129` | Bug risk | Major | 310 | 4 | نعم | Variable used before definition |
| `JS-0016` | Bug risk | Major | 69 | 1 | نعم | function or var declarations in nested blocks is not preferred |
| `SQL-L029` | Bug risk | Major | 56 | 6 | نعم | Keyword used as an identifier |
| `JS-0002` | Bug risk | Major | 26 | 9 | نعم | Avoid using console in code that runs on browser |
| `JS-0128` | Bug risk | Major | 15 | 2 | نعم | Should not have unused variables |
| `JS-0437` | Bug risk | Major | 9 | 7 | نعم | Avoid using an element's index as the key prop |
| `JS-0073` | Bug risk | Major | 4 | 2 | نعم | Found unsafe function declarations |
| `SQL-L027` | Bug risk | Major | 2 | 1 | نعم | Unqualified references |
| `SH-3014` | Bug risk | Major | 2 | 2 | نعم | == in [ ] is not portable |
| `SH-2046` | Bug risk | Major | 2 | 2 | نعم | Consider quoting command expansion to prevent word splitting |
| `JS-E1004` | Bug risk | Major | 2 | 1 | نعم | Avoid having repeated named exports or default exports |
| `JS-W1033` | Bug risk | Major | 2 | 1 | نعم | Found non-existent assignment operators |
| `JS-0004` | Bug risk | Major | 1 | 1 | نعم | Found control characters in regular expressions |
| `JS-0007` | Bug risk | Major | 1 | 1 | نعم | Found duplicate keys in object literals |
| `JS-0026` | Bug risk | Major | 1 | 1 | نعم | Avoid using control flow statements in finally blocks |
| `JS-0833` | Bug risk | Minor | 284 | 284 | نعم | Syntax error |
| `JS-0123` | Bug risk | Minor | 68 | 2 | نعم | Local variable name shadows variable in outer scope |
| `JS-0116` | Bug risk | Minor | 47 | 34 | نعم | async function should have await expression |
| `JS-0093` | Bug risk | Minor | 25 | 1 | نعم | Found unused expressions |
| `PYL-W0212` | Bug risk | Minor | 5 | 1 | نعم | Protected member accessed from outside the class |
| `JS-0118` | Bug risk | Minor | 4 | 4 | نعم | Usage of strict mode against recommended approach |
| `JS-0247` | Bug risk | Minor | 2 | 1 | نعم | Require generator functions to contain yield |
| `JS-0085` | Bug risk | Minor | 2 | 1 | نعم | Found redeclared variables |
| `PYL-W1510` | Bug risk | Minor | 1 | 1 | نعم | Subprocess run with ignored non-zero exit |
| `JS-W1032` | Bug risk | Minor | 1 | 1 | نعم | Found duplicate assignments |
| `PYL-R0201` | Performance | Major | 4 | 1 | نعم | Consider decorating method with @staticmethod |
| `JS-D007` | Performance | Major | 2 | 2 | نعم | Bad usage of RegExp#exec and String#match |
| `SCT-1000` | Secrets | Critical | 1 | 1 | لا | Secrets detected in source code |
| `SCT-A000` | Secrets | Minor | 3 | 2 | لا | Possible hardcoded secrets detected in source code |
| `BAN-B108` | Security | Major | 1 | 1 | نعم | Hardcoded temporary directory detected |
| `BAN-B602` | Security | Major | 1 | 1 | نعم | Detected subprocess popen call with shell equals True |
| `TYP-068` | Typecheck | Minor | 3 | 3 | نعم | Missing type hint |
