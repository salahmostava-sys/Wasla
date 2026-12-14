-- B7 W-014 regression: salary viewers may read safe establishment metadata,
-- but employer banking columns must not be reachable through the base table.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(25);

insert into auth.users (id, email)
values
  ('b7000000-0000-0000-0000-000000000001', 'b7-salary-viewer@example.test'),
  ('b7000000-0000-0000-0000-000000000002', 'b7-settings-user@example.test'),
  ('b7000000-0000-0000-0000-000000000003', 'b7-unauthorized@example.test');

update public.profiles
set is_active = true
where id in (
  'b7000000-0000-0000-0000-000000000001',
  'b7000000-0000-0000-0000-000000000002',
  'b7000000-0000-0000-0000-000000000003'
);

insert into public.user_roles (user_id, role)
values
  ('b7000000-0000-0000-0000-000000000001', 'finance'),
  ('b7000000-0000-0000-0000-000000000002', 'finance'),
  ('b7000000-0000-0000-0000-000000000003', 'viewer');

insert into public.user_permissions (
  user_id, permission_key, can_view, can_edit, can_delete, can_approve
)
values
  ('b7000000-0000-0000-0000-000000000001', 'salaries', true, false, false, false),
  ('b7000000-0000-0000-0000-000000000001', 'settings', false, false, false, false),
  ('b7000000-0000-0000-0000-000000000002', 'salaries', true, false, false, false),
  ('b7000000-0000-0000-0000-000000000002', 'settings', true, true, false, false),
  ('b7000000-0000-0000-0000-000000000003', 'salaries', false, false, false, false),
  ('b7000000-0000-0000-0000-000000000003', 'settings', false, false, false, false);

insert into public.trade_registers (
  id, name, name_en, cr_number, mol_establishment_number,
  employer_iban, employer_bank_code, tax_number, address
)
values (
  'b7000000-0000-0000-0000-000000000010',
  'B7 audit establishment', 'B7 Audit Establishment', '1010101010', '7000000000',
  'SA0000000000000000000000', '80', '300000000000003', 'Riyadh'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"b7000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$select name, cr_number, mol_establishment_number, address
    from public.trade_registers
    where id = 'b7000000-0000-0000-0000-000000000010'$$,
  $$values ('B7 audit establishment', '1010101010', '7000000000', 'Riyadh')$$,
  'salary viewers retain access to non-sensitive establishment metadata'
);

select throws_ok(
  $$select employer_iban from public.trade_registers
    where id = 'b7000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'salary viewers cannot retrieve the employer IBAN directly'
);

select throws_ok(
  $$select employer_bank_code from public.trade_registers
    where id = 'b7000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'salary viewers cannot retrieve the employer bank code directly'
);

select throws_ok(
  $$select * from public.trade_registers
    where id = 'b7000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'salary viewers cannot bypass the restriction with a wildcard select'
);

select ok(
  has_column_privilege(
    'authenticated', 'public.trade_registers', 'name', 'SELECT'
  ),
  'authenticated retains direct safe metadata column privilege'
);

select ok(
  NOT has_column_privilege(
    'authenticated', 'public.trade_registers', 'employer_iban', 'SELECT'
  ),
  'authenticated has no direct column privilege for employer IBAN'
);

select ok(
  NOT has_column_privilege(
    'authenticated', 'public.trade_registers', 'employer_bank_code', 'SELECT'
  ),
  'authenticated has no direct column privilege for employer bank code'
);

reset role;
set local role anon;
select throws_ok(
  $$select employer_iban from public.trade_registers
    where id = 'b7000000-0000-0000-0000-000000000010'$$,
  '42501',
  null,
  'anonymous callers cannot retrieve employer banking data'
);

reset role;
select ok(
  has_table_privilege('service_role', 'public.trade_registers', 'SELECT'),
  'service_role retains backend table access for privileged server workflows'
);

select ok(
  to_regprocedure('public.get_company_branding()') is not null,
  'safe company-branding projection remains available'
);

select ok(
  to_regprocedure('public.get_trade_register_for_settings()') is not null,
  'settings projection exists'
);

select ok(
  to_regprocedure('public.get_trade_register_for_wps()') is not null,
  'WPS projection exists'
);

select ok(
  has_function_privilege(
    'authenticated', 'public.get_trade_register_for_wps()', 'EXECUTE'
  ),
  'authenticated callers can invoke the WPS projection boundary'
);

select ok(
  has_function_privilege(
    'authenticated', 'public.get_trade_register_for_settings()', 'EXECUTE'
  ),
  'authenticated callers can invoke the settings projection boundary'
);

select ok(
  NOT has_function_privilege(
    'anon', 'public.get_trade_register_for_wps()', 'EXECUTE'
  ),
  'anonymous callers cannot invoke the WPS projection boundary'
);

select ok(
  NOT has_function_privilege(
    'anon', 'public.get_trade_register_for_settings()', 'EXECUTE'
  ),
  'anonymous callers cannot invoke the settings projection boundary'
);

select ok(
  (select prosecdef from pg_proc where oid = 'private.get_trade_register_for_wps()'::regprocedure),
  'private WPS implementation is SECURITY DEFINER'
);

select ok(
  NOT (select prosecdef from pg_proc where oid = 'public.get_trade_register_for_wps()'::regprocedure),
  'public WPS wrapper remains SECURITY INVOKER'
);

select ok(
  coalesce(array_to_string(
    (select proconfig from pg_proc where oid = 'private.get_trade_register_for_wps()'::regprocedure),
    ','
  ), '') like '%search_path%',
  'private WPS implementation pins search_path'
);

-- A finance user with explicit settings.view is the authorized WPS/settings
-- consumer. No new role or permission key is introduced by B7.
select set_config(
  'request.jwt.claims',
  '{"sub":"b7000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$select employer_iban, employer_bank_code
    from public.get_trade_register_for_settings()$$,
  $$values ('SA0000000000000000000000', '80')$$,
  'settings.view users can read banking data through the settings projection'
);

select results_eq(
  $$select name, mol_establishment_number, employer_iban, employer_bank_code
    from public.get_trade_register_for_wps()$$,
  $$values ('B7 audit establishment', '7000000000', 'SA0000000000000000000000', '80')$$,
  'settings.view users retain the WPS establishment header data'
);

-- The salary-view-only user can still use the ordinary salary surface but is
-- denied both sensitive projection boundaries.
select set_config(
  'request.jwt.claims',
  '{"sub":"b7000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);

select throws_ok(
  $$select * from public.get_trade_register_for_settings()$$,
  '42501',
  'Employer banking-data permission is required',
  'salary viewers cannot invoke the settings banking projection'
);

select throws_ok(
  $$select * from public.get_trade_register_for_wps()$$,
  '42501',
  'Employer banking-data permission is required',
  'salary viewers cannot invoke the WPS banking projection'
);

-- A user with neither salaries.view nor settings.view is denied as well.
select set_config(
  'request.jwt.claims',
  '{"sub":"b7000000-0000-0000-0000-000000000003","role":"authenticated"}',
  true
);

select throws_ok(
  $$select * from public.get_trade_register_for_wps()$$,
  '42501',
  'Employer banking-data permission is required',
  'unauthorized authenticated users cannot invoke the WPS banking projection'
);

reset role;
set local role anon;
select throws_ok(
  $$select * from public.get_trade_register_for_wps()$$,
  '42501',
  null,
  'anonymous callers cannot invoke the WPS banking projection'
);

reset role;

select result from finish() as tap(result);
rollback;
