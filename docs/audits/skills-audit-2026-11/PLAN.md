# خطة إصلاح نتايج فحص الـ Skills — وصلة

> **للوكلاء اللي هينفذوا:** لازم تستخدم skill ‏`superpowers:subagent-driven-development` (الأفضل) أو `superpowers:executing-plans` وتنفذ مهمة مهمة. الخطوات مكتوبة كـ checkbox (`- [ ]`) عشان المتابعة.
>
> **الحالة: مسودة مستنية موافقتك.** الخطة دي كتبتها session فحص جانبية، ومفيش أي حاجة فيها اتنفذت. الأسئلة اللي انت بس اللي تقدر تجاوب عليها موجودة في آخر الملف تحت "قرارات محتاجاك"، والمهام اللي معتمدة عليها مكتوب جنبها كده.

**الهدف:** إصلاح الملاحظات المؤكدة من فحص نوفمبر 2026 (REPORT.md) في تعديلات صغيرة، كل تعديل يتراجع لوحده، والأخطر على المستخدم والأمان الأول.

**الطريقة:** حسب الخطورة (الطريقة A في REPORT.md §6):
1. إصلاحات الوصولية والأمان اللي بتلمس المكوّنات المشتركة.
2. إصلاح الدورات واتجاه الاعتماديات.
3. تنضيف الكود الميت والمكرر.

فك تليجرام على السيرفر track لوحده عنده spec خاص بيه، لأنه refactor على كذا PR مش مهمة واحدة.

**التقنيات:** React وTypeScript وVite، Tailwind CSS v4، React Aria Components، React Query، Supabase، Node (Express ودوال Vercel)، وللاختبار Vitest وPlaywright و`node:test`.

**المرجع:** [`docs/audits/skills-audit-2026-11/REPORT.md`](REPORT.md) والأدلة الخام في [`raw/`](raw/).

## قيود عامة (بتنطبق على كل مهمة)

- **ممنوع** `npm audit fix --force`: بيرجّع exceljs لإصدار أقدم وبيبوّظ خصائص الإكسل.
- **ممنوع** تعدّل ملفات `.tsx` بالجملة بـ PowerShell `-replace`: بيبوّظ النصوص العربي. استخدم أداة Edit أو سكربت Node بيقرا ويكتب UTF-8.
- الألوان والخطوط محكومة بـ `DESIGN.md` واختبارات العقود (`contrastContract.test.ts` و`typographyContract.test.ts` و`interNumerals.test.ts`). ممنوع كلاسات ألوان Tailwind الخام. الخطوط: Noto Sans Arabic للنص، وNoto Kufi Arabic للعناوين بس.
- مكوّنات الواجهة الأساسية React Aria عن طريق `frontend/shared/components/ui`. HeroUI اتشال، ماترجعهوش.
- الـ migrations اللي اتطبقت على الإنتاج ماتتعدلش (`supabase/migration-policy.json`).
- كل مهمة لازم تخلص والأوامر دي كلها خضرا:
  - `npm run test:server`
  - `npm run typecheck -w frontend`
  - `npm run lint -w frontend`
  - `npx vitest run` (جوه `frontend/`)
  - `npm run audit:ui`
- نتايج knip وfallow مرشحين بس، مش حكم نهائي. قبل ما تمسح أي حاجة شغّل `npx --yes fallow dead-code --trace <file>:<export>`.

## نقط المراجعة (حالات ممكن تعدّي من الاختبارات)

