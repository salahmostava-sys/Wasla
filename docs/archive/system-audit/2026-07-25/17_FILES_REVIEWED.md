# ١٧ — الملفات التي تمت مراجعتها

> **قاعدة ملزمة التزمتها:** لا أقول إنني راجعت ملفًا لم أقرأه.
> **مستويات العمق:**
> - **كامل** — قُرئ الملف من أوله إلى آخره
> - **جزئي** — قُرئت أقسام محدَّدة (الأسطر مذكورة)
> - **آلي** — عُومل بتحليل برمجي (رسم استيراد · إعادة تشغيل migrations · بحث نمطي) بلا قراءة بشرية كاملة

---

## ١. قراءة كاملة (٣٩ ملفًا)

### نقاط الدخول والمعمارية
| الملف | الأسطر |
|---|---|
| `frontend/app/App.tsx` | 201 |
| `frontend/app/routesManifest.ts` | ~80 |
| `frontend/app/providers/AuthContext.tsx` | 431 |
| `frontend/shared/components/PageGuard.tsx` | 48 |
| `frontend/shared/components/ProtectedRoute.tsx` | 38 |
| `frontend/shared/hooks/usePermissions.ts` | 165 |
| `frontend/shared/constants/permissionPages.ts` | 25 |

### الخدمات والأمن
| الملف | الأسطر |
|---|---|
| `frontend/services/supabase/client.ts` | 80 |
| `frontend/services/authService.ts` | 256 |
| `frontend/services/permissionsService.ts` | 31 |
| `frontend/services/serverFunction.ts` | 49 |
| `frontend/shared/lib/security/sanitize.ts` | ~140 |
| `frontend/shared/lib/storagePath.ts` | ~55 |

### الخلفية
| الملف | الأسطر |
|---|---|
| `api/_lib.js` | 159 |
| `api/_aiTools.js` | 293 |
| `api/functions/salary-engine.js` | 7 |
| `api/functions/admin-update-user.js` | 7 |
| `api/functions/groq-chat.js` | 7 |
| `api/functions/ai-chat.js` | 7 |
| `api/functions/ai-analytics.js` | 7 |
| `server/index.js` | 128 |
| `server/lib/handlers.js` | 560 |
| `server/lib/requestValidation.js` | 135 |
| `ai-backend/main.py` | 469 |

### الإعداد والنشر
| الملف |
|---|
| `vercel.json` |
| `frontend/vite.config.ts` |
| `frontend/vitest.config.ts` |
| `frontend/tsconfig.json` |
| `frontend/tsconfig.app.json` |
| `frontend/tsconfig.node.json` |
| `frontend/eslint.config.js` |
| `frontend/playwright.config.ts` |
| `frontend/package.json` |
| `package.json` (الجذر) |
| `frontend/.env.example` |
| `.gitignore` |
| `.github/workflows/build.yml` |
| `ai-backend/requirements.txt` |
| `README.md` |
| `DESIGN.md` |

### SQL — قراءة كاملة للأقسام الحاسمة
| الملف | ما قُرئ |
|---|---|
| `supabase/migrations/20260718000000_harden_exposed_security_definer_rpcs.sql` | الأسطر 1-130 (نقل الدوال + الغلافات) |
| `supabase/migrations/20260705120000_lockdown_deprecated_hr_tables.sql` | كامل (45 سطرًا) |
| `supabase/migrations/20260330000000_monthly_app_archives.sql` | الأسطر 1-30 |
| `supabase/migrations/20260723010000_add_wps_establishment_fields.sql` | كامل |
| `supabase/migrations/20260723020000_add_company_address.sql` | كامل |
| `supabase/migrations/20260425000000_check_employee_operational_records.sql` | كامل |

---

## ٢. قراءة جزئية (٢٤ ملفًا)

### محرك الرواتب — الأولوية القصوى
| الملف | ما قُرئ |
|---|---|
| `supabase/migrations/20260716010000_group_platform_orders_by_salary_scheme.sql` | **الأسطر 7-450** — `calculate_employee_platform_pay` كاملة · `preview_salary_for_month` كاملة · `calculate_salary_for_employee_month` (التعريف + `INSERT`/`ON CONFLICT`) · كل `GRANT`/`REVOKE` |
| `frontend/modules/salaries/lib/salaryDomain.ts` | الأسطر 400-610 + سطح التصدير كاملًا (14 دالة) |
| `frontend/modules/salaries/hooks/useSalaryPersistence.ts` | الأسطر 145-260 · 425-445 (مسار الحفظ والاعتماد) |
| `frontend/modules/salaries/hooks/useWpsExport.ts` | الأسطر 1-130 |
| `frontend/modules/salaries/lib/wpsExport.ts` | الأسطر 20-185 (`csvCell` · `toMudadCsv` · `toBankWpsAoa` · `round2`) |
| `frontend/modules/salaries/lib/buildSalarySlipHTML.ts` | الأسطر 1-60 + أسطر الإدراج (191-280) |
| `frontend/modules/salaries/lib/salarySlipActions.ts` | الأسطر 15-45 (إعداد الـ iframe) |
| `frontend/modules/salaries/hooks/useSalaryTable.ts` | الأسطر 1-20 · 60-90 (صيغة الصافي) |
| `supabase/migrations/20260327113000_fix_salary_employee_id_ambiguity.sql` | الأسطر 28-100 (نسخة تاريخية من المحرك) |

