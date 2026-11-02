# 03 — الواجهة والألوان والخطوط والاتساق (impeccable audit + web-design-guidelines + frontend-ui-engineering)

التاريخ: 2026-11-02 · فحص فقط.

## كل skill اتشغل إزاي

- **impeccable (وضع `audit`):**
  - شغّلت `impeccable context` على الواجهة. لقى DESIGN.md (موروث من الـ root)، وقال إن **مفيش PRODUCT.md** (ملف بيوصف المنتج ومين بيستخدمه).
  - شغّلت الكاشف بتاعه على الكود (`detect app modules shared`) وطلّع 0 ملاحظات. ده فحص بالنصوص بس على ملفات .tsx و.css، يعني الرقم أقل من الحقيقة.
  - شغّلته كمان على الصفحة وهي معروضة في المتصفح (`detect http://localhost:5173/login` بمقاس 1440×900 و375×812)، وطلّع 0 ملاحظات.
  - شغّلت فحص المشروع نفسه `npm run audit:ui`، وده الكاشف المخصوص لقواعد DESIGN.md.
- **web-design-guidelines:** جبت القواعد جديدة من vercel-labs/web-interface-guidelines، وطبّقتها بالبحث في `frontend/{app,modules,shared}`، وراجعت صفحة الدخول بإيدي.
- **agent-skills:frontend-ui-engineering:** طبّقت قايمة العلامات الحمرا بتاعته (حجم المكوّنات، الـ inline styles، الألوان الخام، الحالات، الـ focus).

## impeccable — درجة صحة الواجهة

| # | البُعد | الدرجة من 4 | أهم ملاحظة |
|---|---|---|---|
| 1 | الوصولية (Accessibility) | **2** | التركيز بالكيبورد مش باين على الأزرار والـ Checkbox والـ Radio والـ Switch وحقول النص (اتأكدت في المتصفح) |
| 2 | الأداء | 3 | `transition-all` = 0، والحركات بـ transform/opacity. ملاحظة واحدة: `switch.tsx:78` بيحرّك margin |
| 3 | الثيمات (فاتح/داكن) | 3 | نظام tokens قوي واختبارات عقود، لكن فيه 216 قيمة arbitrary، و placeholder الدخول متغيّر بإيد |
| 4 | الريسبونسف | 3 | مفيش scroll أفقي على 375، وأهداف اللمس بتكبر على الموبايل. الصفحات الداخلية ماتجربتش |
| 5 | سلامة التنفيذ | 3 | نظام "لوحة توزيع" متماسك، لكن فيه CSS ميت من التصميم القديم |
| **المجموع** | | **14/20** | **"جيد": ابدأ بالوصولية** |

**حكم سلامة التنفيذ: ناجح.** الواجهة ليها شخصية خاصة بالمنتج: الشريط الأزرق الملكي على الجنب، وخطوط Noto Sans Arabic وNoto Kufi Arabic (اتأكدت في المتصفح باللغتين)، واختبارات عقود للتباين والخطوط، وDESIGN.md هو المرجع الأعلى. الخروج عن النظام الموجود هو CSS قديم بس (`.glass-card` و`.ambient-glow-orb` و`.card-lift`) ومحدش بيستخدمه.

## الملاحظات حسب الخطورة

**مقياس الخطورة:**
- **P0:** بيمنع إن الشغل يخلص، يتصلح فوراً.
- **P1:** صعوبة كبيرة أو مخالفة WCAG AA (معيار الوصولية العالمي)، يتصلح قبل النشر.
- **P2:** مزعج وليه حل بديل، يتصلح في الدفعة الجاية.
- **P3:** تلميع، لو فيه وقت.

### [P1] التركيز بالكيبورد مش باين على الأزرار والعناصر المشتركة (WCAG 2.4.7: التركيز لازم يبان)

**المشكلة ببساطة:** اللي بيستخدم الكيبورد (Tab) مش بيشوف هو واقف على أنهي زرار.

