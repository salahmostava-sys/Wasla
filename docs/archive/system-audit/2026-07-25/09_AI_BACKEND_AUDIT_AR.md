# ٠٩ — مراجعة AI Backend وميزات الذكاء الاصطناعي

> **الأساس:** قراءة كاملة لـ `ai-backend/main.py` (469 سطرًا) و`api/_aiTools.js` (293 سطرًا) ومسار `ai-chat`/`groq-chat`/`ai-analytics` في `server/lib/handlers.js` · جرد `ai-backend/model.py` (558 سطرًا) · تشغيل اختبارات Python و`pip-audit`.

---

## ١. صورة النظام

النظام يحتوي **مسارين مستقلين تمامًا** للذكاء الاصطناعي — يُخلط بينهما كثيرًا في الوثائق:

```
المسار أ — LLM محادثة (Groq)
  المتصفح → POST /api/functions/ai-chat  (أو groq-chat)
    → handlers.js: requireAuth + rate limit + get_my_role
    → Groq API (llama3-8b-8192) مع 12 أداة قراءة
    → executeAiTool(callerClient, role, …)   ← بعميل المستخدم ⇒ RLS تُطبَّق
    → Groq مرة ثانية للرد النهائي

المسار ب — تحليلات ML محلية (FastAPI + scikit-learn)
  المتصفح → POST /api/functions/ai-analytics
    → handlers.js: requireAuth + has_permission('ai_analytics','view') + rate limit
    → fetch(AI_BACKEND_URL + <مسار من قائمة بيضاء>) + X-Internal-Key + مهلة 30s
    → FastAPI: check_rate_limit + verify_internal_key
    → model.py: LinearRegression يُدرَّب في الذاكرة على البيانات المُرسَلة
```

**فرق جوهري:** المسار (أ) يُخرج بيانات المنشأة إلى خدمة خارجية. المسار (ب) **لا يخرج شيئًا** — FastAPI خدمة داخلية والبيانات تأتي من المتصفح وتعود إليه. لذا المخاطر مختلفة تمامًا بين المسارين.

---

## ٢. جدول النتائج

| المعرّف | العنوان | الخطورة | الأولوية | الثقة |
|---|---|---|---|---|
| **W-034** | إرسال PII (هوية · هاتف) ورواتب إلى Groq بلا تنقية أو موافقة | **Medium–High** | **P1** | Confirmed |
| **W-033** | حقن رسالة `system` من العميل في `ai-chat` | Medium | P1 | Confirmed |
| **W-058** | مصادقة FastAPI تُلغى تلقائيًا إن لم يُضبط `AI_INTERNAL_KEY` · و`/docs` يُكشف | **Medium–High** | **P1** | Confirmed |
| **W-059** | `import redis` في منتصف الملف + `except RedisError: pass` يبتلع الأخطاء | Medium | P2 | Confirmed |
| **W-060** | حدّ معدّل FastAPI per-IP قابل للتجاوز خلف بوابة واحدة | Medium | P2 | Confirmed |
| W-061 | حدود الحجم مطبَّقة على نقطة واحدة من ثمانٍ | Low–Medium | P2 | Confirmed |
| W-062 | طبقة أمن FastAPI بلا أي اختبار (١٢ اختبارًا ولا واحد يغطيها) | Medium | P1 | Confirmed |
| W-063 | لا سقف تكلفة كلّي لـ LLM · ولا تسجيل تدقيقي لاستخدام `ai-chat` | Medium | P2 | Confirmed |
| W-035 | `groq-chat` يمرّر رسائل العميل بـ `.passthrough()` | Medium | P2 | Confirmed |
| W-040 | `ai-chat` بلا بوابة دور | Low–Medium | P2 | Confirmed |
| W-042 | `_buildDateCtx` بـ UTC ⇒ «اليوم» خطأ ٣ ساعات | Low | P2 | Confirmed |
| W-064 | البراند القديم مكشوف في OpenAPI العام | Low | P3 | Confirmed |
| W-065 | `UploadFile, File` مستورَدان بلا استخدام (سطح رفع ملفات محتمل) | Low | P3 | Confirmed |

---

## ٣. ✅ ما هو محكم فعلًا — تحقّقت منه

