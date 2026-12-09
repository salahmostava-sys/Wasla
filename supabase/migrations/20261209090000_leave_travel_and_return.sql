-- ============================================================================
-- الإجازات والسفر: متابعة العودة والخروج والعودة
-- ============================================================================
-- الطلب المعتمد كان يعرف أيامه ولا يعرف هل رجع المندوب فعلاً. صفحة «الإجازات
-- والسفر» تجيب «من غائب عن التشغيل»، وهذا يحتاج:
--   1) تاريخ المباشرة الفعلي (returned_on) ومن سجّله ومتى.
--   2) السفر خارج المملكة بتأشيرة خروج وعودة على الطلب نفسه، لا نوع إجازة
--      منفصل: السنوية المسافَر فيها تبقى تُخصم من الرصيد، وسجلّان لغياب واحد
--      يتعارضان.
--   3) جزء leave_returns في alerts_page_data_rpc لتنبيهات «راجع قريباً»
--      و«متأخر عن العودة» و«تأشيرة الخروج والعودة قاربت الانتهاء».
--
-- العودة المتوقعة = end_date + 1 ولا تُخزَّن: end_date آخر يوم إجازة، وعمود
-- منفصل كان سيسمح للتاريخين بالاختلاف.
--
-- الأعمدة الجديدة وصفية؛ leave_requests_guard_transition لا يمنع تعديلها بعد
-- الاعتماد، وسياسات RLS الحالية على الجدول تغطيها.
-- ============================================================================

BEGIN;

ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS is_travel                boolean     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS exit_reentry_visa_no     text,
  ADD COLUMN IF NOT EXISTS exit_reentry_visa_expiry date,
  ADD COLUMN IF NOT EXISTS returned_on              date,
  ADD COLUMN IF NOT EXISTS return_recorded_by       uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS return_recorded_at       timestamptz,
  ADD COLUMN IF NOT EXISTS return_note              text;

-- New constraints, added once (no DROP IF EXISTS: a constraint drop is not a
-- schema-only-recoverable operation for the Production deploy guard).
ALTER TABLE public.leave_requests
  ADD CONSTRAINT leave_requests_return_after_start
    CHECK (returned_on IS NULL OR returned_on >= start_date),
  ADD CONSTRAINT leave_requests_visa_requires_travel
    CHECK (is_travel OR (exit_reentry_visa_no IS NULL AND exit_reentry_visa_expiry IS NULL));

-- صفوف «لم يُسجَّل رجوعها» هي كل ما تقرؤه التنبيهات وقائمة المتابعة.
CREATE INDEX IF NOT EXISTS idx_leave_requests_open_returns
  ON public.leave_requests (end_date)
  WHERE status = 'approved' AND returned_on IS NULL;

CREATE INDEX IF NOT EXISTS idx_leave_requests_return_recorded_by
  ON public.leave_requests (return_recorded_by)
  WHERE return_recorded_by IS NOT NULL;

-- ---------------------------------------------------------------------------
-- تسجيل عودة الإجازات المنتهية قبل التفعيل
-- ---------------------------------------------------------------------------
/**
 * كل إجازة معتمدة انتهت قبل p_cutoff ولم يُسجَّل رجوعها تُعدّ راجعة في اليوم
 * التالي لنهايتها. بدون هذا تظهر كل الإجازات المنتهية منذ بدء الموديول
 * «متأخرة» يوم التفعيل. داخلية: لا يستدعيها إلا هذا الترحيل.
 */
CREATE OR REPLACE FUNCTION public.backfill_leave_returns(p_cutoff date)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.leave_requests
  SET returned_on        = end_date + 1,
      return_recorded_by = NULL,
      return_recorded_at = now(),
      return_note        = 'سُجّلت تلقائياً عند تفعيل متابعة العودة'
  WHERE status = 'approved'
    AND returned_on IS NULL
    AND end_date < p_cutoff;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.backfill_leave_returns(date) FROM PUBLIC, anon, authenticated, service_role;

SELECT public.backfill_leave_returns(current_date);

