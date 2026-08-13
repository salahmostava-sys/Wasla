# ١١ — مراجعة UI/UX والتصميم

> **الأساس:** مقارنة بندًا ببند مع `DESIGN.md` (٥٨ سطرًا) + `docs/UI_STANDARDS.md` + قراءة `tailwind.config.js` و`app/styles/index.css` + تحليل آلي للامتثال + اللقطات الموجودة في `scratch/ui-audit/` (~٢٠ لقطة) و`artifacts/audit/` (٤ لقطات لصفحة الدخول).
>
> **حدود صريحة:** لم أشغّل التطبيق في متصفح (يتطلب اتصال Supabase حقيقي). لذا كل حكم بصري مبني على **الكود واللقطات الموجودة**، وما لا أستطيع حسمه موسوم `Requires Runtime Verification`. ولم أقترح إعادة تصميم — التوصيات كلها تعديلات محدودة.

---

## ١. الامتثال لـ `DESIGN.md` — بندًا ببند

| بند `DESIGN.md` | المطلوب | التنفيذ الفعلي | الحكم |
|---|---|---|---|
| §3 خط العرض/النص | `Geist` | `IBM Plex Sans Arabic`, `Tajawal` | ⚠️ **التنفيذ أصحّ من الوثيقة** — انظر W-080 |
| §3 خط الأرقام | `Geist Mono` — **إلزامي** للأرقام | `mono` مربوط بـ `IBM Plex Sans Arabic` (خط متناسب) | 🔴 **W-081** |
| §8 حظر `Inter` | ممنوع | ✅ غير مستخدم | ✅ |
| §8 حظر السيرف | ممنوع | ✅ | ✅ |
| §8 **حظر الإيموجي** | «NO emojis anywhere» | ❌ **٢٣٧ سطرًا في ~٥٠ ملفًا** | 🔴 **W-082** |
| §8 حظر الأسود الصافي `#000000` | ممنوع | يحتاج فحص قيم CSS | Requires Verification |
| §8 حظر التوهّج الخارجي | ممنوع | لم أجد `glow`/`box-shadow` ملوّنًا | ✅ ظاهريًا |
| §4 Loaders: skeleton فقط، **لا spinners** | skeleton | `Loader2` (spinner) **١١٢ مرة** مقابل `Skeleton` ٦٩ | 🟠 **W-083** |
| §4 الأزرار: بلا توهّج · إزاحة −1px عند الضغط | — | يحتاج فحص `button.tsx` | Requires Verification |
| §4 الحقول: التسمية أعلى الحقل · الخطأ أسفله · لا floating labels | — | `Label` + `BaseInput` موجودان | ✅ ظاهريًا |
| §4 الحالات الفارغة: توضيحية لا «لا بيانات» | إرشادية | يحتاج فحص لكل شاشة | Requires Verification |
| §5 **حظر الترويسات الموسَّطة** | ممنوع | يحتاج فحص | Requires Verification |
| §5 **حظر ٣ بطاقات متساوية أفقيًا** | ممنوع | `grid-cols-3` شائع في لوحة التحكم | 🟡 **W-084** |
| §5 احتواء بعرض أقصى `1600px` | مطلوب | يحتاج فحص | Requires Verification |
| §6 الانهيار لعمود واحد تحت `768px` | «لا استثناءات» | يحتاج فحص لكل جدول | 🟡 **W-085** |
| §6 **حظر التمرير الأفقي على الهاتف** | «فشل حرج» | جداول كثيرة عريضة | 🟡 **W-085** |
| §6 أهداف اللمس ≥ `44px` | مطلوب | `size="sm"` و`h-8` شائعان (32px) | 🟠 **W-086** |
| §6 النص لا ينزل تحت `14px` | مطلوب | `xs: 0.75rem` = **12px** معرَّف ومستخدم | 🟠 **W-087** |
| §7 حركة spring · لا linear | spring | `tailwindcss-animate` (CSS easings) | 🟡 مقبول عمليًا |
| §7 الحركة عبر `transform`/`opacity` فقط | مطلوب | يحتاج فحص | Requires Verification |
| §2 الألوان | لوحة محدَّدة | `index.css` بمتغيرات CSS | يحتاج مطابقة قيمة بقيمة |

