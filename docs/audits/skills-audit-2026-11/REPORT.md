# تقرير فحص وصلة بكل الـ Skills — نوفمبر 2026

التاريخ: 2026-11-02 · الفرع: `claude/skills-audit-52753a` · الكوميت المفحوص: `d8972d44`
**فحص فقط — مفيش أي تعديل في كود الإنتاج.** الخام بتاع كل skill في [`raw/`](raw/)، والخطة في [`PLAN.md`](PLAN.md).

> **كل المشاكل (مش أهم 10 بس):** [`ISSUES.md`](ISSUES.md) فيه 103 مشكلة مترتبة بالخطورة (ومنها 39 من المراجعة المعمارية في [`raw/06`](raw/06-architecture-deepening.md))، و[`ISSUES-APPENDIX.md`](ISSUES-APPENDIX.md) فيه 1,976 بند تفصيلي من الأدوات.

## الخلاصة في سطور

- البنية في المجمل كويسة: صيانة متوسطها 89.2، تكرار 2.96%، typecheck وlint نضاف، و733/733 اختبار سيرفر نجحوا.
- **أخطر حاجة اتلقت حاجة واحدة في الواجهة: الـ focus ring بتاع الكيبورد مش ظاهر خالص** على `Button` وCheckbox وRadio وSwitch وحقول النص. اتأكدت في المتصفح، والسبب في تلاقي Tailwind v4 مع React Aria.
- **تليجرام على السيرفر هو أكبر بؤرة**: 13 من 14 دورة استيراد، أعقد دالة في المشروع (cyclomatic 111)، وأكبر ملفين.
- **CSP** بيسمح بسكربتات من أي `*.vercel.app`.
- الأداء: جدول الطلبات والحضور من غير virtualization، والـ memo في جدول الطلبات مكسور، والـ assets بتتعمل لها revalidate في كل زيارة.

## الـ Skills اللي اتشغلت واللي اتخطت

| المجال | Skill | الحالة |
|---|---|---|
| البنية | `graphify` | ✔ اتشغل AST فقط من غير LLM: 13,802 عقدة و29,128 ضلع |
| البنية | `improve-codebase-architecture` | ✘ **مقفول للتشغيل الآلي** (`disable-model-invocation: true`). لازم تشغله بنفسك: `/improve-codebase-architecture` |
| البنية | `codebase-design` | ✔ استخدمت مفرداته (deep/shallow، seam، locality) |
| الكود الميت | `knip` | ✔ لكن بإصدار **5**، لأن Application Control في ويندوز حجب الـ native binary بتاع v6 |
| الكود الميت | `fallow` | ✔ dead-code وdupes وarchitecture وhealth وstyling، بأوضاع تقرير بس، من غير fix |
| الواجهة | `impeccable` (audit) | ✔ context + detect على المصدر وعلى الصفحة المعروضة + `npm run audit:ui` |
| الواجهة | `web-design-guidelines` | ✔ القواعد اتجابت جديدة من vercel-labs |
| الواجهة | `agent-skills:frontend-ui-engineering` | ✔ |
| اختبار الواجهة | `webapp-testing` | ✔ مصفوفة Playwright فيها 24 حالة |
| اختبار الواجهة | `playwright-cli` | ✔ شجرة الوصولية وترتيب Tab |
| اختبار الواجهة | `test-guard` | ⏭ ماكتبتش ملفات اختبار، فمفيش حاجة يراجعها |
| الجودة | `clean-code-guard` | ✔ في وضع المراجعة على البؤر |
| الجودة | `agent-skills:code-review-and-quality` | ✔ والـ `agent-skills:review` هو نفس الـ skill في شكل أمر، فاتعد مرة واحدة |
| الأداء | `agent-skills:webperf` | ✔ في وضع Quick (مفيش Lighthouse ولا CrUX) |
| الأمان | `agent-skills:security-and-hardening` | ✔ تمريرة خفيفة |
| الأمان | `security-review` | ⏭ بيراجع diff الفرع، والفرع مفيهوش تعديل كود |
| التنظيم | `brainstorming` ← `writing-plans` | ✔ (التفاصيل في §6) |
| التنظيم | `executing-plans` | ⏭ بناءً على طلبك، لسه |

