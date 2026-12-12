BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT plan(9);

SELECT throws_ok(
  $$INSERT INTO public.apps (name, work_type, track_hours, monthly_hours_target)
    VALUES ('hours test orders app', 'orders', true, 260)$$,
  '23514', NULL, 'track_hours is only allowed on shift apps'
);
SELECT throws_ok(
  $$INSERT INTO public.apps (name, work_type, track_hours)
    VALUES ('hours test no target', 'shift', true)$$,
  '23514', NULL, 'an hours app needs a monthly target'
);
SELECT throws_ok(
  $$INSERT INTO public.apps (name, work_type, track_hours, monthly_hours_target)
    VALUES ('hours test huge target', 'shift', true, 745)$$,
  '23514', NULL, 'monthly target cannot exceed the hours in a month'
);
SELECT throws_ok(
  $$INSERT INTO public.apps (name, work_type, track_hours, monthly_hours_target, default_shift_hours)
    VALUES ('hours test long day', 'shift', true, 260, 25)$$,
  '23514', NULL, 'default shift hours cannot exceed 24'
);
SELECT lives_ok(
  $$INSERT INTO public.apps (name, work_type, track_hours, monthly_hours_target, default_shift_hours)
    VALUES ('hours test valid', 'shift', true, 260, 10)$$,
  'a shift app with a 260-hour target and 10-hour day is valid'
);
SELECT throws_ok(
  $$INSERT INTO public.apps (name, work_type, monthly_hours_target)
    VALUES ('hours test stray target', 'shift', 260)$$,
  '23514', NULL, 'a non-hours app cannot carry a monthly hours target'
);
SELECT lives_ok(
  $$INSERT INTO public.salary_schemes (name, scheme_type, contract_rule)
    VALUES ('hours test scheme', 'hours_target',
      '{"targetSalary":2100,"extraRate":8,"shortfallMode":"hourly","shortfallRate":6}')$$,
  'a valid hours_target scheme is accepted'
);
SELECT throws_ok(
  $$INSERT INTO public.salary_schemes (name, scheme_type, contract_rule)
    VALUES ('hours test deduct no rate', 'hours_target',
      '{"targetSalary":2100,"extraRate":8,"shortfallMode":"deduct"}')$$,
  '23514', NULL, 'hours_target deduct mode needs a shortfall rate'
);
SELECT throws_ok(
  $$INSERT INTO public.salary_schemes (name, scheme_type, target_orders, contract_rule)
    VALUES ('hours test with orders target', 'hours_target', 10,
      '{"targetSalary":2100,"extraRate":8,"shortfallMode":"prorate"}')$$,
  '23514', NULL, 'hours_target rejects an orders target'
);

SELECT * FROM finish();
ROLLBACK;