1. **التركيز في الوضع الداكن.** حلقة التركيز الجديدة لازم تكون واضحة بنسبة تباين 3:1 على الخلفيات الداكنة كمان (WCAG 1.4.11). اختبار المهمة 1 بيشتغل على الثيمين.
2. **حقول فيها override من اللي بيستخدمها.** فيه 6 أماكن بتبعت `focus-within:ring-0` أو `focus-within:border-*` للحقول. بعد المهمة 2 لازم يفضلوا قادرين يلغوا الحلقة أو يغيروها. المهمة 2 بتدور عليهم وتنقلهم.
3. **حدود الشهر عند أطراف السنة.**
   - `getMonthBounds('2028-02')` لازم يرجّع `to: '2028-02-29'` (سنة كبيسة).
   - `'2026-12'` لازم يرجّع `'2026-12-31'`.
   - `'2026-1'` (صيغة غلط) لازم يرمي خطأ.

   ده متثبّت في المهمة 9.
4. **الـ CSP بعد التضييق.** الإنتاج لازم يفضل يحمّل Supabase وSentry وGA عادي. المهمة 3 بتتأكد إن كل مصدر لازم لسه مسموح، وإن `*.vercel.app` اتشال.
5. **التوافق بعد نقل الحاجات.** نقل الدوال والـ types (المهام 5 و6 و7) لازم يسيب المسارات القديمة شغالة لحد ما كل اللي بيستخدموها يتنقلوا، ومنها مسارات `vi.mock` في الاختبارات.

---

## المرحلة 1 — الوصولية والأمان (P1)

### المهمة 1: حلقة تركيز ظاهرة على الأزرار والعناصر المشتركة

**الملفات:**
- تعديل: `frontend/shared/components/ui/button.tsx` و`checkbox.tsx` و`radio-group.tsx` و`switch.tsx` (سلسلة الكلاسات `outline-none … focus-visible:outline-2`).
- إنشاء: `frontend/e2e/focus-visible.spec.ts`، وتضيفه لـ `testMatch` بتاع مشروع `public` في `frontend/playwright.config.ts`.

**الواجهات:**
- **بتنتج:** قاعدة إن "العناصر اللي شبه الزرار تستخدم `outline-hidden`، وعمرها ما تستخدم `outline-none`". المهمة 4 بتفرضها بقاعدة في ui-audit.

- [ ] **الخطوة 1: اكتب الاختبار اللي هيفشل.** اسمه `test('login controls show a focus outline when tabbed', …)`.
  - شغّله مرتين: مرة `theme` = light ومرة dark (حط `localStorage.theme` في init script).
  - افتح `/login` واضغط Tab مرتين.
  - اتأكد إن `getComputedStyle(document.activeElement).outlineStyle !== 'none'` وإن `outlineWidth === '2px'`.
- [ ] **الخطوة 2: شغّل** `npx playwright test --project=public focus-visible` جوه `frontend/`. المتوقع: يفشل (outlineStyle بيطلع `none`).
- [ ] **الخطوة 3: نفّذ.** في الأربع ملفات بدّل `outline-none` بـ `outline-hidden`. في Tailwind v4 ده بيسيب `--tw-outline-style` زي ما هو، فـ `focus-visible:outline-2` يظهر كخط عادي.
- [ ] **الخطوة 4: شغّل** الاختبار تاني، المتوقع ينجح. بعدها شغّل كل الأوامر اللي في القيود العامة.
- [ ] **الخطوة 5: كوميت** `fix(ui): restore visible keyboard focus on shared buttons and toggles`.

### المهمة 2: حلقة تركيز على حقول النص بتاعة React Aria

**الملفات:**
- تعديل: `frontend/shared/components/ui/field-chrome.ts:25-35` (`NATIVE_FIELD`)، والـ 6 أماكن اللي بيطلّعهم الأمر ده:
  `grep -rn "focus-within:ring-0\|focus-within:border" frontend/modules frontend/shared --include=*.tsx`
- اختبار: `frontend/e2e/focus-visible.spec.ts`.

- [ ] **الخطوة 1: اختبار يفشل.** اسمه `test('text fields show a focus ring', …)`.
  - ركّز على `input[name=email]` بالكيبورد.
  - اتأكد إن `getComputedStyle(el).boxShadow` فيه لون مش شفاف.
  - واتأكد إن `borderColor` مش `rgb(123, 137, 163)` (لون حد الحقل وهو مش متركز عليه، `--ds-field-border`).