---

## ٢. النتائج التفصيلية

### [W-080] `DESIGN.md` يوجب خطًّا لا يدعم العربية — الوثيقة هي الخطأ

- **التصنيف:** Documentation (لا UX)
- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **الوصف:** `DESIGN.md:15-17` يوجب `Geist` و`Geist Mono` ويحظر `Inter`. التنفيذ يستخدم:
  ```js
  // frontend/tailwind.config.js:21-25
  fontFamily: {
    sans:   ['"IBM Plex Sans Arabic"', 'Tajawal', 'sans-serif'],
    arabic: ['"IBM Plex Sans Arabic"', 'Tajawal', 'sans-serif'],
    mono:   ['"IBM Plex Sans Arabic"', 'Tajawal', 'sans-serif'],
  },
  ```
- **الحكم:** **التنفيذ صحيح والوثيقة خاطئة.** `Geist` لا يدعم المحارف العربية؛ فرضه على واجهة عربية أولًا سيُنتج fallback عشوائيًا لكل النصوص. `IBM Plex Sans Arabic` قرار هندسي سليم. وحظر `Inter` مُحترَم ✅.
- **الإصلاح:** تحديث `DESIGN.md` ليطابق الواقع، مع تعليل صريح (دعم العربية)، وتحديد بديل أحادي المسافة يدعم الأرقام العربية-الهندية للأرقام (انظر W-081). **لا تُغيَّر الخطوط في الكود.**

### [W-081] 🔴 `font-mono` مربوط بخط متناسب — أعمدة الأرقام لا تتراصف

- **التصنيف:** UX / Design System
- **الخطورة:** **Medium** · **الأولوية:** **P1** · **الثقة:** Confirmed (قراءة الإعداد)
- **المكان:** `frontend/tailwind.config.js:24`
- **الوصف:** `DESIGN.md:17` صريح وقاطع:
  > «**Mono (Crucial):** … Used strictly for all numerical data: salaries, order counts, dates, times, and IDs. Because this is a high-density dashboard, monospace numbers are **mandatory** for vertical scanning alignment.»

  والتنفيذ يربط فتحة `mono` بـ `IBM Plex Sans Arabic` — وهو خط **متناسب** لا أحادي المسافة. ⇒ كل `className="font-mono"` في المشروع **لا يُنتج أرقامًا متراصفة**.
- **الأثر على المستخدم — حقيقي وقابل للقياس:** في جدول رواتب كثيف، الأرقام ذات العروض المختلفة (`1` أنحف من `8`) تجعل خانات المئات والآلاف غير متراصفة رأسيًا. المسؤول المالي يفحص عشرات الصفوف بصريًا، وعدم التراصف يجعل رصد قيمة شاذة (مثلًا `450` بين `4,500`) أصعب بكثير. هذا **بالضبط** ما يحذّر منه `DESIGN.md`، وهو أهم بند تصميمي في نظام مالي.
- **الإصلاح — أقل تدخّل ممكن:**
  ```js
  // frontend/tailwind.config.js
  fontFamily: {
    sans:   ['"IBM Plex Sans Arabic"', 'Tajawal', 'sans-serif'],
    arabic: ['"IBM Plex Sans Arabic"', 'Tajawal', 'sans-serif'],
    // الأرقام المالية تحتاج تراصفًا رأسيًا (DESIGN.md §3). خط أحادي المسافة
    // يدعم اللاتينية للأرقام، مع IBM Plex Sans Arabic كاحتياطي للنص العربي المخلوط.
    mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace',
           '"IBM Plex Sans Arabic"'],
  },
  ```
  وبديل أخفّ لا يحتاج خطًّا جديدًا إطلاقًا — أرقام جدولية عبر CSS:
  ```css
  /* frontend/app/styles/index.css */
  /* تراصف رأسي للأرقام بلا تغيير الخط: يُجبر عرضًا ثابتًا لكل رقم */
  .tabular-nums, td[data-numeric], .font-mono {
    font-variant-numeric: tabular-nums;
    font-feature-settings: "tnum" 1;
  }
  ```
  `IBM Plex Sans Arabic` يدعم `tnum` ⇒ **هذا الحل وحده يحقق مطلب `DESIGN.md` بسطرين وبلا تحميل خط إضافي.** أوصي به.
