# ١٣ — مراجعة DevOps والنشر

> **الأساس:** قراءة كاملة للـ workflows الأربعة و`vercel.json` و`supabase/config.toml` و`.gitignore` و`.husky/` + تشغيل كل السكربتات الداخلية.

---

## ١. جرد البنية

| العنصر | الحالة |
|---|---|
| Workflows | 4: `build.yml` · `sonarqube.yml` · `supabase-baseline.yml` · `system-audit.yml` |
| نشر الواجهة | Vercel (تلقائي على push إلى `main`) |
| نشر قاعدة البيانات | `npx supabase db push` **يدويًا** |
| نشر الخلفية | Vercel Functions (مع الواجهة) |
| نشر FastAPI | ❌ غير موجود في أي workflow |
| Docker | ❌ لا شيء |
| Husky pre-commit | ✅ في الجذر و`frontend/` |
| تثبيت الإصدارات | ✅ `package-lock.json` · Node 20 في CI · `SUPABASE_CLI_VERSION: 2.109.1` مثبَّت |

---

## ٢. 🔴 [W-102] خطوة «TypeScript check» في CI لا تفحص شيئًا

- **الخطورة:** **Critical** · **الأولوية:** **P0** · **الثقة:** Confirmed
- **المكان:** `.github/workflows/build.yml:35-36`
- **الدليل:**
  ```yaml
  - name: TypeScript check
    run: npm run typecheck -w frontend
  ```
  والأمر يُنفّذ `tsc --noEmit` على `tsconfig.json` الذي فيه `"files": []` ⇒ **صفر ملف مفحوص · exit 0 دائمًا** (التفصيل في `02` §W-066).
- **الأثر:** أهم بوابة نوعية في الـ pipeline مسرح. ١٩٢ خطأ نوع مرّت، ومنها ما أنتج `ReferenceError` في الإنتاج.
- **الإصلاح:** في `02` §W-066 + اختبار canary في `12` §٦.١.

---

## ٣. تقييم `build.yml` خطوة بخطوة

```yaml
jobs:
  build-and-test:
    steps:
      1. checkout@v4                      ✅ مثبَّت بوسم رئيسي
      2. setup-node@v4 (node 20, cache)   ✅
      3. npm ci                           ✅ يحترم lockfile
      4. npm run typecheck                🔴 بوابة معطّلة (W-102)
      5. npm run lint:strict              ✅ تعمل فعلًا (٥٢٤ ملفًا · ٠ تحذيرات)
      6. npm run test:coverage            🟠 هشّة (W-097) · تقيس ٣٦٪ (W-093)
      7. sed -i 's/SF:/SF:frontend\//g'   ⚠️ يفشل صامتًا إن غاب lcov.info
      8. upload-artifact@v4               ✅
      9. codecov-action (SHA-pinned)      ✅ + fail_ci_if_error: false
     10. npm run build                    ✅
     11. npm run audit:bundle             ✅ بوابة حقيقية عاملة
     12. playwright install --with-deps    ✅
     13. playwright test --project=public  ✅ يعمل
     14. playwright test --project=chromium 🔴 يُتخطَّى صامتًا (W-098)

  sonarcloud:
    needs: build-and-test
    continue-on-error: true               🔴 لا يحجب أبدًا (W-104)
```

### ما هو محكم ✅

| # | النقطة |
|---|---|
| 1 | `permissions: contents: read` — أقل صلاحية للـ token ✅ ممارسة جيدة |
| 2 | `npm ci` لا `npm install` ⇒ بناء قابل للتكرار |
| 3 | `codecov-action` **مثبَّت بـ SHA كامل** (`b9fd7d16…`) — حماية من supply chain ✅ |
| 4 | `sonarqube-scan-action` مثبَّت بـ SHA ✅ |
| 5 | `NODE_OPTIONS: --max-old-space-size=4096` ⇒ وعي بحدود الذاكرة |
| 6 | `audit:bundle` **بوابة عاملة فعلًا** — أثبتُّها بالتشغيل |
| 7 | `lint:strict` بـ `--max-warnings=0` ⇒ بوابة صارمة عاملة |
| 8 | `supabase-baseline.yml` يثبّت إصدار CLI ويقارن حالة القاعدة — عمل متقدّم |

