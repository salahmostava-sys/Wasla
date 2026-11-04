-- 20261104120000: effective permission is decided by explicit rows only.
-- inactive -> deny; Super Admin -> allow; explicit user_permissions row ->
-- authoritative; NO row -> deny, whatever the role. Role templates stay as
-- reference data (the screen prefills explicit rows from its role defaults)
-- but are never consulted at decision time.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

-- The suite asserts the state produced by the pending migration
-- 20261104120000. A plain db:baseline-reset replays only migrations already
-- applied to Production, so detect the migration by its observable effect
-- (the convention of maintenance_invoice_delete.test.sql) and stand down there;
-- db:prepush supplies the pending migration and runs the assertions.
select (
  pg_get_functiondef('private.has_permission(text, text)'::regprocedure)
    !~* 'role_default_permission|role_permission_templates'
)::text as template_fallback_removed \gset

\if :template_fallback_removed

select plan(16);

-- ── Catalog posture ─────────────────────────────────────────────────────────
select ok(
  pg_get_functiondef('private.has_permission(text, text)'::regprocedure)
    !~* 'role_default_permission|role_permission_templates',
  'has_permission no longer consults the role templates'
);
select ok(
  (select prosecdef from pg_proc where oid = 'private.has_permission(text, text)'::regprocedure),
  'has_permission stays SECURITY DEFINER'
);
select ok(
  coalesce(array_to_string(
    (select proconfig from pg_proc where oid = 'private.has_permission(text, text)'::regprocedure),
    ','
  ), '') like '%search_path=pg_catalog, public, private%',
  'has_permission keeps its pinned search_path'
);
select ok(
  has_function_privilege('authenticated', 'private.has_permission(text, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'private.has_permission(text, text)', 'EXECUTE'),
  'has_permission keeps its EXECUTE grants'
);
select ok(
  (select count(*) from private.role_permission_templates where role = 'admin'::public.app_role) > 0,
  'role templates are kept as reference data'
);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, email)
values
  ('c6a00000-0000-4000-8000-000000000001', 'no-fallback-admin@example.test'),
  ('c6a00000-0000-4000-8000-000000000002', 'no-fallback-finance@example.test'),
  ('c6a00000-0000-4000-8000-000000000003', 'no-fallback-norole@example.test'),
  ('c6a00000-0000-4000-8000-000000000004', 'no-fallback-super@example.test'),
  ('c6a00000-0000-4000-8000-000000000005', 'no-fallback-inactive@example.test');

update public.profiles
set is_active = true, is_super_admin = false
where id::text like 'c6a00000-%';

update public.profiles
set is_super_admin = true
where id = 'c6a00000-0000-4000-8000-000000000004';

update public.profiles
set is_active = false
where id = 'c6a00000-0000-4000-8000-000000000005';

insert into public.user_roles (user_id, role)
values
  ('c6a00000-0000-4000-8000-000000000001', 'admin'),
  ('c6a00000-0000-4000-8000-000000000002', 'finance'),
  ('c6a00000-0000-4000-8000-000000000005', 'admin');

-- The finance user holds an explicit allow and an explicit deny; the inactive
-- admin holds an explicit allow. Nobody else has any row.
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
values
  ('c6a00000-0000-4000-8000-000000000002', 'treasury', true, false, false, false, false),
  ('c6a00000-0000-4000-8000-000000000002', 'salaries', false, false, false, false, false),
  ('c6a00000-0000-4000-8000-000000000005', 'settings', true, true, false, false, false);

-- ── Admin role, no rows: every key denies ───────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c6a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c6a00000-0000-4000-8000-000000000001', true);
select ok(not private.has_permission('settings', 'edit'), 'an admin without a settings row has no settings edit');
select ok(not private.has_permission('employees', 'view'), 'an admin without an employees row cannot view employees');
select ok(not private.has_permission('salary', 'pay'), 'an admin without a salaries row cannot pay salaries');
select ok(not private.has_settings_management_access(), 'an admin without a settings row has no settings management access');

-- ── Explicit rows decide in both directions ─────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c6a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c6a00000-0000-4000-8000-000000000002', true);
select ok(private.has_permission('treasury', 'view'), 'an explicit allow row grants');
select ok(not private.has_permission('treasury', 'edit'), 'an explicit row grants only the flags it carries');
select ok(not private.has_permission('salary', 'view'), 'an explicit deny row denies');
select ok(not private.has_permission('financials', 'view'), 'a key without a row denies even where the finance template grants it');

-- ── No role row at all: denies (no viewer template either) ──────────────────
select set_config('request.jwt.claims', '{"sub":"c6a00000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c6a00000-0000-4000-8000-000000000003', true);
select ok(not private.has_permission('alerts', 'view'), 'a user without a role or rows cannot view alerts');

-- ── Super Admin allows without rows; inactive denies despite a row ──────────
select set_config('request.jwt.claims', '{"sub":"c6a00000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c6a00000-0000-4000-8000-000000000004', true);
select ok(private.has_permission('salary', 'pay'), 'Super Admin is allowed without any row');

select set_config('request.jwt.claims', '{"sub":"c6a00000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c6a00000-0000-4000-8000-000000000005', true);
select ok(not private.has_permission('settings', 'edit'), 'an inactive user is denied despite an explicit allow row');

\else

select plan(1);
select skip(
  'migration 20261104120000 is not applied in this replay; run via db:prepush',
  1
);

\endif

select * from finish();
rollback;
