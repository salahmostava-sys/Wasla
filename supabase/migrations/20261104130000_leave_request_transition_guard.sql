-- F-01 (docs/BUG_REPORT_2026-11-04.md): leave_requests_update lets anyone with
-- leaves.write PATCH status / deducted_days / employee_id directly, which skips
-- the leaves.approve check and the ledger entry that approve_leave_request
-- writes in the same transaction. INSERT has the same hole: leaves.write could
-- create a request that is already 'approved'.
--
-- Why a trigger and not column-level GRANT UPDATE: approve/reject/cancel are
-- SECURITY INVOKER, so they run with the caller's table privileges. Taking
-- UPDATE(status, ...) away from `authenticated` would stop the RPCs as well;
-- keeping them working would mean turning the RPCs into SECURITY DEFINER,
-- which changes how auth.uid()/RLS apply inside them. A BEFORE trigger gated
-- by a transaction-local flag leaves the RPCs' security model untouched.
-- The flag cannot be set from PostgREST: set_config is not exposed, and the
-- RPCs reset it right after their UPDATE.
--
-- Only the end-user database roles (authenticated, anon) are restricted;
-- service_role, the postgres role, migrations and pg_cron are not, so server jobs and
-- maintenance keep working. The three RPCs below are copied from their latest
-- definitions (approve/cancel: 20260810140000, reject: 20260810130000) with
-- only the two set_config lines around the status UPDATE added.

CREATE OR REPLACE FUNCTION public.leave_requests_guard_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon')
     OR COALESCE(current_setting('wasla.leave_transition', true), '') = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'طلب الإجازة الجديد يبدأ معلّقاً فقط؛ الاعتماد عبر approve_leave_request'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.reviewer_id IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.review_note IS NOT NULL THEN
      RAISE EXCEPTION 'بيانات المراجعة تُكتب عبر دوال الاعتماد والرفض فقط'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status        IS DISTINCT FROM OLD.status
     OR NEW.deducted_days IS DISTINCT FROM OLD.deducted_days
     OR NEW.employee_id   IS DISTINCT FROM OLD.employee_id THEN
    RAISE EXCEPTION 'حالة الطلب والأيام المخصومة والموظف لا تتغير إلا عبر دوال الاعتماد والرفض والإلغاء'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Once reviewed, the dates/type/days must keep agreeing with the ledger and
  -- the attendance rows the approval wrote; only descriptive fields stay editable.
  IF OLD.status <> 'pending' AND (
       NEW.start_date             IS DISTINCT FROM OLD.start_date
    OR NEW.end_date               IS DISTINCT FROM OLD.end_date
    OR NEW.leave_type_id          IS DISTINCT FROM OLD.leave_type_id
    OR NEW.calendar_days          IS DISTINCT FROM OLD.calendar_days
    OR NEW.holiday_extension_days IS DISTINCT FROM OLD.holiday_extension_days
    OR NEW.reviewer_id            IS DISTINCT FROM OLD.reviewer_id
    OR NEW.reviewed_at            IS DISTINCT FROM OLD.reviewed_at
    OR NEW.review_note            IS DISTINCT FROM OLD.review_note
  ) THEN
    RAISE EXCEPTION 'لا يُعدَّل طلب إجازة بعد مراجعته إلا في السبب وبيانات تذكرة الطيران'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leave_requests_guard_transition ON public.leave_requests;
CREATE TRIGGER trg_leave_requests_guard_transition
  BEFORE INSERT OR UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.leave_requests_guard_transition();

CREATE OR REPLACE FUNCTION public.approve_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req     public.leave_requests%ROWTYPE;
  v_affects boolean;
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية اعتماد الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن اعتماده', v_req.status;
  END IF;

  SELECT affects_balance INTO v_affects
  FROM public.leave_types WHERE id = v_req.leave_type_id;

  PERFORM set_config('wasla.leave_transition', 'on', true);
  UPDATE public.leave_requests
  SET status      = 'approved',
      reviewer_id = auth.uid(),
      review_note = p_note,
      reviewed_at = now(),
      updated_at  = now()
  WHERE id = p_request_id;
  PERFORM set_config('wasla.leave_transition', 'off', true);

  IF COALESCE(v_affects, false) AND v_req.deducted_days > 0 THEN
    INSERT INTO public.leave_ledger
      (employee_id, entry_date, days, source, ref_id, note, created_by)
    VALUES (
      v_req.employee_id,
      v_req.start_date,
      -v_req.deducted_days,
      'request',
      p_request_id,
      format('إجازة معتمدة من %s إلى %s', v_req.start_date, v_req.end_date),
      auth.uid()
    );
  END IF;

  PERFORM public.apply_leave_to_attendance(p_request_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية اعتماد الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT status INTO v_status FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن رفضه', v_status;
  END IF;

  -- الرفض لا يمس الدفتر إطلاقاً: الطلب المعلّق كان محجوزاً في الـ VIEW فقط،
  -- ولم يُقيَّد له خصم بعد. تحرير الحجز يحدث تلقائياً بخروجه من حالة pending.
  PERFORM set_config('wasla.leave_transition', 'on', true);
  UPDATE public.leave_requests
  SET status      = 'rejected',
      reviewer_id = auth.uid(),
      review_note = p_note,
      reviewed_at = now(),
      updated_at  = now()
  WHERE id = p_request_id;
  PERFORM set_config('wasla.leave_transition', 'off', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req      public.leave_requests%ROWTYPE;
  v_deducted numeric(6,2);
BEGIN
  IF NOT public.has_permission('leaves', 'write') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تعديل الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن إلغاؤه', v_req.status;
  END IF;

  PERFORM set_config('wasla.leave_transition', 'on', true);
  UPDATE public.leave_requests
  SET status     = 'cancelled',
      updated_at = now()
  WHERE id = p_request_id;
  PERFORM set_config('wasla.leave_transition', 'off', true);

  SELECT -days INTO v_deducted
  FROM public.leave_ledger
  WHERE ref_id = p_request_id AND source = 'request';

  IF v_deducted IS NOT NULL AND v_deducted <> 0 THEN
    INSERT INTO public.leave_ledger
      (employee_id, entry_date, days, source, ref_id, note, created_by)
    VALUES (
      v_req.employee_id,
      CURRENT_DATE,
      v_deducted,
      'adjustment',
      p_request_id,
      COALESCE(p_note, format('إعادة رصيد بعد إلغاء إجازة %s → %s', v_req.start_date, v_req.end_date)),
      auth.uid()
    );
  END IF;

  PERFORM public.revoke_leave_from_attendance(p_request_id);
END;
$$;
NOTIFY pgrst, 'reload schema';
