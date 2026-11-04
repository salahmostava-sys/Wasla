-- The two attendance helpers are internal (reconciliation_baseline asserts that no API
-- role may execute them), yet approve_leave_request / cancel_leave_request were
-- SECURITY INVOKER and called them as the signed-in user. Production only worked because
-- its default Supabase ACL lets authenticated execute them; a database rebuilt from the
-- migrations failed with "permission denied for function apply_leave_to_attendance".
-- Left that way, any attendance writer could also call the helper directly with any
-- request id (it checks no status) and rewrite attendance.
--
-- Fix: approve and cancel become SECURITY DEFINER and are the only callers; both keep their
-- explicit has_permission check (leaves.approve / leaves.write) as the first statement and
-- auth.uid() still comes from the request JWT. The helpers lose every API-role EXECUTE.
-- Side effect: approving no longer needs attendance write rights of its own.
-- The bodies below are the current ones from 20261104130000 with only SECURITY DEFINER added.
-- reject_leave_request does not touch attendance and stays SECURITY INVOKER.

CREATE OR REPLACE FUNCTION public.approve_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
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
    PERFORM pg_advisory_xact_lock(hashtext('leave_ledger:' || v_req.employee_id::text));
    PERFORM set_config('wasla.leave_ledger_write', 'on', true);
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
    PERFORM set_config('wasla.leave_ledger_write', 'off', true);
  END IF;

  PERFORM public.apply_leave_to_attendance(p_request_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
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
    PERFORM pg_advisory_xact_lock(hashtext('leave_ledger:' || v_req.employee_id::text));
    PERFORM set_config('wasla.leave_ledger_write', 'on', true);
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
    PERFORM set_config('wasla.leave_ledger_write', 'off', true);
  END IF;

  PERFORM public.revoke_leave_from_attendance(p_request_id);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_leave_to_attendance(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.revoke_leave_from_attendance(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.approve_leave_request(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_leave_request(uuid, text)  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_leave_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_leave_request(uuid, text)  TO authenticated;

NOTIFY pgrst, 'reload schema';
