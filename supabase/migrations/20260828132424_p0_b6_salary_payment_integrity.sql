BEGIN;

-- B6 keeps calculation lifecycle separate from the durable payment lifecycle.
-- Existing rows intentionally remain unpaid/unknown; no historical payment state
-- is inferred from calc_status or current installment status.
ALTER TABLE public.salary_records
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS paid_by uuid REFERENCES auth.users(id);

ALTER TABLE public.salary_records
  DROP CONSTRAINT IF EXISTS salary_records_payment_metadata_check,
  DROP CONSTRAINT IF EXISTS salary_records_paid_requires_approval;

ALTER TABLE public.salary_records
  ADD CONSTRAINT salary_records_payment_metadata_check
    CHECK ((paid_at IS NULL) = (paid_by IS NULL)),
  ADD CONSTRAINT salary_records_paid_requires_approval
    CHECK (paid_at IS NULL OR is_approved);

COMMENT ON COLUMN public.salary_records.paid_at IS
  'Authoritative salary payment time. NULL means the approved salary has not been paid.';
COMMENT ON COLUMN public.salary_records.paid_by IS
  'Authoritative auth.users actor who completed the salary payment.';

-- Approved salaries remain immutable except for the one-way payment transition
-- performed by the payment RPC. Generic table updates, calculation upserts, and
-- unapproval cannot write or clear payment metadata.
CREATE OR REPLACE FUNCTION public.protect_approved_salary_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_approval_actor text := current_setting('wasla.salary_approval_actor', true);
  v_unapproval_actor text := current_setting('wasla.salary_unapproval_actor', true);
  v_payment_actor text := current_setting('wasla.salary_payment_actor', true);
  v_payment_function_owner name := pg_get_userbyid(
    (
      SELECT proowner
      FROM pg_catalog.pg_proc
      WHERE oid = 'private.mark_salary_paid(uuid)'::regprocedure
    )
  );
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_approved THEN
      RAISE EXCEPTION 'Approved salary records cannot be deleted; unapprove the record first'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_approved
      AND (v_actor IS NULL OR v_approval_actor IS DISTINCT FROM v_actor::text)
    THEN
      RAISE EXCEPTION 'Salary approval transitions must use the approval endpoint'
        USING ERRCODE = '42501';
    END IF;

    IF NOT NEW.is_approved
      AND (NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL)
    THEN
      RAISE EXCEPTION 'Pending salary records cannot contain approval metadata'
        USING ERRCODE = '55000';
    END IF;

    RETURN NEW;
  END IF;

  IF OLD.is_approved THEN
    IF OLD.paid_at IS NOT NULL THEN
      IF NOT NEW.is_approved
        OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
        OR NEW.paid_by IS DISTINCT FROM OLD.paid_by
      THEN
        RAISE EXCEPTION 'Paid salary records cannot be modified or reversed'
          USING ERRCODE = '55000';
      END IF;

      IF (
        to_jsonb(NEW) - ARRAY['updated_at', 'updated_by', 'version']
      ) IS DISTINCT FROM (
        to_jsonb(OLD) - ARRAY['updated_at', 'updated_by', 'version']
      ) THEN
        RAISE EXCEPTION 'Paid salary records cannot be modified or reversed'
          USING ERRCODE = '55000';
      END IF;

      RETURN NEW;
    END IF;

    IF NEW.is_approved THEN
      IF current_user IS DISTINCT FROM v_payment_function_owner
        OR v_actor IS NULL
        OR v_payment_actor IS DISTINCT FROM v_actor::text
      THEN
        RAISE EXCEPTION 'Approved salary records cannot be modified; unapprove the record first'
          USING ERRCODE = '55000';
      END IF;

      IF NEW.paid_at IS NULL OR NEW.paid_by IS DISTINCT FROM v_actor THEN
        RAISE EXCEPTION 'Salary payment metadata is invalid'
          USING ERRCODE = '55000';
      END IF;

      IF (
        to_jsonb(NEW) - ARRAY[
          'paid_at',
          'paid_by',
          'updated_at',
          'updated_by',
          'version'
        ]
      ) IS DISTINCT FROM (
        to_jsonb(OLD) - ARRAY[
          'paid_at',
          'paid_by',
          'updated_at',
          'updated_by',
          'version'
        ]
      ) THEN
        RAISE EXCEPTION 'Payment cannot change approved salary amounts or identity'
          USING ERRCODE = '55000';
      END IF;

      RETURN NEW;
    END IF;

    IF v_actor IS NULL OR v_unapproval_actor IS DISTINCT FROM v_actor::text THEN
      RAISE EXCEPTION 'Salary unapproval transitions must use the approval endpoint'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.sheet_snapshot IS NOT NULL THEN
      RAISE EXCEPTION 'Unapproval must clear the approved salary snapshot'
        USING ERRCODE = '55000';
    END IF;

    IF (
      to_jsonb(NEW) - ARRAY[
        'is_approved',
        'approved_by',
        'approved_at',
        'sheet_snapshot',
        'updated_at',
        'updated_by',
        'version'
      ]
    ) IS DISTINCT FROM (
      to_jsonb(OLD) - ARRAY[
        'is_approved',
        'approved_by',
        'approved_at',
        'sheet_snapshot',
        'updated_at',
        'updated_by',
        'version'
      ]
    ) THEN
      RAISE EXCEPTION 'Unapproval cannot change salary amounts or employee identity'
        USING ERRCODE = '55000';
    END IF;

    NEW.approved_by := NULL;
    NEW.approved_at := NULL;
    NEW.sheet_snapshot := NULL;
  ELSIF NEW.is_approved THEN
    IF v_actor IS NULL OR v_approval_actor IS DISTINCT FROM v_actor::text THEN
      RAISE EXCEPTION 'Salary approval transitions must use the approval endpoint'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'Pending salary records cannot contain approval metadata'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_approved_salary_record()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS protect_approved_salary_record
  ON public.salary_records;
