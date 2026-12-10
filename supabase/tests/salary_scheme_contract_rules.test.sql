BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT CASE WHEN to_regprocedure('private.calculate_salary_contract_rule(text,integer,integer,jsonb)') IS NULL
  THEN 'false' ELSE 'true' END AS contract_rules_applied \gset

\if :contract_rules_applied
SELECT plan(18);

SELECT is(private.calculate_salary_contract_rule(
  'target_salary', 300, 400, '{"targetSalary":3000,"extraRate":8,"shortfallMode":"prorate"}'
), 2250::NUMERIC, 'target salary is prorated below target');
SELECT is(private.calculate_salary_contract_rule(
  'target_salary', 300, 400, '{"targetSalary":3000,"extraRate":8,"shortfallMode":"deduct","shortfallRate":10}'
), 2000::NUMERIC, 'fixed shortfall rate is deducted');
SELECT is(private.calculate_salary_contract_rule(
  'target_salary', 450, 400, '{"targetSalary":3000,"extraRate":8,"shortfallMode":"prorate"}'
), 3400::NUMERIC, 'extra orders are paid at the configured rate');
SELECT is(private.calculate_salary_contract_rule(
  'revenue_share', 500, NULL, '{"platformRate":10,"shareMode":"percentage","companyShare":15}'
), 4250::NUMERIC, 'percentage is taken from gross order revenue');
SELECT is(private.calculate_salary_contract_rule(
  'revenue_share', 50, NULL, '{"platformRate":10,"shareMode":"fixed","companyShare":1000}'
), 0::NUMERIC, 'order earnings have a zero floor');
SELECT is(private.calculate_salary_contract_rule(
  'target_salary', 0, 400, '{"targetSalary":3000,"extraRate":8,"shortfallMode":"deduct","shortfallRate":1}'
), 0::NUMERIC, 'a month without orders earns zero under a target contract');
SELECT is(private.calculate_salary_contract_rule(
  'target_salary', 10, 0, '{"targetSalary":3000,"extraRate":8,"shortfallMode":"prorate"}'
), 0::NUMERIC, 'a zero target returns zero rather than paying extra orders');
SELECT is(private.calculate_salary_contract_rule(
  'revenue_share', 15, NULL, '{"platformRate":4.1,"shareMode":"fixed","companyShare":0}'
), 62::NUMERIC, 'contract pay rounds decimal halves upward');

