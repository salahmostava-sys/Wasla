BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT no_plan();
SELECT ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.carry_over_finance_expenses(text,text)'::regprocedure), 'carry-over obeys caller RLS');
SELECT ok(NOT has_function_privilege('anon', 'public.carry_over_finance_expenses(text,text)', 'EXECUTE'), 'anonymous carry-over is forbidden');
SELECT has_index('public', 'finance_transactions', 'finance_carry_over_source_month_uidx', 'concurrent calls share a unique source/month guard');
SELECT throws_ok($$SELECT public.carry_over_finance_expenses('9999-12','December')$$, '22023', NULL, 'month rollover outside supported year rejected');

INSERT INTO auth.users(id, email) VALUES
 ('ca770000-0000-4000-8000-000000000001', 'carry-admin@example.test'),
 ('ca770000-0000-4000-8000-000000000002', 'carry-viewer@example.test');
INSERT INTO public.profiles(id, name, email, is_active) VALUES
 ('ca770000-0000-4000-8000-000000000001', 'Carry admin', 'carry-admin@example.test', true),
 ('ca770000-0000-4000-8000-000000000002', 'Carry viewer', 'carry-viewer@example.test', true)
ON CONFLICT(id) DO UPDATE SET is_active = true;
INSERT INTO public.user_roles(user_id, role) VALUES ('ca770000-0000-4000-8000-000000000001', 'admin');
-- Explicit rows as the Users & Permissions screen prefills them from the role
-- defaults: since 20261104120000 a missing row denies.
INSERT INTO public.user_permissions(user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
SELECT user_role.user_id, template.permission_key, template.can_view, template.can_edit,
       template.can_delete, template.can_approve, template.can_pay
FROM public.user_roles AS user_role
JOIN private.role_permission_templates AS template ON template.role = user_role.role
WHERE user_role.user_id::text LIKE 'ca770000-%'
ON CONFLICT (user_id, permission_key) DO NOTHING;
INSERT INTO public.finance_transactions(id, type, category, description, amount, month_year, date, is_auto) VALUES
 ('ca770000-0000-4000-8000-000000000101', 'expense', 'Rent', 'Office rent', 10.25, '2030-12', '2030-12-02', false),
 ('ca770000-0000-4000-8000-000000000102', 'expense', 'Rent', 'Automatic', 3, '2030-12', '2030-12-02', true),
 ('ca770000-0000-4000-8000-000000000103', 'revenue', 'Sales', 'Sale', 9, '2030-12', '2030-12-02', false),
 ('ca770000-0000-4000-8000-000000000104', 'expense', 'Rent', 'Already copied', 4.50, '2030-12', '2030-12-02', false),
 ('ca770000-0000-4000-8000-000000000105', 'expense', 'Rent', 'Legacy copied', 12, '2030-12', '2030-12-02', false);
INSERT INTO public.finance_transactions(type, category, amount, month_year, date, notes) VALUES
 ('expense', 'Rent', 4.50, '2031-01', '2031-01-01', 'carry-over:2030-12:ca770000-0000-4000-8000-000000000104');
INSERT INTO public.finance_transactions(type, category, description, amount, month_year, date, is_auto) VALUES
 ('expense', 'Rent', 'Legacy copied (مرحّل من December)', 12, '2031-01', '2031-01-01', false);

SELECT set_config('request.jwt.claim.sub', 'ca770000-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.carry_over_finance_expenses('2030-12','December')$$, '42501', NULL, 'viewer cannot carry over');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'ca770000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
SELECT is(public.carry_over_finance_expenses('2030-12','December'), 1, 'copies only missing manual expenses across year boundary');
SELECT is(public.carry_over_finance_expenses('2030-12','December'), 0, 'repeat carry-over inserts nothing');
SELECT results_eq(
 $$SELECT amount, description, date::text, reference_id::text, notes FROM public.finance_transactions WHERE reference_type = 'carry_over' ORDER BY id$$,
 $$VALUES (10.25::numeric, 'Office rent (مرحّل من December)'::text, '2031-01-01'::text, 'ca770000-0000-4000-8000-000000000101'::text, 'carry-over:2030-12:ca770000-0000-4000-8000-000000000101'::text)$$,
 'copied row retains amount, description, date and source identity'
);
SELECT throws_ok($$SELECT public.carry_over_finance_expenses('2030-13','December')$$, '22023', NULL, 'invalid month rejected');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
