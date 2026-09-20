BEGIN;

-- calculate_salary_for_month is SECURITY INVOKER and calls
-- is_salary_month_visible_employee before entering the per-employee
-- SECURITY DEFINER calculation. The visibility helper reads daily_shifts,
-- so the reviewed service-role salary path needs this single read grant.
GRANT SELECT ON TABLE public.daily_shifts TO service_role;

COMMIT;
