# 01 — البنية والمعمارية (graphify + codebase-design)

التاريخ: 2026-11-02 · الكوميت: `d8972d44` · فحص فقط، ماحدش عدّل كود.

## الـ Skills اللي اتشغلت

| الـ Skill | الحالة | ملاحظة |
|---|---|---|
| `graphify` | اتشغل | بأمر `python -m graphify update . --force`، تحليل شجرة الكود (AST) بس، من غير ذكاء اصطناعي ولا مفتاح API. الرسم الكامل في فولدر `graphify-out/` (متجاهَل في git)، ومقتطف منه في `graphify-GRAPH_REPORT-excerpt.md` |
| `improve-codebase-architecture` | **ماتشغلش** | ملفه فيه `disable-model-invocation: true`، يعني Claude مش مسموح له يشغله لوحده. **لازم انت تكتب `/improve-codebase-architecture` بنفسك**. وماعملتش خطواته بالإيد عشان ده ممنوع |
| `codebase-design` | اتشغل | استخدمت مصطلحاته (موضّحة تحت) على كل حالة |

### معاني المصطلحات (عشان التقرير يبقى مفهوم)
- **موديول (Module):** أي حاجة ليها واجهة وتنفيذ: دالة، ملف، أو فولدر.
- **عميق (Deep):** واجهة صغيرة سهلة وراها شغل كتير. ده الكويس.
- **ضحل (Shallow):** واجهة كبيرة قد التنفيذ تقريباً، يعني بيعدّي الكلام وخلاص. ده الوحش.
- **Seam (نقطة الفصل):** المكان اللي تقدر تغير فيه السلوك من غير ما تعدل الكود اللي حواليه.
- **Locality (التمركز):** لما التعديل أو الباج يبقى في مكان واحد بدل ما يبقى متوزع على ملفات كتير.
- **اختبار الحذف:** تخيل إنك مسحت الموديول. لو التعقيد اختفى يبقى كان بيعدّي الكلام وبس، ولو التعقيد ظهر في أماكن كتير يبقى كان شايل شغل حقيقي.

## ملخص الرسم (graphify)

- اتحلل 1,810 ملف كود، وطلعوا 13,802 عقدة و29,128 علاقة متقسمين على 1,164 مجموعة.
- **دورات الاستيراد: graphify مالقاش ولا واحدة.** بس ده مش دقيق، لأنه مش بيتتبع `await import()`. أداة fallow لقت 14 (شوف تقرير 02).
- **أكتر الحاجات اتصالاً (God nodes):**

  | الحاجة | عدد الاتصالات |
  |---|---:|
  | `useTl()` | 199 |
  | `getErrorMessage()` | 175 |
  | `Button` | 174 |
  | `cn()` | 167 |
  | `logError()` | 154 |
  | `useLanguage()` | 132 |
  | `useToast()` | 117 |
  | `useAuthQueryGate()` | 95 |
  | `formatCurrency()` | 89 |

  دي أدوات مشتركة عميقة ومستخدمة كتير، ومفيهاش مشكلة.
- **"الروابط المفاجئة" اللي طلعها غلط.** سببها تشابه أسماء دوال زي `t()` و`el()` و`handleKeyDown()` بين `frontend/` وسكربتات جوه `.agents/skills/impeccable/` و`.design/`. ملف `.graphifyignore` مش مستبعد الفولدرات دي (الملاحظة S-7).
- ملحوظة تقنية: أول محاولة باستدعاء مكتبة graphify من بايثون مباشرة طلّعت رسم بايظ (67 علاقة بس). أمر `graphify update` هو اللي طلّع الرسم الصح.

## أكبر الملفات (من غير الاختبارات والملفات المولّدة)