**اتخطت لأنها مش بتشتغل على كود:** `anthropic-skills:docx`/`pptx`/`xlsx`/`pdf` (ملفات مكتب)، `ui-ux-pro-max:banner-design`/`brand`/`design`/`slides`/`design-system`/`ui-styling` (توليد تصميمات وبانرات ولوجوهات، والنظام عندكم متوثق خلاص في DESIGN.md)، `anthropic-skills:morning` (ملخص صباحي)، `dataviz` (رسوم بيانية جديدة)، `anthropic-skills:deep-research` (بحث ويب)، `docs`/`google-workspace` (مستندات)، `skill-creator`/`find-skills`/`setup-claude`/`import-memory`/`consolidate-memory`/`explain-usage` (إدارة Claude نفسه)، `loop`/`schedule` (جدولة)، `agent-skills:ship`/`build`/`test`/`spec`/`plan`/`constraints` (تنفيذ أو إعداد مش فحص)، و`code-review` (للـ diff، ومفيش diff).

**قيود لازم تعرفها:**
- **الصفحات الداخلية متجربتش في المتصفح.** محتاجة دخول حقيقي على Supabase، وأنا مابدخلش بحسابات حقيقية. اتجربت صفحة الدخول والتحويلات بس، بـ Supabase وهمي (`frontend/.env.local` غير متتبع).
- graphify اتشغل على الكود بس، والـ "روابط المفاجئة" اللي طلعها كلها ضوضاء جاية من `.agents/`.

---

## 1) البنية والمعمارية ([raw/01](raw/01-structure-architecture.md))

- **graphify:** God nodes سليمة (`useTl` 199، `getErrorMessage` 175، `Button` 174، `cn` 167). مالقاش دورات، لأنه مش بيتتبع `await import()`.
- **codebase-design:**
  - **تليجرام ملوش موديول واحد.** متوزع على `server/lib/telegram*.js` و`server/lib/telegram/` و`server/lib/domains/telegram*.js`، فالـ locality ضعيفة. فيه كمان `telegramRiderInternals` متصدّر عشان الاختبارات توصل لجواه.
  - **`salaries` شغال god module:** 18 استيراد من موديولات تانية، أغلبها `salaryQueryKeys` للـ invalidation. و`SalarySchemesPage` في settings بيستورد 6 حاجات من salaries.
  - **طبقات مقلوبة:** 4 ملفات في `frontend/services` بتستورد types من `@modules/*`.
  - **3 خدمات صلاحيات shallow** (26 و45 و104 سطر).
  - **126 صفحة ومكوّن** بينادوا `@services` مباشرة، من غير الـ hooks.
  - إيجابي: `app/i18n/literals.ts` موديول deep ممتاز.

## 2) الكود الميت ([raw/02](raw/02-dead-code.md))

| | knip (افتراضي) | knip (production) | fallow |
|---|---:|---:|---:|
| ملفات غير مستخدمة | 17 | 6 | 14 |
| exports غير مستخدمة | 166 | 391 | 164 |
| دورات استيراد | — | — | **14** |

