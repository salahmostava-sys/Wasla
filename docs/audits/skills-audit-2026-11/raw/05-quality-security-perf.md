# 05 — جودة الكود والأداء والأمان (تمريرة خفيفة)

التاريخ: 2026-11-02 · فحص فقط.

## الـ Skills اللي اتشغلت

| الـ Skill | الحالة |
|---|---|
| `clean-code-guard` (وضع المراجعة) | اتشغل على البؤر: `telegramWebhook.js` و`performanceService.ts` و`salaryDomain.ts` و`bulkDeleteService.ts`/`orderService.ts` |
| `agent-skills:code-review-and-quality` | مراجعة على خمس محاور (الصحة، القراءة، المعمارية، الأمان، الأداء) لنفس البؤر، ومعاها الفحوصات الأساسية اللي تحت |
| `agent-skills:review` | **ماتشغلش لوحده.** ده نفس الـ skill اللي فوق بس في شكل أمر، والفحص مفهوش تعديلات (diff) أراجعها |
| `agent-skills:webperf` | اتشغل في وضع **Quick** عن طريق وكيل `web-performance-auditor`، لأن مفيش Lighthouse ولا CrUX. النتايج في قسم الأداء تحت |
| `agent-skills:security-and-hardening` | تمريرة خفيفة: أسرار، headers، webhook، CORS، و`npm audit` قراءة بس |
| `security-review` | **ماتشغلش.** بيراجع تعديلات الفرع الحالي، والفرع مفهوش تعديل كود. والفحوصات الأمنية العميقة موجودة برة الريبو |

## الفحوصات الأساسية (التحقق)

| الأمر | النتيجة |
|---|---|
| `npm run test:server` | **733/733 نجحوا** (16.5 ثانية) |
| `npm run typecheck -w frontend` | خرج بـ 0، يعني مفيش أخطاء types |
| `npm run lint -w frontend` | خرج بـ 0، يعني مفيش أخطاء lint |
| `npx vitest run` (الواجهة) | **3954/3954 نجحوا في 422 ملف** (272 ثانية)، بس فيه دوشة كتير في الـ stderr (تحت) |
| `npm audit --omit=dev` | 8 متوسطة، و0 عالية/حرجة. كلهم جايين من سلسلة `exceljs → archiver → archiver-utils/zip-stream/readdir-glob → glob/minimatch` (ثغرة ReDoS في minimatch). **ماتشغلش `audit fix --force`** لأنه بيرجّع exceljs لإصدار أقدم. هل الثغرة توصل للاستخدام؟ exceljs بيشتغل في المتصفح للتصدير والاستيراد ومش بياخد أنماط glob من المستخدم، فالخطر الفعلي قليل |

## ملاحظات clean-code-guard وcode-review (مترتبة بالخطورة)

### لازم تتعمل (مشاكل في البنية)

1. **`processTelegramUpdate` دالة "إله".**
   - المكان: `server/lib/telegramWebhook.js:497`.
   - الأرقام: 419 سطر، تعقيد دوري 111، تعقيد إدراكي 159، و44 `if/else if` في المستوى الأول.
   - بتخالف القاعدة 13 (التعقيد ميزيدش عن 10) والقاعدة 2 (الدوال صغيرة).
   - **الحل:** نبدّل سلسلة الشروط بـ dispatcher صريح، يعني جدول بيوجّه كل نوع رسالة (`callback_query`، أوامر الأدمن، منيو المندوب، المستندات) لدالة خاصة بيه، وكل دالة في ملف لوحدها تحت `server/lib/telegram/rider/`. ده جزء من Track T في الخطة.

2. **معلومة واحدة متكررة 9 مرات: حدود الشهر.**
   - نفس الـ 4 سطور اللي بيحسبوا أول وآخر يوم في الشهر موجودين في:
     - `bulkDeleteService.ts:9,29,50`
     - `orderService.ts:113,167,185,347`
     - `shiftService.ts:113`
   - وفي نفس الوقت فيه دالة جاهزة اسمها `getMonthBounds` بس مخفية (private) في `financeService.ts:54`.
   - ده مخالف للقاعدة 11 (ماتكررش المعرفة).
   - **الأخطر:** المدخل `monthYear` مش بيتفحص في أي مكان. لو اتبعت `'2026-1'` بيطلع تاريخ غلط `2026-1-01` ويروح على طول لاستعلام **حذف** (`bulkDeleteService.deleteEmployeeMonth`). الغالب إن Postgres هيرفضه بدل ما يمسح صفوف غلط، لكن التحقق مكانه عند الحدود.