- [ ] **الخطوة 2: شغّل**، المتوقع يفشل.
- [ ] **الخطوة 3: نفّذ.**
  - بدّل `focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary` بنفس الكلاسات بس بـ `data-[focused]:`.
  - السبب: React Aria بيحط `data-focused` على `<Input>`، والـ variant المخصوص `focus-within` محتاج `data-focus-within`، وده Input عمره ما بيحطه.
  - انقل الـ 6 overrides لـ `data-[focused]:ring-0` وما شابه.
  - حدّث التعليق اللي في `field-chrome.ts:27`.
- [ ] **الخطوة 4: شغّل** الاختبار و`npm run audit:ui`، المتوقع ينجحوا وتحذيرات `focus-outline-removed` بتاعة `field-chrome.ts:30,54` تختفي.
- [ ] **الخطوة 5: كوميت** `fix(ui): focus ring on React Aria text fields`.

### المهمة 3: تضييق سياسة أمان المحتوى (CSP) في الإنتاج

**معتمدة على:** القرار D1 (الدومينات بالظبط للإنتاج والمعاينة).

**الملفات:**
- تعديل: `vercel.json` (header ‏`Content-Security-Policy`).
- اختبار: `server/lib/api-tests/vercelRouting.test.js` (بيقرا vercel.json أصلاً).

- [ ] **الخطوة 1: اختبار يفشل.** اسمه `test('CSP does not allow scripts from any vercel.app subdomain', …)`.
  - افصل `script-src` واتأكد إن مفيهوش `https://*.vercel.app` ولا `https://*.supabase.co`.
  - واتأكد إن `'self'` و`https://*.sentry-cdn.com` و`https://www.googletagmanager.com` لسه موجودين.
- [ ] **الخطوة 2: شغّل** `node --test server/lib/api-tests/vercelRouting.test.js`، المتوقع يفشل.
- [ ] **الخطوة 3: نفّذ.**
  - شيل الاتنين wildcards من `script-src`، لأن أي حد يقدر يرفع سكربت على `*.vercel.app`.
  - في `connect-src` بدّل `*.supabase.co` بعنوان المشروع نفسه (`https://<ref>.supabase.co` و`wss://<ref>.supabase.co`).
  - وبدّل `*.vercel.app` بدومين المعاينة الصريح من القرار D1.
- [ ] **الخطوة 4: شغّل**، المتوقع ينجح. بعدها اعمل تجربة يدوية على preview deploy: سجّل دخول، افتح لوحة التحكم، واتأكد إن الـ console مفيهوش مخالفات CSP.
- [ ] **الخطوة 5: كوميت** `security(csp): drop wildcard script origins`.

### المهمة 4: placeholder الدخول بلونه الصح + قاعدة حماية

**الملفات:**
- تعديل: `frontend/modules/auth/pages/LoginPage.tsx:66,111`، شيل `placeholder:text-foreground`.
- تعديل: `scripts/ui-audit/rules.mjs`، قاعدة جديدة `placeholder-ink-override`. بتعلّم على:
  - `placeholder:text-foreground` و`placeholder:text-[#…]`.
  - وجود `outline-none` جنب `focus-visible:outline-` في نفس سلسلة الكلاسات.
- اختبار: `scripts/ui-audit/ui-audit.test.mjs`.

- [ ] **الخطوة 1: اختبارات تفشل.** اتنين، كل واحد على سطر نص تجريبي:
  - `placeholder-ink-override flags placeholder:text-foreground`
  - `focus-outline-v4 flags outline-none with focus-visible:outline-2`
