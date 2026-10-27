# دليل معايير واجهة المستخدم (UI Standards Guideline)

يجب الالتزام التام بهذا الدليل عند إنشاء أو تعديل أي مكونات واجهة مستخدم (Components/Pages) لضمان توحيد التصميم في جميع أنحاء النظام.

## 1. توحيد الأيقونات (Icon Standardization)
نحن نستخدم مكتبة أيقونات محددة (lucide-react و Google Material Symbols). يُمنع استخدام أي أيقونات خارجية أو نصوص عادية للإشارة إلى هذه الإجراءات.

الرجاء الالتزام بالخريطة التالية دائماً:
- **إجراء الحذف (Delete/Remove):** استخدم دائماً أيقونة `Trash` أو `Trash2`. (اللون: أحمر عند التفاعل).
- **إجراء التعديل (Edit/Update):** استخدم دائماً أيقونة `Edit` أو `Pencil`.
- **إجراء الإضافة (Add/Create):** استخدم دائماً أيقونة `Plus` أو `PlusCircle`.
- **إجراء العرض/التفاصيل (View/Details):** استخدم دائماً أيقونة `Eye`.
- **إجراء الحفظ (Save):** استخدم دائماً أيقونة `Save`.
- **إجراء الإغلاق/الإلغاء (Close/Cancel):** استخدم دائماً أيقونة `X`. ويشمل ذلك ما ليس حذفاً للبيانات: مسح حقل البحث، مسح الفلاتر، إخفاء إشعار، وإزالة شارة من اختيار متعدد. حذف سجل من قاعدة البيانات يبقى `Trash2` دائماً.
- **الأسهم الاتجاهية (Forward/Back):** سهم "التالي/فتح" هو `ChevronRight` (أو `ArrowRight`) مع `rtl:rotate-180` فيشير لليسار في العربية، وسهم الانطلاق القطري `ArrowUpRight` يأخذ `rtl:-scale-x-100`. لا تستعمل `ChevronLeft` ثابتاً لمعنى "التالي".

## 2. توحيد الأزرار (Button Standardization)
- أي زر يحتوي على أيقونة يجب أن تكون الأيقونة على اليمين والنص على اليسار (أو العكس حسب دعم اللغة العربية RTL).
- أزرار الحذف يجب أن تحتوي دائماً على خاصية التأكيد (Confirmation Modal) قبل تنفيذ الحذف في قاعدة البيانات.
- **هدف اللمس 44px:** `Button` و`TabsTrigger` و`PaginationLink` و`OverflowMenu` وحقول `Input`/`Select` تضيف تلقائياً `pointer-coarse:min-h-11 pointer-coarse:min-w-11` (`shared/components/ui/touch-target.ts`). الشكل المضغوط يبقى على سطح المكتب بالفأرة. أي زر خام داخل `ui/` يستعمل `TOUCH_TARGET` نفسه.

## 2.1 الحالات: التحميل والحقول المطلوبة
- **التحميل:** الصفحة والقسم يستعملان `SkeletonPage` (`Loading.tsx` و`PageLoadingState` و`PageGuard` تفعل ذلك). الجدول المعلّق يرسم رأسه الحقيقي ثم `SkeletonTableRows` داخل `<tbody>` مع `aria-busy` على `<table>`، ولا يعرض حالة "لا نتائج" قبل وصول الطلب. `TableStatusPanel status="loading"` يرسم صفوف shimmer. الاستثناء الوحيد للـspinner: أيقونة 12–16px داخل زر أو حقل ينفّذ إجراءه (DESIGN.md §4).
- **الحقل المطلوب:** `<Label required>` يرسم `*` بـ`aria-hidden`، و`Input`/`Textarea` يضعان `aria-required` تلقائياً عند `required` (أو مرّر `aria-required` صراحة إن كنت لا تريد تحقق المتصفح الأصلي). `BaseInput` يربط الاثنين.
- **الأشرطة:** شريط التقدّم يرسم `ProgressFill` (عرض كامل + `scaleX` من بداية السطر) بدل `style={{ width }}`.

## 3. سياسة مكتبة الواجهة الواحدة (Single UI Library Policy)

النظام يملك **محرّك مكوّنات واحداً**: React Aria Components (حزمة `react-aria-components`).
وله **طبقة وصول واحدة** إليه: `frontend/shared/components/ui`.

React Aria Components تأتي **بلا أي تنسيق**: كل ملف في `ui/` هو **مُحوِّل** يملك مظهره
بالكامل عبر Tailwind وtokens المشروع (`app/styles/index.css`)، ويحفظ أسماء الـ props التي
تستخدمها الصفحات، ويترك السلوك ولوحة المفاتيح والوصولية واتجاه RTL للمحرّك. لا توجد طبقة
«theme» وسيطة ولا جسر ألوان: الـ tokens هي المصدر الوحيد للقيم.
HeroUI (المحرّك السابق) و Radix و cmdk **أُزيلت بالكامل** من `package.json` ومن شجرة الحزم.

### القاعدة

| المكان | React Aria | `react-hot-toast` | HeroUI / Radix / cmdk |
| --- | --- | --- | --- |
| `shared/components/ui/**` + `app/providers/ReactAriaProvider.tsx` | ✅ مسموح | ✅ مسموح | ⛔ ممنوع |
| أي مكان آخر (`modules/**`, `app/**`, باقي `shared/**`) | ⛔ ممنوع — استورد من `@shared/components/ui/*` | ⛔ ممنوع — استورد من `ui/sonner` | ⛔ ممنوع |

**لماذا الاتجاهان؟**