- **اختبار يمنع الرجوع:** اختبار Playwright بصري (visual regression) على جدول الرواتب، أو اختبار وحدة يتحقق أن `tailwind.config.js` لا يربط `mono` بخط متناسب.

### [W-082] 🔴 ٢٣٧ سطرًا تحتوي إيموجي — مخالفة صريحة ومنهجية

- **التصنيف:** UX / Design System
- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed (فحص آلي + تحقق يدوي)
- **الوصف:** `DESIGN.md:48` قاطع: «**NO emojis anywhere.** Use clean SVGs (e.g. Lucide icons) instead». الفحص وجد **٢٣٧ سطرًا** في ~٥٠ ملفًا.

| الملف | أسطر |
|---|---|
| `modules/dashboard/lib/aiInsightsEngine.ts` | 17 |
| `modules/pages/Motorcycles.tsx` | 13 |
| `modules/dashboard/lib/performanceEngine.ts` | 12 |
| `modules/advances/components/AddAdvanceModal.tsx` | 9 |
| `modules/finance/pages/FinancePage.tsx` | 9 |
| `shared/components/employees/AddEmployeeModal.tsx` | 9 |
| `modules/pages/VehicleAssignment.tsx` | 8 |
| `modules/orders/components/OrdersSpreadsheetToolbar.tsx` | 7 |
| … | ~40 ملفًا آخر |

  مثال مُتحقَّق منه مباشرة:
  ```tsx
  // frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx:21,28,34
  return { icon: '⏰', label: 'دوام', … };
  return { icon: '🔄', label: 'مختلط', … };
  return { icon: '📦', label: 'طلبات', … };
  ```
- **ملاحظة على دقّة العدّ:** الرقم ٢٣٧ يشمل نطاق الأسهم (`U+2190–21FF`) الذي تستخدمه مؤشرات الفرز (`sortTableIndicators.ts` — ٣ أسطر) وهي **استخدام مقبول** وليست إيموجي. العدد الفعلي للإيموجي أقل قليلًا، لكن المخالفة قائمة بلا شك.
  > **شفافية منهجية:** أول فحص أجريته بـ `grep -P` أعاد **صفرًا** — نتيجة خاطئة سببها معالجة النطاقات في الـ shell. تحقّقت بسكربت Node فظهر الرقم الحقيقي. لو اكتفيت بالأول لأبلغت «لا مخالفة» خطأً.
- **الأثر على المستخدم:** الإيموجي يُرسَم بخط النظام ⇒ **يختلف شكله بين Windows و macOS و Android و iOS**، فيفقد الاتساق البصري. وبعضه لا يُعرض في بيئات معيّنة فيظهر مربعًا فارغًا. وفي طبقة `dashboard/lib/aiInsightsEngine.ts` و`performanceEngine.ts` (١٧ + ١٢ سطرًا) الإيموجي مدمج في **منطق الأعمال** لا في العرض — أي أن تغييره يمسّ الكود لا القوالب.
- **الإصلاح المقترح — على مراحل:**
  1. **أولًا: الأيقونات الدلالية** (نوع المنصة، حالة المركبة، حالة السلفة) → `lucide-react`:
     ```tsx
     import { Clock, RefreshCw, Package } from 'lucide-react';
     const getWorkTypeMeta = (workType?: WorkType | null) => {
       if (workType === 'shift')  return { Icon: Clock,     label: 'دوام',   title: '…' };
       if (workType === 'hybrid') return { Icon: RefreshCw, label: 'مختلط', title: '…' };
       return { Icon: Package, label: 'طلبات', title: '…' };
     };
     ```
  2. **ثانيًا: فصل الإيموجي عن منطق الأعمال** في `aiInsightsEngine.ts` و`performanceEngine.ts` — المنطق يُرجع رمزًا دلاليًا (`'trend_up'`) والعرض يختار الأيقونة.
  3. **ثالثًا: قاعدة ESLint تمنع الرجوع:**
     ```js
     "no-misleading-character-class": "error",
     "no-restricted-syntax": ["error", {
       selector: "Literal[value=/[\\u{1F300}-\\u{1FAFF}]/u]",
       message: "DESIGN.md §8 يمنع الإيموجي — استخدم أيقونة من lucide-react.",
     }],
     ```
