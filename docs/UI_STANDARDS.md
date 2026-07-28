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
- **إجراء الإغلاق/الإلغاء (Close/Cancel):** استخدم دائماً أيقونة `X`.

## 2. توحيد الأزرار (Button Standardization)
- أي زر يحتوي على أيقونة يجب أن تكون الأيقونة على اليمين والنص على اليسار (أو العكس حسب دعم اللغة العربية RTL).
- أزرار الحذف يجب أن تحتوي دائماً على خاصية التأكيد (Confirmation Modal) قبل تنفيذ الحذف في قاعدة البيانات.

## 3. متى نستخدم HeroUI ومتى لا نستخدمه (HeroUI Usage Policy)

النظام يملك **مكتبة مكونات واحدة أساسية**: shadcn/Radix في `frontend/shared/components/ui`.
HeroUI مثبّت **فقط** لتغطية المكونات غير الموجودة أصلاً — وليس كمكتبة واجهة ثانية.

### ✅ مسموح (لا يوجد لها بديل محلي)
`DatePicker` · `DateRangePicker` · `DateInput` · `TimeInput` · `Calendar` · `RangeCalendar` ·
`NumberInput` · `InputOtp` · `Slider` · `Progress` · `CircularProgress` · `Breadcrumbs` ·
`Snippet` · `Code` · `Kbd` · `Image` · `Avatar` · `AvatarGroup` · `User` · `Listbox` ·
`Divider` · `Spacer`

### ⛔ ممنوع (مكرّر — استخدم البديل المحلي)

| HeroUI | البديل المحلي |
| --- | --- |
| `Modal` | `ui/dialog.tsx` |
| `Alert` (تأكيد) | `ui/alert-dialog.tsx` |
| `Alert` (تنبيه) | `ui/alert.tsx` |
| `Drawer` | `ui/sheet.tsx` |
| `Dropdown` / `Menu` | `ui/dropdown-menu.tsx` |
| `Chip` / `Badge` | `ui/badge.tsx` · `ui/ColorBadge.tsx` |
| `Accordion` | `ui/collapsible.tsx` |
| `ScrollShadow` | `ui/scroll-area.tsx` |
| `Autocomplete` | `ui/popover.tsx` + `ui/command.tsx` |
| `Select` | `ui/select.tsx` |
| `Input` / `Textarea` | `ui/input.tsx` · `ui/base-input.tsx` · `ui/textarea.tsx` |
| `Button` | `ui/button.tsx` |
| `Card` | `ui/card.tsx` |
| `Checkbox` / `Radio` / `Switch` | `ui/checkbox.tsx` · `ui/radio-group.tsx` · `ui/switch.tsx` |
| `Tabs` | `ui/tabs.tsx` · `ResponsiveTabBar.tsx` |
| `Table` | `ui/base-table.tsx` · `shared/components/table` |
| `Tooltip` / `Popover` | `ui/tooltip.tsx` · `ui/popover.tsx` |
| `Skeleton` | `ui/skeleton.tsx` |
| `Spinner` | `shared/components/Loading.tsx` |
| `Toast` / `addToast` | `react-hot-toast` · `ui/sonner.tsx` |
| `Pagination` | `EmployeeTablePagination.tsx` |
| `Link` | `react-router-dom` |
| `Navbar` | `AppLayout.tsx` |
| `Form` | `react-hook-form` + `ui/label.tsx` |

هذه القائمة **مُفعّلة آلياً** عبر `no-restricted-syntax` في `frontend/eslint.config.js` —
أي محاولة لاستيراد مكوّن مكرّر تفشل في `npm run lint`. والمنع يغطّي أربعة منافذ:
الاستيراد المباشر · الاستيراد باسم مستعار · **إعادة التصدير** (`export { Button } from …`) ·
**`export *`**. آخر اثنين ضروريان لأنهما يمرّران المكوّن عبر مسار محلي لا تفحصه القاعدة.
`frontend/eslint.heroui-guard.test.ts` يثبت إغلاق كل منفذ لكل اسم ممنوع.

### قيود تقنية يجب معرفتها
- **`@heroui/react` مثبّتة بدقّة على `2.7.11`** (بدون `^`) وهي آخر نسخة تدعم Tailwind 3.
  النسخة `2.8.0` نقلت `@heroui/theme` إلى `tailwindcss >=4.0.0`، لذا أي caret كان سيسمح لـ
  `npm install` عادي بجرّ نسخة لا تعمل مع Tailwind 3.4 الحالية.
- **`@internationalized/date` مثبّتة بدقّة على `3.8.2`** (بدون `^`). HeroUI نفسه يعرّفها مثبّتة
  بدقّة على `3.8.2`؛ أي caret يسمح لـ npm بتثبيت نسخة ثانية بجانب نسخة HeroUI، فينتج تقويمان
  مختلفان تفشل قيم `DateValue` بينهما في فحوص `instanceof`. أنواع قيم `DatePicker`
  (`CalendarDate`) تأتي منها، وكانت متاحة transitively فقط قبل التعريف الصريح.
  **لا تُزل أي من التثبيتين** إلا بعد ترقية Tailwind إلى 4 (و React إلى 19 إن أردت HeroUI 3.x).
- ألوان HeroUI مربوطة بـ design tokens المشروع في `frontend/tailwind.heroui.js`.
  عند تغيير أي لون في `app/styles/index.css` يجب تحديث نفس القيمة هناك.
- `frontend/tailwind.heroui.test.ts` يقارن **كل** مجموعات الـ theme (129 مجموعة، ~7,959 token)
  قبل/بعد الـ plugin، ويفشل إن تغيّر أي token قائم.
- **`transitionDuration` مثبّت على `150ms` في `tailwind.config.js`.** الـ plugin يرفعه إلى
  `250ms`. أسبقية `theme.extend` تحمي فقط المجموعات التي يعرّفها المشروع أيضاً — وهذه المجموعة
  لم تكن معرّفة، فكان الـ plugin سيفوز ويصبح كل `transition-*` و`animate-*` بدون duration صريح
  أبطأ بـ 100ms في كل التطبيق. (`animationDuration` مشتق من نفس المجموعة عبر
  `tailwindcss-animate` فيرجع معه.) **لا تُزل هذا التثبيت.**

### التكلفة المقيسة (Measured cost)

| المقياس | قبل | بعد | الفرق |
| --- | --- | --- | --- |
| Initial JS (gzip) | 460.5 KB | 463.0 KB | **+2.5 KB** |
| Total JS (gzip) | 1143.2 KB | 1145.8 KB | +2.6 KB |
| أكبر chunk (gzip) | 188.7 KB | 188.7 KB | بلا تغيير |
| CSS (gzip) | 21.3 KB | 42.2 KB | **+20.9 KB** |

تكلفة الـ JS ضئيلة لأن `HeroUiProvider` لا يجرّ إلا الـ context؛ كل مكوّن يُحمّل مع
الصفحة التي تستورده. أما الـ CSS فيتضاعف لأن Tailwind يفحص كل `@heroui/theme/dist`
فيولّد classes لكل الـ 45 مكوّناً — بما فيها المحظورة.

تقليص الـ glob ليقتصر على المكونات المسموحة يوفّر ~8.6 KB gzip فقط من أصل ~20.9،
ويستلزم تتبّع شجرة الـ chunks المُعمّاة داخل HeroUI (`chunk-XXXXXXXX.mjs`) — وفشلها
يعني **ضياع style بصمت** دون أي خطأ في البناء. لذلك تُركت الـ glob كاملة: الصحة
أولاً، والـ CSS يُخزّن مؤقتاً (cached) مرة واحدة.
