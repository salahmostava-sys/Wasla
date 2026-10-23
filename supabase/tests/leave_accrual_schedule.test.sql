BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT no_plan();

-- Fresh baseline replays have no active leave policy; this scenario owns its rate.
UPDATE public.leave_policies SET is_active = false WHERE is_active;
INSERT INTO public.leave_policies(name, days_before_threshold, days_after_threshold, is_active)
VALUES ('Accrual test policy', 21, 30, true);

SELECT has_function('public', 'backfill_leave_accrual', ARRAY['date'], 'backfill function exists');
SELECT ok(NOT has_function_privilege('anon', 'public.backfill_leave_accrual(date)', 'EXECUTE'), 'anonymous callers cannot post accruals');
SELECT ok(NOT has_function_privilege('authenticated', 'public.backfill_leave_accrual(date)', 'EXECUTE'), 'signed-in users cannot post accruals');
SELECT ok(NOT has_function_privilege('authenticated', 'public.accrue_monthly_leave(date)', 'EXECUTE'), 'signed-in users cannot run the monthly accrual');
SELECT ok(EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'accrue-monthly-leave' AND schedule = '10 0 1 * *'), 'monthly accrual is scheduled');

INSERT INTO public.employees(id, name, status, join_date) VALUES
 ('1ea70000-0000-4000-8000-000000000001', 'Accrual rider', 'active', '2030-01-15');

SELECT is(
  (SELECT count(*)::integer FROM public.leave_ledger WHERE employee_id = '1ea70000-0000-4000-8000-000000000001' AND source = 'accrual'),
  0, 'fixture starts without accruals');

SELECT ok(public.backfill_leave_accrual('2030-06-20') >= 5, 'backfill posts the missing months');
SELECT is(
  (SELECT array_agg(entry_date::text ORDER BY entry_date) FROM public.leave_ledger WHERE employee_id = '1ea70000-0000-4000-8000-000000000001' AND source = 'accrual'),
  ARRAY['2030-02-01','2030-03-01','2030-04-01','2030-05-01','2030-06-01'],
  'one accrual per month, starting the first month after joining');
SELECT is(
  (SELECT accrued_days FROM public.leave_balances WHERE employee_id = '1ea70000-0000-4000-8000-000000000001'),
  8.75::numeric,
  'balance reflects five months at the policy rate');

SELECT is(public.backfill_leave_accrual('2030-06-20'), 0, 'running the backfill again adds nothing');

SELECT * FROM finish();
ROLLBACK;
