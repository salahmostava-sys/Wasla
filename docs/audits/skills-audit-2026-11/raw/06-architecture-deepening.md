# 06 — المراجعة المعمارية (improve-codebase-architecture)

التاريخ: 2026-11-02 · الكوميت: `d8972d44` · فحص فقط.

## اتشغل إزاي
- **التشغيل:** انت شغّلت الأمر `/improve-codebase-architecture` بنفسك، واستخدمت معاه مصطلحات `codebase-design`.
- **الريبو:** مفيهوش `GLOSSARY.md` ولا `docs/adr/`، فمفيش قرارات سابقة تتعارض مع المرشحين.
- **أماكن التركيز:** اخترتها من تاريخ git من سبتمبر 2026 لدلوقتي. أكتر الملفات اتعدلت كانت i18n، والمالية، والموظفين، والإجازات، والسلف، والرواتب، والإعدادات، وتليجرام على السيرفر.
- **الاستكشاف:** وكيلين بسياق جديد مشيوا في الكود بالتوازي، واحد للواجهة وواحد للسيرفر وتليجرام. أنا اتأكدت بنفسي من أهم الادعاءات في الكود (موضّح تحت).
- **تقرير HTML** بالرسومات قبل/بعد لكل مرشح اتكتب برة الريبو زي ما الـ skill بيطلب:
  `C:\Users\MUHIMMAT\AppData\Local\Temp\architecture-review-20261102-111339.html`
  الـ 16 رسمة اتعرضوا من غير أخطاء.

## المرشحين (14)

| # | المرشح | القوة | نوع الاعتماد | المشاكل المرتبطة في ISSUES.md |
|---|---|---|---|---|
| S1 | module واحد للرسايل الخارجة وسجل التسليم (`telegram/outbound/`) | Strong | ports & adapters | 70، 71، 72 |
| S2 | مراجعة طلبات المناديب (`telegram/requests/`) | Strong | in-process | 67، 68 |
| S3 | محادثة المندوب برة `processTelegramUpdate` (`telegram/rider/conversation.js`) | Strong | in-process + transport port | 7، 73، 74، 91 |
| S4 | read models العمليات المشتركة (`telegram/operations/readModels.js`) | Strong | in-process | 66، 96 |
| S5 | كتالوج أوامر لوحة تليجرام (جدول actions) | Strong | in-process | 8، 69، 88 |
| S6 | فحص صلاحيات وصلة الفعلي في مكان واحد (سيرفر) | Worth exploring | ports & adapters | 75 |
| S7 | سياسة المسارات بين `api/*.js` و`handlers.js` | Worth exploring | in-process | 89، 90 |
| F1 | "شهر الرواتب اتغير" في مكان واحد جوه module الرواتب | **Strong (الأول)** | in-process | **65**، 20 |
| F2 | module شهر العمل YYYY-MM | Strong | in-process (clock قابل للتبديل) | 15، 77، 93 |
| F3 | الصلاحيات الفعلية بمصدر واحد لقوالب الأدوار (واجهة) | Strong | local-substitutable | 6، 34، 78 |
| F4 | التنبيهات كحقائق من غير لغة | Worth exploring | in-process | 79 |
| F5 | read model لوحة الأداء | Worth exploring | in-process | 14، 76 |
| F6 | ترحيل مصاريف الشهر | Worth exploring | local-substitutable | 80 |
| F7 | ترتيب الجداول وراء seam واحد | Speculative | in-process | 81 |


### ملخص كل مرشح

**S1 — الرسايل الخارجة.**
- **الوضع:** 4 طرق للإرسال: `sendTelegramMessage` في `telegramWebhook.js:252` (40 مكان)، و`postTelegramMessage` في `domains/telegram.js:352`، و`sendTelegramDocument` في `domains/telegramSalarySlips.js:299`، و`deliver*Message` في `operations.js:113` و`executive.js:119`. ومعاهم 4 جداول لسجل التسليم.
- **الخطر:** حالة "مش متأكدين اتبعت ولا لأ" بتتعامل صح في طريقين بس. و`sendReservedAlert` (`telegramRiderSelfService.js:1497`) بيعلّم أي خطأ "فشل"، فممكن التنبيه يتبعت مرتين لو الـ cron اشتغل تاني في نفس اليوم.
- **الحل:** transport واحد ليه timeout، وclaim ← send ← settle واحد. وfake واحد في الاختبارات بدل 3 طرق.