### ٣.١ أهم قرار: كل أدوات الـ LLM للقراءة فقط

الأدوات الاثنتا عشرة في `api/_aiTools.js` كلها `SELECT`:

```
get_employee_stats · get_vehicle_status · get_orders_summary · get_salary_summary
get_advances_summary · get_attendance_summary · get_alerts_summary · get_employee_details
get_platform_accounts · get_maintenance_summary · get_top_riders · get_bottom_riders
```

**لا أداة واحدة تكتب أو تحدّث أو تحذف.** هذا يُلغي **LLM08 (Excessive Agency)** من أساسها: أسوأ ما يفعله LLM مُختطَف هو قراءة ما تسمح به RLS أصلًا. ولا يوجد «تنفيذ عملية حساسة بناءً على رد LLM» في أي مسار.

### ٣.٢ التنفيذ بعميل المستخدم ⇒ RLS تُطبَّق على كل أداة

```js
// server/lib/handlers.js:430
result = await executeAiTool(callerClient, userRole, toolCall.function.name, fnArgs);
```

`callerClient` هو عميل بمفتاح `anon` + JWT المستخدم (`api/_lib.js:32-36`) — **لا** `adminClient`. فكل استعلام أداة يمرّ بـ RLS. هذا أهم ضابط في المسار كله، وهو صحيح.

### ٣.٣ بوابة أدوار على مستوى التطبيق فوق RLS

```js
// api/_aiTools.js:27-37
const TOOL_PERMISSIONS = {
  get_salary_summary:   ['admin', 'finance'],
  get_advances_summary: ['admin', 'finance'],
  get_employee_details: ['admin', 'hr', 'finance'],
};
function canAccessTool(userRole, toolName) {
  const allowed = TOOL_PERMISSIONS[toolName];
  if (!allowed) return true;
  return !!userRole && allowed.includes(userRole);
}
```

### ٣.٤ حجب الراتب من تفاصيل الموظف لغير المصرَّح لهم

```js
// api/_aiTools.js:213-218
const canViewSalary = userRole === 'admin' || userRole === 'finance';
const fields = [
  'id', 'name', 'national_id', 'phone', 'city', 'status',
  'sponsorship_status', 'job_title', 'join_date', 'residency_expiry',
  ...(canViewSalary ? ['base_salary'] : []),
].join(', ');
```

### ٣.٥ الدور الافتراضي fail-closed

```js
// server/lib/handlers.js:459-466
let userRole = 'viewer';                              // الأكثر تقييدًا
try {
  const { data: role } = await callerClient.rpc('get_my_role');
  if (typeof role === 'string' && role.length > 0) userRole = role;
} catch (e) { logError('[ai-chat] get_my_role failed; defaulting to viewer', …); }
```

### ٣.٦ تحصين ضد حقن نمط LIKE

```js
// api/_aiTools.js:39-44
function buildNamePattern(name) {
  const t = (name || '').trim();
  if (!t) return null;
  const escaped = t.replaceAll(/[\\%_]/g, String.raw`\$&`);   // تهريب \ % _
  return `%${escaped}%`;
}
```

### ٣.٧ لا persistence للنموذج ⇒ لا unsafe deserialization

بحثت في `ai-backend/` كله عن `pickle` · `joblib` · `.pkl` · `model.save` — **صفر نتيجة**. النموذج (`LinearRegression`) يُدرَّب في الذاكرة لكل طلب من البيانات المُرسَلة ثم يُهمَل. هذا يُلغي:
- **unsafe deserialization** (أشهر ثغرة في أنظمة ML — تحميل pickle غير موثوق)
- **تسميم بيانات التدريب المستمر** — كل طلب مستقل، فلا تراكم

⚠️ **لكن يستتبع ملاحظة مهمة:** «التنبؤ» مبني كليًا على البيانات التي يرسلها المتصل. أي أن المتصل **يتحكم في المخرَج بالكامل**. ليست ثغنة أمنية، لكنها تعني أن مخرجات هذه النقاط **لا تصلح كمصدر حقيقة** لأي قرار مالي.

### ٣.٨ ضوابط أخرى مُتحقَّقة