- [ ] **الخطوة 2: شغّل** `npm run test:ui-audit`، المتوقع يفشلوا.
- [ ] **الخطوة 3: نفّذ** القاعدتين (خطورتهم `error`) وصلّح LoginPage.
- [ ] **الخطوة 4: شغّل** `npm run test:ui-audit` و`npm run audit:ui`، المتوقع ينجحوا و0 أخطاء.
- [ ] **الخطوة 5: كوميت** `fix(login): placeholder ink; ui-audit guards for v4 focus and placeholder overrides`.

## المرحلة 2 — البنية: الدورات واتجاه الاعتماديات (P2)

### المهمة 5: كسر دورة تليجرام الثابتة (استيراد الوقود ↔ الـ webhook)

**الملفات:**
- تعديل: `server/lib/telegramFuelImport.js:3`، يستورد `TelegramWebhookError` و`callTelegramBot` من `./telegram/core/client.js`.
- نقل: `sendTelegramMessage(botToken, chatId, text, options)` من `server/lib/telegramWebhook.js:252` لـ `server/lib/telegram/core/client.js`. سيب في telegramWebhook.js السطر ده عشان التوافق:
  `export { sendTelegramMessage } from './telegram/core/client.js'`
- اختبار: `server/lib/telegramFuelImport.test.js` و`server/lib/telegramWebhook.test.js` (موجودين).

- [ ] **الخطوة 1:** شغّل `npx --yes fallow architecture --format json --quiet` وسجّل الدورة `telegramFuelImport.js ↔ telegramWebhook.js`.
- [ ] **الخطوة 2:** انقل الدالة وعدّل الاستيراد. السلوك مش هيتغير.
- [ ] **الخطوة 3:** شغّل `npm run test:server`، المتوقع 733 أو أكتر ينجحوا. وشغّل `fallow architecture`، المتوقع مفيش دورة فيها `telegramFuelImport.js`.
- [ ] **الخطوة 4: كوميت** `refactor(telegram): move sendTelegramMessage to core client`.

### المهمة 6: كسر دورة الصلاحيات (الـ hook ↔ الـ lib)

**الملفات:**
- إنشاء: `frontend/shared/constants/permissionDefaults.ts`، بيصدّر `DEFAULT_PERMISSIONS` و`type AppRole` و`type PagePermission`، متنقولين من `frontend/shared/hooks/usePermissions.ts`.
- تعديل: `frontend/shared/lib/effectivePermissions.ts:9` يستورد من الملف الجديد.
- `usePermissions.ts` يفضل يعيد تصدير التلاتة عشان اللي بيستخدموهم حالياً.

- [ ] **الخطوة 1:** انقل التعريفات، وسيب في usePermissions.ts السطر ده:
  `export { DEFAULT_PERMISSIONS, type AppRole, type PagePermission } from '@shared/constants/permissionDefaults'`
- [ ] **الخطوة 2:** شغّل `npx vitest run shared/hooks shared/lib` والـ typecheck، المتوقع ينجحوا. وشغّل `fallow architecture`، المتوقع مفيش دورة `usePermissions ↔ effectivePermissions`.
- [ ] **الخطوة 3: كوميت** `refactor(permissions): move defaults out of the hook to break a cycle`.

### المهمة 7: الخدمات تبطّل تستورد من الموديولات

**الملفات:**
- نقل types من الموديولات لـ `frontend/services/types/{leave,orders,salaryDraft,treasury}.ts`، والملفات القديمة تعيد تصديرها:

  | من | إيه اللي يتنقل |
  |---|---|
  | `frontend/modules/leaves/types/leave.types.ts` | الأجزاء اللي `leaveService.ts:14` بيستخدمها |
  | `modules/orders/types` | `App` و`Employee` و`EmployeeAppAssignmentRow` |
  | `modules/salaries/types/salary.types.ts` | `SalaryDraftPatch` |
  | `modules/finance/types/treasury.ts` | أنواع الخزينة الأربعة |