**S2 — طلبات المناديب.**
- **الوضع:** عشان تفهم موافقة واحدة لازم تقرا 6 modules.
- **قواعد الصلاحية مختلفة:** تليجرام بيستخدم الصلاحية الفعلية (`actors.js:244`)، واللوحة بتستخدم الصفوف الصريحة بس (`domains/telegram.js:125-134`).
- **الأزرار:** الموافقة من اللوحة مابتشيلش الأزرار من رسالة الجروب.
- **الحل:** `reviewRiderRequest` واحدة، والـ callback واللوحة adapters ليها.

**S3 — محادثة المندوب.**
- **الوضع:** `processTelegramUpdate` (cyc 111) فيها 8 مسؤوليات.
- **تكرار:** فحص الأهلية مكتوب مرتين (`:423` و`:481`، والتاني فيه عربي ثابت)، وفيه parser-ين.
- **seam مش موصّل:** `core/authorization.js:129,160,241` محدش بيستخدمه غير الاختبارات.
- **الحل:** `handleRiderUpdate` بـ interface واحد، والمحاكي يبقى adapter تاني.

**S4 — read models العمليات.**
- **الوضع:** `/find` في جروب الأدمن بيرجّع رقم الهوية والجوال (`telegramRiderSelfService.js:1996-1997`)، ومحمي بـ chat id بس (`telegramWebhook.js:505-509`). نفس البيانات في بوت العمليات محتاجة actor + `operations.riders.search` (`operations.js:177`).
- **تكرار:** نص الإحصائيات متكرر 3 مرات، والبحث مرتين.

**S5 — أوامر اللوحة.**
- **الوضع:** اسم كل أمر في 4-5 أماكن.
- **الخطر:** أي أمر ملوش فرع بيقع على `sendTelegramDelivery` (`domains/telegram.js:1575`) **ويبعت رسالة**.
- **الحل:** جدول `{schema, permission, run}`، والأمر المجهول يرجع 400.

**S6 — الصلاحيات على السيرفر.**
- **الوضع:** 4 تطبيقات: `ai.js:233` (RPC)، و`admin.js:154-184` (يدوي)، و`actors.js:226-270` (نسخة JS)، و`domains/telegram.js:166-192` (صريح بس).
- **الحل:** `permissions.can` بـ adapter-ين.

**S7 — المسارات.**
- **الوضع:** `handlers.js` بيعدّي الكلام بس. قايمة المسارات العامة مكتوبة مرتين (`server/index.js:82` و`api/_lib.js:163`).
- **الحل:** جدول مسارات واحد.

**F1 — شهر الرواتب.**
- **الوضع:** 9 أماكن كل واحد بيمسح مفاتيح كاش مختلفة:
  - حفظ الطلبات (`useSpreadsheetGrid.ts:73-86`) مابيمسحش `preview`.
  - حفظ السلف (`AdvanceInlineEntry.tsx:102`، `AdvanceTransactionsModal.tsx:51,68`، `useAdvanceTable.ts:184`) **مابيمسحش أي مفتاح رواتب**، مع إن سياق الرواتب فيه السلف (`salaryDataService.ts:63`).
- **التأثير:** شاشة الرواتب بتعرض سلف قديمة لحد 5 دقايق. وتعليقين "FIX C3/C4" بيأكدوا إن الباج ده حصل قبل كده.
- **الحل:** `payrollMonthChanged` واحدة في module الرواتب.

