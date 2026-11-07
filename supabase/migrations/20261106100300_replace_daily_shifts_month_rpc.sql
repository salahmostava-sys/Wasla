-- Performance audit C1 (data loss): saving the shifts grid deleted every
-- daily_shifts row of the month for the shift app, then re-inserted the grid rows
-- in separate requests. A failure between the two requests (network, one bad chunk,
-- a closed tab) left the month partly or completely erased.
--
-- replace_daily_shifts_month_for_app does the same delete + upsert in one
-- transaction: either the whole month is replaced or nothing changes.
--
-- Semantics match the client's two-step path:
--   1. DELETE daily_shifts WHERE app_id = p_app_id AND date in the month
--   2. INSERT the rows, ON CONFLICT (employee_id, app_id, date) DO UPDATE
--      hours_worked / notes (the client used upsert with the same conflict key)
-- Every row must belong to p_app_id and to p_month_year; anything else is rejected
-- before any write, so the function cannot touch another app or month.
-- p_rows: jsonb array of {employee_id, date, hours_worked, notes?[, app_id]}.
--
-- SECURITY INVOKER: daily_shifts RLS (orders write) and every existing trigger
-- (orders/shifts overlap check, updated_at, business activity audit) apply to the
-- caller exactly as for the client requests. daily_shifts has no locked-month guard
-- today (only daily_orders does) and this function does not add one.
-- A transaction-scoped advisory lock per app + month serialises two concurrent saves
-- of the same grid, so the later save wins whole instead of interleaving.
--
-- The client keeps the two-step path as a fallback while this function is absent
-- (PGRST202 / 42883).
-- Rollback: DROP FUNCTION IF EXISTS public.replace_daily_shifts_month_for_app(text, uuid, jsonb);

CREATE OR REPLACE FUNCTION public.replace_daily_shifts_month_for_app(
  p_month_year text,
  p_app_id     uuid,
  p_rows       jsonb
)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_start   date;
  v_end     date;
  v_invalid integer;
  v_saved   integer;
BEGIN
  IF p_month_year IS NULL OR p_month_year !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'p_month_year must be YYYY-MM'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_app_id IS NULL THEN
    RAISE EXCEPTION 'p_app_id is required'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_start := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end   := (v_start + interval '1 month' - interval '1 day')::date;

  SELECT count(*) INTO v_invalid
  FROM jsonb_to_recordset(p_rows) AS r(employee_id uuid, app_id uuid, date date, hours_worked numeric)
  WHERE r.employee_id IS NULL
     OR r.date IS NULL
     OR r.hours_worked IS NULL
     OR r.date < v_start
     OR r.date > v_end
     OR (r.app_id IS NOT NULL AND r.app_id <> p_app_id);
  IF v_invalid > 0 THEN
    RAISE EXCEPTION '% shift row(s) are outside month % / app % or miss employee_id, date or hours_worked',
      v_invalid, p_month_year, p_app_id
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended('wasla-shift-month:' || p_app_id::text || ':' || p_month_year, 0)
  );

  DELETE FROM public.daily_shifts
  WHERE app_id = p_app_id
    AND date BETWEEN v_start AND v_end;

  INSERT INTO public.daily_shifts (employee_id, app_id, date, hours_worked, notes)
  SELECT r.employee_id, p_app_id, r.date, r.hours_worked, r.notes
  FROM jsonb_to_recordset(p_rows) AS r(employee_id uuid, date date, hours_worked numeric, notes text)
  ON CONFLICT (employee_id, app_id, date) DO UPDATE
    SET hours_worked = EXCLUDED.hours_worked,
        notes        = EXCLUDED.notes;
  GET DIAGNOSTICS v_saved = ROW_COUNT;

  RETURN v_saved;
END;
$$;

COMMENT ON FUNCTION public.replace_daily_shifts_month_for_app(text, uuid, jsonb) IS
'Atomically replaces one app''s daily_shifts for a month (delete + upsert in one transaction). SECURITY INVOKER: daily_shifts RLS and triggers apply.';

REVOKE ALL ON FUNCTION public.replace_daily_shifts_month_for_app(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_daily_shifts_month_for_app(text, uuid, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