| # | الضابط | الدليل |
|---|---|---|
| 1 | قائمة بيضاء لمسارات التحليلات ⇒ **لا SSRF** | `requestValidation.js:89-98` — enum بثمانية مسارات |
| 2 | عنوان الخلفية من البيئة لا من المستخدم | `handlers.js:489` `process.env.AI_BACKEND_URL` |
| 3 | مهلة ٣٠ ثانية + `AbortController` على FastAPI | `handlers.js:493-507` |
| 4 | مقارنة المفتاح بزمن ثابت | `main.py:175` `hmac.compare_digest` |
| 5 | `X-Forwarded-For` يُقرأ من proxies موثوقة فقط | `main.py:88-100` `_TRUSTED_PROXIES` |
| 6 | تنظيف دوري لمخزن حدّ المعدّل (منع تضخّم الذاكرة) | `main.py:103-118` |
| 7 | حماية إنتاجية: يرفض الإقلاع بلا مفتاح عند `ENV=production` | `main.py:66-72` |
| 8 | تحقّق Pydantic صارم بحدود رقمية على كل حقل | `main.py:214-391` |
| 9 | تحقّق منطقي مخصّص (min ≤ max) | `main.py:368-374` `model_post_init` |
| 10 | `predictions = np.maximum(predictions, 0)` ⇒ لا تنبؤات سالبة | `model.py:92` |
| 11 | **لا ثغرات في تبعيات Python** | `pip-audit -r requirements.txt` → `No known vulnerabilities found` |
| 12 | ١٢ اختبار Python كلها تنجح | `python -m unittest test_smoke -v` |

---

## ٤. النتائج التفصيلية

### [W-058] مصادقة FastAPI تُلغى تلقائيًا عند غياب المفتاح · و`/docs` يُكشف في نفس الحالة

- **الخطورة:** **Medium–High** · **الأولوية:** **P1** · **الثقة:** Confirmed
- **CWE:** CWE-1188 (Insecure Default Initialization) · CWE-306 (Missing Authentication)
- **المكان:** `ai-backend/main.py:168-176` و`:187-193`
- **الدليل:**
  ```python
  def verify_internal_key(x_internal_key: str | None = Header(default=None)) -> None:
      """Validate the shared internal API key (only when configured)."""
      if not AI_INTERNAL_KEY:
          return  # Auth disabled — dev/test mode        ← الثمانية نقاط مفتوحة
      if not x_internal_key:
          raise HTTPException(status_code=401, detail="Missing X-Internal-Key header.")
      if not hmac.compare_digest(AI_INTERNAL_KEY, x_internal_key):
          raise HTTPException(status_code=403, detail="Invalid X-Internal-Key.")
  ```
  ```python
  app = FastAPI(
      title="Muhimmat AI Engine",
      version="2.0.0",
      docs_url=None if AI_INTERNAL_KEY else "/docs",     # ← Swagger مكشوف بلا مفتاح
      redoc_url=None if AI_INTERNAL_KEY else "/redoc",
  )
  ```
- **الحماية الموجودة وحدودها:** يوجد حاجز إنتاجي:
  ```python
  _ENV = os.getenv("ENV", "development").lower()
  if _ENV == "production" and not AI_INTERNAL_KEY:
      raise SystemExit("[security] FATAL: AI_INTERNAL_KEY must be set when ENV=production.")
  ```
  لكنه يعتمد على متغيّرَين **مستقلَّين** يجب أن يُضبطا معًا. نسيان `ENV=production` وحده — وهو خطأ نشر شائع، والافتراضي `development` — يُنتج خدمة **بلا أي مصادقة** مع Swagger تفاعلي مكشوف يعرض كل النقاط ومخططاتها.
  وهذا ليس تخمينًا: التحذير يُطبع في كل تشغيل، ورأيته فعليًا في مخرَج الاختبارات:
  ```
  [security] WARNING: AI_INTERNAL_KEY is not set — endpoint authentication is DISABLED.
  ```