CREATE TRIGGER protect_approved_salary_record
  BEFORE INSERT OR UPDATE OR DELETE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_approved_salary_record();

-- Ensure the existing audit architecture captures the payment UPDATE exactly
-- once. Replacing the trigger is idempotent and avoids adding a second payment
-- event when a deployed database already has the general UPDATE audit trigger.
DROP TRIGGER IF EXISTS audit_salary_records ON public.salary_records;
CREATE TRIGGER audit_salary_records
  AFTER INSERT OR UPDATE OR DELETE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.log_audit_event();

CREATE OR REPLACE FUNCTION private.mark_salary_paid(p_salary_id uuid)
RETURNS TABLE (
  salary_id uuid,
  employee_id uuid,
  month_year text,
  payment_state text,
  paid_at timestamptz,
  paid_by uuid,
  already_paid boolean,
  settled_installment_ids uuid[]
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_salary public.salary_records%ROWTYPE;
  v_snapshot jsonb;
  v_installment_ids uuid[] := ARRAY[]::uuid[];
  v_affected_advance_ids uuid[] := ARRAY[]::uuid[];
  v_distinct_id_count bigint := 0;
  v_found_count bigint := 0;
  v_expected_count integer := 0;
  v_installment_total numeric := 0;
  v_now timestamptz;
  v_installment record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to pay a salary'
      USING ERRCODE = '42501';
  END IF;

  IF NOT private.has_permission('salary', 'approve') THEN
    RAISE EXCEPTION 'Salary payment permission is required'
      USING ERRCODE = '42501';
  END IF;

  IF p_salary_id IS NULL THEN
    RAISE EXCEPTION 'A salary record is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT salary.*
  INTO v_salary
  FROM public.salary_records AS salary
  WHERE salary.id = p_salary_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salary record not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_salary.is_approved THEN
    RAISE EXCEPTION 'Only approved salary records can be paid'
      USING ERRCODE = '55000';
  END IF;

  IF v_salary.paid_at IS NOT NULL THEN
    RETURN QUERY
    SELECT
      v_salary.id,
      v_salary.employee_id,
      v_salary.month_year,
      'paid'::text,
      v_salary.paid_at,
      v_salary.paid_by,
      true,
      ARRAY[]::uuid[];
    RETURN;
  END IF;

  IF v_salary.paid_by IS NOT NULL THEN
    RAISE EXCEPTION 'Salary payment state is invalid'
      USING ERRCODE = '55000';
  END IF;

  v_snapshot := COALESCE(v_salary.sheet_snapshot, '{}'::jsonb);
  IF v_snapshot ? 'advanceInstallmentIds' THEN
    IF jsonb_typeof(v_snapshot -> 'advanceInstallmentIds') <> 'array' THEN
      RAISE EXCEPTION 'Approved salary installment identity is invalid'
        USING ERRCODE = '55000';
    END IF;

    IF jsonb_array_length(v_snapshot -> 'advanceInstallmentIds') > 0 THEN
      IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(v_snapshot -> 'advanceInstallmentIds') AS item(value)
        WHERE value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      ) THEN
        RAISE EXCEPTION 'Approved salary installment identity is invalid'
          USING ERRCODE = '55000';
      END IF;
    END IF;

    SELECT
      COALESCE(
        array_agg(item.value::uuid ORDER BY item.ordinality),
        ARRAY[]::uuid[]
      ),
      COUNT(DISTINCT item.value)
    INTO v_installment_ids, v_distinct_id_count
    FROM jsonb_array_elements_text(v_snapshot -> 'advanceInstallmentIds')
      WITH ORDINALITY AS item(value, ordinality);

    IF jsonb_array_length(v_snapshot -> 'advanceInstallmentIds') <> v_distinct_id_count THEN
      RAISE EXCEPTION 'Approved salary installment identity contains duplicates'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  v_expected_count := cardinality(v_installment_ids);
  IF v_salary.advance_deduction > 0 AND v_expected_count = 0 THEN
    RAISE EXCEPTION 'Approved salary installment identity is unavailable'
      USING ERRCODE = '55000';
  END IF;
  IF v_salary.advance_deduction = 0 AND v_expected_count > 0 THEN
    RAISE EXCEPTION 'Approved salary installment identity does not match the salary deduction'
      USING ERRCODE = '55000';
  END IF;

  -- Lock parent advances first in a deterministic order. This prevents two
  -- salary payments for different months from deadlocking on one advance.
  IF v_expected_count > 0 THEN
    SELECT
      COUNT(*),
      COALESCE(SUM(installment.amount), 0),
      COALESCE(
        array_agg(DISTINCT advance.id ORDER BY advance.id),
        ARRAY[]::uuid[]
      )
    INTO v_found_count, v_installment_total, v_affected_advance_ids
    FROM public.advance_installments AS installment
    JOIN public.advances AS advance
      ON advance.id = installment.advance_id
    WHERE installment.id = ANY(v_installment_ids)
      AND advance.employee_id = v_salary.employee_id;

    IF v_found_count <> v_expected_count
      OR v_installment_total IS DISTINCT FROM v_salary.advance_deduction
    THEN
      RAISE EXCEPTION 'Approved salary installment identity does not match the approved salary'
        USING ERRCODE = '55000';
    END IF;

    PERFORM 1
    FROM public.advances AS advance
    WHERE advance.id = ANY(v_affected_advance_ids)
    ORDER BY advance.id
    FOR UPDATE;

    v_found_count := 0;
    v_installment_total := 0;
    v_affected_advance_ids := ARRAY[]::uuid[];
    FOR v_installment IN
      SELECT
        installment.id,
        installment.advance_id,
        installment.month_year,
        installment.amount,
        installment.status
      FROM public.advance_installments AS installment
      JOIN public.advances AS advance
        ON advance.id = installment.advance_id
      WHERE installment.id = ANY(v_installment_ids)
        AND advance.employee_id = v_salary.employee_id
      ORDER BY installment.id
      FOR UPDATE OF installment
    LOOP
      v_found_count := v_found_count + 1;
      v_installment_total := v_installment_total + v_installment.amount;

      IF v_installment.month_year IS DISTINCT FROM v_salary.month_year
        OR v_installment.status::text NOT IN ('pending', 'deferred', 'deducted')
      THEN
        RAISE EXCEPTION 'Approved salary installment changed before payment'
          USING ERRCODE = '40001';
      END IF;

      IF NOT v_installment.advance_id = ANY(v_affected_advance_ids) THEN
        v_affected_advance_ids := array_append(
          v_affected_advance_ids,
          v_installment.advance_id
        );
      END IF;
    END LOOP;

    IF v_found_count <> v_expected_count
      OR v_installment_total IS DISTINCT FROM v_salary.advance_deduction
    THEN
      RAISE EXCEPTION 'Approved salary installment changed before payment'
        USING ERRCODE = '40001';
    END IF;
  END IF;

  v_now := clock_timestamp();

  IF v_expected_count > 0 THEN
    UPDATE public.advance_installments AS installment
    SET status = 'deducted'::public.installment_status,
        deducted_at = v_now,
        updated_by = v_actor
    WHERE installment.id = ANY(v_installment_ids)
      AND installment.status IN (
        'pending'::public.installment_status,
        'deferred'::public.installment_status
      );

    UPDATE public.advances AS advance
    SET status = 'completed'::public.advance_status
    WHERE advance.id = ANY(v_affected_advance_ids)
      AND advance.is_written_off IS NOT TRUE
      AND advance.status IS DISTINCT FROM 'completed'::public.advance_status
      AND NOT EXISTS (
        SELECT 1
        FROM public.advance_installments AS other_installment
        WHERE other_installment.advance_id = advance.id
          AND other_installment.status <> 'deducted'::public.installment_status
      );
  END IF;

  PERFORM set_config('wasla.salary_payment_actor', v_actor::text, true);

  UPDATE public.salary_records AS salary
  SET paid_at = v_now,
      paid_by = v_actor,
      updated_by = v_actor
  WHERE salary.id = v_salary.id;

  RETURN QUERY
  SELECT
    salary.id,
    salary.employee_id,
    salary.month_year,
    'paid'::text,
    salary.paid_at,
    salary.paid_by,
    false,
    v_installment_ids
  FROM public.salary_records AS salary
  WHERE salary.id = v_salary.id;
END;
$$;

REVOKE ALL ON FUNCTION private.mark_salary_paid(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mark_salary_paid(p_salary_id uuid)
RETURNS TABLE (
  salary_id uuid,
  employee_id uuid,
  month_year text,
  payment_state text,
  paid_at timestamptz,
  paid_by uuid,
  already_paid boolean,
  settled_installment_ids uuid[]
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT *
  FROM private.mark_salary_paid(p_salary_id);
$$;

REVOKE ALL ON FUNCTION public.mark_salary_paid(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_salary_paid(uuid)
  TO authenticated;

COMMIT;