### RLS وقاعدة البيانات
| الملف | ما قُرئ |
|---|---|
| `supabase/migrations/20260628130500_fix_all_remaining_rls.sql` | الأسطر 50-120 · 600-630 · 740-760 (سياسات `trade_registers` · `audit_log` · `salary_drafts` · `system_settings` · `hr_*`) |
| `supabase/migrations/20260606000007_unified_rls_policies.sql` | الأسطر 240-260 · 575-615 · 675-685 · 1160-1185 |
| `supabase/migrations/20260226083236_….sql` | الأسطر 160-340 · 440-460 · 545-560 (تعريفات الجداول + سياسات مبكرة) |
| `supabase/migrations/20260320000002_rls_comprehensive_fix.sql` | الأسطر 735-765 |
| `supabase/migrations/20260309003853_….sql` | الأسطر 200-225 |
| `supabase/migrations/20260405000000_add_shifts_and_hybrid_work_types.sql` | الأسطر 1-30 (تعريف `daily_shifts` + قيوده) |
| `supabase/migrations/20260722000000_optimize_dashboard_performance.sql` | الأسطر 130-175 (`performance_dashboard_rpc` + فحص التخويل) |
| `supabase/migrations/20260722143039_harden_dashboard_views_and_live_data.sql` | الأسطر 1-120 |
| `supabase/migrations/20260721000002_revert_dashboard_stats.sql` | تعريفات الـ views |
| `supabase/migrations/20260703000002_fix_wallet_rls.sql` | الأسطر 10-25 |
| `supabase/migrations/20260705000000_fix_critical_financial_rls_vulnerability.sql` | الأسطر 15-110 |
| `supabase/migrations/20260710195200_audit_all_application_tables.sql` | الأسطر 20-110 |
| `supabase/migrations/20260308075948_….sql` | الأسطر 1-30 (`system_settings`) |

### الواجهة والخدمات
| الملف | ما قُرئ |
|---|---|
| `frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx` | الأسطر 1-40 · 195-225 · 18-38 |
| `frontend/services/dashboardService.ts` | جرد كل استدعاءات `.from()` و`.rpc()` (28 جدولًا) |
| `frontend/modules/finance/pages/FinancePage.tsx` | أسطر فحوص الصلاحية (305 · 339-341 · 420-430) |
| `frontend/modules/pages/SettingsHub.tsx` | سطر 63 (تحميل `SalarySchemes`) |
| `frontend/shared/lib/logger.ts` | الأسطر 1-130 (المسار إلى `MONITORING_ENDPOINT`) |
| `frontend/tailwind.config.js` | الأسطر 20-35 (الخطوط والأحجام) |
| `ai-backend/model.py` | سطح الدوال (25 دالة) + بحث عن persistence |
| `ai-backend/test_smoke.py` | الأسطر 1-30 + قائمة الاختبارات الـ 12 |
| `scripts/system-audit.mjs` | الأسطر 35-105 (استخدام `spawnSync` و`shell`) |
| `.github/workflows/sonarqube.yml` · `supabase-baseline.yml` · `system-audit.yml` | الأسطر الأولى 30 لكل ملف |

---

## ٣. مراجعة آلية

### كل الـ ٥٠٧ ملفات TS/TSX
| التحليل | الأداة | ما كشفه |
|---|---|---|
| رسم الاستيراد (١٨٧٣ حافة) | `archgraph.cjs` (كتبته) | ٤ تبعيات دائرية · ٥ ملفات ميتة · الاقتران بين الوحدات · أكثر الملفات استيرادًا |
| كاشف تسريبات `useEffect` | `leaks.cjs` (كتبته) | صفر تسريب في الـ ١٢٨ موضعًا |
| نطاق التغطية | `covscope.cjs` · `truecov.cjs` (كتبتهما) | ١٤٤ من ٣٩٥ ملفًا مقيسة · التغطية الحقيقية ~٢١٪ |
| الإيموجي | `emoji.cjs` (كتبته) | ٢٣٧ سطرًا في ~٥٠ ملفًا |
| أخطاء الأنواع | `tsc -p tsconfig.app.json` | ١٩٢ خطأ مصنَّفة بالملف والكود |
| ESLint | `eslint . --format json` | ٥٢٤ ملفًا · ٠ أخطاء · ٠ تحذيرات |
| أنماط جودة | بحث نمطي | `any` · `NOSONAR` · `catch` · `toFixed` · `new Date()` · مستمعون · مؤقّتات |