- **دورات:** 13 في تليجرام. واحدة منهم **static** فعلاً: `telegramFuelImport.js:3 ↔ telegramWebhook.js:22`. والباقي اتكسر بـ `await import()` كحل مؤقت. فيه كمان دورة في الواجهة: `usePermissions.ts:9 ↔ effectivePermissions.ts:9`.
- **ميت أكيد:** `maintenanceStoredLabels.ts`، `orderService.getAll`، `sessionManager.resetTimer`، وحوالي 35 كلاس CSS قديم (`.glass-card`، `.ambient-glow-orb`، `.card-lift`، ...).
- **5 اختبارات في `scripts/database/*.test.mjs` مش بتتشغل** من أي سكربت npm.
- **اعتماديات:** `express-rate-limit` مستخدم في `api/` ومش متعرف في الـ root. `@tanstack/query-core` مستخدم في اختبار سيرفر ومش متعرف.
- **تكرار:** حساب حدود الشهر متكرر 9 مرات، وفيه نسخة جاهزة مخفية في `financeService.ts:54`.
- **Styling (fallow):** درجة 78.4 (B)، و216 قيمة Tailwind arbitrary. أكتر اتنين: `border-[var(--ds-field-border)]` ×18 و`bg-[var(--ds-field-bg)]` ×16، ودول المفروض يبقوا tokens.

## 3) الواجهة والألوان والخطوط ([raw/03](raw/03-ui-design.md))

**impeccable audit: 14/20 (Good)**

| البُعد | الدرجة |
|---|---|
| الوصولية | 2 |
| الأداء | 3 |
| الثيمات | 3 |
| الريسبونسف | 3 |
| سلامة التنفيذ | 3 |

- **[P1] الـ focus مش ظاهر:** `button.tsx`/`checkbox.tsx`/`radio-group.tsx`/`switch.tsx`. في Tailwind v4، `outline-none` بيحط `--tw-outline-style: none`، و`focus-visible:outline-2` بيورث `none`. اتأكدت من الـ CSS المبني ومن المتصفح.
- **[P1] حقول النص ملهاش focus ring:** `field-chrome.ts:30-32`. الـ `focus-within:` متحول لـ `[data-rac][data-focus-within]`، وReact Aria `<Input>` مش بيحط الـ attribute ده أصلاً.
- **[P2] placeholder الدخول بلون النص نفسه:** `LoginPage.tsx:66,111`. الحقل باين كأنه متملي.
- **[P2] `npm run audit:ui` رجع فيه 1 error و22 warning** (كان صفر يوم 2026-10-21). الـ error في `SummaryMetricCard.tsx:44`.
- **[P2] ظل على أعمدة جدول الطلبات:** `OrdersGridTable.tsx:141,203,307`. DESIGN.md مانع الظل على الأسطح.
- **[P3]** 106 نص فيهم `...` بدل `…`، و`<img>` من غير أبعاد في `ProjectSettings.tsx:398`.
- **إيجابي:** الخطوط Noto Sans/Kufi Arabic بس (اتأكدت في المتصفح). `transition-all` = 0. مفيش div/span فيه onClick. فيه skip link، والـ landmarks سليمة.

## 4) اختبار الواجهة في المتصفح ([raw/04](raw/04-ui-testing.md))

- **24 حالة:** 3 مسارات × عربي/إنجليزي × فاتح/داكن × 1440/375.
  - `dir`/`lang` صح في كل الحالات.
  - مفيش scroll أفقي.
  - مفيش نص أصغر من 12px.
  - مفيش زرار من غير اسم.
- أخطاء الـ console جاية كلها من `/api/data` = 500، لأن سيرفر الـ API ماكانش شغال (بيئي).
- playwright-cli: ترتيب Tab منطقي في RTL، وزرار اللغة بيقلب الاتجاه في مكانه.
- لقطات الشاشة في `raw/screenshots/`.

## 5) الجودة والأداء والأمان ([raw/05](raw/05-quality-security-perf.md))

- **التحقق الأساسي:** server 733/733 ✔، typecheck ✔، lint ✔، والـ frontend vitest: **3954/3954 في 422 ملف** ✔ (272 ثانية). فيه ضوضاء: 543 تحذير `act(...)`.
- **clean-code-guard + code-review:**
  - `processTelegramUpdate` (`telegramWebhook.js:497`): cyc 111، cog 159، 419 سطر.
  - `mapRpcToDashboardResponse` (`performanceService.ts:228`): بيستقبل `any` بتهجئتين، ولو الشكل اتغير بيرجع dashboard فاضي في صمت.
  - حدود الشهر بتدخل في **delete** من غير تحقق من الصيغة.
