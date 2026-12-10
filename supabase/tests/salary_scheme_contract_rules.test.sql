BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT CASE WHEN to_regprocedure('private.calculate_salary_contract_rule(text,integer,integer,jsonb)') IS NULL
  THEN 'false' ELSE 'true' END AS contract_rules_applied \gset

\if :contract_rules_applied
SELECT plan(10);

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

INSERT INTO public.salary_schemes (id, name, scheme_type, contract_rule)
VALUES ('9e000000-0000-0000-0000-000000000001', 'contract test fee', 'revenue_share',
  '{"platformRate":10,"shareMode":"fixed","companyShare":1000}');

INSERT INTO public.apps (id, name, is_active, work_type, scheme_id)
VALUES
  ('9e000000-0000-0000-0000-000000000011', 'contract test app 1', true, 'orders', '9e000000-0000-0000-0000-000000000001'),
  ('9e000000-0000-0000-0000-000000000012', 'contract test app 2', true, 'hybrid', '9e000000-0000-0000-0000-000000000001');
INSERT INTO public.employees (id, name, status) VALUES ('9e000000-0000-0000-0000-000000000021', 'contract test rider', 'active');

INSERT INTO public.daily_orders (employee_id, app_id, date, orders_count)
SELECT '9e000000-0000-0000-0000-000000000021', app.id, DATE '2099-03-01' + series.day, 10
FROM public.apps app CROSS JOIN generate_series(0, 24) AS series(day)
WHERE app.id IN ('9e000000-0000-0000-0000-000000000011', '9e000000-0000-0000-0000-000000000012');

CREATE TEMP TABLE contract_pay_test AS
SELECT * FROM public.calculate_employee_platform_pay('9e000000-0000-0000-0000-000000000021', '2099-03');

SELECT is((SELECT base_salary FROM contract_pay_test), 4000::NUMERIC, 'monthly fee applies once across both platforms');
SELECT is((SELECT target_bonus FROM contract_pay_test), 0::NUMERIC, 'contract earnings do not become a legacy bonus');
SELECT is((
  SELECT SUM((entry ->> 'earnings')::NUMERIC)
  FROM contract_pay_test CROSS JOIN LATERAL jsonb_array_elements(platform_breakdown) entry
), 4000::NUMERIC, 'platform earnings reconcile to base salary');
SELECT is((
  SELECT MIN((entry ->> 'earnings')::NUMERIC)
  FROM contract_pay_test CROSS JOIN LATERAL jsonb_array_elements(platform_breakdown) entry
), 2000::NUMERIC, 'each platform receives the correct share of the net order earnings');

SELECT * FROM finish();
\else
SELECT plan(0);
SELECT * FROM finish();
\endif
ROLLBACK;