- **المكان:** `frontend/shared/components/ui/button.tsx` و`checkbox.tsx` و`radio-group.tsx` و`switch.tsx`، في سلسلة الكلاسات `outline-none … focus-visible:outline-2 focus-visible:outline-ring`.
- **السبب (اتأكدت منه في الـ CSS المبني):**
  - في Tailwind الإصدار 4، الكلاس `.outline-none` بيحط `--tw-outline-style: none; outline-style: none`.
  - الكلاس `.focus-visible:outline-2` بيحط `outline-style: var(--tw-outline-style)`، فبيورث `none`، والخط مش بيظهر.
  - القاعدة الاحتياطية العامة في `app/styles/index.css:336` مستثنية عناصر `[data-rac]` (React Aria)، فمفيش حاجة بتلحقها.
- **الدليل:** في Chromium من غير واجهة، ضغطت Tab على صفحة /login. `:focus-visible` = صح، لكن `outline-style: none` ومفيش `box-shadow`، على زرار الوضع الداكن وزرار اللغة وزرار إظهار كلمة المرور. اللقطة: `screenshots/focus-lang.png`.
- **التأثير:** كل `Button` في التطبيق (174 استخدام حسب graphify) من غير حلقة تركيز لمستخدمي الكيبورد.
- **الحل:** `outline-hidden` بدل `outline-none` (ده بيرجّع سلوك الإصدار 3)، أو إضافة `focus-visible:outline-solid`. ومعاه اختبار متصفح بيضغط Tab ويتأكد إن `outline-style` مش `none`.
- **الأمر المقترح:** `$impeccable harden`.

### [P1] حقول النص ملهاش حلقة تركيز (WCAG 2.4.7)
- **المكان:** `frontend/shared/components/ui/field-chrome.ts:30-32` (`NATIVE_FIELD`): `focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary`.
- **السبب:** المشروع معرّف `focus-within:` بطريقة خاصة: لعناصر React Aria بيدور على `[data-rac][data-focus-within]`. لكن `<Input>` بتاع React Aria بيحط `data-focused` و`data-focus-visible` بس، وعمره ما بيحط `data-focus-within`. فلا الحلقة بتظهر ولا لون الحد بيتغير.
- **الدليل:** `input[name=email]` عليه `data-rac`، و`matches(':focus-within') === true`، لكن `box-shadow` شفاف و0px. اللقطة: `screenshots/focus-email.png` (الحد فاضل رمادي).
- **الحل:** استخدام `data-[focused]:` أو `focus-visible:` على الحقل نفسه، أو حط الحلقة على الغلاف (wrapper).
- **الأمر المقترح:** `$impeccable harden`.