### [W-103] لا خطوة `npm audit` في أي workflow

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** Confirmed
- **الدليل:** بحثت في الـ workflows الأربعة — صفر ذكر لـ `npm audit` أو `pip-audit` أو أي فحص تبعيات.
- **الأثر:** ست ثغرات قائمة (٢ high · ٢ moderate · ٢ low) بلا أي بوابة — منها `dompurify` الذي هو **الدفاع الوحيد** ضد XSS في كشوف الرواتب، و`react-router-dom` بثغرة open redirect (W-041).
- **الإصلاح:**
  ```yaml
  - name: Dependency audit
    run: npm audit --audit-level=high
  - name: Python dependency audit
    run: pip install pip-audit && pip-audit -r ai-backend/requirements.txt
  ```

### [W-104] SonarCloud لا يحجب أبدًا · و٥٤٨ `NOSONAR` يكتمونه

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الدليل:** `build.yml:88` `continue-on-error: true` + كل خطوة مشروطة بـ `if: env.SONAR_TOKEN != ''`. و`sonarqube.yml` مشروط بـ `if: ${{ vars.ENABLE_SONARQUBE == 'true' }}` ⇒ معطَّل افتراضيًا.
- **الأثر المركّب:** التحليل الساكن (أ) لا يحجب (ب) قد لا يعمل أصلًا (ج) ٥٤٨ `NOSONAR` تكتم ما يراه — منها كتم على أسطر CORS التي وجدت فيها ثغرة W-036 فعلًا.
- **الإصلاح:** بعد تنظيف الـ `NOSONAR` (`02` §W-067): إزالة `continue-on-error` وربط جودة البوابة بـ Quality Gate.

---

## ٤. فصل البيئات — أكبر فجوة تشغيلية

### [W-105] لا فصل بيئات: بيئة واحدة فقط

- **التصنيف:** DevOps
- **الخطورة:** **High**
- **الأولوية:** **P1**
- **الثقة:** Confirmed (فحص كل ملفات الإعداد)
- **الدليل:**

| المؤشر | الحالة |
|---|---|
| بيئة staging | ❌ لا ذكر لها في أي workflow ولا في `vercel.json` |
| مشروع Supabase للاختبار | ❌ `.env.example` يذكر مشروعًا واحدًا |
| `supabase/config.toml` | مشروع واحد |
| `supabase-baseline.yml` | `SUPABASE_DB_CONTAINER: supabase_db_plxpehtkabmfkdlgjyin` — **معرّف مشروع واحد ثابت** |
| متغيرات البيئة | مجموعة واحدة (`SUPABASE_URL`, `SERVICE_ROLE_KEY`…) بلا لواحق بيئة |
| نشر الـ migrations | `npx supabase db push` يدويًا — **على الإنتاج مباشرة** |

- **الأثر — وهو ما يجعل كل نتائج هذه المراجعة أخطر:**
  1. **لا مكان آمن لتطبيق الإصلاحات.** أخطر ما وجدته (W-014 RLS · W-021 الرواتب المعتمدة · W-022 CASCADE) يحتاج migrations على قاعدة حقيقية. بلا staging، كل إصلاح يُختبر **على الإنتاج**.
  2. **لا مكان لتشغيل اختبارات RLS** (`12` §W-095) — لأنها تحتاج قاعدة قابلة للإفساد.
  3. **بيانات E2E** إن كانت لمستخدم إنتاجي فذلك اختبار على بيانات حقيقية (W-098).
  4. **`db push` يدويًا** = لا مراجعة ولا سجل ولا تراجع آلي.
- **الإصلاح المقترح (بترتيب التنفيذ):**
  1. **مشروع Supabase ثانٍ للاختبار** (Free tier يكفي) + مجموعة متغيرات بيئة منفصلة على Vercel لـ Preview Deployments.
  2. **تطبيق الـ migrations في CI على قاعدة اختبار** قبل الدمج:
     ```yaml
     - name: Verify migrations apply from scratch
       run: npx supabase start && npx supabase db reset
     - name: Run RLS tests
       run: npx supabase test db
     ```
  3. **ربط Vercel Preview بمشروع الاختبار** ⇒ كل PR يحصل على بيئة كاملة.
  4. **`db push` عبر workflow** بموافقة يدوية (`environment: production`) بدل جهاز مطوّر.

---

## ٥. النسخ الاحتياطي والتعافي

### [W-106] لا نسخ احتياطي ولا استعادة ولا خطة تعافٍ موثَّقة