SELECT ok(
  NOT has_function_privilege('anon', 'private.calculate_salary_contract_rule(text,integer,integer,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'private.calculate_salary_contract_rule(text,integer,integer,jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'private.calculate_salary_contract_rule(text,integer,integer,jsonb)', 'EXECUTE'),
  'private.calculate_salary_contract_rule is not callable by API roles'
);

SELECT throws_ok(
  $$INSERT INTO public.salary_schemes (id, name, scheme_type, monthly_amount, contract_rule)
    VALUES ('9e000000-0000-0000-0000-000000000091', 'invalid monthly_amount', 'revenue_share', 1500,
      '{"platformRate":10,"shareMode":"fixed","companyShare":500}')$$,
  '23514', NULL, 'revenue_share rejects non-null monthly_amount'
);
SELECT throws_ok(
  $$INSERT INTO public.salary_schemes (id, name, scheme_type, contract_rule)
    VALUES ('9e000000-0000-0000-0000-000000000092', 'invalid extra key', 'revenue_share',
      '{"platformRate":10,"shareMode":"fixed","companyShare":500,"targetSalary":3000}')$$,
  '23514', NULL, 'revenue_share rejects extraneous targetSalary key'
);
SELECT throws_ok(
  $$INSERT INTO public.salary_schemes (id, name, scheme_type, target_orders, contract_rule)
    VALUES ('9e000000-0000-0000-0000-000000000093', 'invalid numeric string', 'target_salary', 400,
      '{"targetSalary":"abc","extraRate":8,"shortfallMode":"prorate"}')$$,
  '23514', NULL, 'non-numeric contract_rule fields fail check constraint cleanly'
);

INSERT INTO public.salary_schemes (id, name, scheme_type, contract_rule)
VALUES ('9e000000-0000-0000-0000-000000000001', 'contract test fee', 'revenue_share',
  '{"platformRate":10,"shareMode":"fixed","companyShare":1000}');

INSERT INTO public.salary_schemes (id, name, scheme_type, target_orders, contract_rule)
VALUES ('9e000000-0000-0000-0000-000000000002', 'contract test target', 'target_salary', 400,
  '{"targetSalary":3000,"extraRate":8,"shortfallMode":"prorate"}');

INSERT INTO public.apps (id, name, is_active, work_type, scheme_id)
VALUES
  ('9e000000-0000-0000-0000-000000000011', 'contract test app 1', true, 'orders', '9e000000-0000-0000-0000-000000000001'),
  ('9e000000-0000-0000-0000-000000000012', 'contract test app 2', true, 'hybrid', '9e000000-0000-0000-0000-000000000001'),
  ('9e000000-0000-0000-0000-000000000013', 'contract test target app', true, 'orders', '9e000000-0000-0000-0000-000000000002');
INSERT INTO public.app_hybrid_rules (app_id, min_hours_for_shift, shift_rate, fallback_to_orders)
VALUES ('9e000000-0000-0000-0000-000000000012', 4.00, 100, true);
INSERT INTO public.employees (id, name, status)
VALUES
  ('9e000000-0000-0000-0000-000000000021', 'contract test rider', 'active'),
  ('9e000000-0000-0000-0000-000000000022', 'contract target rider', 'active');

-- Rider 1: 300 orders on App 1 (orders) + 2 shift days (200 SAR) + 200 fallback orders on App 2 (hybrid)
-- Combined revenue_share order earnings: 500 * 10 - 1000 = 4000 (2400 on App 1, 1600 + 200 shift = 1800 on App 2)
INSERT INTO public.daily_shifts (employee_id, app_id, date, hours_worked)
VALUES
  ('9e000000-0000-0000-0000-000000000021', '9e000000-0000-0000-0000-000000000012', DATE '2099-03-01', 8),
  ('9e000000-0000-0000-0000-000000000021', '9e000000-0000-0000-0000-000000000012', DATE '2099-03-02', 8);

INSERT INTO public.daily_orders (employee_id, app_id, date, orders_count)
SELECT '9e000000-0000-0000-0000-000000000021', '9e000000-0000-0000-0000-000000000011', DATE '2099-03-01' + series.day, 15
FROM generate_series(0, 19) AS series(day);

INSERT INTO public.daily_orders (employee_id, app_id, date, orders_count)
SELECT '9e000000-0000-0000-0000-000000000021', '9e000000-0000-0000-0000-000000000012', DATE '2099-03-03' + series.day, 10
FROM generate_series(0, 19) AS series(day);

-- Rider 2: 450 orders on target_salary app -> 3000 + 50*8 = 3400, target_bonus = 0
INSERT INTO public.daily_orders (employee_id, app_id, date, orders_count)
SELECT '9e000000-0000-0000-0000-000000000022', '9e000000-0000-0000-0000-000000000013', DATE '2099-03-01' + series.day, 30
FROM generate_series(0, 14) AS series(day);

CREATE TEMP TABLE contract_pay_test AS
SELECT * FROM public.calculate_employee_platform_pay('9e000000-0000-0000-0000-000000000021', '2099-03');

CREATE TEMP TABLE target_pay_test AS
SELECT * FROM public.calculate_employee_platform_pay('9e000000-0000-0000-0000-000000000022', '2099-03');

SELECT is((SELECT base_salary FROM contract_pay_test), 4200::NUMERIC, 'monthly fee applies once across orders and hybrid fallback while preserving shift pay');
SELECT is((SELECT target_bonus FROM contract_pay_test), 0::NUMERIC, 'revenue_share does not become a legacy bonus');
SELECT is((
  SELECT SUM((entry ->> 'earnings')::NUMERIC)
  FROM contract_pay_test CROSS JOIN LATERAL jsonb_array_elements(platform_breakdown) entry
), 4200::NUMERIC, 'platform earnings reconcile to base salary');
SELECT is((
  SELECT (entry ->> 'earnings')::NUMERIC
  FROM contract_pay_test CROSS JOIN LATERAL jsonb_array_elements(platform_breakdown) entry
  WHERE entry ->> 'app_id' = '9e000000-0000-0000-0000-000000000012'
), 1800::NUMERIC, 'hybrid platform combines shift pay with its proportional share of contract order earnings');
SELECT is((SELECT base_salary FROM target_pay_test), 3400::NUMERIC, 'target_salary computes base pay above target');
SELECT is((SELECT target_bonus FROM target_pay_test), 0::NUMERIC, 'target_salary does not award a legacy target_bonus');

SELECT * FROM finish();
\else
SELECT plan(0);
SELECT * FROM finish();
\endif
ROLLBACK;