3. **رجوع صامت بيخبي عقد مش واضح.**
   - المكان: `frontend/services/performanceService.ts:228` (`mapRpcToDashboardResponse`، تعقيد 77).
   - الدالة بتاخد `raw: any` وبتقرا كل حقل بتهجئتين (`employeeId ?? employee_id`). لو شكل البيانات اتغير، بترجع `buildEmptyDashboardResponse()` من غير أي خطأ، فلوحة التحكم تعرض أصفار بدل ما تقول إن فيه مشكلة.
   - بتخالف القاعدتين 15 و16، لأن ده حد ثقة (بيانات جاية من برة) والمفروض يكون فيه schema.
   - **الحل:** schema بمكتبة zod لرد الـ RPC بتهجئة واحدة، وتسجيل خطأ لو الشكل مش مطابق.
   - فيه كمان 7 أماكن في `frontend/services` فيهم `eslint-disable … no-explicit-any`.

4. **`buildEmployeeSalaryRow` و`SalaryRowCells`:**
   - `buildEmployeeSalaryRow` (`salaries/lib/salaryDomain.ts:482`): تعقيد 49، و179 سطر.
   - `SalaryRowCells` (`salaries/components/SalaryRowCells.tsx:66`): تعقيد 55، وإدراكي 67.
   - منطق البيزنس وقرارات العرض متخلطين في نفس الدالة.
   - الملف نفسه 1108 سطر، وcode-review بيعتبر "حوالي 1000 سطر في الملف علامة إنه محتاج مراجعة".

### اقتراحات (اختيارية)
- `orderService.getAll` (`frontend/services/orderService.ts:~158-164`) عليه `.limit(1000)` من غير صفحات، و**محدش بيناديه** خالص، يعني كود ميت.
- `violationService.ts:116` عليه نفس `.limit(1000)`، وده مستخدم فعلاً. اتأكد إن البيانات عمرها ما هتعدي 1000 صف.
- دوال داخلية متصدّرة عشان الاختبارات: `telegramRiderInternals` و`telegramFuelImportInternals`. ده اختبار من ورا الواجهة.
- الـ 5 أماكن اللي فيهم `catch {}` فاضي كلهم ليهم مبرر (`localStorage` و`BroadcastChannel` وiframe)، ومفيش أخطاء بتتبلع ✔
- **دوشة الاختبارات:** تشغيل Vitest للواجهة طبع 327 كتلة stderr، منهم 543 تحذير `act(...)`. أكترهم من `AuthProvider` (16 مرة) و`LeaveTicketFields` و`LeaveRequestDialog`. ماوقعوش الاختبارات، لكن بيخبوا أي تحذير حقيقي.

## الأمان (تمريرة خفيفة)