- **الخطورة:** **High** · **الأولوية:** **P1**
- **الثقة:** Confirmed للمستودع · **Requires Runtime Verification** لإعدادات Supabase
- **الدليل:** بحثت في المستودع كله — صفر ذكر لـ `backup` أو `restore` أو `pg_dump` في أي workflow. الموجود:
  - `pg-dump-restore-nodejs` في `package.json` (تبعية جذر) — لكن **لا سكربت يستخدمها**
  - `scripts/dump_schema.mjs` — يصدّر **السكيما فقط** لا البيانات
  - `scripts/baseline/data-snapshot.sql` — لقطة بيانات، تُستخدم في `supabase-baseline.yml` (يدوي `workflow_dispatch`)
- **ما قد يكون موجودًا خارج المستودع:** Supabase توفّر نسخًا احتياطية تلقائية (يومية على الخطط المدفوعة، PITR على Pro+). **لا أعرف الخطة المستخدمة.**
- **⚠️ التحقق المطلوب (أعلى أولوية تشغيلية):**
  - لوحة Supabase → Database → Backups: ما تكرار النسخ؟ ما مدة الاحتفاظ؟ هل PITR مُفعَّل؟
  - **هل جُرِّبت استعادة فعلية مرة واحدة؟** نسخة احتياطية غير مُجرَّبة ليست نسخة احتياطية.
- **الأثر:** مع W-022 (حذف موظف يمحو ٢١ جدولًا بالسلسلة، منها رواتب معتمدة)، النسخ الاحتياطي هو **خط الدفاع الأخير الوحيد**. وبلا استعادة مُجرَّبة، الحذف الخاطئ = خسارة دائمة.
- **الإصلاح:**
  1. توثيق خطة النسخ الفعلية في `docs/` (RPO/RTO صريحان).
  2. **تجربة استعادة** على مشروع الاختبار وتوثيق الخطوات والزمن.
  3. نسخة منطقية أسبوعية إلى تخزين مستقل عن Supabase (لا تعتمد على مزوّد واحد).
  4. سكربت استعادة مُختبَر في `scripts/`.

---

## ٦. التراجع (Rollback)

| الطبقة | القدرة | التقييم |
|---|---|---|
| الواجهة | ✅ Vercel Instant Rollback | ✅ ممتاز |
| Vercel Functions | ✅ مع الواجهة | ✅ |
| **قاعدة البيانات** | ❌ **لا تراجع** | 🔴 W-107 |
| FastAPI | ❌ لا نشر أصلًا | — |

### [W-107] الـ migrations للأمام فقط بلا أي مسار تراجع

- **الخطورة:** **High** · **الأولوية:** **P1** · **الثقة:** Confirmed
- **الدليل:** فحصت الـ ٢٤٠ migration — **لا ملف `down` ولا قسم تراجع في أي منها**. و`scripts/check-migration-history.mjs` يفرض «للأمام فقط» صريحًا (اختباره: `'allows one forward-only migration for one object'`).
- **الأثر:** migration تُفسد بيانات (مثل تحويل `TIMESTAMP` بمنطقة زمنية خاطئة — W-026) لا يمكن التراجع عنها إلا بالاستعادة من نسخة احتياطية — وهي غير مُجرَّبة (W-106). وهذا **يعطّل عمليًا** عدة إصلاحات مقترحة في هذه المراجعة.
- **الإصلاح:** لكل migration محفوفة بالخطر في خطة الإصلاح:
  1. ملف تراجع مصاحب موثَّق في `supabase/rollback/<version>_down.sql`.
  2. **نسخة احتياطية قبل التطبيق** (إلزامية للـ migrations التي تمسّ بيانات).
  3. تفكيك التغييرات المدمّرة: إضافة عمود جديد → نسخ البيانات → التحقق → حذف القديم في migration **لاحقة** (نمط expand/contract).

---

## ٧. المراقبة والتنبيه

| الجانب | الحالة | التقييم |
|---|---|---|
| تتبّع الأخطاء | ✅ `@sentry/react` مثبَّت + `VITE_SENTRY_DSN` | ✅ لكن **لم أتحقق من التهيئة الفعلية** |
| سجل مهيكل (الخلفية) | ✅ `logInfo`/`logError` بـ JSON + `requestId` | ✅ |
| سجل الواجهة | ✅ `logger.ts` + `VITE_MONITORING_ENDPOINT` اختياري + تنقية | ✅ |
| سجل التدقيق | ✅ triggers على كل الجداول · غير قابل للتعديل | ✅ ممتاز |
| Correlation ID | ⚠️ موجود لكن لا يُمرَّر ولا يُعاد (W-054) | جزئي |
| **تنبيهات** | ❌ لا شيء | 🔴 |
| **health check** | ⚠️ `/health` على Express فقط — **لا مقابل على Vercel** | 🔴 |
| readiness check | ❌ | — |
| مقاييس (metrics) | ❌ | — |
| تتبّع موزّع | ❌ | — |

