-- ============================================================================
-- نظام إدارة الإجازات — الأساس (المرحلة 1)
-- ============================================================================
-- يبني رصيد إجازات حقيقياً بدل تسجيل الإجازة كواقعة في صفحة الحضور فقط.
-- الدافع النظامي: المادة 111 من نظام العمل تُلزم بدفع بدل نقدي عن الرصيد
-- المتبقي عند انتهاء الخدمة — وبدون رصيد موثّق لا يمكن حسابه ولا الدفاع عنه.
--
-- المعمارية: دفتر حركات (ledger) append-only هو مصدر الحقيقة الوحيد، والرصيد
-- يُشتق منه كـ VIEW ولا يُخزَّن. السبب: الرصيد المخزَّن يفقد سبب وصوله لقيمته،
-- والنزاع العمالي قد يرجع سنين للوراء ويحتاج إعادة حساب أي لحظة تاريخية.
--
-- ⚠️ درس أمني ملزم: النسخة السابقة من leave_requests كانت بـ
--    `SELECT USING (true)` — أي شخص بدون تسجيل دخول كان يقرأ إجازات كل
--    الموظفين عبر الـ API (راجع 20260705120000_lockdown_deprecated_hr_tables).
--    كل policy هنا تمر عبر public.has_permission('leaves', ...) بلا استثناء،
--    والـ VIEW تُنشأ بـ security_invoker حتى لا تتجاوز RLS الجداول الأساسية.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 0) تنظيف الجدول القديم
-- ---------------------------------------------------------------------------
-- leave_requests القديم اتبنى ناقص (طلبات بدون أرصدة ولا استحقاق)، اتشال من
-- الكود في commit 4d7bcfb، واتقفل بحذف كل سياساته. ترحيلة القفل نصّت صراحة على
-- جواز حذفه لاحقاً. نحتفظ بأي صفوف موجودة في جدول أرشيف بدل الفقد النهائي —
-- الحذف يتم فقط لو كان فارغاً فعلاً.
DO $$
DECLARE
  v_rows bigint := 0;
BEGIN
  IF to_regclass('public.leave_requests') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE 'SELECT count(*) FROM public.leave_requests' INTO v_rows;

  IF v_rows > 0 THEN
    RAISE NOTICE 'leave_requests فيه % صف — يُنقل للأرشيف بدل الحذف', v_rows;
    EXECUTE 'ALTER TABLE public.leave_requests RENAME TO leave_requests_archived_20260503';
    EXECUTE 'ALTER INDEX IF EXISTS public.idx_leave_requests_employee RENAME TO idx_leave_requests_archived_employee';
    EXECUTE 'ALTER INDEX IF EXISTS public.idx_leave_requests_status RENAME TO idx_leave_requests_archived_status';
    EXECUTE 'ALTER INDEX IF EXISTS public.idx_leave_requests_dates RENAME TO idx_leave_requests_archived_dates';
  ELSE
    EXECUTE 'DROP TABLE public.leave_requests CASCADE';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 1) أنواع الإجازات
-- ---------------------------------------------------------------------------
CREATE TABLE public.leave_types (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code                text        NOT NULL UNIQUE,
  name_ar             text        NOT NULL,
  name_en             text,
  is_paid             boolean     NOT NULL DEFAULT true,
  -- الإجازة السنوية وحدها هي التي تُخصم من الرصيد المتراكم. المرضية والاضطرارية
  -- وبدون أجر لها أحكامها الخاصة ولا تمس رصيد المادة 109.
  affects_balance     boolean     NOT NULL DEFAULT false,
  requires_attachment boolean     NOT NULL DEFAULT false,
  max_days_per_year   numeric(6,2),
  is_active           boolean     NOT NULL DEFAULT true,
  sort_order          integer     NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now()
);

COMMENT ON COLUMN public.leave_types.affects_balance IS
  'true للإجازة السنوية فقط — هي وحدها التي تُخصم من رصيد المادة 109.';