- **Breaking change؟** لا (تغيير عرض بحت). لكن حجم الـ diff كبير ⇒ يُنفَّذ وحدة بوحدة.

### [W-083] Spinners تتجاوز Skeletons ١١٢ إلى ٦٩

- **الخطورة:** Low–Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الوصف:** `DESIGN.md:24` يوجب «Skeletal shimmer matching the exact dimensions of the expected layout… **No circular spinners.**» الفعلي: `Loader2` في ١١٢ موضعًا · `Skeleton` في ٦٩.
- **حكم منصف:** ليست كل الـ ١١٢ مخالفة. spinner **داخل زر** أثناء الحفظ استخدام صحيح ومتوقّع (لا يمكن رسم skeleton لزر يعمل). المخالفة هي spinner **مكان محتوى الصفحة**، وأبرزها:
  ```tsx
  // frontend/shared/components/PageGuard.tsx:16-22
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <Loader2 className="animate-spin text-primary" size={28} />
      </div>
    );
  }
  ```
  هذا يظهر عند **كل** انتقال بين الصفحات (بينما تُحمَّل الصلاحيات) ⇒ أكثر حالة تحميل يراها المستخدم، وهي spinner وسط شاشة فارغة.
- **الأثر:** «قفزة تخطيط» (layout shift) عند وصول المحتوى، وغياب إحساس التقدّم. الـ skeleton يقلّل الإحساس بالانتظار لأنه يُظهر بنية المحتوى مسبقًا.
- **الإصلاح:** استبدال حالة تحميل `PageGuard` بـ skeleton عام للصفحة (ترويسة + شبكة صفوف). أثر عالٍ بتغيير مركزي واحد.

### [W-085] الاستجابة على الهاتف — الجداول العريضة

- **الخطورة:** Medium · **الأولوية:** P2
- **الثقة:** **Requires Runtime Verification** (لا لقطات هاتف عدا صفحة الدخول)
- **الوصف:** `DESIGN.md:36-37` صريح: الانهيار لعمود واحد تحت `768px` «لا استثناءات»، والتمرير الأفقي على الهاتف «فشل حرج» — مع استثناء واحد: الجداول المقصودة، **بشرط مؤشر تمرير مرئي**.
- **الأدلة غير المباشرة:** الجداول الرئيسية كثيفة الأعمدة: `SalaryTable.tsx` (٦٨٨ سطرًا · أعمدة لكل منصة **ديناميكيًا** + ٨ بنود مالية) · `Motorcycles.tsx` (١١٣٢ سطرًا) · `VehicleAssignment.tsx` (٦٧٨ سطرًا). جدول رواتب بخمس منصات يحتاج ~١٥ عمودًا ⇒ مستحيل احتواؤه في ٣٧٥px.
- **اللقطات المتاحة:** `scratch/ui-audit/` كلها `desktop-*` — **لا لقطة هاتف واحدة** لأي جدول. و`artifacts/audit/login-mobile.png` للدخول فقط.
- **التحقق المطلوب:** فتح `/salaries` · `/motorcycles` · `/orders` · `/vehicle-assignment` بعرض 375px والتأكد من: (أ) عدم وجود تمرير أفقي على `<body>` (ب) وجود مؤشر تمرير مرئي على حاوية الجدول (ج) عدم قصّ الأعمدة الحاسمة.
- **الإصلاح المقترح (نمط عملي):** لا إعادة تصميم — تحويل الجدول إلى بطاقات تحت `768px`. والنمط منفَّذ أصلًا في المشروع: `SalaryCardsView.tsx` موجود! ⇒ التوصية: تفعيله تلقائيًا على الشاشات الصغيرة، وتعميم النمط على الجداول الأخرى.
  ```tsx
  const isMobile = useMediaQuery('(max-width: 767px)');
  return isMobile ? <SalaryCardsView … /> : <SalaryTable … />;
  ```