1. **استيراد React Aria خارج طبقة المُحوِّلات** يعيد شَقّ نظام التصميم: ذلك المكوّن سيكون
   بلا تنسيق ويحمل props المحرّك، بينما كل الاستدعاءات الأخرى تحمل props المُحوِّل —
   فتصبح لدينا نسختان من نفس الزر بمفردات مختلفة.
2. **عودة HeroUI أو Radix أو cmdk** تضع مكتبة *سابقة* في الشجرة إلى جانب المحرّك الحالي.

القاعدتان **مُفعّلتان آلياً** عبر `no-restricted-syntax` في `frontend/eslint.config.js`،
والمنع يقع على **مصدر الوحدة** لا على أسماء المكوّنات (`import` · `export … from` ·
`export *` · `import()` · `require()`). `@react-aria/optimize-locales-plugin` أداة بناء
في `vite.config.ts` وليست مكوّن واجهة، فهي مستثناة. `frontend/eslint.ui-guard.test.ts`
يُشغّل القواعد الحقيقية على ملفات اختبار على جانبَي الحدّ.

القواعد تمنع أيضاً عناصر التحكم المرئية الخام (`input` و`button` و`select` و`textarea`)
داخل كود الشاشات؛ يجب المرور عبر مُحوِّلات `ui/`. الاستثناءات الوحيدة هي حقول
`input[type="file"]` المخفية خلف زر رفع مُنسّق، وأزرار الاستعادة في `app/main.tsx`
و`shared/components/ErrorBoundary.tsx` لأنها يجب أن تعمل حتى لو تعذّر تحميل المزوّدات نفسها.

### مكوّنات مكتوبة يداً — بقصد

لا تعتمد على React Aria لأن نمط WAI-ARIA فيها خالص ويعيش في كود التطبيق، ولسبب بنيوي
موثّق في أعلى كل ملف: `ui/label.tsx` · `ui/collapsible.tsx` · `ui/tabs.tsx` (الشريط
واللوحات في مكانين مختلفين من الصفحة) · `ui/base-table.tsx` (19 جدولاً مكتوباً يداً
تتشارك ملف تنسيق واحد، وتحويل واحد منها يجعله المختلف عن البقية).

### الإشعارات (Toasts)

`ui/sonner.tsx` مبني على `react-hot-toast`. لأن الإشعار يُخاطَب بعد ظهوره: تدفّق التراجع
يستبدل «جاري التراجع...» بالنتيجة في مكانه (`{ id }`)، وتحذير انتهاء الجلسة يُصرف بالـ id،
وزرّ التراجع يصرف الإشعار الذي يحتويه. **سطح واحد** للإشعارات: كل الاستدعاءات تستورد من
`ui/sonner`، و ESLint يرفض `react-hot-toast` خارج `shared/components/ui`.

### أشياء تعمل بشكل مختلف — اعرفها قبل كتابة اختبار

- **التفعيل بـ press لا بـ click**: React Aria يستنتجه من تسلسل مؤشّر كامل
  (`pointerDown` + `pointerUp` + `click`)، فاختبار يفتح قائمة أو يضغط مربّع اختيار يحتاج
  المساعد `press()` (انظر `ui/dropdown-menu.test.tsx`). النقر المجرّد يعمل لمعظم الأزرار.
- **إغلاق القائمة المنسدلة**: إعادة النقر على المُشغّل لا تغلقها في jsdom؛ استعمل `Escape`.
- **مُشغّل `Select` هو `<button>`** يتكوّن اسمه من القيمة الحالية + العنوان، و`id` على
  `Switch`/`Checkbox` يصل إلى `<input>` الحقيقي.
- **`Checkbox` و `Radio` يملكان عنوانهما**: مرّر النص كـ children بدل `<Label htmlFor>`.
- **النوافذ** (`Dialog`/`AlertDialog`/`Sheet`) هي `ModalOverlay` > `Modal` > `Dialog`؛ العنوان
  هو `Heading slot="title"` (يُسمّي النافذة) والوصف يسجّل نفسه فيُربط بـ `aria-describedby`.
  `AlertDialog` لا يُغلق بالنقر على الخلفية (Escape يغلقه)، وزر إغلاق الزاوية عند `end-2`
  — خاصية منطقية فينتقل إلى الزاوية الصحيحة في العربية.
- **`DateField` يتحدّث بنصوص `yyyy-MM-dd`** ويحوّلها إلى `DateValue` عند الحدّ فقط.
  اللغة من `I18nProvider`: `ar-u-ca-gregory-nu-latn` (أرقام لاتينية وتقويم ميلادي).
- **`Skeleton` يلمع (shimmer)** وله `data-slot="skeleton"` كمقبض ثابت للاختبارات.

### قيود تقنية يجب معرفتها

- حالات المكوّنات تُنسَّق بمتغيّرات `tailwindcss-react-aria-components` (`selected:`،
  `pressed:`، `outside-month:`…) التي تقابل سمات `data-*` في React Aria، ومتغيّرات
  `hover:`/`focus-visible:`/`disabled:` المعتادة تطابقها أيضاً. لا تكتب selectors على
  `data-*` يدوياً إن وُجد متغيّر جاهز.
- `frontend/tailwind.compat.js` يحافظ على لوحة الألوان ومقاييس الظلال القديمة.
- **`transitionDuration` مثبّت على `150ms` في `tailwind.config.js`** كي يبقى لكل
  `transition-*` و`animate-*` بدون duration صريح توقيت واحد في التطبيق كله.
- `@internationalized/date` تعتمد عليها `react-aria-components` نفسها؛ تبقى نسخة واحدة
  في الشجرة (`npm ls @internationalized/date`) وإلا فشلت أنواع `DateValue`.
- ممنوع `npm audit fix --force`: يخفّض `exceljs` ويكسر كل ميزات Excel.