| الفحص | النتيجة |
|---|---|
| أسرار في الملفات المتتبعة | مفيش. الحاجات اللي شكلها توكن كلها توكنات وهمية واضحة جوه ملفات `*.test.js`، و`.env.local` متجاهَل في git ✔ |
| Security headers | `vercel.json` فيه CSP وHSTS وX-Frame-Options وX-Content-Type-Options وReferrer-Policy ✔ |
| **CSP** (سياسة أمان المحتوى) | **متوسطة:** `script-src` بيسمح بـ `https://*.vercel.app` و`https://*.supabase.co`. أي حد يقدر ينشر سكربت على subdomain من `*.vercel.app`، فده بيضعّف الحماية من XSS. نفس الكلام في `connect-src`. أما `style-src 'unsafe-inline'` فده تنازل معروف بسبب Tailwind وReact Aria |
| Webhook تليجرام | `X-Telegram-Bot-Api-Secret-Token` بيتقارن بـ `timingSafeEqual` بعد التأكد من طول البايتات (`server/lib/telegramWebhook.js:154-162`) ✔. السر نفسه متولّد من توكن البوت + مفتاح service-role (`:146`) |
| CORS | سياسة واحدة مشتركة في `api/_originPolicy.js` (من CODE_HEALTH) ✔ |
| XSS | `dangerouslySetInnerHTML` = 0. قوالب الطباعة (`buildSalarySlipHTML.ts:79` و`documentBranding.ts:82`) بتستخدم `escapeHtml` على رابط اللوجو ✔ |
| حذف من المتصفح | `bulkDeleteService` بيمسح من جدول `daily_orders` مباشرة من المتصفح، فهو معتمد بالكامل على RLS (صلاحيات الصفوف في Postgres). CODE_HEALTH بيقول **لسه مفيش اختبار pgTAP لسياسات `daily_orders`**، وده خطر مفتوح |
| الاعتماديات | الـ 8 المتوسطة اللي فوق. و`express-rate-limit` مستخدم في `api/` من غير ما يكون متعرّف في الـ root |
| الجلسة | توكنات Supabase في `sessionStorage` (الافتراضي في تطبيقات SPA). للعلم: أي ثغرة XSS تقدر تقراها، وعشان كده موضوع الـ CSP مهم |

## الأداء (webperf، وضع Quick: "تأثير محتمل"، مفيش حاجة اتقاست)

**الأرقام:** LCP وINP وCLS وLighthouse **ماتقاسوش** لأن مفيش أدوات قياس. حدود حجم الكود: التحميل الأول 600KB، أكبر chunk 270KB، والإجمالي 1665KB مضغوط (فاضل حوالي 6KB بس).
الملاحظات اللي خطورتها عالية اتأكدت منها بنفسي في الكود.

| الخطورة | الملاحظة | المكان |
|---|---|---|
| عالية | الـ memo في جدول الطلبات مكسور: `visibleApps` و`dayArr` بيتعملوا arrays جديدة في كل render، و`toggleExpand` من غير `useCallback`، فـ `React.memo(OrdersGridTable)` مش بيفيد خالص | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:156-159,225` |
| عالية | كل مندوب × 31 خلية بيترسموا مرة واحدة من غير virtualization (عرض الصفوف الظاهرة بس)، وكل خلية بتعمل `new Date()` وفلترة | `frontend/modules/orders/components/OrdersGridTable.tsx:182-296` |
| عالية | الـ assets اللي أسماءها hashed عليها `max-age=0, must-revalidate`، يعني المتصفح بيسأل السيرفر عنها في كل زيارة. وصفحة HTML عليها `no-store`، وده بيمنع الرجوع السريع (bfcache) | `vercel.json` (`/assets/(.*)` و`/((?!api/\|assets/).*)`) |
| متوسطة | الخطوط جاية بـ `@import` من Google جوه ملف CSS، وده سلسلة من 4 خطوات قبل ما الخط يظهر. ووزن 300 مطلوب ومش مستخدم في أي مكان (0 استخدام) | `frontend/app/styles/index.css:12` |
| متوسطة | جدول الحضور من غير memo للصفوف ولا virtualization | `frontend/modules/attendance/components/MonthlyRecord.tsx:432-470` |
| متوسطة | `.limit(1000)` من غير صفحات، فبيقص البيانات في صمت | `frontend/services/violationService.ts:116` |
| متوسطة | `select('*')` في 29 مكان، بيجيب أعمدة أكتر من اللازم ومنها بيانات شخصية | زي `employeeService.ts:340` و`salaryService.ts:584` |
| قليلة | أي تعديل بيعيد رسم صفوف الرواتب الظاهرة | `frontend/modules/salaries/components/SalaryTable.tsx:476-486` |
| قليلة | حزمة Sentry Replay بتتحمّل في كل جلسة | `frontend/app/main.tsx:52` |

**حاجات كويسة:**
- كل المسارات بتتحمّل lazy (لما تحتاجها بس).
- exceljs وjspdf وjszip بيتحمّلوا وقت الحاجة (dynamic import).
- الـ vendor chunks متقسمة صريح.
- إعدادات React Query معقولة.
- جدول الرواتب عليه virtualization.
- القراءات الكبيرة بتتجاب صفحات عن طريق `fetchAllPages`.