- **الأثر:** إن كانت الخدمة منشورة بمنفذ متاح (سحابة، حاوية، شبكة داخلية)، أي طرف يصلها يستدعي النقاط الثمانية بلا مصادقة، ويستنزف موارد التدريب (`LinearRegression` على ١٠٠٠ صف لكل طلب). و`/docs` يمنحه خريطة كاملة للسطح.
- **⚠️ Requires Runtime Verification:** لا أعرف إن كانت الخدمة منشورة فعلًا ولا كيف. `VITE_AI_BACKEND_URL` معلَّق في `.env.example` ⇒ **الميزة معطّلة افتراضيًا**، فقد لا يكون هناك انكشاف عملي اليوم. التحقق: `curl -s http://<host>:8000/health` و`curl -s http://<host>:8000/docs`.
- **الإصلاح المقترح — الفشل مغلقًا بدلًا من الاعتماد على متغيّرَين:**
  ```python
  # الافتراضي الآمن: المصادقة مطلوبة دائمًا إلا إذا عُطِّلت صريحًا
  ALLOW_INSECURE = os.getenv("AI_ALLOW_INSECURE", "").lower() in ("1", "true", "yes")

  if not AI_INTERNAL_KEY and not ALLOW_INSECURE:
      raise SystemExit(
          "[security] FATAL: AI_INTERNAL_KEY is required.\n"
          "For local development only, set AI_ALLOW_INSECURE=true (never in a deployed environment).\n"
          "Generate a key with:  openssl rand -hex 32"
      )

  # و /docs لا يُكشف إلا مع التعطيل الصريح المتعمَّد
  _expose_docs = ALLOW_INSECURE and not AI_INTERNAL_KEY
  app = FastAPI(
      title="Wasla AI Engine",
      version="2.0.0",
      docs_url="/docs" if _expose_docs else None,
      redoc_url="/redoc" if _expose_docs else None,
  )
  ```
  المبدأ: التشغيل غير الآمن يحتاج **فعلًا متعمَّدًا** (`AI_ALLOW_INSECURE=true`)، بدل أن يكون نتيجة **نسيان**.
- **اختبار يمنع الرجوع:**
  ```python
  def test_refuses_to_start_without_key_unless_explicitly_allowed(self):
      env = {k: v for k, v in os.environ.items() if k not in ('AI_INTERNAL_KEY', 'AI_ALLOW_INSECURE')}
      r = subprocess.run([sys.executable, '-c', 'import main'], env=env, capture_output=True, text=True)
      self.assertNotEqual(r.returncode, 0)
      self.assertIn('AI_INTERNAL_KEY is required', r.stderr + r.stdout)

  def test_docs_hidden_when_key_is_set(self):
      self.assertIsNone(app.docs_url)
  ```

### [W-059] `import redis` في منتصف الملف · وابتلاع أخطاء Redis بصمت

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **CWE:** CWE-703 (Improper Check or Handling of Exceptional Conditions)
- **المكان:** `ai-backend/main.py:121-147`
- **الدليل:**
  ```python
  import redis                                      # ← سطر 121، بعد ~40 سطرًا من كود التنفيذ

  REDIS_URL = os.getenv("REDIS_URL")
  if REDIS_URL:
      rate_store = redis.Redis.from_url(REDIS_URL)
  else:
      rate_store = None

  def check_rate_limit(request: Request) -> None:
      ip = _get_client_ip(request)
      if rate_store:
          try:
              key = f"rate_limit:{ip}"
              count = rate_store.incr(key)
              if count == 1:
                  rate_store.expire(key, RATE_LIMIT_WINDOW_SECS)
              if count > MAX_REQUESTS_PER_WINDOW:
                  raise HTTPException(status_code=429, …)
              return
          except redis.RedisError:
              pass  # Fallback to in-memory on Redis error      ← ابتلاع صامت
  ```