### [P2] placeholder صفحة الدخول باين كأنه كلام مكتوب فعلاً
- **المكان:** `frontend/modules/auth/pages/LoginPage.tsx:66` و`:111`: `placeholder:text-foreground`.
- **التأثير:** `name@company.com` و`••••••••` بيظهروا بلون النص الأساسي (#121a2b)، وده نفس لون اللي المستخدم بيكتبه، فالحقول باينة كأنها متملية. ده عكس DESIGN.md القسم 2، اللي بيقول إن التلميحات لونها `--placeholder-foreground`.
- **الأمر المقترح:** `$impeccable clarify`.

### [P2] `npm run audit:ui` ماعادش صفر
`CODE_HEALTH.md` (2026-10-21) كان كاتب "0 error و0 warning". دلوقتي فيه **1 error و22 warning** في 580 ملف:
- **error من نوع `pulse-loader`:** `frontend/shared/components/SummaryMetricCard.tsx:44` بيستخدم `animate-pulse` بدل `<Skeleton>` المشترك.
- **warn من نوع `physical-direction`** (اتجاه فيزيائي زي left/right بدل start/end، وده بيبوّظ الـ RTL): `modules/settings/pages/SettingsHubPage.tsx:118,130` و`shared/components/ui/sheet.tsx:48-49`.
- **warn من نوع `focus-outline-removed`** (17 مرة، شالوا الـ outline من غير بديل):
  - `autocomplete.tsx:66,69,77`
  - `date-field.tsx:128,144,145`
  - `dropdown-menu.tsx:199,272,276`
  - `field-chrome.ts:30,54`
  - `modal-shell.tsx:197`
  - `popover.tsx:104,112`
  - `select.tsx:205,209,220`

  شوية منهم حاويات popover/menu وده مقبول. عناصر القوايم معتمدة على خلفية `data-focused`.
- **warn من نوع `animate-layout-property`:** `shared/components/ui/switch.tsx:78` بيحرّك `margin-inline-start` بدل transform.

### [P2] ظل على أسطح الجدول
`frontend/modules/orders/components/OrdersGridTable.tsx:141,203,307`: `shadow-[4px_0_12px_-2px_…]` على الأعمدة الثابتة. DESIGN.md (القسم 4 والقسم 8) بيسمح بالظل للطبقات العائمة بس. يا استثناء مكتوب (إن الظل إشارة للتمرير)، يا خط رفيع بداله.

### [P3] النصوص والكتابة (web-design-guidelines)
- 106 نص مكتوب فيهم `...` (تلات نقط) بدل `…` (حرف واحد). أمثلة: `frontend/app/i18n/index.ts:14,16,78,82,173,323` ("جاري الحفظ..."، "Saving...").
- `frontend/modules/settings/components/ProjectSettings.tsx:398`: صورة `<img>` من غير `width`/`height`، فالصفحة ممكن تتنطط وهي بتحمّل.
- "تذكرني" متعلّم عليها من الأول في صفحة الدخول، وده يستاهل تفكير على الأجهزة المشتركة.
- فيه 46 كلاس `slate-*` قديم، زي `modules/settings/components/TelegramRequestsTable.tsx:109-121`. دول متربوطين بالـ tokens عن طريق `tailwind.config.js:62,80`، فمش مخالفة ألوان، بس الـ `dark:` اللي جنبهم زيادة ملهاش لازمة.

### أنماط متكررة ومشاكل في النظام كله
- **نظام التركيز بايظ في النقطة اللي Tailwind v4 بيقابل فيها React Aria.** المشكلتين اللي P1 سببهم واحد: كلاسات `focus-visible`/`focus-within` مكتوبة على افتراض سلوك الإصدار 3 وعناصر HTML العادية. مفيش اختبار عقد بيغطي ده: فيه `typographyContract` و`contrastContract`، لكن مفيش `focusContract`.
- 216 قيمة arbitrary (من fallow، الملاحظة D-7). `border-[var(--ds-field-border)]` ×18 و`bg-[var(--ds-field-bg)]` ×16 المفروض يبقوا tokens بأسماء في `tailwind.config.js`.
- 127 مكوّن `.tsx` أطول من 200 سطر (علامة حمرا في frontend-ui-engineering).
- 137 استخدام لـ `style={{}}`، أغلبهم لألوان المنصات من `apps.brand_color` (مسموح في DESIGN.md القسم 2) ولمقاسات الشبكة.

### حاجات كويسة (حافظ عليها)
- Noto Sans Arabic للنص وNoto Kufi Arabic للعناوين، اتأكدت في المتصفح باللغتين. مفيش خطوط قديمة راجعة.
- `dir`/`lang` بيتقلبوا صح (rtl/ar ↔ ltr/en) من غير reload، وتصميم صفحة الدخول بيتعكس نضيف.
- العدّادات اللي المفروض تبقى صفر صفر فعلاً: `transition-all` = 0، `div/span onClick` = 0، `onPaste` = 0، `window.confirm` = 0، `dangerouslySetInnerHTML` = 0.
- فيه رابط "تخطي إلى المحتوى" (`skipToContent`)، والمناطق (banner/main/complementary/contentinfo) صح، والحقول ليها labels و`autocomplete`.
- مفيش scroll أفقي على 375px بأي لغة أو ثيم.

## الأوامر المقترحة (impeccable)
1. **[P1] `$impeccable harden`:** إصلاح نظام التركيز (button/checkbox/radio/switch + field-chrome) مع اختبار متصفح للتركيز.
2. **[P2] `$impeccable clarify`:** placeholder صفحة الدخول.
3. **[P2] `$impeccable polish`:** يرجع `audit:ui` صفر، وظل جدول الطلبات، وtokens للقيم المتكررة.
4. **[P3] `$impeccable document`:** إنشاء PRODUCT.md (أداة السياق قالت `NO_PRODUCT_MD`).
5. `$impeccable polish` في الآخر.

تقدر تطلب الأوامر دي واحد واحد أو كلهم مرة واحدة، وبعد الإصلاح شغّل `$impeccable audit` تاني عشان تشوف الدرجة اتحسنت.