-- ---------------------------------------------------------------------------
-- أعمدة العودة لا تُكتب إلا عبر record_leave_return
-- ---------------------------------------------------------------------------
/**
 * leaves.write يملك UPDATE على الجدول، فبدون هذا يستطيع PATCH مباشر من
 * PostgREST أن يسجّل عودة لطلب معلّق، أو بتاريخ مستقبلي، أو باسم غيره في
 * return_recorded_by. النمط نفسه في leave_requests_guard_transition: علم محلي
 * للمعاملة لا يضبطه إلا الـRPC، ويُقيَّد authenticated/anon فقط.
 */
CREATE OR REPLACE FUNCTION public.leave_requests_guard_return()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon')
     OR COALESCE(current_setting('wasla.leave_return', true), '') = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.returned_on IS NOT NULL OR NEW.return_recorded_by IS NOT NULL
       OR NEW.return_recorded_at IS NOT NULL OR NEW.return_note IS NOT NULL THEN
      RAISE EXCEPTION 'المباشرة تُسجَّل عبر record_leave_return فقط'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.returned_on        IS DISTINCT FROM OLD.returned_on
     OR NEW.return_recorded_by IS DISTINCT FROM OLD.return_recorded_by
     OR NEW.return_recorded_at IS DISTINCT FROM OLD.return_recorded_at
     OR NEW.return_note        IS DISTINCT FROM OLD.return_note THEN
    RAISE EXCEPTION 'المباشرة تُسجَّل عبر record_leave_return فقط'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leave_requests_guard_return ON public.leave_requests;
CREATE TRIGGER trg_leave_requests_guard_return
  BEFORE INSERT OR UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.leave_requests_guard_return();

-- ---------------------------------------------------------------------------
-- تسجيل المباشرة (أو التراجع عنها)
-- ---------------------------------------------------------------------------
/**
 * p_returned_on = NULL تراجعٌ عن مباشرة سُجّلت خطأً: تعود الأعمدة الأربعة NULL.
 * SECURITY INVOKER: التعديل يمر بسياسة UPDATE القائمة على leaves.write، والفحص
 * الصريح أولاً يعطي رسالة واضحة بدل «0 صفوف».
 */
