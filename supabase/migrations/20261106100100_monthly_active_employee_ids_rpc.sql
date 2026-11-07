-- Performance audit H2: the employees and orders pages built the month's
-- "active employee" id sets by paging every month row of daily_orders,
-- daily_shifts, attendance and salary_records into the browser (1000 rows per
-- request) only to keep the distinct employee_id values.
--
-- get_monthly_active_employee_ids returns the same two sets in one call:
--   employee_ids        distinct employee_id with a row in any of the four sources
--   order_employee_ids  distinct employee_id with a daily_orders row
-- The month filters are the ones the client used: date between the first and last
-- day of the month for daily_orders / daily_shifts / attendance, and
-- month_year = p_month_year for salary_records.
--
-- SECURITY INVOKER: every source table's RLS applies to the caller exactly as it
-- did for the client-side reads, so a caller sees the same ids as before. The
-- result is one jsonb value (not a row set) so PostgREST's max-rows cap cannot
-- truncate it.
--
-- The client keeps its paging path as a fallback while this function is absent
-- (PGRST202 / 42883), so the app works before and after this migration.
-- Rollback: DROP FUNCTION IF EXISTS public.get_monthly_active_employee_ids(text);

CREATE OR REPLACE FUNCTION public.get_monthly_active_employee_ids(p_month_year text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_start date;
  v_end   date;
BEGIN
  IF p_month_year IS NULL OR p_month_year !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'p_month_year must be YYYY-MM'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  v_start := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end   := (v_start + interval '1 month' - interval '1 day')::date;

  RETURN (
    WITH order_ids AS (
      SELECT DISTINCT o.employee_id
      FROM public.daily_orders AS o
      WHERE o.date BETWEEN v_start AND v_end
        AND o.employee_id IS NOT NULL
    ),
    all_ids AS (
      SELECT employee_id FROM order_ids
      UNION
      SELECT s.employee_id
      FROM public.daily_shifts AS s
      WHERE s.date BETWEEN v_start AND v_end
        AND s.employee_id IS NOT NULL
      UNION
      SELECT a.employee_id
      FROM public.attendance AS a
      WHERE a.date BETWEEN v_start AND v_end
        AND a.employee_id IS NOT NULL
      UNION
      SELECT r.employee_id
      FROM public.salary_records AS r
      WHERE r.month_year = p_month_year
        AND r.employee_id IS NOT NULL
    )
    SELECT jsonb_build_object(
      'employee_ids',
      COALESCE((SELECT jsonb_agg(employee_id ORDER BY employee_id) FROM all_ids), '[]'::jsonb),
      'order_employee_ids',
      COALESCE((SELECT jsonb_agg(employee_id ORDER BY employee_id) FROM order_ids), '[]'::jsonb)
    )
  );
END;
$$;

COMMENT ON FUNCTION public.get_monthly_active_employee_ids(text) IS
'Distinct employee ids active in a month (orders, shifts, attendance, salary records) and the order-only subset. SECURITY INVOKER: source-table RLS applies.';

REVOKE ALL ON FUNCTION public.get_monthly_active_employee_ids(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_monthly_active_employee_ids(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
