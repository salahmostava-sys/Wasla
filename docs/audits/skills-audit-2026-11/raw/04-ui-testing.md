# 04 — الاختبار في المتصفح (webapp-testing + playwright-cli)

التاريخ: 2026-11-02 · السيرفر: `preview_start wasla-frontend` (Vite على بورت 5173) من الـ worktree ده.

## البيئة والحدود (اقرأ دي الأول)
- **ماعملتش تسجيل دخول حقيقي.** الصفحات المحمية محتاجة `E2E_DASHBOARD_EMAIL/PASSWORD` على مشروع Supabase الحقيقي، وأنا مابدخلش بحسابات حقيقية ولا بلمس الإنتاج.
  عشان كده وجّهت Supabase لعنوان وهمي في `frontend/.env.local`. الملف ده مش متتبع ومتجاهَل في git، ونفس القيمة الاحتياطية اللي في `playwright.config.ts`.
- **يعني الصفحات الداخلية (لوحة التحكم، الموظفين، الطلبات، الرواتب، ...) ماتجربتش في المتصفح.**
  كل مسار محمي بيحوّل لـ `/login`، وده السلوك الصح.
- سيرفر الـ API (`npm run dev:server`) ماكانش شغال، فصفحة الدخول لما طلبت `/api/data?path=/rest/v1/system_settings…` رجع لها خطأ 500.
  ده سببه البيئة: الصفحة رجعت للاسم الافتراضي وسجّلت الخطأ. ملحوظة: الطلب ده بيتبعت **مرتين**، وده من StrictMode وقت التطوير.
- **عشان تغطي الصفحات الداخلية:** شغّل `npm run test:ui-review` عندك بحساب اختبار على مشروع Supabase غير الإنتاج، أو ضيف وضع بيانات وهمية لـ `e2e/ui-review.spec.ts`.

## webapp-testing — مصفوفة الاختبار
سكربت Playwright بلغة بايثون (النتايج في `ui-matrix.json` جنب الملف ده).

**24 حالة** = 3 مسارات (`/login`، و`/employees` اللي بيحوّل للدخول، ومسار مش موجود بيحوّل للدخول) × عربي/إنجليزي × فاتح/داكن × مقاسين (1440×900 و375×812).

| الفحص | النتيجة |
|---|---|
| `dir`/`lang` | rtl/ar وltr/en في كل الحالات ✔ |
| الوضع الداكن | `html.dark` بيتحط من `localStorage.theme` ✔ |
| scroll أفقي | 0px في الـ 24 حالة ✔ |
| الخطوط | `Noto Sans Arabic` و`Noto Kufi Arabic` بس ✔ |
| نص أصغر من 12px | 0 ✔ |
| أزرار من غير اسم | 0 ✔ |
| أهداف لمس أصغر من 44px | على الديسكتوب: زرار الوضع الداكن وزرار اللغة (36×36)، ودول مسموحين بالماوس. checkbox "تذكرني" 13×13 بس جوه label كله قابل للضغط. على الموبايل: الـ checkbox بس ✔ |
| أخطاء الـ console | 3 في كل صفحة، كلهم من خطأ /api 500 اللي فوق (سببهم البيئة) |

**لقطات الشاشة:**
- `screenshots/login-desktop-ar-light.png`
- `screenshots/login-desktop-en-dark.png`
- `screenshots/login-mobile-ar-dark.png`
- `screenshots/login-mobile-en-light.png`

## playwright-cli — شجرة الوصولية والكيبورد
استخدمت `npx playwright cli` (إصدار 1.61.1): فتحت `/login`، وأخدت snapshot، وضغطت Tab 8 مرات، وبعدين ضغطت "Switch to English".
- **المناطق (landmarks):** `banner` و`main "تسجيل الدخول"` و`complementary "عن مساحة العمل"` و`contentinfo`. فيه `h1` واحد، وبعده `h2` في اللوحة الجانبية ✔
- **ترتيب Tab:** الوضع الداكن ← اللغة ← الإيميل ← كلمة المرور ← إظهار كلمة المرور ← تذكرني ← تسجيل الدخول. الترتيب ماشي صح مع اتجاه RTL ✔ (اللوحة الجانبية مفيهاش عناصر تفاعلية).
- **زرار اللغة** بيقلب dir وlang والعنوان ("Sign In") في نفس المكان من غير reload ✔
- **التركيز:** `:focus-visible` = صح، لكن `outline-style: none` ومفيش حلقة، على كل الأزرار والحقول.
  التفاصيل في ملاحظات P1 في `03-ui-design.md`، واللقطات `screenshots/focus-lang.png` و`focus-email.png`.

## impeccable detect (على الصفحة المعروضة)
`detect http://localhost:5173/login` على 1440×900 و375×812 طلّع `[]` (مفيش ملاحظات).

## test-guard
**ماتشغلش:** الفحص ماكتبش أي ملفات اختبار. سكربتات Playwright المؤقتة متحطة في فولدر الـ scratchpad برة الريبو، ومش اختبارات.
