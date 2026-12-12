BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT CASE WHEN to_regprocedure('private.calculate_hours_contract_pay(numeric,numeric,jsonb)') IS NULL
  THEN 'false' ELSE 'true' END AS hours_pay_applied \gset

\if :hours_pay_applied
SELECT plan(15);

-- Routine: target 260 h, salary 2100, extra 8 SAR/h
SELECT is(private.calculate_hours_contract_pay(286, 260,
  '{"targetSalary":2100,"extraRate":8,"shortfallMode":"prorate"}'), 2308::NUMERIC,
  'hours above target are paid at the extra rate');
SELECT is(private.calculate_hours_contract_pay(240, 260,
  '{"targetSalary":2100,"extraRate":8,"shortfallMode":"prorate"}'), 1938::NUMERIC,
  'prorate pays salary x hours / target');
SELECT is(private.calculate_hours_contract_pay(240, 260,
  '{"targetSalary":2100,"extraRate":8,"shortfallMode":"deduct","shortfallRate":10}'), 1900::NUMERIC,
  'deduct removes the rate for every missing hour');
SELECT is(private.calculate_hours_contract_pay(240, 260,
  '{"targetSalary":2100,"extraRate":8,"shortfallMode":"hourly","shortfallRate":6}'), 1440::NUMERIC,
  'hourly pays every worked hour at the reduced rate');
SELECT is(private.calculate_hours_contract_pay(240, 260,
  '{"targetSalary":2100,"extraRate":8,"shortfallMode":"none"}'), 0::NUMERIC,
  'none pays nothing below target');
SELECT is(private.calculate_hours_contract_pay(0, 260,
  '{"targetSalary":2100,"extraRate":8,"shortfallMode":"hourly","shortfallRate":6}'), 0::NUMERIC,
  'no hours earns zero');
SELECT is(private.calculate_hours_contract_pay(10, 260,
  '{"targetSalary":2100,"extraRate":8,"shortfallMode":"deduct","shortfallRate":100}'), 0::NUMERIC,
  'deduct never goes below zero');
SELECT is(private.calculate_hours_contract_pay(260.5, 260,
  '{"targetSalary":2100,"extraRate":1,"shortfallMode":"prorate"}'), 2101::NUMERIC,
  'hours pay rounds halves upward');