### [W-086] أهداف اللمس أصغر من ٤٤px

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed (قراءة الأصناف) · القياس البصري يحتاج تحققًا
- **الوصف:** `DESIGN.md:38` يوجب ≥ `44px` لكل عنصر تفاعلي على الهاتف (وهو أيضًا معيار WCAG 2.5.5 / إرشادات Apple). الشائع في الكود `size="sm"` و`h-8` (= 32px) و`size={13}`/`size={14}` للأيقونات:
  ```tsx
  // frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx:205
  <Button variant="outline" size="sm" className="gap-1 h-8 text-xs px-2">
  ```
  ٣٢px < ٤٤px بفارق ٢٧٪.
- **الأثر:** صعوبة الضغط على الهاتف، وضغطات خاطئة — وهو خطر في واجهة تحتوي أزرارًا مدمّرة (حذف صف، اعتماد راتب) بجوار أزرار عادية.
- **الإصلاح:** رفع الحدّ الأدنى للمس على الشاشات الصغيرة بلا تكبير المظهر:
  ```css
  @media (max-width: 767px) {
    button, [role="button"], a[href], input[type="checkbox"], select {
      min-height: 44px;
      min-width: 44px;
    }
  }
  ```
  أو `before:absolute before:-inset-2` لتوسيع منطقة اللمس بلا تغيير الحجم البصري.

### [W-087] حجم نص `xs` = 12px أقل من الحدّ الموثَّق

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **الدليل:** `DESIGN.md:39` — «Body text must never go below `1rem`/`14px`». و`tailwind.config.js:27`:
  ```js
  xs: ['0.75rem', { lineHeight: '1.35rem' }],   // = 12px
  ```
  و`text-xs` مستخدم على نطاق واسع (مثال: `OrdersSpreadsheetToolbar.tsx:205`).
- **حكم منصف:** `12px` للتسميات الثانوية والشارات مقبول في واجهة «cockpit dense» — و`DESIGN.md` نفسه يوجب كثافة ٨/١٠. **التعارض داخل الوثيقة** (تريد كثافة عالية وحدًّا أدنى ١٤px). لكن `12px` لنص عربي أصعب قراءة من ١٢px لاتيني (المحارف العربية أدقّ تفصيلًا).
- **الإصلاح:** رفع `xs` إلى `0.8125rem` (13px) كحلّ وسط، وحصر استخدامه بالتسميات لا بالبيانات. وتحديث `DESIGN.md` ليفرّق بين «نص المحتوى» (≥14px) و«التسميات الثانوية» (≥13px).

### [W-084] `grid-cols-3` في لوحة التحكم مقابل حظر «٣ بطاقات متساوية»

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Requires Runtime Verification
- **الوصف:** `DESIGN.md:32` يحظر «The generic "3 equal cards horizontally"» ويوجب بدائل (زيجزاج عمودين، تقسيم ٦٠/٤٠، قوائم كثيفة). `grid-cols-3` شائع في مكونات اللوحة.
- **حكم منصف:** هذا بند **جمالي** لا وظيفي، ومخالفته لا تضرّ المستخدم. أسجّله للاكتمال بأولوية دنيا. والقرار لمالك المنتج: إمّا تعديل التخطيط أو تعديل الوثيقة.

---

## ٣. الوصولية (Accessibility)