- تعديل: `frontend/eslint.config.js`، قاعدة `no-restricted-imports` على `services/**` بتمنع النمط `@modules/*`.

- [ ] **الخطوة 1:** ضيف قاعدة الـ lint الأول. شغّل `npm run lint -w frontend`، المتوقع يفشل على الأربع ملفات بالظبط.
- [ ] **الخطوة 2:** انقل الـ types وضيف إعادة التصدير.
- [ ] **الخطوة 3:** شغّل lint وtypecheck وvitest، المتوقع ينجحوا.
- [ ] **الخطوة 4: كوميت** `refactor(services): own their row types; forbid services→modules imports`.

### المهمة 8: نقطة واحدة لمسح كاش الرواتب

**الملفات:**
- إنشاء: `frontend/shared/lib/queryKeys/payroll.ts`، بيصدّر:
  `invalidatePayrollQueries(queryClient: QueryClient, monthYear?: string): Promise<void>`

  الدالة دي بتلف نداءات `salaryQueryKeys` اللي الأماكن دي بتعملها النهارده.
- تعديل:
  - `frontend/modules/advances/components/ResidencyFinesPanel.tsx:19`
  - `orders/components/ShiftsTabWrapper.tsx:14`
  - `orders/hooks/useSpreadsheetGrid.ts:22`
  - `settings/pages/SalarySchemesPage.tsx:18`
- نقل: `isAdministrativeJobTitle` من `modules/salaries/lib/salaryUtils.ts` لـ `frontend/shared/lib/employeeVisibility.ts` (جنب `isInventoryJobTitle`)، مع إعادة تصدير في salaryUtils. وحدّث `fuel/types/fuel.types.ts:2` و`fuel/hooks/useFuelPage.ts:14`.
- اختبار: `frontend/shared/lib/queryKeys/payroll.test.ts`.

- [ ] **الخطوة 1: اختبار يفشل.** اسمه `invalidatePayrollQueries invalidates every salary key for the month`. اعمل spy على `queryClient.invalidateQueries` واتأكد إنه اتنادى بكل مفتاح الأربع أماكن بيمسحوه النهارده (انسخ المفاتيح بالظبط من الأماكن دي).
- [ ] **الخطوة 2: نفّذ** وانقل الأربع أماكن، وانقل `isAdministrativeJobTitle`.
- [ ] **الخطوة 3:** شغّل vitest وtypecheck، المتوقع ينجحوا. والأمر ده لازم يرجّع 0 سطر:
  `grep -rn "@modules/salaries/lib/queryKeys" frontend/modules --include=*.ts* | grep -v "modules/salaries"`
- [ ] **الخطوة 4: كوميت** `refactor(payroll): single invalidation seam for other modules`.

## المرحلة 3 — التكرار والكود الميت (P2/P3)

### المهمة 9: دالة مشتركة لحدود الشهر

**الملفات:**
- إنشاء: `frontend/shared/lib/monthBounds.ts`، بيصدّر:
  `getMonthBounds(monthYear: string): { from: string; to: string }`
  - دي النسخة اللي كانت مخفية في `frontend/services/financeService.ts:54`، بعد ما تبقى عامة.
  - بترمي `RangeError` لو `monthYear` مش مطابق للنمط `/^\d{4}-(0[1-9]|1[0-2])$/`.
- تعديل: `financeService.ts:54` و`bulkDeleteService.ts:9,29,50` و`orderService.ts:79,113,167,185,347` و`shiftService.ts:113`.
- اختبار: `frontend/shared/lib/monthBounds.test.ts`.

- [ ] **الخطوة 1: اختبارات تفشل.**

  | المدخل | المتوقع |
  |---|---|
  | `'2028-02'` | `{from:'2028-02-01', to:'2028-02-29'}` |
  | `'2026-02'` | `to:'2026-02-28'` |
  | `'2026-12'` | `to:'2026-12-31'` |
  | `'2026-1'` | يرمي `RangeError` |
  | `'2026-13'` | يرمي `RangeError` |