**F2 — شهر العمل.**
- **الوضع:** "آخر يوم في الشهر" محسوب inline 33 مرة، رغم إن `monthEndISO` موجود ومتختبر بتوقيت الرياض.
- **أخطاء ممكنة:** فيه أماكن بتعد الشهور من 0 وأماكن من 1. و"الأيام اللي فاتت" ليها 3 تطبيقات مختلفة (الـ engine مابيقفلش على طول الشهر).
- **الحل:** module شهر واحد بـ today قابل للحقن.

**F3 — قوالب الأدوار.**
- **الوضع:** القوالب مكتوبة مرتين (`usePermissions.ts:27-153` وجدول `role_permission_templates`)، واتفرقوا قبل كده في موضوع الإجازات.
- **مش ذري:** حفظ المصفوفة عبارة عن ~23 upsert في `Promise.all`.
- **تجاوز:** تغيير الدور بيعدّي من غير `permissionService` (`UsersAndPermissions.tsx:261`).

**F4 — التنبيهات.**
- **الوضع:** النصوص بتتترجم جوه `queryFn`، ومفتاح الكاش مفيهوش اللغة، فلما تغير اللغة التنبيهات تفضل بالقديمة.
- **قايمتين مختلفتين:** "ساب الشركة" فيها 6 حالات (`alertsBuilder.ts:219`) قدام حالتين في `employeeVisibility.ts:13`.

**F5 — لوحة الأداء.**
- **باج مؤكد:** `lowRiderMonth = topPerformers.at(-1)` في `performanceService.ts:281` بيعرض المندوب رقم 20 في الأحسن على إنه "الأقل"، مع إن `lowPerformers` موجودة في `:256`.
- **تكرار:** المفتاح `['performance-dashboard', …]` مكتوب بإيد في 4 أماكن.

**F6 — ترحيل المصاريف.**
- **الوضع:** الصفحة بتكرر فحص قاعدة البيانات، وتسمية الشهر بتتبعت بلغة اللي ضغط (`FinancePage.tsx:97-150`).

**F7 — ترتيب الجداول.**
- **الوضع:** sorter بيعيد ترتيب صفوف React في الـ DOM مباشرة (`GlobalDataTableSorting.tsx:62-63,96`)، وفي نفس الوقت 36 ملف ليهم ترتيب خاص.

## التوصية الأولى
**F1.** هو الوحيد اللي بيأثر على فلوس دلوقتي، والتغيير محصور. بعده **S1** لأنه أساس S2 وS3 وS4، وبعده **S4** بسبب البيانات الشخصية.

## اتأكدت منه بنفسي في الكود
- `domains/telegram.js:1575`: الأمر اللي ملوش فرع بيبعت رسالة.
- `telegramRiderSelfService.js:1996-1997` + `telegramWebhook.js:505-509`: الهوية والجوال بفحص chat id.
- `core/authorization.js`: دوال الـ seam مستخدمة في الاختبارات بس.
- `performanceService.ts:255-256,281`: باج "الأقل".
- `SalaryRowCells.tsx:245` + `salaryDomain.ts:858`: فحص `netSalary < 0` مستحيل يتحقق.
- `LeavesPage.tsx:211-213`: بعد إنشاء طلب إجازة بيتعمل refetch للأرصدة بس.
- `salaryDataService.ts:63` + كل أماكن حفظ السلف: مفيش invalidation لمفاتيح الرواتب.

## اتراجع وطلع سليم
- **`enforceEarlyRequest` بيتنادى مرتين** في Express (`server/index.js:75` و`api/_lib.js:76`). ده مش ضار، لأن الحارس بيتخطى الطلب اللي اتقبل قبل كده (`_requestGuard.js:99`).

## خطوة الـ skill اللي جاية
الـ skill بيسأل: **"أنهي مرشح عايز تستكشفه؟"** لما تختار، هيشتغل معاك حوار تفاصيل (grilling) على القيود وشكل الـ module الجديد وأنهي اختبارات هتفضل، وبعدها ممكن يضيف مصطلحات لـ `GLOSSARY.md` أو يسجل ADR.
الخطة في PLAN.md فيها قرارات أنا خدتها مبدئياً، ومعلّم عليها "قراري"، وتتغير بعد الحوار ده.