- **ثلاث مشاكل متمايزة:**
  1. **الاستيراد في المنتصف** يخالف PEP 8 ويعني أن فشل استيراد `redis` سيحدث **بعد** تنفيذ منطق الأمن والإقلاع. تحقّقت أن الحزمة مثبَّتة (`redis 8.0.1`) ومُعلَنة في `requirements.txt` ✅ فلا انهيار حالي — لكن الترتيب هشّ.
  2. **`except redis.RedisError: pass`** — انقطاع Redis يمرّ بصمت تام. لا سجل، لا مقياس، لا تنبيه. المشغّل لا يعرف أن حدّ المعدّل الموزّع سقط.
  3. **`from_url` بلا مهلة** — `redis.Redis.from_url(REDIS_URL)` بلا `socket_timeout` ولا `socket_connect_timeout`. Redis بطيء أو غير مستجيب يُعلّق **كل** طلب على مدة انتظار TCP الافتراضية، وذلك **قبل** تنفيذ أي عمل مفيد ⇒ تحويل مشكلة Redis إلى تعطّل الخدمة.
- **الأثر:** الانتقال الصامت إلى الحدّ في الذاكرة يُبطل الحدّ عبر النسخ (كل نسخة تعدّ منفصلة). ومع Redis معلّق، تتوقف الخدمة فعليًا.
- **الإصلاح:**
  ```python
  # أعلى الملف مع بقية الاستيرادات
  import logging
  try:
      import redis
  except ImportError:                    # التشغيل بلا redis ممكن ومقصود
      redis = None

  logger = logging.getLogger(__name__)

  REDIS_URL = os.getenv("REDIS_URL")
  rate_store = None
  if REDIS_URL and redis is not None:
      rate_store = redis.Redis.from_url(
          REDIS_URL,
          socket_timeout=0.25,           # لا نُعلّق الطلب على Redis
          socket_connect_timeout=0.25,
          health_check_interval=30,
      )

  # وفي check_rate_limit
          except redis.RedisError as exc:
              logger.warning(
                  "Redis rate-limit store unavailable; falling back to in-memory "
                  "(the limit is now per-instance, not global): %s", exc,
              )
  ```
- **اختبار:** اختبار يجعل `rate_store.incr` يرمي `RedisError` ويتأكد من (أ) تسجيل تحذير (ب) عمل المسار الاحتياطي.

### [W-060] حدّ المعدّل per-IP قابل للتجاوز — وكل الحركة تأتي من عنوان واحد

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **المكان:** `ai-backend/main.py:88-100, 129-165`
- **الوصف:** الحدّ مبني على IP العميل. لكن في المعمارية الفعلية **كل** الطلبات تصل FastAPI من Vercel Function (`handlers.js:496`) ⇒ **كل المستخدمين يتشاركون بصمة IP واحدة (أو بضعة عناوين لـ Vercel)**.
- **النتيجة العملية:** الحدّ `60/60ث` يصبح حدًّا **جماعيًا** لكل مستخدمي النظام معًا، لا لكل مستخدم. عشرة مستخدمين نشطين يستنفدونه فيُحجب الباقون (**رفض خدمة ذاتي**). والعكس: مستخدم واحد يستطيع استنفاد نصيب الجميع.
- **عامل تخفيف:** الحدّ الحقيقي المفيد موجود في الطبقة الأعلى — `enforce_rate_limit` في قاعدة البيانات مفتاحه `ai_analytics_${userId}` أي **لكل مستخدم** ✅ (`handlers.js:543`). فحدّ FastAPI طبقة ثانية مختلة لا طبقة وحيدة.
- **ملاحظة على `_TRUSTED_PROXIES`:** المنطق صحيح (يقرأ `X-Forwarded-For` فقط من نظير موثوق، ويأخذ `parts[0]`) ✅. لكن إن كانت `TRUSTED_PROXIES` فارغة — وهي الافتراضي — فالعنوان المستخدم هو `request.client.host` أي **عنوان Vercel** لكل الطلبات، فتتحقق المشكلة أعلاه.
- **الإصلاح:** تمرير هوية المستخدم من الطبقة الأعلى واستخدامها كمفتاح للحدّ:
  ```js
  // handlers.js — callAiAnalyticsBackend
  headers: {
    'Content-Type': 'application/json',
    'X-Internal-Key': internalKey,
    'X-User-Id': userId,          // يُمرَّر من aiAnalyticsHandler
    'X-Request-Id': requestId,    // يحل W-054 معًا
  },
  ```
  ```python
  def _rate_limit_key(request: Request) -> str:
      # الهوية من طبقة موثوقة (تُقبل فقط مع X-Internal-Key صحيح) أفضل من IP
      uid = request.headers.get("X-User-Id")
      return f"user:{uid}" if uid else f"ip:{_get_client_ip(request)}"
  ```

