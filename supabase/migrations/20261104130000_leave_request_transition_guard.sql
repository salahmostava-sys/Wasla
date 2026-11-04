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

-- ---------------------------------------------------------------------------
-- F-03 / F-04 (same migration: approve/cancel carry both flags, so one definition)
-- ---------------------------------------------------------------------------
-- F-03 / F-04 (docs/BUG_REPORT_2026-11-04.md).
--
-- F-03: leave_ledger_insert only asked for leaves.write, with no limit on source
-- or amount, so a writer could insert +365 days as 'adjustment' and an approver
-- could then cash it out through settle_leave_balance. Now an end-user role
-- (authenticated/anon) may insert directly only an 'opening' balance of at most
-- 365 days in either direction, and only with leaves.approve (one per employee,
-- enforced by leave_ledger_opening_unique); every other source is written by the RPCs, which
-- raise the transaction-local flag 'wasla.leave_ledger_write' around their
-- INSERT. Manual corrections go through add_leave_adjustment (leaves.approve).
-- service_role, postgres, migrations and the SECURITY DEFINER accrual jobs are not
-- end-user roles and are unaffected. (Same mechanism as 20261104130000.)
--
-- F-04: settle_leave_balance read the balance and then wrote the encashment with
-- no lock, so two concurrent calls both saw the full balance and paid it twice.
-- A per-employee advisory transaction lock now serialises them; the second call
-- finds a zero balance and fails. An advisory lock is used rather than
-- SELECT ... FOR UPDATE on employees because the function is SECURITY INVOKER and
-- an approver need not hold UPDATE rights on employees.
--
-- The same per-employee advisory lock is taken by approve, cancel and
-- add_leave_adjustment before they write, so a settlement cannot interleave with them.
-- Openings need leaves.approve as well (a writer could otherwise mint up to 365 days once per employee).
-- Not changed (needs a product decision): deducted_days is still supplied by the client.
--
-- approve_leave_request / cancel_leave_request are copied from their definitions
-- in 20261104130000 and settle_leave_balance from 20260810140000, with only the
-- flag lines (and, for settle, the lock) added.

CREATE OR REPLACE FUNCTION public.leave_ledger_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon')
     OR COALESCE(current_setting('wasla.leave_ledger_write', true), '') = 'on' THEN
    RETURN NEW;
  END IF;

  -- Opening balances (one per employee, leave_ledger_opening_unique) are an import
  -- tool: bounded, and only for someone who may also approve leave.
  IF NEW.source = 'opening' AND abs(NEW.days) <= 365
     AND public.has_permission('leaves', 'approve') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'قيود الدفتر غير الافتتاحية تُسجَّل عبر دوال الإجازات فقط'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_leave_ledger_guard_insert ON public.leave_ledger;
CREATE TRIGGER trg_leave_ledger_guard_insert
  BEFORE INSERT ON public.leave_ledger
  FOR EACH ROW EXECUTE FUNCTION public.leave_ledger_guard_insert();

CREATE OR REPLACE FUNCTION public.add_leave_adjustment(
  p_employee_id uuid,
  p_days        numeric,
  p_note        text
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تعديل أرصدة الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_days IS NULL OR p_days = 0 OR abs(p_days) > 365 THEN
    RAISE EXCEPTION 'عدد أيام التصحيح غير صالح';
  END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'سبب التصحيح مطلوب';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('leave_ledger:' || p_employee_id::text));
  PERFORM set_config('wasla.leave_ledger_write', 'on', true);
  INSERT INTO public.leave_ledger
    (employee_id, entry_date, days, source, note, created_by)
  VALUES (p_employee_id, CURRENT_DATE, p_days, 'adjustment', btrim(p_note), auth.uid());
  PERFORM set_config('wasla.leave_ledger_write', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION public.add_leave_adjustment(uuid, numeric, text) FROM public;
GRANT EXECUTE ON FUNCTION public.add_leave_adjustment(uuid, numeric, text) TO authenticated;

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

CREATE OR REPLACE FUNCTION public.settle_leave_balance(
  p_employee_id uuid,
  p_daily_wage  numeric,
  p_note        text DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_balance numeric(6,2);
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تصفية أرصدة الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_daily_wage IS NULL OR p_daily_wage < 0 THEN
    RAISE EXCEPTION 'الأجر اليومي غير صالح';
  END IF;

  -- Serialises settlements of one employee: without it two concurrent calls both read
  -- the same balance before either writes, and the wage is paid twice.
  PERFORM pg_advisory_xact_lock(hashtext('leave_ledger:' || p_employee_id::text));

  SELECT COALESCE(SUM(days), 0) INTO v_balance
  FROM public.leave_ledger WHERE employee_id = p_employee_id;

  -- رصيد صفر يعني لا شيء لتصفيته. رفض النداء هنا هو ما يمنع تصفية مكررة:
  -- بعد أول تصفية يصير الرصيد صفراً، فالنداء الثاني يفشل بدل أن يقيّد مبلغاً
  -- ثانياً. ويظل إعادة التوظيف ممكنة لاحقاً لأن الاستحقاق الجديد يرفع الرصيد.
  IF v_balance = 0 THEN
    RAISE EXCEPTION 'الرصيد صفر — لا يوجد ما يُصفَّى';
  END IF;

  PERFORM set_config('wasla.leave_ledger_write', 'on', true);
  INSERT INTO public.leave_ledger
    (employee_id, entry_date, days, source, note, created_by)
  VALUES (
    p_employee_id,
    CURRENT_DATE,
    -v_balance,
    'encashment',
    COALESCE(
      p_note,
      format('تصفية المادة 111: %s يوم × %s ر.س', v_balance, p_daily_wage)
    ),
    auth.uid()
  );

  PERFORM set_config('wasla.leave_ledger_write', 'off', true);

  RETURN round(v_balance * p_daily_wage, 2);
END;
$$;
NOTIFY pgrst, 'reload schema';
