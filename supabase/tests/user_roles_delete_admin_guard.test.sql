-- F-06: a non-Super-Admin admin cannot delete another admin's role row or a
-- Super Admin's role row; Super Admin and ordinary role rows still work.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into auth.users (id, email) values
  ('b3000000-0000-4000-8000-000000000001', 'del-admin@example.test'),
  ('b3000000-0000-4000-8000-000000000002', 'del-other-admin@example.test'),
  ('b3000000-0000-4000-8000-000000000003', 'del-operator@example.test'),
  ('b3000000-0000-4000-8000-000000000004', 'del-super@example.test');
update public.profiles set is_active = true where id::text like 'b3000000-%';
update public.profiles set is_super_admin = true where id = 'b3000000-0000-4000-8000-000000000004';

delete from public.user_roles where user_id::text like 'b3000000-%';
insert into public.user_roles (user_id, role) values
  ('b3000000-0000-4000-8000-000000000001', 'admin'),
  ('b3000000-0000-4000-8000-000000000002', 'admin'),
  ('b3000000-0000-4000-8000-000000000003', 'operations'),
  ('b3000000-0000-4000-8000-000000000004', 'operations');

insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay) values
  ('b3000000-0000-4000-8000-000000000001', 'roles',    true, true, true, false, false),
  ('b3000000-0000-4000-8000-000000000001', 'settings', true, true, false, false, false);

select set_config('request.jwt.claims', '{"sub":"b3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b3000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

with gone as (delete from public.user_roles where user_id = 'b3000000-0000-4000-8000-000000000002' returning 1)
select is((select count(*)::integer from gone), 0, 'an admin cannot delete another admin''s role row');

with gone as (delete from public.user_roles where user_id = 'b3000000-0000-4000-8000-000000000004' returning 1)
select is((select count(*)::integer from gone), 0, 'an admin cannot delete a Super Admin''s role row');

with gone as (delete from public.user_roles where user_id = 'b3000000-0000-4000-8000-000000000003' returning 1)
select is((select count(*)::integer from gone), 1, 'an admin still deletes an ordinary role row');

with gone as (delete from public.user_roles where user_id = 'b3000000-0000-4000-8000-000000000001' returning 1)
select is((select count(*)::integer from gone), 0, 'an admin cannot delete their own admin role row');

reset role;
select set_config('request.jwt.claims', '{"sub":"b3000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b3000000-0000-4000-8000-000000000004', true);
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
values ('b3000000-0000-4000-8000-000000000004', 'roles', true, true, true, false, false);
set local role authenticated;

with gone as (delete from public.user_roles where user_id = 'b3000000-0000-4000-8000-000000000002' returning 1)
select is((select count(*)::integer from gone), 1, 'Super Admin still deletes an admin role row');

reset role;
select is(
  (select count(*)::integer from public.user_roles where user_id = 'b3000000-0000-4000-8000-000000000001'),
  1, 'the acting admin keeps their own role');

rollback;