| الجانب | الحالة | ملاحظة |
|---|---|---|
| مكونات `shadcn/ui` على Radix | ✅ | Radix يوفّر ARIA وإدارة تركيز وملاحة لوحة مفاتيح مدمجة — أساس قوي مجانًا |
| `aria-*` صريحة | ⚠️ لم أُجرِ جردًا كاملًا | Requires Verification |
| حالات التركيز (focus) | ✅ `DESIGN.md:23` يوجب حلقة تركيز · Radix + Tailwind `focus-visible:` | ✅ ظاهريًا |
| ملاحة لوحة المفاتيح | ✅ `KeyboardShortcuts.tsx` موجود + Radix | ✅ |
| `dir="rtl"` | ✅ مُدار عبر `LanguageContext` · `PageGuard.tsx:14` يقرأ `i18n.language` | ✅ |
| منطق `ms-*`/`me-*` بدل `ml-*`/`mr-*` | ⚠️ يحتاج جردًا | مهم للـ RTL — انظر أدناه |
| التباين اللوني | ⚠️ يحتاج قياسًا | Requires Verification |
| **الاعتماد على اللون وحده** | ⚠️ الشارات تستخدم لونًا + نصًّا ✅ في معظم ما رأيته | ✅ ظاهريًا |
| قارئات الشاشة | ❌ لم يُختبر | — |
| `prefers-reduced-motion` | ❌ لم أجد | W-088 |

### [W-088] لا احترام لـ `prefers-reduced-motion`

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed (بحث في CSS)
- **الوصف:** `DESIGN.md:42-45` يوجب حركة (spring، شلالات تدريجية للصفوف). ولم أجد `@media (prefers-reduced-motion: reduce)` في `app/styles/index.css` ولا في `tailwind.config.js`.
- **الأثر:** مستخدمون ذوو حساسية حركية (دوار، صرع حسّاس للحركة) لا يستطيعون تعطيلها. مطلب WCAG 2.3.3.
- **الإصلاح:**
  ```css
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
  ```

### [W-089] RTL — يحتاج جردًا للخصائص المنطقية

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Requires Verification
- **الوصف:** النظام عربي أولًا. Tailwind يوفّر `ms-*`/`me-*`/`ps-*`/`pe-*` (منطقية) مقابل `ml-*`/`mr-*`/`pl-*`/`pr-*` (فيزيائية). أي استخدام فيزيائي يظهر معكوسًا في RTL.
- **مؤشر إيجابي:** رأيت `ms-auto` مستخدمًا صحيحًا (`OrdersSpreadsheetToolbar.tsx:201`) ✅ ⇒ الفريق يعرف النمط.
- **التحقق المطلوب:**
  ```bash
  grep -rnoE '\b(ml|mr|pl|pr|left|right)-[0-9]' --include=*.tsx modules shared app | wc -l
  ```
  وأي نتيجة تحتاج مراجعة فردية (بعضها مقصود لعناصر لا تُعكس مثل الأيقونات الاتجاهية).
- **الإصلاح:** قاعدة ESLint `no-restricted-syntax` تمنع الأصناف الفيزيائية في `className`، وتحويل الموجود تدريجيًا.

---

## ٤. منع الخطأ البشري — تقييم

| الضابط | الحالة | الدليل |
|---|---|---|
| تأكيد العمليات المدمّرة | ✅ `@radix-ui/react-alert-dialog` مثبَّت · مودالات حذف موجودة (`DeleteAssignmentModal`, `DeleteAllEmployeeAdvancesDialog`) | ✅ |
| التراجع (Undo) | ⚠️ `UndoContext.tsx` موجود ومُدرَج في `App.tsx:94` — لكن **لم أتحقق من نطاق استخدامه** | Requires Verification |
| حفظ المسودات | ✅ `salary_drafts` + `salaryDraftService.ts` + `useSalaryDraft.ts` | ✅ ممتاز لنموذج طويل كالرواتب |
| حماية التحرير المتزامن | ✅ عمود `version` + رسالة تعارض | ✅ |
| تحذير قبل حذف موظف بسجلات | ✅ في الواجهة (`employeeService.ts:37`) — 🔴 لكن **قابل للتخطي** (W-022) | جزئي |
| علم البيانات القديمة | ✅ `snapshotStale` يكشف تغيّر الطلبات بعد الاعتماد | ✅ |
| مؤشر عدم الاتصال | ✅ `OfflineIndicator.tsx` | ✅ |
| التعافي من فشل تحميل chunk | ✅ `ChunkRecoveryBootstrap` | ✅ ممتاز |
| Toasts | ✅ `react-hot-toast` + `sonner` — ⚠️ **مكتبتان للغرض نفسه** | W-090 |
| **وضوح الصلاحيات** | 🔴 المستخدم يرى «ليس لديك صلاحية» بلا معرفة أي صلاحية ينقصه | W-091 |

