-- H3 regression (20261019120100): attendance viewers read employees only through the
-- attendance projection; identity, banking and salary columns stay behind employees.view.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select no_plan();

insert into auth.users (id, email)
values
  ('a3a00000-0000-4000-8000-000000000001', 'h3-attendance-viewer@example.test'),
  ('a3a00000-0000-4000-8000-000000000002', 'h3-employees-viewer@example.test'),
  ('a3a00000-0000-4000-8000-000000000003', 'h3-unauthorized@example.test');

update public.profiles
set is_active = true
where id in (
  'a3a00000-0000-4000-8000-000000000001',
  'a3a00000-0000-4000-8000-000000000002',
  'a3a00000-0000-4000-8000-000000000003'
);

delete from public.user_roles where user_id::text like 'a3a00000-%';
insert into public.user_roles (user_id, role)
values
  ('a3a00000-0000-4000-8000-000000000001', 'viewer'),
  ('a3a00000-0000-4000-8000-000000000002', 'viewer'),
  ('a3a00000-0000-4000-8000-000000000003', 'viewer');

delete from public.user_permissions where user_id::text like 'a3a00000-%';
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve)
values
  ('a3a00000-0000-4000-8000-000000000001', 'attendance', true, false, false, false),
  ('a3a00000-0000-4000-8000-000000000001', 'employees', false, false, false, false),
  ('a3a00000-0000-4000-8000-000000000002', 'employees', true, false, false, false),
  ('a3a00000-0000-4000-8000-000000000002', 'attendance', false, false, false, false),
  ('a3a00000-0000-4000-8000-000000000003', 'attendance', false, false, false, false),
  ('a3a00000-0000-4000-8000-000000000003', 'employees', false, false, false, false);

insert into public.employees (
  id, name, status, job_title, national_id, iban, bank_account_number, base_salary
)
values (
  'a3a00000-0000-4000-8000-000000000101', 'H3 attendance rider', 'active', 'مندوب',
  '1999999999', 'SA0000000000000000000099', '000099', 4321
);

-- ── Catalog posture ─────────────────────────────────────────────────────────
select ok(
  (select prosecdef from pg_proc where oid = 'private.get_attendance_employees()'::regprocedure),
  'private attendance projection is SECURITY DEFINER'
);
select ok(
  coalesce(array_to_string(
    (select proconfig from pg_proc where oid = 'private.get_attendance_employees()'::regprocedure),
    ','
  ), '') like '%search_path%',
  'private attendance projection pins search_path'
);
select ok(
  not (select prosecdef from pg_proc where oid = 'public.get_attendance_employees()'::regprocedure),
  'public attendance projection wrapper is SECURITY INVOKER'
);
select ok(
  has_function_privilege('authenticated', 'public.get_attendance_employees()', 'EXECUTE'),
  'authenticated callers can invoke the attendance projection'
);
select ok(
  not has_function_privilege('anon', 'public.get_attendance_employees()', 'EXECUTE')
    and not has_function_privilege('anon', 'private.get_attendance_employees()', 'EXECUTE'),
  'anonymous callers cannot invoke the attendance projection'
);
select ok(
  pg_get_function_result('public.get_attendance_employees()'::regprocedure) !~
    '(iban|bank_account|national_id|base_salary|salary|phone|passport|residency)',
  'attendance projection exposes no identity, banking or salary columns'
);
select ok(
  (select qual from pg_policies
   where schemaname = 'public' and tablename = 'employees'
     and policyname = 'unified_select_policy' and cmd = 'SELECT') !~ 'attendance',
  'employees SELECT policy no longer admits attendance.view'
);

-- ── Attendance-only viewer ──────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a3a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a3a00000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select results_eq(
  $$select id, name, job_title, sponsorship_status, probation_end_date, status
    from public.get_attendance_employees()
    where id = 'a3a00000-0000-4000-8000-000000000101'$$,
  $$values ('a3a00000-0000-4000-8000-000000000101'::uuid, 'H3 attendance rider'::text, 'مندوب'::text,
            'not_sponsored'::text, null::date, 'active'::text)$$,
  'attendance viewers read the attendance roster columns through the projection'
);
select is(
  (select count(*)::integer from public.employees where id = 'a3a00000-0000-4000-8000-000000000101'),
  0,
  'attendance viewers can no longer read employees rows directly'
);
select throws_ok(
  $$select iban from public.get_attendance_employees()$$,
  '42703',
  null,
  'the projection has no IBAN column to select'
);

-- ── Employees viewer without attendance ─────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a3a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a3a00000-0000-4000-8000-000000000002', true);

select results_eq(
  $$select iban, national_id, base_salary
    from public.employees
    where id = 'a3a00000-0000-4000-8000-000000000101'$$,
  $$values ('SA0000000000000000000099'::text, '1999999999'::text, 4321::numeric(10,2))$$,
  'employees.view keeps direct access to the employee record'
);
select throws_ok(
  $$select * from public.get_attendance_employees()$$,
  '42501',
  'Attendance view permission is required',
  'the attendance projection requires attendance.view'
);

-- ── Neither permission ──────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a3a00000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a3a00000-0000-4000-8000-000000000003', true);

select throws_ok(
  $$select * from public.get_attendance_employees()$$,
  '42501',
  'Attendance view permission is required',
  'unauthorized users cannot invoke the attendance projection'
);
select is(
  (select count(*)::integer from public.employees where id = 'a3a00000-0000-4000-8000-000000000101'),
  0,
  'unauthorized users cannot read employees rows'
);

reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select throws_ok(
  $$select * from public.get_attendance_employees()$$,
  '42501',
  null,
  'anonymous callers cannot invoke the attendance projection'
);
reset role;

select * from finish();
rollback;