-- ---------------------------------------------------------------------------
-- 2) سياسة الاستحقاق
-- ---------------------------------------------------------------------------
CREATE TABLE public.leave_policies (
  id                        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                      text        NOT NULL,
  -- المادة 109: 21 يوم، تُزاد إلى 30 بعد 5 سنوات خدمة متصلة.
  days_before_threshold     numeric(6,2) NOT NULL DEFAULT 21,
  days_after_threshold      numeric(6,2) NOT NULL DEFAULT 30,
  seniority_threshold_years integer      NOT NULL DEFAULT 5,
  -- المادة 110: الترحيل بموافقة كتابية. NULL = بلا سقف.
  max_carryover_days        numeric(6,2),
  carryover_expiry_months   integer      NOT NULL DEFAULT 12,
  -- نقطة خلافية: المصادر متضاربة في احتساب الراحة الأسبوعية داخل الإجازة.
  -- الافتراضي true تماشياً مع كون الأيام «تقويمية» حسب وزارة الموارد البشرية.
  count_weekly_rest         boolean      NOT NULL DEFAULT true,
  -- اللائحة التنفيذية: أيام الأعياد التي تتخلل الإجازة تُمدّدها ولا تُخصم.
  extend_on_holiday         boolean      NOT NULL DEFAULT true,
  is_active                 boolean      NOT NULL DEFAULT true,
  created_at                timestamptz  NOT NULL DEFAULT now(),
  updated_at                timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT leave_policies_days_check
    CHECK (days_before_threshold > 0 AND days_after_threshold >= days_before_threshold),
  CONSTRAINT leave_policies_carryover_check
    CHECK (max_carryover_days IS NULL OR max_carryover_days >= 0)
);

-- سياسة نشطة واحدة فقط — الحساب يقرأ سياسة واحدة ولا يجوز أن يجد اثنتين.
-- الفهرس على العمود نفسه مع شرط جزئي: كل الصفوف المفهرسة قيمتها true، فالتفرد
-- يسمح بصف نشط واحد فقط. (لا يُستخدم تعبير ثابت مثل ((true)) لأن قبول Postgres
-- لفهرس لا يشير إلى أي عمود غير مضمون.)
CREATE UNIQUE INDEX IF NOT EXISTS leave_policies_single_active
  ON public.leave_policies (is_active) WHERE is_active;