### [W-090] مكتبتا toast في وقت واحد

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **الدليل:** `App.tsx:3` يستورد `Toaster` من `react-hot-toast` ويركّبه (`:185`). و`shared/components/ui/sonner.tsx` مستورد في **٢٧ ملفًا**. و`shared/hooks/use-toast.ts` في ٣٢ ملفًا.
- **الأثر:** موضعان مختلفان للإشعارات وشكلان مختلفان ⇒ عدم اتساق بصري، ووزن حزمة مضاعف بلا مقابل. وقد يظهر إشعاران متزامنان في مكانين مختلفين للعملية نفسها.
- **الإصلاح:** التوحيد على واحدة (`sonner` هي اختيار shadcn/ui القياسي) وحذف الأخرى. تغيير ميكانيكي منخفض الخطر.

### [W-091] رسالة «ليس لديك صلاحية» بلا تحديد الصلاحية الناقصة

- **الخطورة:** Low–Medium (UX) · **الأولوية:** P2 · **الثقة:** Confirmed
- **الدليل:** `PageGuard.tsx:32-40`:
  ```tsx
  <h2>{isRtl ? 'ليس لديك صلاحية لعرض هذه الصفحة' : 'Access Denied'}</h2>
  <p>{isRtl ? 'تواصل مع مدير النظام لطلب الصلاحية المناسبة.' : '…'}</p>
  ```
- **الأثر:** المستخدم يتصل بالمسؤول بلا معلومة، والمسؤول يخمّن أي مفتاح يمنحه. **وهذا يتفاعل مباشرة مع W-001** (`/wallet` محروس بـ `finance` لا بـ `wallet`): المسؤول يمنح `wallet` فلا يُحلّ شيء، ولا شيء في الواجهة يوضّح أن المطلوب `finance`.
- **الإصلاح:** إظهار المفتاح المطلوب صريحًا:
  ```tsx
  <p>
    {isRtl ? 'الصلاحية المطلوبة:' : 'Required permission:'}{' '}
    <code className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">{pageKey}</code>
  </p>
  ```
  تغيير سطرين يوفّر جهد دعم فني حقيقي.

---

## ٥. اتساق الوحدات

| الجانب | الملاحظة |
|---|---|
| أنماط الجداول | ⚠️ ثلاثة أنماط: `SalaryTable` (virtualized) · `shared/components/table/*` (`DataTableActions`, `TableActions`) · جداول يدوية في `Motorcycles.tsx` و`VehicleAssignment.tsx` |
| قوائم الإجراءات | ✅ وُحِّدت في commit `903ee47` (الذي أدخل خطأ الأيقونات) — `FileActionsMenu.tsx` مشترك |
| الفلاتر | ⚠️ `useAdvancedFilter` + `FuelFilters` + `AlertFilters` + فلاتر يدوية |
| المودالات | ✅ `shared/components/ui/dialog.tsx` في ٣١ ملفًا |
| الأزرار | ✅ `shared/components/ui/button.tsx` في ٨٤ ملفًا — الأكثر إعادة استخدام |
| حالات التحميل | 🟠 مختلطة (W-083) |

### [W-092] ثلاثة أنماط جداول متوازية

- **الخطورة:** Low–Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الأثر:** الجدول أهم عنصر في هذا النظام. ثلاثة أنماط تعني: virtualization في واحد فقط (W-077) · سلوك فرز/فلترة/تمرير مختلف · إصلاح UX يحتاج تطبيقًا ثلاثيًا.
- **الإصلاح:** استخراج `DataTable` مشترك من `SalaryTable.tsx` (الأنضج) وترحيل البقية تدريجيًا. يحل W-077 و W-085 و W-092 معًا.

---