CREATE OR REPLACE FUNCTION public.record_leave_return(
  p_request_id  uuid,
  p_returned_on date,
  p_note        text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_req public.leave_requests%ROWTYPE;
  -- يوم الرياض لا يوم UTC: مشرف الوردية الليلية يسجّل «اليوم» بعد منتصف الليل.
  v_today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  IF NOT public.has_permission('leaves', 'write') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تسجيل المباشرة'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status <> 'approved' THEN
    RAISE EXCEPTION 'لا تُسجَّل المباشرة إلا لإجازة معتمدة';
  END IF;
  IF p_returned_on IS NOT NULL
     AND (p_returned_on < v_req.start_date OR p_returned_on > v_today) THEN
    RAISE EXCEPTION 'تاريخ المباشرة يجب أن يكون بين بداية الإجازة واليوم';
  END IF;

  PERFORM set_config('wasla.leave_return', 'on', true);
  UPDATE public.leave_requests
  SET returned_on        = p_returned_on,
      return_recorded_by = CASE WHEN p_returned_on IS NULL THEN NULL ELSE auth.uid() END,
      return_recorded_at = CASE WHEN p_returned_on IS NULL THEN NULL ELSE now() END,
      return_note        = CASE WHEN p_returned_on IS NULL THEN NULL ELSE NULLIF(btrim(p_note), '') END,
      updated_at         = now()
  WHERE id = p_request_id;
  PERFORM set_config('wasla.leave_return', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION public.record_leave_return(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_leave_return(uuid, date, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- alerts_page_data_rpc + leave_returns
-- ---------------------------------------------------------------------------
-- منسوخة حرفياً من 20260913055054_batch_alerts_page_data.sql مع إضافة المفتاح
-- leave_returns فقط. المسافر بإجازة طويلة يدخل أيضاً إن قاربت تأشيرته الانتهاء.
CREATE OR REPLACE FUNCTION public.alerts_page_data_rpc(
  p_expiry_horizon date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'employees', COALESCE((
      SELECT jsonb_agg(to_jsonb(employee_rows))
      FROM (
        SELECT
          e.id,
          e.name,
          e.commercial_record,
          e.residency_expiry,
          e.probation_end_date,
          e.health_insurance_expiry,
          e.license_expiry,
          e.sponsorship_status,
          e.status
        FROM public.employees AS e
        WHERE e.status = 'active'
          AND (
            e.residency_expiry <= p_expiry_horizon
            OR e.probation_end_date <= p_expiry_horizon
            OR e.health_insurance_expiry <= p_expiry_horizon
            OR e.license_expiry <= p_expiry_horizon
          )
      ) AS employee_rows
    ), '[]'::jsonb),
    'vehicles', COALESCE((
      SELECT jsonb_agg(to_jsonb(vehicle_rows))
      FROM (
        SELECT v.id, v.plate_number, v.insurance_expiry, v.authorization_expiry
        FROM public.vehicles AS v
        WHERE v.status IN ('active', 'maintenance', 'rental')
          AND (
            v.insurance_expiry <= p_expiry_horizon
            OR v.authorization_expiry <= p_expiry_horizon
          )
      ) AS vehicle_rows
    ), '[]'::jsonb),
    'platform_accounts', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', pa.id,
          'account_username', pa.account_username,
          'iqama_expiry_date', pa.iqama_expiry_date,
          'app_id', pa.app_id,
          'apps', CASE
            WHEN a.id IS NULL THEN NULL
            ELSE jsonb_build_object('name', a.name)
          END
        )
      )
      FROM public.platform_accounts AS pa
      LEFT JOIN public.apps AS a ON a.id = pa.app_id
      WHERE pa.status = 'active'
        AND pa.iqama_expiry_date IS NOT NULL
        AND pa.iqama_expiry_date <= p_expiry_horizon
    ), '[]'::jsonb),
    'alerts', COALESCE((
      SELECT jsonb_agg(to_jsonb(alert_rows) ORDER BY alert_rows.created_at DESC)
      FROM (
        SELECT
          al.id,
          al.type,
          al.due_date,
          al.is_resolved,
          al.message,
          al.details,
          al.entity_id,
          al.entity_type,
          al.source_key,
          al.status,
          al.assigned_to,
          al.estimated_cost,
          al.resolution_note,
          al.snoozed_until,
          CASE
            WHEN p.id IS NULL THEN NULL
            ELSE jsonb_build_object('name', p.name, 'email', p.email)
          END AS assigned_profile,
          al.created_at
        FROM public.alerts AS al
        LEFT JOIN public.profiles AS p ON p.id = al.assigned_to
        ORDER BY al.created_at DESC
        LIMIT 500
      ) AS alert_rows
    ), '[]'::jsonb),
    'commercial_records', COALESCE((
      SELECT jsonb_agg(to_jsonb(commercial_record_rows))
      FROM (
        SELECT cr.name, cr.residency_renewal_monthly_cost, cr.residency_renewal_cost_period
        FROM public.commercial_records AS cr
      ) AS commercial_record_rows
    ), '[]'::jsonb),
    'rental_vehicles', COALESCE((
      SELECT jsonb_agg(to_jsonb(rental_vehicle_rows))
      FROM (
        SELECT v.id, v.plate_number, v.rental_start_date, v.rental_monthly_amount, v.status
        FROM public.vehicles AS v
        WHERE v.status = 'rental'
          AND v.rental_start_date IS NOT NULL
      ) AS rental_vehicle_rows
    ), '[]'::jsonb),
    'leave_returns', COALESCE((
      SELECT jsonb_agg(to_jsonb(leave_rows))
      FROM (
        SELECT
          lr.id,
          lr.employee_id,
          e.name AS employee_name,
          lr.start_date,
          lr.end_date,
          lr.is_travel,
          lr.exit_reentry_visa_expiry
        FROM public.leave_requests AS lr
        JOIN public.employees AS e ON e.id = lr.employee_id
        WHERE lr.status = 'approved'
          AND lr.returned_on IS NULL
          AND e.status = 'active'
          AND (
            -- مرشّح تقريبي بيوم الرياض؛ القواعد الدقيقة في alertsBuilder/leaveAbsence.
            lr.end_date < (now() AT TIME ZONE 'Asia/Riyadh')::date + 7
            OR (lr.is_travel AND lr.exit_reentry_visa_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date + 14)
          )
      ) AS leave_rows
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.alerts_page_data_rpc(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alerts_page_data_rpc(date) TO authenticated, service_role;

COMMENT ON FUNCTION public.alerts_page_data_rpc(date) IS
  'Returns all alert-page source rows in one RLS-respecting request.';

COMMIT;
