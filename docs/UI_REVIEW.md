# مراجعة الواجهة (UI Review)

أداتان تراجعان الواجهة مقابل `DESIGN.md`. الأولى تقرأ الكود، والثانية تفتح الصفحات في المتصفح وتقيس النتيجة الفعلية بعد تطبيق كل الأنماط.

| | فحص الكود `audit:ui` | فحص المتصفح `test:ui-review` |
|---|---|---|
| ماذا يفحص | ملفات `.tsx/.ts/.css` في `frontend/` | كل صفحة في `routesManifest` على عرض 375 و768 و1440 |
| المدة | حوالي ثانية واحدة | حوالي 3 ثوانٍ لكل صفحة في كل مقاس |
| يحتاج | Node فقط | سيرفر التطوير وبيانات الدخول |
| أفضل وقت | قبل كل commit | قبل الـ PR أو بعد تعديل تصميم |

## 1. فحص الكود

```bash
npm run audit:ui                          # كل الواجهة
npm run audit:ui -- --changed             # الملفات المعدّلة فقط
npm run audit:ui -- frontend/modules/salaries
npm run audit:ui -- --rule emoji,transition-all
npm run audit:ui -- --verbose             # يعرض info والمخالفات القديمة أيضاً
npm run audit:ui -- --list-rules          # كل القواعد مع طريقة الإصلاح
npm run test:ui-audit                     # اختبارات القواعد نفسها
```

**أول تشغيل:** الكود الحالي فيه مخالفات قديمة. شغّل الأمر التالي مرة واحدة:

```bash
npm run audit:ui -- --update-baseline
```

هذا الأمر يسجّل عدد المخالفات الحالية لكل ملف ولكل قاعدة في `scripts/ui-audit/baseline.json`. بعدها يفشل الفحص فقط إذا زاد العدد، أي عند ظهور مخالفة جديدة. عندما تصلح ملفاً، أعد تشغيل الأمر نفسه لتثبيت التحسّن.

**الخطورة:** المخالفة من نوع `error` تُفشل الفحص. أما `warning` فلا تُفشله إلا مع `--max-warnings N`، و`info` لا تُفشله أبداً.

**الاستثناء** يكون بتعليق يذكر السبب:

```tsx
// ui-audit-ignore-next-line emoji -- نص رسالة تيليجرام وليس واجهة
const msg = `⚠️ تنبيه مخالفات`;
/* ui-audit-ignore-file hex-literal -- مستند طباعة مستقل */
```

مستندات الطباعة (التي تحتوي `window.print` أو `<html>` أو `buildPrintCss`) مستثناة تلقائياً من قواعد الألوان والاتجاه، لأنها لا تستطيع قراءة متغيرات CSS الخاصة بالتطبيق.

## 2. فحص المتصفح

```bash
# في frontend/.env.local:  E2E_DASHBOARD_EMAIL=...  E2E_DASHBOARD_PASSWORD=...
npm run test:ui-review
UI_REVIEW_ROUTES=/,/orders npm run test:ui-review          # صفحات محددة
UI_REVIEW_VIEWPORTS=mobile npm run test:ui-review          # الجوال فقط
UI_REVIEW_STRICT=1 npm run test:ui-review                  # الـ warnings تُفشل أيضاً
npx playwright show-report                                 # النتائج ولقطات الشاشة
```

يُرفق مع كل اختبار لقطة شاشة كاملة للصفحة، وتظهر فيها العناصر المخالفة محاطة بإطار: الأحمر للـ error والبرتقالي المتقطع للـ warning. ويُرفق أيضاً ملف `findings.json`.

إذا لم تتوفر بيانات الدخول تُراجَع صفحة `/login` فقط، وتُتخطّى بقية الصفحات.

**ما يقيسه:** التمرير الأفقي (ويحدد العنصر المسبب)، وأهداف اللمس 44×44، وحجم الخط الفعلي (12px كحد أدنى)، وتباين WCAG AA، وتحميل خط Tajawal ومروره في كل stack، والأسطح السوداء، و`transition: all`، والـ spinners الكبيرة، وعناوين الصفحات المتوسطة، والإيموجي، وأسماء العناصر التفاعلية، و`alt` للصور، وأخطاء الـ console.

## القواعد ↔ DESIGN.md

| القاعدة | القسم | في الكود | في المتصفح |
|---|---|:-:|:-:|
| خط أصغر من 12px | §6 | ✓ | ✓ |
| `transition-all` | §7 | ✓ | ✓ |
| تحريك width/height/top/left | §7 | ✓ | |
| `animate-pulse` بدل Skeleton | §4 | ✓ | ✓ |
| spinner أكبر من 16px | §4 | ✓ | ✓ |
| hex داخل class أو في الكود | §2 | ✓ | |
| لون منصة مكتوب في الكود | §2 | ✓ | |
| لون Tailwind خام | §2 | ✓ | |
| أسود كسطح | §8 | ✓ | ✓ |
| ظل أسود أو توهّج | §8 | ✓ | |
| serif أو Inter للنص | §3 | ✓ | ✓ |
| إيموجي | §8 | ✓ | ✓ |
| `h-screen` / `100vh` | §5 | ✓ | |
| عنوان في المنتصف | §5 | ✓ | ✓ |
| `ml/pl/left/text-left` في RTL | RTL | ✓ | |
| تمرير أفقي | §6 | | ✓ |
| هدف لمس أقل من 44px | §6 | | ✓ |
| تباين AA | §2 | | ✓ |
| صورة بلا alt أو زر بلا اسم | a11y | ✓ | ✓ |