- **الأمان:**
  - **CSP** `script-src` فيه `https://*.vercel.app` و`https://*.supabase.co` (متوسط).
  - `npm audit`: 8 moderate كلهم عن طريق exceljs. **ممنوع `--force`**.
  - الحذف من المتصفح معتمد على RLS، ومفيش pgTAP لسياسات `daily_orders`.
  - Webhook تليجرام سليم (`timingSafeEqual`). مفيش أسرار في الريبو.
- **الأداء (webperf، Quick):**
  - **[عالي]** memo جدول الطلبات مكسور: `useSpreadsheetGrid.ts:156-159` بيعمل `visibleApps`/`dayArr` جداد في كل render.
  - **[عالي]** `OrdersGridTable.tsx:182-296` بيرسم كل المناديب × 31 خلية من غير virtualization.
  - **[عالي]** `vercel.json`: `/assets/*` عليه `max-age=0, must-revalidate`، رغم إن الأسماء hashed.
  - **[متوسط]** الخطوط جاية بـ `@import` من Google جوه CSS (`index.css:12`)، يعني سلسلة من 4 خطوات، وكمان وزن 300 مطلوب ومش مستخدم.
  - **[متوسط]** `MonthlyRecord.tsx:432-470` من غير virtualization.
  - **[متوسط]** `violationService.ts:116` عليه `.limit(1000)` من غير صفحات.
  - **[متوسط]** 29 مكان فيهم `select('*')`.
  - المساحة الفاضية في ميزانية الـ JS حوالي 6KB بس.
  - إيجابي: كل المسارات lazy، وexceljs/jspdf بيتحملوا dynamic، وجدول الرواتب عليه virtualization.

---

## أهم 10 مشاكل حسب الخطورة