### [W-061] حدود الحجم مطبَّقة على نقطة واحدة من ثمانٍ

- **الخطورة:** Low–Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الدليل:** `/predict-orders` وحدها تفحص الحجم:
  ```python
  # main.py:408-415
  content_length = request.headers.get('content-length')
  if content_length and int(content_length) > 100_000:
      raise HTTPException(status_code=413, detail="Payload too large")
  total_chars = sum(len(str(r.model_dump())) for r in req.history)
  if total_chars > 50_000:
      raise HTTPException(status_code=413, detail="Input history too large")
  ```
  بينما `/best-driver` · `/top-platform` · `/smart-alerts` · `/best-employee` تقبل `max_length=1000` (أو `500`) عنصرًا **بلا** فحص حجم — وكل عنصر `DayRecord` يحتوي حقول نصية حرة (`app_name`, `employee_name`) بلا `max_length`.
- **مفاقم:** `DayRecord` (`main.py:214-219`) لا يضع `max_length` على `app_name` ولا `employee_name` ولا `date` — بخلاف `EmployeeRecord` الذي يضعه (`max_length=200`). ⇒ ١٠٠٠ عنصر × سلاسل ضخمة = استهلاك ذاكرة كبير أثناء بناء `pd.DataFrame`.
- **ملاحظة على التوثيق:** docstring الملف يقول `Request size capped at 2 MB by Uvicorn (--limit-max-requests)` — **وهذا غير صحيح**: `--limit-max-requests` في Uvicorn يحدّد **عدد الطلبات قبل إعادة تشغيل العامل**، لا حجم الطلب. لا يوجد حدّ حجم فعلي على مستوى Uvicorn.
- **الإصلاح:** تبعية مشتركة للحجم على كل النقاط + `max_length` على حقول `DayRecord`:
  ```python
  MAX_BODY_BYTES = int(os.getenv("MAX_BODY_BYTES", "200000"))

  def enforce_body_size(request: Request) -> None:
      cl = request.headers.get("content-length")
      if cl and int(cl) > MAX_BODY_BYTES:
          raise HTTPException(status_code=413, detail="Payload too large")

  def _security(request: Request, x_internal_key: str | None = Header(default=None)) -> None:
      enforce_body_size(request)          # قبل أي عمل
      check_rate_limit(request)
      verify_internal_key(x_internal_key)

  class DayRecord(BaseModel):
      date: str = Field(..., max_length=32)
      orders: float = Field(..., ge=0, le=100_000)
      app_name: str | None = Field(None, max_length=200)
      employee_id: str | None = Field(None, max_length=64)
      employee_name: str | None = Field(None, max_length=200)
  ```

### [W-062] طبقة أمن FastAPI بلا أي اختبار

- **الخطورة:** Medium · **الأولوية:** P1 · **الثقة:** Confirmed (فحص أسماء الاختبارات الـ ١٢)
- **الدليل:** الاختبارات الاثنتا عشرة الناجحة:
  ```
  test_analyze_salary_classifies_underpaid_case      test_api_handlers_accept_pydantic_requests
  test_detect_anomalies_returns_risk_level           test_find_best_driver_returns_sorted_drivers
  test_generate_smart_alerts_flags_demand_drop       test_health_endpoint_shape
  test_openapi_exposes_expected_paths                test_predict_orders_returns_forecast_shape
  test_predict_salary_forecast_returns_expected_fields  test_rank_employees_returns_best_employee
  test_rank_platforms_returns_sorted_platforms       test_request_models_enforce_basic_validation
  ```
  **لا اختبار واحد** يغطي `verify_internal_key` ولا `check_rate_limit` ولا `_get_client_ip` ولا `_cleanup_rate_store` ولا الحاجز الإنتاجي.