| السطور | الملف |
|---:|---|
| 4628 | `frontend/services/supabase/types.ts` (مولّد آلياً، عادي) |
| 2047 | `server/lib/telegramRiderSelfService.js` |
| 1885 | `frontend/app/i18n/index.ts` |
| 1659 | `frontend/app/i18n/literalCatalog.ts` (بيانات ترجمة، عادي) |
| 1657 | `server/lib/domains/telegram.js` |
| 1108 | `frontend/modules/salaries/lib/salaryDomain.ts` |
| 1076 | `server/lib/telegramWebhook.js` |
| 1015 | `frontend/services/telegramService.ts` |
| 736 | `frontend/services/salaryService.ts` |
| 699 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx` |
| 698 | `frontend/modules/violations/hooks/useViolationTable.ts` |
| 696 | `frontend/modules/dashboard/lib/performanceEngine.ts` |
| 685 | `frontend/modules/settings/components/UsersAndPermissions.tsx` |
| 676 | `frontend/modules/advances/pages/AdvancesPage.tsx` |

## الترابط بين الموديولات (`frontend/modules`)

"صادر" = الموديول بيستورد من كام موديول تاني. "وارد" = كام موديول تاني بيستوردوا منه.

| الموديول | صادر | وارد |
|---|---:|---:|
| salaries | 0 | **18** |
| settings | **7** | 2 |
| leaves | 1 | 6 |
| advances | 1 | 5 |
| dashboard | 4 | 1 |
| orders | 2 | 4 |
| employees | 1 | 4 |

## الملاحظات

### S-1 — تليجرام ملوش مكان واحد، متوزع على 3 أماكن (خطورة عالية، مشكلة تمركز)
- ملفات مرمية في `server/lib/` مباشرة:
  - `server/lib/telegramRiderSelfService.js` (2047 سطر)
  - `server/lib/telegramWebhook.js` (1076 سطر)
  - `server/lib/telegramFuelImport.js`
  - `server/lib/telegramSettings.js`
- فولدر `server/lib/telegram/*` (router، actors، operations، management، ...)، وده التقسيم الأحدث.
- `server/lib/domains/telegram.js` (1657 سطر) + `telegramCampaigns.js` + `telegramSalarySlips.js`.
- `frontend/services/telegramService.ts` (1015 سطر)، وده العميل من ناحية الواجهة.

**النتيجة:** أي تعديل في سلوك البوت بيلمس أكتر من مكان. ملف `CODE_HEALTH.md` اقترح قبل كده نقل `telegramRiderSelfService.js` لـ `server/lib/telegram/rider/`.

**اختبار من ورا الواجهة:** `telegramRiderInternals` (`telegramRiderSelfService.js:1637`) بيصدّر دوال داخلية بس عشان الاختبارات توصلها. حسب codebase-design، ده معناه إن شكل الموديول غلط، والأصح إن الجزء الداخلي ده يبقى موديول صغير مستقل ليه اختباراته.

### S-2 — موديول الرواتب بقى "إله" بالنسبة للباقيين (خطورة متوسطة، ترابط)
- فيه 18 استيراد من موديولات تانية، أغلبهم `salaryQueryKeys` (`@modules/salaries/lib/queryKeys`) عشان يمسحوا الكاش بتاع الرواتب:
  - `advances/components/ResidencyFinesPanel.tsx:19`
  - `orders/components/ShiftsTabWrapper.tsx:14`
  - `orders/hooks/useSpreadsheetGrid.ts:22`
  - `settings/pages/SalarySchemesPage.tsx:18`
- `isAdministrativeJobTitle` من `salaries/lib/salaryUtils` مستخدمة في `fuel/types/fuel.types.ts:2` و`fuel/hooks/useFuelPage.ts:14`. الفكرة دي بتاعة الموظفين مش الرواتب.
- `settings/pages/SalarySchemesPage.tsx` بيستورد 6 حاجات من salaries، يعني الصفحة فعلياً جزء من الرواتب بس متعلقة في الإعدادات.
- **الاقتراح:** نقطة فصل واحدة لمسح الكاش، زي `invalidatePayroll(queryClient)` في `shared/lib/queryKeys` (الفولدر موجود أصلاً)، تخبي هي إيه المفاتيح اللي بتتمسح. ونقل `isAdministrativeJobTitle` لموديول الموظفين أو `shared`.

### S-3 — الطبقات مقلوبة: الخدمات بتعتمد على الموديولات (خطورة متوسطة)
المفروض `frontend/services` تبقى تحت الموديولات (حسب FRONTEND_ARCHITECTURE.md: "الوصول لقاعدة البيانات في services")، لكن:
- `frontend/services/leaveService.ts:14` ← `@modules/leaves/types/leave.types`
- `frontend/services/ordersSpreadsheetService.ts:4` ← `@modules/orders/types`
- `frontend/services/salaryDraftService.ts:3` ← `@modules/salaries/types/salary.types`
- `frontend/services/treasuryService.ts:4` ← `@modules/finance/types/treasury`

كلهم استيراد types بس، فمفيش دورة وقت التشغيل، لكن الاتجاه غلط. **الحل:** ننقل الـ types دي لـ `services/` (أو `shared/types`)، والموديولات هي اللي تستوردها من هناك.

### S-4 — 3 خدمات صلاحيات ضحلة (خطورة قليلة لمتوسطة)
- `services/permissionService.ts` (26 سطر)
- `permissionsService.ts` (45 سطر)
- `userPermissionService.ts` (104 سطر)

التلاتة بيسقطوا في اختبار الحذف: لو اتدمجوا، اللي بيستخدموهم مش هيتغير عندهم حاجة تقريباً. `CODE_HEALTH.md` أجّل الدمج بسبب مسارات `vi.mock` في الاختبارات، ولسه مفتوح.

### S-5 — الصفحات والمكوّنات بتنادي الخدمات مباشرة (خطورة قليلة)
126 ملف صفحة أو مكوّن جوه `frontend/modules` بيستورد `@services/*` مباشرة، مع إن وثيقة المعمارية بتقول إن الطريق يبقى عن طريق الـ hooks في `modules/*/hooks/use*.ts`. شوية منهم بيستوردوا types بس، فلازم تتراجع واحدة واحدة. التعديلات المكتوبة جوه الصفحات بتصعّب توحيد مسح الكاش (شوف S-2).

### S-6 — موديول الترجمة عميق وممتاز (ملاحظة إيجابية)
`app/i18n/literals.ts` واجهته صغيرة (`useTl()` و`tl` و`withLiteralLanguage`) ووراها كتالوج كامل، ولو مالقاش ترجمة بيرجع للعربي. ده مثال ممتاز للموديول العميق، سيبه زي ما هو.
`frontend/app/i18n/index.ts` (1885 سطر) أغلبه نصوص، وممكن يتحول لملفات بيانات، بس ده مش مستعجل.

### S-7 — ملف `.graphifyignore` ناقص (خطورة قليلة، أدوات)
ناقصه `.agents/` و`.design/` و`supabase/migrations/` و`graphify-out/`، وده سبب كل "الروابط المفاجئة" الغلط.