-- ---------------------------------------------------------------------------
-- 3) تقويم الأعياد والمناسبات
-- ---------------------------------------------------------------------------
CREATE TABLE public.public_holidays (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar    text        NOT NULL,
  start_date date        NOT NULL,
  end_date   date        NOT NULL,
  is_active  boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT public_holidays_dates_check CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_public_holidays_range ON public.public_holidays (start_date, end_date)
  WHERE is_active;

-- ---------------------------------------------------------------------------
-- 4) طلبات الإجازة
-- ---------------------------------------------------------------------------
CREATE TABLE public.leave_requests (
  id                     uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id            uuid         NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id          uuid         NOT NULL REFERENCES public.leave_types(id),
  start_date             date         NOT NULL,
  end_date               date         NOT NULL,
  -- calendar_days = طول الفترة كاملة. deducted_days = ما يُخصم فعلاً من الرصيد
  -- بعد استبعاد الأعياد المتخللة. الفرق محفوظ في holiday_extension_days ليظهر
  -- للمراجع سبب اختلاف الرقمين بدل أن يبدو خطأ حسابياً.
  calendar_days          numeric(6,2) NOT NULL,
  holiday_extension_days numeric(6,2) NOT NULL DEFAULT 0,
  deducted_days          numeric(6,2) NOT NULL,
  status                 text         NOT NULL DEFAULT 'pending'
                                      CHECK (status IN ('pending','approved','rejected','cancelled')),
  reason                 text,
  attachment_url         text,
  reviewer_id            uuid         REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note            text,
  reviewed_at            timestamptz,
  created_by             uuid         REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at             timestamptz  NOT NULL DEFAULT now(),
  updated_at             timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT leave_requests_dates_check CHECK (end_date >= start_date),
  CONSTRAINT leave_requests_days_check
    CHECK (calendar_days > 0 AND deducted_days >= 0 AND holiday_extension_days >= 0)
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_employee ON public.leave_requests (employee_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status   ON public.leave_requests (status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_dates    ON public.leave_requests (start_date, end_date);

-- منع تداخل طلبين فعّالين لنفس الموظف. يُنفَّذ كـ trigger لا كـ EXCLUDE
-- constraint لأن الأخير يتطلب امتداد btree_gist غير المضمون توفره.
CREATE OR REPLACE FUNCTION public.leave_requests_reject_overlap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status NOT IN ('pending', 'approved') THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.leave_requests r
    WHERE r.employee_id = NEW.employee_id
      AND r.id <> NEW.id
      AND r.status IN ('pending', 'approved')
      AND r.start_date <= NEW.end_date
      AND r.end_date   >= NEW.start_date
  ) THEN
    RAISE EXCEPTION 'يوجد طلب إجازة آخر متداخل مع هذه الفترة لنفس الموظف'
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leave_requests_reject_overlap ON public.leave_requests;
CREATE TRIGGER trg_leave_requests_reject_overlap
  BEFORE INSERT OR UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.leave_requests_reject_overlap();

-- ---------------------------------------------------------------------------
-- 5) دفتر الحركات — مصدر الحقيقة الوحيد
-- ---------------------------------------------------------------------------
CREATE TABLE public.leave_ledger (
  id          uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid         NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  entry_date  date         NOT NULL,
  -- موجب = إضافة رصيد، سالب = خصم. الرصيد = SUM(days).
  days        numeric(6,2) NOT NULL,
  source      text         NOT NULL CHECK (source IN (
                             'opening',           -- رصيد افتتاحي عند بدء استخدام النظام
                             'accrual',           -- استحقاق شهري تلقائي
                             'request',           -- خصم طلب معتمد
                             'carryover',         -- ترحيل من السنة السابقة
                             'carryover_expiry',  -- إسقاط رصيد مرحّل انتهت صلاحيته
                             'adjustment',        -- تصحيح إداري يدوي
                             'encashment'         -- تصفية نقدية (المادة 111)
                           )),
  ref_id      uuid,
  note        text,
  created_by  uuid         REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leave_ledger_employee ON public.leave_ledger (employee_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_leave_ledger_source   ON public.leave_ledger (source);
CREATE INDEX IF NOT EXISTS idx_leave_ledger_ref      ON public.leave_ledger (ref_id) WHERE ref_id IS NOT NULL;

-- يجعل استدعاء الاستحقاق الشهري idempotent: تشغيله مرتين لنفس الشهر لا يضاعف الرصيد.
CREATE UNIQUE INDEX IF NOT EXISTS leave_ledger_accrual_unique
  ON public.leave_ledger (employee_id, entry_date) WHERE source = 'accrual';

-- رصيد افتتاحي واحد لكل موظف — إدخاله مرتين يضاعف رصيداً لا أساس له.
CREATE UNIQUE INDEX IF NOT EXISTS leave_ledger_opening_unique
  ON public.leave_ledger (employee_id) WHERE source = 'opening';

-- الدفتر append-only. RLS وحدها لا تكفي لأن أدوار مثل service_role تتجاوزها،
-- والـ trigger يمنع التعديل والحذف على مستوى المحرك نفسه. التصحيح يكون بحركة
-- adjustment معاكسة تبقى ظاهرة في الكشف، لا بتعديل صامت لحركة قديمة.
CREATE OR REPLACE FUNCTION public.leave_ledger_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION
    'leave_ledger دفتر غير قابل للتعديل — استخدم حركة adjustment معاكسة بدل التعديل أو الحذف';
END;
$$;

CREATE TRIGGER trg_leave_ledger_append_only
  BEFORE UPDATE OR DELETE ON public.leave_ledger
  FOR EACH ROW EXECUTE FUNCTION public.leave_ledger_block_mutation();

-- ---------------------------------------------------------------------------
-- 6) الأرصدة — VIEW لا جدول
-- ---------------------------------------------------------------------------
-- security_invoker حاسم هنا: بدونه تعمل الـ VIEW بصلاحيات مُنشئها فتتجاوز RLS
-- الجداول الأساسية وتعيد بالضبط نفس التسريب الذي أُقفل الجدول القديم بسببه.
CREATE VIEW public.leave_balances
WITH (security_invoker = true)
AS
SELECT
  e.id   AS employee_id,
  e.name AS employee_name,
  COALESCE(SUM(l.days) FILTER (WHERE l.source = 'opening'), 0)          AS opening_days,
  COALESCE(SUM(l.days) FILTER (WHERE l.source = 'accrual'), 0)          AS accrued_days,
  COALESCE(SUM(l.days) FILTER (WHERE l.source IN ('carryover','carryover_expiry')), 0)
                                                                        AS carryover_days,
  COALESCE(SUM(l.days) FILTER (WHERE l.source = 'adjustment'), 0)       AS adjustment_days,
  COALESCE(-SUM(l.days) FILTER (WHERE l.source = 'request'), 0)         AS used_days,
  COALESCE(-SUM(l.days) FILTER (WHERE l.source = 'encashment'), 0)      AS encashed_days,
  COALESCE(SUM(l.days), 0)                                              AS settled_days,
  COALESCE(p.pending_days, 0)                                           AS pending_days,
  -- المتاح للطلب = المستقر ناقص المحجوز بطلبات معلّقة. بدون طرح المحجوز يقدر
  -- الموظف يقدّم طلبين كل واحد داخل الرصيد ومجموعهما يتجاوزه.
  COALESCE(SUM(l.days), 0) - COALESCE(p.pending_days, 0)                AS available_days
FROM public.employees e
LEFT JOIN public.leave_ledger l ON l.employee_id = e.id
LEFT JOIN LATERAL (
  SELECT SUM(r.deducted_days) AS pending_days
  FROM public.leave_requests r
  JOIN public.leave_types t ON t.id = r.leave_type_id
  WHERE r.employee_id = e.id
    AND r.status = 'pending'
    AND t.affects_balance
) p ON true
GROUP BY e.id, e.name, p.pending_days;

COMMENT ON VIEW public.leave_balances IS
  'رصيد الإجازات مشتقاً من الدفتر. معادلة جسر: افتتاحي + مستحق + مرحّل − مستخدم.';

-- ---------------------------------------------------------------------------
-- 7) الاستحقاق الشهري التلقائي
-- ---------------------------------------------------------------------------
-- تُستدعى شهرياً. idempotent عبر leave_ledger_accrual_unique، فإعادة التشغيل
-- أو تشغيلها مرتين في نفس الشهر لا يضاعف الرصيد.
CREATE OR REPLACE FUNCTION public.accrue_monthly_leave(p_as_of date DEFAULT CURRENT_DATE)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month_start date := date_trunc('month', p_as_of)::date;
  v_policy      public.leave_policies%ROWTYPE;
  v_inserted    integer := 0;
BEGIN
  SELECT * INTO v_policy FROM public.leave_policies WHERE is_active LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'لا توجد سياسة إجازات نشطة — لا يمكن حساب الاستحقاق';
  END IF;

  WITH inserted AS (
    INSERT INTO public.leave_ledger (employee_id, entry_date, days, source, note)
    SELECT
      e.id,
      v_month_start,
      round(
        CASE
          WHEN EXTRACT(YEAR FROM age(v_month_start, e.join_date))
               >= v_policy.seniority_threshold_years
          THEN v_policy.days_after_threshold
          ELSE v_policy.days_before_threshold
        END / 12.0
      , 2),
      'accrual',
      'استحقاق شهري تلقائي'
    FROM public.employees e
    WHERE e.status = 'active'
      AND e.join_date IS NOT NULL
      AND e.join_date <= v_month_start
    ON CONFLICT (employee_id, entry_date) WHERE source = 'accrual' DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_inserted FROM inserted;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.accrue_monthly_leave(date) FROM public;

-- ---------------------------------------------------------------------------
-- 8) RLS — كل شيء عبر has_permission('leaves', ...)
-- ---------------------------------------------------------------------------
ALTER TABLE public.leave_types      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_policies   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_holidays  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_ledger     ENABLE ROW LEVEL SECURITY;

-- الجداول المرجعية: قراءة لمن له صلاحية عرض الإجازات، تعديل لمن له صلاحية الكتابة.
CREATE POLICY leave_types_select ON public.leave_types
  FOR SELECT USING (public.has_permission('leaves', 'view'));
CREATE POLICY leave_types_write ON public.leave_types
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_policies_select ON public.leave_policies
  FOR SELECT USING (public.has_permission('leaves', 'view'));
CREATE POLICY leave_policies_write ON public.leave_policies
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY public_holidays_select ON public.public_holidays
  FOR SELECT USING (public.has_permission('leaves', 'view'));
CREATE POLICY public_holidays_write ON public.public_holidays
  FOR ALL USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));