- [ ] **الخطوة 2: نفّذ** وبدّل الـ 9 نسخ. اقرا كل مكان قبل ما تبدّله، لأن `orderService.ts:79` ممكن يكون دالة تطبيع تانية خالص. لو كده سيبه.
- [ ] **الخطوة 3:** شغّل vitest، المتوقع ينجح. وشغّل `npx --yes fallow dupes --format json --quiet`، المتوقع مايطلّعش مجموعة bulkDelete/orderService/shiftService.
- [ ] **الخطوة 4: كوميت** `refactor(services): share month bounds; validate month format`.

### المهمة 10: دفعة كود ميت (بعد التأكد)

**الملفات.** اتتبّع كل واحد بـ `fallow dead-code --trace` الأول، وأي حاجة لقيت حد بيستخدمها سيبها:
- مسح: `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts`.
- مسح: دالة `orderService.getAll` (`frontend/services/orderService.ts:~158-164`، محدش بيناديها) و`resetTimer` (`frontend/shared/lib/session/sessionManager.ts:106`).
- مسح من `frontend/app/styles/components.css`:
  - `.glass-card` (556)، `.ambient-glow-orb` (583)، `.card-lift` (677)
  - `.bg-noise`، `.metric-card`، `.ds-btn*`، `.ds-card`، `.micro-glass-header`
  - `.chart-card*`، `.icon-box*`، `.tailcard`، `.stats-grid`، `.cards-grid`

  **سيب** `no-print`/`print-*`، لأن قوالب الطباعة بتستخدمهم كنص.
- تعديل: `package.json` اللي في الـ root:
  - شيل `postcss` و`tailwind-merge` و`tailwindcss` من devDependencies بتاعة الـ root بس، بشرط إن `npm ls` يوضح إن الواجهة لسه بتلاقي نسخها.
  - شيل الـ override اللي fallow قال إنه مش مستخدم.
- تعديل: `.graphifyignore`، ضيف `.agents/` و`.design/` و`supabase/migrations/` و`graphify-out/`.

- [ ] **الخطوة 1:** اتتبّع كل بند وسجّل الدليل في رسالة الكوميت.
- [ ] **الخطوة 2:** امسح. شغّل `npm run build` (بيشمل فحص حجم الـ bundle) وكل الاختبارات، المتوقع ينجحوا.
- [ ] **الخطوة 3:** في `fallow dead-code`، عدد unused_files والـ CSS اللي مش مستخدم لازم يقل بقد اللي اتمسح.
- [ ] **الخطوة 4: كوميت** `chore: remove verified dead code and legacy CSS`.

### المهمة 11: تعريف الاعتماديات وتشغيل الاختبارات اليتيمة

**الملفات:**
- تعديل: `package.json` في الـ root، ضيف `express-rate-limit` (نفس المدى اللي في `server/package.json:16`) لـ `dependencies`، لأن `api/_requestGuard.js:3` بيستخدمه.
- تعديل: `server/package.json`، ضيف `@tanstack/query-core` لـ devDependencies (مستخدم في `server/lib/api-tests/dataApiRetryBudget.test.js:4`)، أو شيل الاستيراد ده.
- تعديل: scripts في `package.json` اللي في الـ root، ضيف السكربت ده ونادِه من `scripts/ci-local.mjs`:
  `"test:db-scripts": "node --test scripts/database/acl-remediation.test.mjs scripts/database/create-schema-only-evidence.test.mjs scripts/database/prepush-pending-attribution.test.mjs scripts/database/schema-only-recovery.test.mjs scripts/database/validate-backup-restore.test.mjs"`