### كل الـ ٢٤٠ migration
| التحليل | الأداة | ما كشفه |
|---|---|---|
| إعادة تشغيل الحالة النهائية | `rlsstate.cjs` (كتبته · أُصلح ٤ مرات) | ٦٠ جدولًا · ٢٤١ سياسة فعّالة · ١٨ `SECURITY DEFINER` · ٥ views · ٣٩٥ `GRANT`/`REVOKE` |
| مصفوفة السياسات | `policymatrix.cjs` (كتبته · أُصلح مرتين) | تغطية CRUD لكل جدول · الجداول المكشوفة للقراءة |
| كاشف المُسندات المُبطَلة | `tautology.cjs` (كتبته · أُصلح مرة) | **١٦ سياسة قيدها مُبطَل** (W-014) |
| الصلاحيات النهائية | `grantstate.cjs` (كتبته) | البصمات المصرَّح بها لـ `authenticated` (W-055) |
| أنماط SQL | بحث نمطي | أنواع الأموال · `TIMESTAMP` · `CASCADE` · `CHECK` · الفهارس · قيود التفرّد |

### أوامر شُغِّلت فعلًا (٢٦ أمرًا)
كل الأوامر ومخرجاتها الحقيقية في **`16_COMMANDS_AND_RESULTS.md`** — بما فيها الفشل (`test:coverage` · `pytest` · ثلاث محاولات فاشلة لخيارات vitest).

---

## ٤. ما لم أراجعه — بصراحة

| الفئة | الحجم | السبب |
|---|---|---|
| **~٢١٦ migration** لم تُقرأ بشريًا | من أصل ٢٤٠ | عُوملت آليًا بإعادة التشغيل. قرأت بشريًا الـ ٢٤ الحاسمة (RLS · الرواتب · التحصين · اللوحة) |
| معظم مكونات الواجهة | ~٢٥٠ ملفًا | مراجعة UI/UX اعتمدت على `DESIGN.md` + التحليل الآلي + اللقطات. المكونات المقروءة هي المرتبطة بنتائج |
| ملفات الاختبار الـ ١٠٣ | كامل | قرأت العناوين والإعداد (`vitest.config.ts` · `vitest.setup.ts`) وأمثلة (`maintenanceService.test.ts`) — لا كل الأجسام |
| `frontend/services/supabase/types.ts` | 3,924 سطرًا | مولَّد آليًا. عُومل بالبحث (جرد الجداول والأعمدة) |
| `frontend/app/i18n/index.ts` | 705 سطرًا | ترجمات — بحث فقط |
| معظم الـ ٧٠ ملف service | — | قرأت `authService` · `permissionsService` · `serverFunction` كاملة · و`dashboardService` جزئيًا · والبقية بالبحث النمطي |
| `ai-backend/venv/` | 5,516 ملف Python | تبعيات — عُوملت بـ `pip-audit` |
| `supabase/migrations_consolidated_draft/` | 7 ملفات | مسوّدة غير مكتملة |
| `scratch/` · `artifacts/` | — | ملفات عمل مؤقتة (اللقطات استُخدمت كمرجع في `11`) |
| `.qoder/` · `.agents/` · `.codex/` | — | بيانات أدوات، خارج نطاق المراجعة |

---

## ٥. ملخص التغطية

| الطبقة | التغطية |
|---|---|
| **نقاط الدخول** (routing · auth · guards) | ✅ **١٠٠٪** قراءة كاملة |
| **الخلفية** (`api/` + `server/`) | ✅ **١٠٠٪** — كل ملف قُرئ كاملًا (١,٢٩٩ سطرًا) |
| **AI backend** | ✅ `main.py` كامل · `model.py` سطح الدوال |
| **محرك الرواتب** (SQL + الواجهة) | ✅ التعريف الفعّال كاملًا + كل مسارات الحفظ والعرض |
| **RLS** | ✅ الحالة النهائية لكل الـ ٦٠ جدولًا و٢٤١ سياسة (آليًا + قراءة بشرية للحرجة) |
| **الإعداد والنشر** | ✅ **١٠٠٪** — كل ملفات الإعداد و`build.yml` |
| **بوابات الجودة** | ✅ **١٠٠٪** شُغِّلت كلها فعلًا |
| **طبقة الخدمات** | 🟡 الحاسمة كاملة · البقية آليًا |
| **مكونات الواجهة** | 🟡 المرتبطة بنتائج فقط + تحليل آلي شامل |
| **الاختبارات** | 🟡 الإعداد والنطاق كاملًا · الأجسام انتقائيًا |

**التقييم الذاتي:** التغطية **عالية جدًا** للطبقات الحسّاسة (أمن · مال · صلاحيات · قاعدة بيانات · نشر) و**متوسطة** لطبقة العرض. وهذا يطابق ترتيب الأولويات المعلن في `AUDIT_PLAN_AR.md` §٣.