## ٦. Wireframe نصي — الجدول على الهاتف (لـ W-085)

```
الحالي (375px) — تمرير أفقي، «فشل حرج» حسب DESIGN.md:37
┌────────────────────────────┐ →→→ يستمر خارج الشاشة →→→
│ الموظف │ أمازون │ هنقر │ …│ أساسي │ علاوة │ خصم │ صافي │
│ أحمد   │  142   │  88  │ …│ 4,000 │  500  │ 200 │ 4,300│
└────────────────────────────┘
المستخدم لا يرى «صافي» — وهو العمود الوحيد الذي يهمّه

المقترح (< 768px) — بطاقة لكل موظف، بلا تمرير أفقي
┌──────────────────────────────────────┐
│ أحمد السيّد            ⋮ (إجراءات)   │
│ ─────────────────────────────────────│
│ الصافي            4,300.00 ر.س       │  ← الأهم أولًا، بخط أحادي المسافة
│ ─────────────────────────────────────│
│ الأساسي  4,000.00   العلاوة   500.00 │
│ الخصم      200.00   السلفة      0.00 │
│ ─────────────────────────────────────│
│ ▸ تفصيل المنصات (142 · 88)           │  ← مطوي، يُفتح عند الحاجة
│ ─────────────────────────────────────│
│ [ اعتماد ]  ← ارتفاع ≥ 44px          │
└──────────────────────────────────────┘
```

**ملاحظة تنفيذية:** المكوّن موجود بالفعل — `modules/salaries/components/SalaryCardsView.tsx`. المطلوب **تفعيله تلقائيًا** تحت `768px` لا كتابته من الصفر.

---

## ٧. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-081** | `font-mono` مربوط بخط متناسب ⇒ أعمدة الأرقام المالية لا تتراصف | **Medium** | **P1** | Confirmed |
| W-082 | ٢٣٧ سطرًا فيه إيموجي — مخالفة صريحة لـ `DESIGN.md:48` | Medium | P2 | Confirmed |
| W-085 | جداول عريضة على الهاتف — «فشل حرج» حسب الوثيقة | Medium | P2 | Requires Verification |
| W-086 | أهداف لمس ٣٢px < ٤٤px المطلوبة | Medium | P2 | Confirmed |
| W-089 | RTL — يحتاج جرد الخصائص المنطقية مقابل الفيزيائية | Medium | P2 | Requires Verification |
| W-091 | رسالة رفض الصلاحية لا تحدّد المفتاح الناقص | Low–Medium | P2 | Confirmed |
| W-092 | ثلاثة أنماط جداول متوازية | Low–Medium | P2 | Confirmed |
| W-083 | spinners (١١٢) تتجاوز skeletons (٦٩) خلافًا للوثيقة | Low–Medium | P2 | Confirmed |
| W-090 | مكتبتا toast في وقت واحد | Low | P3 | Confirmed |
| W-087 | `text-xs` = 12px أقل من ١٤px الموثَّقة | Low | P3 | Confirmed |
| W-088 | لا احترام لـ `prefers-reduced-motion` | Low | P3 | Confirmed |
| W-080 | `DESIGN.md` يوجب `Geist` الذي لا يدعم العربية — **الوثيقة هي الخطأ** | Low | P3 | Confirmed |
| W-084 | `grid-cols-3` مقابل حظر «٣ بطاقات متساوية» | Low | P3 | Requires Verification |

### ✅ نقاط قوة التصميم

`shadcn/ui` على Radix (ARIA وتركيز وملاحة مجانًا) · `dir` مُدار مركزيًا · نظام تصميم موثَّق أصلًا (`DESIGN.md` + `docs/UI_STANDARDS.md` + `docs/DESIGN_SYSTEM.md`) · `button.tsx` معاد استخدامه ٨٤ مرة (اتساق حقيقي) · حفظ المسودات · مؤشر عدم الاتصال · تعافي chunk · حارس ESLint يفرض `lucide-react` وحدها للأيقونات · `SalaryCardsView` موجود (حلّ الهاتف جاهز نصفه) · virtualization منفَّذ بإحكام في أثقل جدول.