CREATE POLICY leave_requests_select ON public.leave_requests
  FOR SELECT USING (public.has_permission('leaves', 'view'));
CREATE POLICY leave_requests_insert ON public.leave_requests
  FOR INSERT WITH CHECK (public.has_permission('leaves', 'write'));
CREATE POLICY leave_requests_update ON public.leave_requests
  FOR UPDATE USING (public.has_permission('leaves', 'write'))
  WITH CHECK (public.has_permission('leaves', 'write'));
CREATE POLICY leave_requests_delete ON public.leave_requests
  FOR DELETE USING (public.has_permission('leaves', 'delete'));

-- الدفتر: قراءة وإضافة فقط. لا سياسة UPDATE ولا DELETE إطلاقاً — بالإضافة
-- إلى الـ trigger أعلاه الذي يمنعهما حتى لمن يتجاوز RLS.
CREATE POLICY leave_ledger_select ON public.leave_ledger
  FOR SELECT USING (public.has_permission('leaves', 'view'));
CREATE POLICY leave_ledger_insert ON public.leave_ledger
  FOR INSERT WITH CHECK (public.has_permission('leaves', 'write'));

-- ---------------------------------------------------------------------------
-- 9) البيانات الأولية
-- ---------------------------------------------------------------------------
INSERT INTO public.leave_types
  (code, name_ar, name_en, is_paid, affects_balance, requires_attachment, max_days_per_year, sort_order)