- **مفاقم:** كل الاثنتَي عشرة تعمل في وضع **المصادقة معطّلة** (التحذير يُطبع في كل تشغيل) ⇒ لا شيء يتحقق من أن المصادقة تعمل حين تُضبط.
- **الأثر:** أي انحدار في طبقة الأمن يمرّ بصمت. وسكربت `system-audit.mjs` (المستخدم في CI) يشغّل هذه الاختبارات ويعتبر الخدمة سليمة.
- **الإصلاح — اختبارات مقترحة:**
  ```python
  class SecurityLayerTests(unittest.TestCase):
      def test_missing_key_rejected_when_configured(self):
          with mock.patch.object(main, 'AI_INTERNAL_KEY', 'secret'):
              with self.assertRaises(HTTPException) as ctx:
                  main.verify_internal_key(None)
              self.assertEqual(ctx.exception.status_code, 401)

      def test_wrong_key_rejected(self):
          with mock.patch.object(main, 'AI_INTERNAL_KEY', 'secret'):
              with self.assertRaises(HTTPException) as ctx:
                  main.verify_internal_key('wrong')
              self.assertEqual(ctx.exception.status_code, 403)

      def test_correct_key_accepted(self):
          with mock.patch.object(main, 'AI_INTERNAL_KEY', 'secret'):
              self.assertIsNone(main.verify_internal_key('secret'))

      def test_rate_limit_raises_429_after_window_exceeded(self):
          main._rate_store.clear()
          req = _fake_request('10.0.0.1')
          with mock.patch.object(main, 'MAX_REQUESTS_PER_WINDOW', 2):
              main.check_rate_limit(req); main.check_rate_limit(req)
              with self.assertRaises(HTTPException) as ctx:
                  main.check_rate_limit(req)
              self.assertEqual(ctx.exception.status_code, 429)

      def test_xff_ignored_from_untrusted_peer(self):
          req = _fake_request('203.0.113.9', xff='1.2.3.4')
          with mock.patch.object(main, '_TRUSTED_PROXIES', set()):
              self.assertEqual(main._get_client_ip(req), '203.0.113.9')

      def test_xff_leftmost_used_from_trusted_peer(self):
          req = _fake_request('10.0.0.1', xff='1.2.3.4, 10.0.0.2')
          with mock.patch.object(main, '_TRUSTED_PROXIES', {'10.0.0.1'}):
              self.assertEqual(main._get_client_ip(req), '1.2.3.4')
  ```

### [W-063] لا سقف تكلفة كلّي · ولا تسجيل تدقيقي لاستخدام `ai-chat`

- **الخطورة:** Medium · **الأولوية:** P2 · **الثقة:** Confirmed
- **الوصف:**
  - **التكلفة:** الحدّ الموجود `15/60ث` **لكل مستخدم**. مع `n` مستخدمًا فالسقف الفعلي `n × 15 × 60 = 900n` طلبًا في الساعة. و`ai-chat` ينادي Groq **مرتين** لكل طلب فيه أدوات ⇒ حتى `1800n` نداءً/ساعة. لا سقف إجمالي ولا مقياس استهلاك ولا تنبيه.
  - **التدقيق:** لا شيء في `audit_log` يسجّل استخدام `ai-chat`. `logInfo` يكتب في سجلات المنصة (`groq-chat` فقط — `handlers.js:385`)، و`ai-chat` **لا يسجّل حتى ذلك**. فلا يمكن معرفة من سأل عن ماذا ولا أي أدوات نُفِّذت — وهذا مهم مع W-034 (خروج بيانات لطرف ثالث).
- **الإصلاح:**
  1. عدّاد شهري في قاعدة البيانات (`ai_usage(month, user_id, calls, tokens)`) بسقف من `system_settings`.
  2. تسجيل تدقيقي: `INSERT INTO audit_log (action:'ai.chat', new_value: {tools_called, message_count})` من الخلفية (لا من العميل — تجنّبًا لـ W-005).
  3. تسجيل `logInfo` في `aiChatHandler` مطابقًا لما يفعله `groqChatHandler`.

### [W-064] البراند القديم مكشوف في OpenAPI العام

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **المكان:** `ai-backend/main.py:188` — `title="Muhimmat AI Engine"` · و`:2` في docstring
- **الأثر:** العنوان يظهر في `/openapi.json` و`/docs` (المكشوفَين عندما لا يُضبط المفتاح — W-058) ⇒ البراند القديم مكشوف خارجيًا. جزء من W-011.

