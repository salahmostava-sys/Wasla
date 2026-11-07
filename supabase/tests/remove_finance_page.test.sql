-- 20261107090000 removes the Expenses & Revenue page's objects. The 'finance'
-- permission key stays because the 'financials' resource (advances,
-- installments, deductions, P&L, imports) still resolves to it.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT plan(11);

SELECT hasnt_table('public', 'finance_transactions', 'finance transactions are dropped');
SELECT hasnt_table('public', 'treasury_transactions', 'treasury transactions are dropped');
SELECT hasnt_table('public', 'treasury_accounts', 'treasury accounts are dropped');
SELECT hasnt_table('public', 'treasury_categories', 'treasury categories are dropped');
SELECT ok(to_regprocedure('public.carry_over_finance_expenses(text,text)') IS NULL, 'the carry-over RPC is dropped');
SELECT ok(to_regprocedure('public.get_treasury_account_totals()') IS NULL, 'the treasury totals RPC is dropped');
SELECT ok(
  NOT EXISTS (SELECT 1 FROM private.role_permission_templates AS tmpl WHERE tmpl.permission_key = 'treasury'),
  'no role template still carries the treasury key'
);
SELECT ok(
  EXISTS (SELECT 1 FROM private.role_permission_templates AS tmpl WHERE tmpl.permission_key = 'finance'),
  'the finance key keeps its role templates'
);
SELECT is(public._permission_resource_key('financials'), 'finance', 'the financials resource still resolves to the finance key');

INSERT INTO auth.users(id, email) VALUES
  ('f1a00000-0000-4000-8000-000000000001', 'finance-removal-finance@example.test'),
  ('f1a00000-0000-4000-8000-000000000002', 'finance-removal-none@example.test');
UPDATE public.profiles AS prof SET is_active = true, is_super_admin = false WHERE prof.id::text LIKE 'f1a00000-%';
INSERT INTO public.user_roles(user_id, role) VALUES
  ('f1a00000-0000-4000-8000-000000000001', 'hr'),
  ('f1a00000-0000-4000-8000-000000000002', 'hr');
INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete)
VALUES ('f1a00000-0000-4000-8000-000000000001', 'finance', true, false, false);
INSERT INTO public.employees(id, name) VALUES ('f1a00000-0000-4000-8000-000000000101', 'Finance removal employee');
INSERT INTO public.advances(employee_id, amount, monthly_amount, total_installments, first_deduction_month, disbursement_date)
VALUES ('f1a00000-0000-4000-8000-000000000101', 100, 50, 2, '2099-01', '2098-12-20');

SELECT set_config('request.jwt.claims', '{"sub":"f1a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'f1a00000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::integer FROM public.advances AS adv WHERE adv.employee_id = 'f1a00000-0000-4000-8000-000000000101'),
  1,
  'a finance view row still reads advances after the page is gone'
);
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"f1a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'f1a00000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::integer FROM public.advances AS adv WHERE adv.employee_id = 'f1a00000-0000-4000-8000-000000000101'),
  0,
  'without a finance row the same user reads no advances'
);
RESET ROLE;

SELECT finish();
ROLLBACK;