SELECT ok(
  NOT has_function_privilege('anon', 'private.calculate_hours_contract_pay(numeric,numeric,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'private.calculate_hours_contract_pay(numeric,numeric,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'private.calculate_hours_contract_pay(numeric,numeric,jsonb)', 'EXECUTE'),
  'private.calculate_hours_contract_pay is not callable by API roles'
);

-- Fixtures: one hours scheme, one fixed 2100 scheme, three shift apps
INSERT INTO public.salary_schemes (id, name, scheme_type, contract_rule) VALUES
  ('9f000000-0000-0000-0000-000000000001', 'hours pay test', 'hours_target',
   '{"targetSalary":2100,"extraRate":8,"shortfallMode":"hourly","shortfallRate":6}');
INSERT INTO public.salary_schemes (id, name, scheme_type, monthly_amount) VALUES
  ('9f000000-0000-0000-0000-000000000002', 'hours pay fixed', 'fixed_monthly', 2100);
INSERT INTO public.apps (id, name, is_active, work_type, scheme_id, track_hours, monthly_hours_target, default_shift_hours) VALUES
  ('9f000000-0000-0000-0000-000000000011', 'hours app', true, 'shift', '9f000000-0000-0000-0000-000000000001', true, 260, 10),
  ('9f000000-0000-0000-0000-000000000012', 'plain shift app', true, 'shift', '9f000000-0000-0000-0000-000000000002', false, NULL, NULL),
  ('9f000000-0000-0000-0000-000000000013', 'hours app fixed', true, 'shift', '9f000000-0000-0000-0000-000000000002', true, 260, NULL);
INSERT INTO public.employees (id, name, status) VALUES
  ('9f000000-0000-0000-0000-000000000021', 'hours rider', 'active'),
  ('9f000000-0000-0000-0000-000000000022', 'plain shift rider', 'active'),
  ('9f000000-0000-0000-0000-000000000023', 'hours fixed rider', 'active');
INSERT INTO public.employee_apps (employee_id, app_id) VALUES
  ('9f000000-0000-0000-0000-000000000021', '9f000000-0000-0000-0000-000000000011'),
  ('9f000000-0000-0000-0000-000000000022', '9f000000-0000-0000-0000-000000000012'),
  ('9f000000-0000-0000-0000-000000000023', '9f000000-0000-0000-0000-000000000013');

-- Each rider: 20 days x 12 h, then 2 paid-leave days (-1) that add no hours
INSERT INTO public.daily_shifts (employee_id, app_id, date, hours_worked)
SELECT r.employee_id, r.app_id, DATE '2099-04-01' + s.day, 12
FROM (VALUES
  ('9f000000-0000-0000-0000-000000000021'::uuid, '9f000000-0000-0000-0000-000000000011'::uuid),
  ('9f000000-0000-0000-0000-000000000022'::uuid, '9f000000-0000-0000-0000-000000000012'::uuid),
  ('9f000000-0000-0000-0000-000000000023'::uuid, '9f000000-0000-0000-0000-000000000013'::uuid)
) AS r(employee_id, app_id)
CROSS JOIN generate_series(0, 19) AS s(day);
INSERT INTO public.daily_shifts (employee_id, app_id, date, hours_worked)
SELECT r.employee_id, r.app_id, DATE '2099-04-21' + s.day, -1
FROM (VALUES
  ('9f000000-0000-0000-0000-000000000021'::uuid, '9f000000-0000-0000-0000-000000000011'::uuid),
  ('9f000000-0000-0000-0000-000000000022'::uuid, '9f000000-0000-0000-0000-000000000012'::uuid),
  ('9f000000-0000-0000-0000-000000000023'::uuid, '9f000000-0000-0000-0000-000000000013'::uuid)
) AS r(employee_id, app_id)
CROSS JOIN generate_series(0, 1) AS s(day);

SELECT is((SELECT base_salary FROM public.calculate_employee_platform_pay('9f000000-0000-0000-0000-000000000021', '2099-04')),
  1440::NUMERIC, 'hours app on hours_target pays 240 h x 6 below target');
SELECT is((SELECT (entry ->> 'earnings')::NUMERIC
  FROM public.calculate_employee_platform_pay('9f000000-0000-0000-0000-000000000021', '2099-04')
  CROSS JOIN LATERAL jsonb_array_elements(platform_breakdown) entry
  WHERE entry ->> 'app_id' = '9f000000-0000-0000-0000-000000000011'),
  1440::NUMERIC, 'platform breakdown carries the hours pay');
SELECT is((SELECT base_salary FROM public.calculate_employee_platform_pay('9f000000-0000-0000-0000-000000000022', '2099-04')),
  1400::NUMERIC, 'plain shift app keeps the day formula (2100 / 30 x 20)');
SELECT is((SELECT base_salary FROM public.calculate_employee_platform_pay('9f000000-0000-0000-0000-000000000023', '2099-04')),
  1400::NUMERIC, 'an hours app on a fixed_monthly scheme keeps the day formula');

-- Hours settings are payroll-affecting: a signed-in user without salary scheme
-- permission cannot change them (the trigger runs before RLS-free superuser writes too).
INSERT INTO auth.users (id, email) VALUES ('9f000000-0000-4000-8000-000000000099', 'hours-no-scheme-perm@example.test');
SELECT set_config('request.jwt.claims', '{"sub":"9f000000-0000-4000-8000-000000000099","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '9f000000-0000-4000-8000-000000000099', true);
SELECT throws_ok(
  $$UPDATE public.apps SET monthly_hours_target = 250 WHERE id = '9f000000-0000-0000-0000-000000000011'$$,
  '42501', NULL, 'changing the hours target needs salary scheme permission'
);
SELECT lives_ok(
  $$UPDATE public.apps SET name = 'hours app renamed' WHERE id = '9f000000-0000-0000-0000-000000000011'$$,
  'renaming an hours app needs no salary scheme permission'
);
SELECT set_config('request.jwt.claims', '', true);
SELECT set_config('request.jwt.claim.sub', '', true);

SELECT * FROM finish();
\else
SELECT plan(1);
SELECT skip('hours pay routine is not applied yet', 1);
SELECT * FROM finish();
\endif
ROLLBACK;
