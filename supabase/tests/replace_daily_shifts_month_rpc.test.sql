-- 20261106100300: replace_daily_shifts_month_for_app replaces one app's month of
-- daily_shifts atomically, touches no other app or month, and keeps daily_shifts
-- RLS and constraints in force for the caller.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

select ok(
  not (select prosecdef from pg_proc
       where oid = 'public.replace_daily_shifts_month_for_app(text,uuid,jsonb)'::regprocedure),
  'replace_daily_shifts_month_for_app is SECURITY INVOKER'
);
select ok(
  has_function_privilege('authenticated', 'public.replace_daily_shifts_month_for_app(text,uuid,jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.replace_daily_shifts_month_for_app(text,uuid,jsonb)', 'EXECUTE'),
  'authenticated may execute it, anon may not'
);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, email) values
  ('c9000000-0000-4000-8000-000000000001', 'shift-editor@example.test'),
  ('c9000000-0000-4000-8000-000000000002', 'shift-viewer@example.test');
update public.profiles set is_active = true, is_super_admin = false where id::text like 'c9000000-%';

delete from public.user_roles where user_id::text like 'c9000000-%';
insert into public.user_roles (user_id, role) values
  ('c9000000-0000-4000-8000-000000000001', 'operations'),
  ('c9000000-0000-4000-8000-000000000002', 'viewer');

delete from public.user_permissions where user_id::text like 'c9000000-%';
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve) values
  ('c9000000-0000-4000-8000-000000000001', 'orders', true, true, true, false),
  ('c9000000-0000-4000-8000-000000000002', 'orders', true, false, false, false);

insert into public.employees (id, name, base_salary) values
  ('c9000000-0000-4000-8000-0000000000e1', 'Shift rider one', 0),
  ('c9000000-0000-4000-8000-0000000000e2', 'Shift rider two', 0);
insert into public.apps (id, name, work_type) values
  ('c9000000-0000-4000-8000-0000000000a1', 'Shift app', 'shift'),
  ('c9000000-0000-4000-8000-0000000000a2', 'Other shift app', 'shift');

insert into public.daily_shifts (employee_id, app_id, date, hours_worked) values
  ('c9000000-0000-4000-8000-0000000000e1', 'c9000000-0000-4000-8000-0000000000a1', '2031-02-01', 1),
  ('c9000000-0000-4000-8000-0000000000e1', 'c9000000-0000-4000-8000-0000000000a1', '2031-02-02', 1),
  ('c9000000-0000-4000-8000-0000000000e2', 'c9000000-0000-4000-8000-0000000000a1', '2031-02-28', -2),
  -- other app, same month: must survive
  ('c9000000-0000-4000-8000-0000000000e1', 'c9000000-0000-4000-8000-0000000000a2', '2031-02-03', 1),
  -- same app, neighbouring months: must survive
  ('c9000000-0000-4000-8000-0000000000e1', 'c9000000-0000-4000-8000-0000000000a1', '2031-01-31', 1),
  ('c9000000-0000-4000-8000-0000000000e1', 'c9000000-0000-4000-8000-0000000000a1', '2031-03-01', 1);

-- Owner-rights view (not security_invoker) so the checks see rows regardless of RLS;
-- created inside the test transaction and rolled back with it.
create view public.c9_shift_month_state as
  select employee_id, app_id, date, hours_worked, notes
  from public.daily_shifts
  where employee_id::text like 'c9000000-%';
grant select on public.c9_shift_month_state to authenticated;

-- ── Editor (orders edit) ────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c9000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select is(
  public.replace_daily_shifts_month_for_app(
    '2031-02',
    'c9000000-0000-4000-8000-0000000000a1',
    '[{"employee_id":"c9000000-0000-4000-8000-0000000000e1","date":"2031-02-02","hours_worked":1,"notes":"kept"},
      {"employee_id":"c9000000-0000-4000-8000-0000000000e2","date":"2031-02-05","hours_worked":-1}]'::jsonb
  ),
  2,
  'returns the number of rows written'
);