| # | الخطورة | المشكلة | المكان |
|---|---|---|---|
| 1 | **P1 / وصولية** | focus الكيبورد مش ظاهر على كل الأزرار والـ toggles (WCAG 2.4.7) | `frontend/shared/components/ui/button.tsx`، `checkbox.tsx`، `radio-group.tsx`، `switch.tsx` (`outline-none` + `focus-visible:outline-2`) |
| 2 | **P1 / وصولية** | حقول النص ملهاش focus ring ولا تغيير في الحد | `frontend/shared/components/ui/field-chrome.ts:30-32` |
| 3 | **P1 / أمان** | CSP بيسمح بسكربتات من أي `*.vercel.app` و`*.supabase.co` | `vercel.json` (header ‏`Content-Security-Policy`) |
| 4 | **P1 / معمارية** | دورة استيراد static بين ملفين في تليجرام، و12 دورة متكسرة بـ `await import()` | `server/lib/telegramFuelImport.js:3` ↔ `server/lib/telegramWebhook.js:22`؛ `server/lib/domains/telegram.js:1491,1568,1572` |
| 5 | **P2 / تعقيد** | دالة واحدة بـ cyclomatic 111 وطولها 419 سطر | `server/lib/telegramWebhook.js:497` (`processTelegramUpdate`) |
| 6 | **P2 / أداء** | جدول الطلبات: memo مكسور + من غير virtualization | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:156-159,225`؛ `frontend/modules/orders/components/OrdersGridTable.tsx:182-296` |
| 7 | **P2 / UX** | placeholder الدخول بلون النص، فالحقول باينة متملية | `frontend/modules/auth/pages/LoginPage.tsx:66,111` |
| 8 | **P2 / صحة** | الـ RPC mapper بيرجع dashboard فاضي في صمت لو الشكل اتغير | `frontend/services/performanceService.ts:228` |
| 9 | **P2 / أداء** | الـ assets الـ hashed بتتعمل لها revalidate في كل زيارة، والخطوط سلسلة `@import` | `vercel.json` (`/assets/(.*)`)؛ `frontend/app/styles/index.css:12` |
| 10 | **P2 / نظافة** | حدود الشهر متكررة 9 مرات ومن غير تحقق قبل الحذف + `audit:ui` رجع فيه أخطاء | `frontend/services/bulkDeleteService.ts:9,29,50`، `orderService.ts:167,185,347`، `shiftService.ts:113`؛ `frontend/shared/components/SummaryMetricCard.tsx:44` |

مستاهلين متابعة بس برة العشرة: الطبقات المقلوبة (services ← modules)، `salaryQueryKeys` كـ god import، الكود الميت وCSS القديم، اعتماديات مش متعرفة، اختبارات db-scripts مش بتتشغل، عدم وجود pgTAP لـ `daily_orders`، وضوضاء `act()` في الاختبارات.

---

## 6) الخطة (brainstorming ← writing-plans)

**brainstorming:** الـ session دي جانبية وانت مش موجود، فماقدرتش أعمل الحوار اللي الـ skill عايزه. عرضت الطرق كتابةً، واخترت الموصى بيها **كاقتراح**، والقرار ليك:

| الطريقة | الفكرة | المقابل |
|---|---|---|
| **A. حسب الخطورة (موصى بيها)** | الوصولية والأمان الأول، بعدها الدورات واتجاه الاعتماديات، بعدها التنظيف. تليجرام track لوحده | أسرع أثر على المستخدم، وكل PR صغير. تليجرام بيتأجل شوية |
| B. حسب المجال/الـ skill | PR لكل مجال (UI، dead code، ...) | سهلة في المتابعة، لكن بتخلط حاجات P1 مع P3 |
| C. البؤرة الأول (تليجرام) | نفك تليجرام الأول لأنه سبب الدورات والتعقيد والحجم | أكبر تحسين بنيوي، لكن مشاكل الـ focus وCSP بتستنى، وهي اللي بتأثر على الناس دلوقتي |

**الحجم:** مشروع. 12 مهمة صغيرة في 3 مراحل، و3 tracks منفصلة (تليجرام، تغطية الصفحات الداخلية، الأداء)، كل واحدة محتاجة spec لوحدها.

**writing-plans:** الخطة الكاملة في [`PLAN.md`](PLAN.md). لكل مهمة الملفات، والاختبار اللي بيفشل الأول، ومعيار القبول، وأمر التحقق. ملخصها:

| المرحلة | المهام |
|---|---|
| 1. وصولية وأمان | T1 focus الأزرار · T2 focus الحقول · T3 CSP *(محتاج D1)* · T4 placeholder + قاعدتين جداد في ui-audit |
| 2. بنية | T5 دورة fuel↔webhook · T6 دورة الصلاحيات · T7 services من غير modules + قاعدة lint · T8 seam للـ payroll invalidation |
| 3. تنظيف | T9 `getMonthBounds` مشترك بتحقق · T10 كود ميت مؤكد · T11 اعتماديات + اختبارات db-scripts · T12 `audit:ui` = 0 + tokens للحقول |
| Tracks | تليجرام (فك + dispatcher) · تغطية الصفحات الداخلية *(محتاج D2)* · الأداء (جدول الطلبات، كاش الـ assets، الخطوط، الحضور، `.limit(1000)`) |

**قرارات محتاجاك (D1–D6 في PLAN.md):** دومينات الـ CSP، مشروع Supabase للاختبار، ظل جدول الطلبات، السكربتات التاريخية، "تذكرني" متعلّم افتراضياً، وإنشاء PRODUCT.md.

**التنفيذ:** `executing-plans` ماتشغلش. لما توافق على الخطة اختار طريقة التنفيذ.