VALUES
  ('annual',    'سنوية',       'Annual',    true,  true,  false, NULL, 1),
  ('sick',      'مرضية',       'Sick',      true,  false, true,  120,  2),
  ('emergency', 'اضطرارية',    'Emergency', true,  false, false, NULL, 3),
  ('unpaid',    'بدون أجر',    'Unpaid',    false, false, false, NULL, 4),
  ('hajj',      'حج',          'Hajj',      true,  false, false, 15,   5),
  ('maternity', 'وضع',         'Maternity', true,  false, true,  70,   6),
  ('marriage',  'زواج',        'Marriage',  true,  false, true,  5,    7),
  ('bereavement','وفاة',       'Bereavement', true, false, true, 5,    8);

INSERT INTO public.leave_policies (name) VALUES ('السياسة الافتراضية — نظام العمل السعودي');

-- الأعياد ذات التاريخ الميلادي الثابت فقط. عيدا الفطر والأضحى هجريان ويتغيران
-- كل سنة، فإدخالهما متروك للإدارة عمداً — تخمينهما هنا كان سينتج تمديداً خاطئاً
-- لإجازات حقيقية.
INSERT INTO public.public_holidays (name_ar, start_date, end_date) VALUES
  ('اليوم الوطني 2026',  '2026-09-23', '2026-09-23'),
  ('يوم التأسيس 2026',   '2026-02-22', '2026-02-22'),
  ('اليوم الوطني 2027',  '2027-09-23', '2027-09-23'),
  ('يوم التأسيس 2027',   '2027-02-22', '2027-02-22');

NOTIFY pgrst, 'reload schema';

COMMIT;