- [ ] **الخطوة 1:** شغّل `npm run test:db-scripts`. لو أي اختبار فشل سجّله كملاحظة، و**ماتتخطاهوش** عشان يبان إنه "اتصلح".
- [ ] **الخطوة 2:** شغّل `npm install` (من غير `audit fix`). المتوقع إن fallow ماعادش يطلّع express-rate-limit ولا @tanstack/query-core في `unlisted_dependencies`.
- [ ] **الخطوة 3: كوميت** `chore(deps): declare what api/ and server tests import; run orphan db-script tests`.

### المهمة 12: `audit:ui` يرجع صفر + tokens للقيم المتكررة

**الملفات:**
- تعديل: `frontend/shared/components/SummaryMetricCard.tsx:44`، بدّل `animate-pulse` بـ `<Skeleton>` المشترك.
- تعديل: `frontend/modules/settings/pages/SettingsHubPage.tsx:118,130` و`frontend/shared/components/ui/sheet.tsx:48-49`، خلّيهم يستخدموا خصائص منطقية (start/end بدل left/right).
- تعديل: `frontend/shared/components/ui/switch.tsx:78`، الدايرة تتحرك بـ `translate-x` وإشارة بتراعي RTL بدل `margin-inline-start`.
- تعديل: `frontend/tailwind.config.js`، عرّف الألوان دي:
  `field: { DEFAULT: 'var(--ds-field-border)', bg: 'var(--ds-field-bg)' }`

  بعدها بدّل:
  - 18 استخدام لـ `border-[var(--ds-field-border)]` بـ `border-field`.
  - 16 استخدام لـ `bg-[var(--ds-field-bg)]` بـ `bg-field-bg`.

  اعمل ده بأداة Edit أو سكربت Node بـ UTF-8، **وعمرك ما تستخدم** PowerShell `-replace`.

- [ ] **الخطوة 1:** شغّل `npm run audit:ui` وسجّل نقطة البداية: 1 error و22 warning. المهمتين 1 و2 هيشيلوا أغلب تحذيرات التركيز.
- [ ] **الخطوة 2:** صلّح كل بند. شغّل اختبارات العقود `npx vitest run app/styles`.
- [ ] **الخطوة 3:** شغّل `npm run audit:ui`، المتوقع 0 errors و0 warnings. ولما يبقى فيه حساب اختبار، شغّل `npm run test:ui-review`، المتوقع مفيش ملاحظات جديدة.
- [ ] **الخطوة 4: كوميت** `style: clear audit:ui findings; name the field tokens`.

## المرحلة 4 — مسارات منفصلة (كل واحد محتاج brainstorm ثم spec ثم plan لوحده)

### Track T: فك تليجرام على السيرفر

**النطاق:**
- `server/lib/telegramRiderSelfService.js` (2047 سطر).
- `telegramWebhook.js`: `processTelegramUpdate` تعقيده 111 وإدراكيته 159، عند :497.
- `domains/telegram.js` (1657 سطر): `executeTelegramAction` تعقيده 38، عند :1470.
- الـ 12 دورة المكسورة بـ `await import()`.

**الشكل المستهدف:** فولدر `server/lib/telegram/rider/*`، والملفات القديمة تبقى barrels بتعيد التصدير. ده نفس الاقتراح اللي في CODE_HEALTH.md.

**يخلص لما:**
- `fallow architecture` يطلّع 0 دورات.
- مفيش ملف أكتر من 800 سطر.
- `processTelegramUpdate` يبقى dispatcher تعقيده أقل من 15.
- الـ exports اللي معمولة للاختبارات بس (`telegramRiderInternals` و`telegramFuelImportInternals`) تختفي.

**البوابة:** `npm run test:server` أخضر قبل وبعد كل خطوة.

### Track U: تغطية الصفحات الداخلية في المتصفح
**معتمد على D2.** شغّل `npm run test:ui-review` على مشروع Supabase غير الإنتاج بحساب اختبار، على 3 مقاسات، عربي وإنجليزي، فاتح وداكن، وحط النتايج في فحص متابعة.

