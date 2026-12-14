-- 20261106100100: get_monthly_active_employee_ids returns the same id sets the
-- client built by paging daily_orders, daily_shifts, attendance and salary_records,
-- and source-table RLS still decides what a caller sees.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

select ok(
  not (select prosecdef from pg_proc
       where oid = 'public.get_monthly_active_employee_ids(text)'::regprocedure),
  'get_monthly_active_employee_ids is SECURITY INVOKER'
);
select ok(
  has_function_privilege('authenticated', 'public.get_monthly_active_employee_ids(text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.get_monthly_active_employee_ids(text)', 'EXECUTE'),
  'authenticated may execute it, anon may not'
);

-- ── Fixtures (month 2031-02 is otherwise empty) ─────────────────────────────
insert into auth.users (id, email) values
  ('c7000000-0000-4000-8000-000000000001', 'active-ids-viewer@example.test'),
  ('c7000000-0000-4000-8000-000000000002', 'active-ids-denied@example.test');
update public.profiles set is_active = true, is_super_admin = false where id::text like 'c7000000-%';

delete from public.user_roles where user_id::text like 'c7000000-%';
insert into public.user_roles (user_id, role) values
  ('c7000000-0000-4000-8000-000000000001', 'viewer'),
  ('c7000000-0000-4000-8000-000000000002', 'viewer');

delete from public.user_permissions where user_id::text like 'c7000000-%';
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve) values
  ('c7000000-0000-4000-8000-000000000001', 'orders', true, false, false, false),
  ('c7000000-0000-4000-8000-000000000001', 'attendance', true, false, false, false),
  ('c7000000-0000-4000-8000-000000000001', 'salaries', true, false, false, false);

insert into public.employees (id, name, base_salary) values
  ('c7000000-0000-4000-8000-0000000000e1', 'Active ids: orders', 0),
  ('c7000000-0000-4000-8000-0000000000e2', 'Active ids: shifts', 0),
  ('c7000000-0000-4000-8000-0000000000e3', 'Active ids: attendance', 0),
  ('c7000000-0000-4000-8000-0000000000e4', 'Active ids: salary', 0),
  ('c7000000-0000-4000-8000-0000000000e5', 'Active ids: other months only', 0);

insert into public.apps (id, name, work_type) values
  ('c7000000-0000-4000-8000-0000000000a1', 'Active ids app', 'hybrid');

insert into public.daily_orders (employee_id, app_id, date, orders_count) values
  ('c7000000-0000-4000-8000-0000000000e1', 'c7000000-0000-4000-8000-0000000000a1', '2031-02-01', 5),
  ('c7000000-0000-4000-8000-0000000000e1', 'c7000000-0000-4000-8000-0000000000a1', '2031-02-28', 3),
  ('c7000000-0000-4000-8000-0000000000e5', 'c7000000-0000-4000-8000-0000000000a1', '2031-01-31', 4),
  ('c7000000-0000-4000-8000-0000000000e5', 'c7000000-0000-4000-8000-0000000000a1', '2031-03-01', 4);
insert into public.daily_shifts (employee_id, app_id, date, hours_worked) values
  ('c7000000-0000-4000-8000-0000000000e2', 'c7000000-0000-4000-8000-0000000000a1', '2031-02-10', 1);
insert into public.attendance (employee_id, date, status) values
  ('c7000000-0000-4000-8000-0000000000e3', '2031-02-28', 'present'),
  ('c7000000-0000-4000-8000-0000000000e5', '2031-03-01', 'present');
insert into public.salary_records (employee_id, month_year, base_salary, net_salary) values
  ('c7000000-0000-4000-8000-0000000000e4', '2031-02', 0, 0),
  ('c7000000-0000-4000-8000-0000000000e5', '2031-01', 0, 0);

-- ── Caller with view rights ─────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c7000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c7000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select is(
  (select array_agg(value order by value)
   from jsonb_array_elements_text(public.get_monthly_active_employee_ids('2031-02') -> 'employee_ids')),
  array[
    'c7000000-0000-4000-8000-0000000000e1',
    'c7000000-0000-4000-8000-0000000000e2',
    'c7000000-0000-4000-8000-0000000000e3',
    'c7000000-0000-4000-8000-0000000000e4'
  ]::text[],
  'employee_ids holds every source, month boundaries inclusive, other months excluded'
);
select is(
  (select array_agg(value order by value)
   from jsonb_array_elements_text(public.get_monthly_active_employee_ids('2031-02') -> 'order_employee_ids')),
  array['c7000000-0000-4000-8000-0000000000e1']::text[],
  'order_employee_ids holds only daily_orders employees'
);

-- Equivalence with the four client reads, run as the same caller.
select is(
  (select array_agg(value order by value)
   from jsonb_array_elements_text(public.get_monthly_active_employee_ids('2031-02') -> 'employee_ids')),
  (select array_agg(id::text order by id::text) from (
     select employee_id as id from public.daily_orders where date between '2031-02-01' and '2031-02-28'
     union select employee_id from public.daily_shifts where date between '2031-02-01' and '2031-02-28'
     union select employee_id from public.attendance where date between '2031-02-01' and '2031-02-28'
     union select employee_id from public.salary_records where month_year = '2031-02'
   ) as client_reads),
  'employee_ids equals the union of the client''s four month reads'
);
select is(
  public.get_monthly_active_employee_ids('2031-04'),
  '{"employee_ids": [], "order_employee_ids": []}'::jsonb,
  'an empty month returns two empty arrays'
);
select throws_ok(
  $$select public.get_monthly_active_employee_ids('2031-2')$$,
  '22023', null, 'a malformed month is rejected'
);

-- ── Caller without permissions: RLS hides every source row ─────────────────
reset role;
select set_config('request.jwt.claims', '{"sub":"c7000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c7000000-0000-4000-8000-000000000002', true);
set local role authenticated;

select is(
  public.get_monthly_active_employee_ids('2031-02') -> 'employee_ids',
  '[]'::jsonb,
  'a caller without view rights sees no employee ids'
);
select is(
  public.get_monthly_active_employee_ids('2031-02') -> 'order_employee_ids',
  '[]'::jsonb,
  'a caller without view rights sees no order employee ids'
);

reset role;
set local role anon;
select throws_ok(
  $$select public.get_monthly_active_employee_ids('2031-02')$$,
  '42501', null, 'anon cannot call it'
);

reset role;
select result from finish() as tap(result);
rollback;
