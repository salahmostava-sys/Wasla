begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into auth.users (id, email)
values
  (
    '81000000-0000-0000-0000-000000000001',
    'profile-owner@example.test'
  ),
  (
    '81000000-0000-0000-0000-000000000002',
    'private-profile@example.test'
  );

update public.profiles
set is_active = true
where id in (
  '81000000-0000-0000-0000-000000000001',
  '81000000-0000-0000-0000-000000000002'
);

insert into public.user_roles (user_id, role)
values
  ('81000000-0000-0000-0000-000000000001', 'viewer'),
  ('81000000-0000-0000-0000-000000000002', 'viewer');

insert into public.user_permissions (
  user_id,
  permission_key,
  can_view,
  can_edit,
  can_delete
)
values (
  '81000000-0000-0000-0000-000000000001',
  'settings',
  false,
  false,
  false
);

select set_config(
  'request.jwt.claims',
  '{"sub":"81000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  '81000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select results_eq(
  $$select count(*)::bigint
    from public.profiles
    where id = '81000000-0000-0000-0000-000000000001'$$,
  array[1::bigint],
  'a user can read their own profile'
);

select results_eq(
  $$select count(*)::bigint
    from public.profiles
    where id = '81000000-0000-0000-0000-000000000002'$$,
  array[0::bigint],
  'an active user cannot read another private profile'
);

reset role;
update public.user_permissions
set can_view = true,
    can_edit = true
where user_id = '81000000-0000-0000-0000-000000000001'
  and permission_key = 'settings';
set local role authenticated;

select results_eq(
  $$select count(*)::bigint
    from public.profiles
    where id = '81000000-0000-0000-0000-000000000002'$$,
  array[1::bigint],
  'a settings manager can read profiles required for user management'
);

select * from finish();
rollback;