### Track P: متابعات الأداء (webperf وضع Quick، تأثير محتمل)

- **P-1: الـ memo في جدول الطلبات.**
  - في `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:156-159` لِف `visibleApps` و`dayArr` بـ `useMemo`، ولِف `toggleExpand` (:225) بـ `useCallback`.
  - **القبول:** اختبار بـ React Profiler أو spy على عدد مرات الرسم يثبت إن `OrdersGridTable` مش بيترسم تاني لما popover ملوش علاقة يتفتح.
- **P-2: صفوف جدول الطلبات.**
  - افصل `OrdersGridRow` كمكوّن عليه memo من `OrdersGridTable.tsx:182-296`.
  - احسب أيام الأسبوع مرة واحدة في الشهر.
  - بعدها اعمل virtualization بـ `@tanstack/react-virtual` (مستخدم أصلاً في SalaryTable).
  - **القبول:** مع 300 مندوب، أقل من 60 صف موجودين في الـ DOM.
- **P-3: كاش الـ assets.**
  - في `vercel.json` غيّر `/assets/(.*)` لـ `public, max-age=31536000, immutable`، وHTML لـ `no-cache`.
  - **بشرط** إن `server/lib/api-tests/vercelRouting.test.js` يثبت الأول إن `/assets/*` عمره ما بيرجع `index.html` (الخطر المذكور في PERFORMANCE_IMPROVEMENTS.md).
- **P-4: الخطوط.**
  - انقل `@import` بتاع Google Fonts (`frontend/app/styles/index.css:12`) لـ `<link rel="stylesheet">` في `frontend/index.html`، أو استضيف ملفات woff2 بنفسك مع preload.
  - شيل وزن 300 (0 استخدام).
  - خلّي `typographyContract.test.ts` أخضر.
- **P-5: جدول الحضور.** اعمل memo للصفوف في `MonthlyRecord.tsx:432-470`، واستخدم `useDeferredValue(searchQuery)`.
- **P-6: القوايم المقصوصة.**
  - قسّم `frontend/services/violationService.ts:116` صفحات بـ `.range()` عن طريق `fetchAllPages` الموجودة.
  - بدّل `select('*')` بأعمدة محددة في مسارات القوايم (29 مكان، ابدأ بـ `employeeService.ts:340`).
- **P-7: المساحة الفاضية في الـ bundle.**
  - اعمل build بـ `ANALYZE=true` واختار حاجة واحدة تتقص بقدر يرجّع الإجمالي تحت 1655 KB.
  - بعدها قلّل `totalJavaScriptGzipBytes` في `scripts/check-frontend-bundle.mjs`.

## قرارات محتاجاك (انت بس اللي تقدر تجاوب)

- **D1:** إيه الدومينات بالظبط اللي لازم الـ CSP يسمح بيها لنسخ المعاينة (مثلاً `<project>-*.vercel.app`)؟ وإيه الـ ref بتاع مشروع Supabase؟ **المهمة 3 مستنياه.**
- **D2:** فيه (أو ممكن يتعمل) مشروع Supabase غير الإنتاج فيه حساب اختبار عشان نجرب الصفحات الداخلية في المتصفح؟ **Track U مستنياه.**
- **D3:** ظل الأعمدة الثابتة في `OrdersGridTable.tsx:141,203,307`: نكتب له استثناء في DESIGN.md كإشارة للتمرير، ولا نبدله بخط رفيع؟
- **D4:** السكربتات القديمة (`scripts/database/fix_*.js` و`generate_rls*.js` و`scripts/profile-login.mjs`): نسيبها (رأي CODE_HEALTH) ولا ننقلها لفولدر `archive/`؟
- **D5:** "تذكرني" يفضل متعلّم عليه من الأول في صفحة الدخول؟
- **D6:** نشغّل `$impeccable init` عشان نعمل PRODUCT.md؟ ده محتاج إجاباتك عن المنتج.