### [W-108] لا فحص صحّة في الإنتاج ولا أي تنبيه

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الدليل:** `/health` معرَّف في `server/index.js:72` (Express — تطوير فقط). لا `api/health.js` ⇒ **لا نقطة فحص في الإنتاج**.
- **الأثر:** لا وسيلة آلية لمعرفة أن `SUPABASE_SERVICE_ROLE_KEY` مفقود أو أن `GROQ_API_KEY` غير مضبوط أو أن FastAPI متعطّل — إلا عبر شكوى مستخدم. و`api/_lib.js:23-30` يسجّل خطأً فادحًا في السجلات عند غياب الإعداد لكن **لا أحد يقرأ السجلات بلا تنبيه**.
- **الإصلاح:**
  ```js
  // api/health.js — فحص جاهزية للإنتاج (بلا كشف أسرار)
  const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = require('./_lib');

  module.exports = async function handler(req, res) {
    const checks = {
      supabase_public:  Boolean(SUPABASE_URL && SUPABASE_ANON_KEY),
      supabase_admin:   Boolean(SUPABASE_SERVICE_ROLE_KEY),
      groq:             Boolean(process.env.GROQ_API_KEY),
      ai_backend:       Boolean(process.env.AI_BACKEND_URL && process.env.AI_INTERNAL_KEY),
      allowed_origins:  Boolean(process.env.ALLOWED_ORIGINS),
    };
    // لا نكشف قيمًا — منطقيات فقط
    const ok = checks.supabase_public && checks.supabase_admin && checks.allowed_origins;
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', checks });
  };
  ```
  ثم مراقب خارجي (Vercel Monitoring / UptimeRobot) على `/api/health` + تنبيه على Sentry لأخطاء `salary-engine`.

---

## ٨. الأسرار — ✅ نتيجة قوية

| الفحص | النتيجة |
|---|---|
| `.env` متتبَّع في git | ❌ لا شيء عدا `.env.example` ✅ |
| `frontend/.env.local` | موجود على القرص · **غير متتبَّع** ✅ |
| `.gitignore` | شامل: `.env` · `.env.local` · `**/credentials/` · `**/vision-key.json` · `.vercel` ✅ |
| ملفات مفاتيح متتبَّعة | صفر (`git ls-files | grep -iE "secret|credential|\.pem"` → لا شيء) ✅ |
| أسرار في `VITE_*` | صفر — كلها عامة بحكم التصميم ✅ |
| توثيق يمنع التصدير | ✅ `.env.example`: «Secret: never expose this with a VITE_ prefix» |
| sourcemaps في الإنتاج | صفر ملف `.map` ✅ |
| الأسرار في CI | ✅ عبر `secrets.*` — لا قيم مكتوبة |
| تنقية السجلات | ✅ `maskSensitiveData` يحجب password/token/secret/api_key/bearer |

⚠️ **لم أفحص تاريخ git.** الفحص الحالي يغطي الملفات المتتبَّعة **حاليًا**. سرّ commit ثم حُذف يبقى في التاريخ.
```bash
git log -p --all | grep -nE 'eyJ[A-Za-z0-9_-]{30,}|sbp_[a-f0-9]{40}|sk-[A-Za-z0-9]{20,}'
# أو الأفضل:  gitleaks detect --source . --log-opts="--all"
```

### [W-109] توثيق مضلّل لموضع `GROQ_API_KEY`

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **الدليل:** `frontend/.env.example`:
  ```
  # GROQ_API_KEY must be added as a Supabase Edge Function secret, NOT here.
  # In Supabase Dashboard: Settings → Edge Functions → Add secret: GROQ_API_KEY
  ```
  والكود يقرؤه من `process.env` (`api/_lib.js:155`) ⇒ **يجب أن يكون متغيّر بيئة على Vercel**. مشغّل يتبع التوثيق يضعه في Supabase حيث لا يقرؤه شيء ⇒ ميزات الذكاء الاصطناعي تُعطَّل بصمت (`handlers.js:356-359` يُرجع 500).
- **الإصلاح:** تصحيح التعليق + إضافة `groq` إلى `/api/health` (W-108) ليُكشف الخلل آليًا.

---

## ٩. رؤوس الأمن و`vercel.json` — ✅ عمل جيد