### [W-065] `UploadFile, File` مستورَدان بلا استخدام

- **الخطورة:** Low · **الأولوية:** P3 · **الثقة:** Confirmed
- **المكان:** `ai-backend/main.py:29`
  ```python
  from fastapi import FastAPI, Depends, Request, Header, HTTPException, UploadFile, File
  ```
  بحثت في الملف كله — `UploadFile` و`File` **لا يُستخدمان في أي نقطة**. و`python-multipart` مُعلَن في `requirements.txt` (وهو ما يحتاجه FastAPI لرفع الملفات) ⇒ سطح رفع ملفات مُهيَّأ ولا يُستخدم.
- **الأثر:** لا ثغنة حالية (لا نقطة رفع). لكن الاستيراد + التبعية يشيران إلى ميزة مُخطَّطة أو مُلغاة، وأي نقطة رفع تُضاف مستقبلًا سترث كل مشاكل هذا الملف (المصادقة الشرطية، غياب حدود الحجم).
- **الإصلاح:** حذف الاستيراد. وإزالة `python-multipart` إن لم تكن هناك خطة رفع، أو توثيق سبب بقائها.

---

## ٥. تقييم المخاطر الخاصة بالـ LLM (OWASP LLM Top 10)

| البند | الحالة | التفصيل |
|---|---|---|
| **LLM01 Prompt Injection** | 🟠 | W-033 — العميل يستطيع حقن `system`/`tool`. الأثر محدود بـ RLS و`TOOL_PERMISSIONS` |
| **LLM02 Insecure Output Handling** | 🟠 | رد النموذج يُعاد للواجهة ويُعرض للمستخدم **بلا وسم عدم موثوقية**. في نظام مالي، رقم مختلق يُعرض بثقة خطر حقيقي. والـ system prompt يطلب عدم التأليف لكن لا يضمنه |
| **LLM03 Training Data Poisoning** | ✅ | لا تدريب مستمر · لا persistence · كل طلب مستقل |
| **LLM04 Model DoS** | 🟠 | W-060 + W-061 + W-063 — الحدّ per-IP مختل، وحدود الحجم ناقصة، ولا سقف تكلفة |
| **LLM05 Supply Chain** | ✅ | `pip-audit` نظيف · `npm audit` لا يُبلّغ عن حزم LLM |
| **LLM06 Sensitive Information Disclosure** | 🔴 | **W-034** — هوية وطنية وهاتف ورواتب تخرج إلى Groq |
| **LLM07 Insecure Plugin Design** | ✅ | «الإضافات» هي الأدوات الاثنتا عشرة: قراءة فقط · بعميل المستخدم ⇒ RLS · بوابة أدوار · تهريب أنماط LIKE |
| **LLM08 Excessive Agency** | ✅ | **محصَّن بالتصميم** — لا أداة كتابة، ولا تنفيذ عملية بناءً على رد النموذج |
| **LLM09 Overreliance** | 🟠 | «التنبؤات» من `model.py` انحدار خطي على بيانات يرسلها المتصل ⇒ المتصل يتحكم بالمخرَج. ولا إفصاح في الواجهة بأن الأرقام تقديرية |
| **LLM10 Model Theft** | ✅ | لا نموذج مملوك — `LinearRegression` من scikit-learn يُدرَّب لحظيًا |

---

## ٦. أولويات هذه المرحلة

1. **W-034 (خروج PII إلى Groq)** — أعلى أثر. الإصلاح لا يحتاج كودًا كثيرًا: حذف `national_id` و`phone` من حقول `_toolEmployeeDetails`، فالنموذج لا يحتاجهما لأي إجابة إدارية. ثم الإفصاح ومفتاح التعطيل.
2. **W-058 (مصادقة FastAPI الشرطية)** — تغيير ~١٠ أسطر يحوّل «غير آمن بالنسيان» إلى «غير آمن بالقصد الصريح».
3. **W-033 + W-035 (Zod)** — تغيير سطرين: `.passthrough()` → `.strict()` و تقييد `role` إلى `user|assistant`.
4. **W-062 (اختبارات طبقة الأمن)** — ستة اختبارات تمنع انحدار كل ما سبق.