select set_eq(
  $$select employee_id::text, date::text, hours_worked::text, notes from public.c9_shift_month_state
    where app_id = 'c9000000-0000-4000-8000-0000000000a1' and date between '2031-02-01' and '2031-02-28'$$,
  $$values ('c9000000-0000-4000-8000-0000000000e1', '2031-02-02', '1.00', 'kept'),
           ('c9000000-0000-4000-8000-0000000000e2', '2031-02-05', '-1.00', null::text)$$,
  'the month for the app now holds exactly the grid rows'
);
select is(
  (select count(*)::integer from public.c9_shift_month_state
   where app_id = 'c9000000-0000-4000-8000-0000000000a2'),
  1,
  'another app''s rows in the same month are untouched'
);
select is(
  (select count(*)::integer from public.c9_shift_month_state
   where app_id = 'c9000000-0000-4000-8000-0000000000a1'
     and date in ('2031-01-31', '2031-03-01')),
  2,
  'neighbouring months of the same app are untouched'
);

-- Atomicity: the second row fails the hours CHECK after the delete already ran.
select throws_ok(
  $$select public.replace_daily_shifts_month_for_app(
      '2031-02', 'c9000000-0000-4000-8000-0000000000a1',
      '[{"employee_id":"c9000000-0000-4000-8000-0000000000e1","date":"2031-02-10","hours_worked":1},
        {"employee_id":"c9000000-0000-4000-8000-0000000000e2","date":"2031-02-11","hours_worked":0}]'::jsonb)$$,
  '23514', null, 'a row failing a table constraint aborts the save'
);
select is(
  (select count(*)::integer from public.c9_shift_month_state
   where app_id = 'c9000000-0000-4000-8000-0000000000a1' and date between '2031-02-01' and '2031-02-28'),
  2,
  'a failed save leaves the previous month intact (nothing deleted)'
);

select throws_ok(
  $$select public.replace_daily_shifts_month_for_app(
      '2031-02', 'c9000000-0000-4000-8000-0000000000a1',
      '[{"employee_id":"c9000000-0000-4000-8000-0000000000e1","date":"2031-03-02","hours_worked":1}]'::jsonb)$$,
  '22023', null, 'a row outside the month is rejected'
);
select throws_ok(
  $$select public.replace_daily_shifts_month_for_app(
      '2031-02', 'c9000000-0000-4000-8000-0000000000a1',
      '[{"employee_id":"c9000000-0000-4000-8000-0000000000e1","app_id":"c9000000-0000-4000-8000-0000000000a2","date":"2031-02-02","hours_worked":1}]'::jsonb)$$,
  '22023', null, 'a row for another app is rejected'
);

select is(
  public.replace_daily_shifts_month_for_app('2031-02', 'c9000000-0000-4000-8000-0000000000a1', '[]'::jsonb),
  0,
  'an empty grid clears the app''s month'
);
select is(
  (select count(*)::integer from public.c9_shift_month_state
   where app_id = 'c9000000-0000-4000-8000-0000000000a1' and date between '2031-02-01' and '2031-02-28'),
  0,
  'the cleared month has no rows left'
);

-- ── Viewer without orders edit: RLS blocks the write ────────────────────────
reset role;
select set_config('request.jwt.claims', '{"sub":"c9000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c9000000-0000-4000-8000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.replace_daily_shifts_month_for_app(
      '2031-02', 'c9000000-0000-4000-8000-0000000000a1',
      '[{"employee_id":"c9000000-0000-4000-8000-0000000000e1","date":"2031-02-02","hours_worked":1}]'::jsonb)$$,
  '42501', null, 'a caller without orders edit cannot write shifts through the RPC'
);

reset role;
set local role anon;
select throws_ok(
  $$select public.replace_daily_shifts_month_for_app('2031-02', 'c9000000-0000-4000-8000-0000000000a1', '[]'::jsonb)$$,
  '42501', null, 'anon cannot call it'
);

reset role;
select result from finish() as tap(result);
rollback;