```
Content-Security-Policy      ✅ كاملة: default-src 'self' · frame-src 'none' · object-src 'none'
                                base-uri 'self' · form-action 'self' · worker-src 'self' blob:
Strict-Transport-Security    ✅ max-age=31536000; includeSubDomains
X-Frame-Options: DENY        ✅
X-Content-Type-Options       ✅ nosniff
Referrer-Policy              ✅ strict-origin-when-cross-origin
X-XSS-Protection             ⚠️ مهجورة (لا ضرر)
Cache-Control                ✅ `/` و`/index.html` بلا cache · `/assets/*` immutable سنة
```

### ملاحظتان على الـ CSP

1. **`script-src` يشمل `https://*.vercel.app`** — أي أن أي تطبيق على نطاق `vercel.app` فرعي يستطيع تحميل سكربت. توسيع غير ضروري: النطاق الخاص بالمشروع يكفي.
2. **لا `style-src 'unsafe-inline'` بديل** — موجود فعلًا (`'unsafe-inline'` مسموح للأنماط)، وهو ضروري لـ Tailwind/Radix. مقبول.
3. **CSP على مسار `/(.*)` يشمل `/api/*`** — رؤوس CSP على استجابة JSON لا معنى لها لكن لا تضرّ.

---

## ١٠. سكربتات المراجعة الداخلية

| السكربت | النتيجة | ملاحظة |
|---|---|---|
| `check-migration-history.mjs` | ✅ نجح · ٠ migration جديد · immutable حتى `20260722153804` | ⚠️ أحدث ٣ migrations **تالية** لعلامة immutable واعتُبرت «٠ جديد» ⇒ سجل التطبيق يشملها |
| `validate-supabase-assets.mjs` | ✅ · `0 edge functions` | يؤكد انحراف README آليًا |
| `audit-supabase-usage.mjs` | ✅ ١٨٤ كائنًا | 🔴 **يعدّل ملفًا متتبَّعًا** (W-010) |
| `system-audit.mjs` | ✅ نجح | ⚠️ تحذير Node DEP0190 (`shell: true`) — الأوامر ثابتة فلا استغلال |
| `check-frontend-bundle.mjs` | ✅ بوابة عاملة | ✅ |
| `supabase-baseline.yml` | لم أشغّله (يحتاج Docker + بيانات اعتماد) | عمل متقدّم يقارن حالة القاعدة |

---

## ١١. جدول نتائج هذه المرحلة

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-102** | خطوة «TypeScript check» في CI لا تفحص شيئًا | **Critical** | **P0** | Confirmed |
| **W-105** | لا فصل بيئات — لا staging ولا مشروع Supabase للاختبار | **High** | **P1** | Confirmed |
| **W-106** | لا نسخ احتياطي/استعادة موثَّقة ولا مُجرَّبة | **High** | **P1** | Confirmed (المستودع) · يحتاج تحقق لوحة Supabase |
| **W-107** | migrations للأمام فقط بلا أي مسار تراجع | **High** | **P1** | Confirmed |
| W-103 | لا `npm audit` ولا `pip-audit` في أي workflow | Medium | P1 | Confirmed |
| W-104 | SonarCloud `continue-on-error` + ٥٤٨ `NOSONAR` | Medium | P2 | Confirmed |
| W-108 | لا health check في الإنتاج ولا أي تنبيه | Medium | P2 | Confirmed |
| W-098 | E2E المصادَق عليها تُتخطَّى صامتة | Medium | P2 | Confirmed |
| W-109 | توثيق مضلّل لموضع `GROQ_API_KEY` | Low | P3 | Confirmed |
| W-010 | سكربت التدقيق يعدّل ملفًا متتبَّعًا | Low | P3 | Confirmed |
| — | `sed -i` على `lcov.info` يفشل صامتًا إن غاب الملف | Low | P3 | Confirmed |

### ✅ نقاط قوة DevOps

`permissions: contents: read` · `npm ci` · تثبيت actions بـ SHA كامل · تثبيت إصدار Supabase CLI · `audit:bundle` و`lint:strict` بوابتان عاملتان فعلًا · Vercel Instant Rollback · CSP كاملة + HSTS + رؤوس أمنية · صفر sourcemap · `.gitignore` شامل وصفر سرّ متتبَّع · سجل مهيكل بـ JSON مع `requestId` · سجل تدقيق غير قابل للتعديل · Husky hooks · `supabase-baseline.yml` (مقارنة حالة القاعدة — عمل متقدّم نادر) · خمسة سكربتات مراجعة داخلية تعمل.
