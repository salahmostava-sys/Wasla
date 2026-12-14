-- Leave permissions resolve like every other page: an explicit
-- user_permissions row (written by the Users & Permissions screen) is
-- authoritative; since 20261104120000 a missing row denies (asserted in
-- role_template_fallback_removed.test.sql). The 'leaves' role templates remain
-- the reference the screen's role defaults mirror: admin and hr approve leave
-- requests by default.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

select is(
  (
    select array_agg(
      template.role::text || ':' || template.can_view::int || template.can_edit::int
        || template.can_delete::int || template.can_approve::int || template.can_pay::int
      order by template.role::text
    )
    from private.role_permission_templates as template
    where template.permission_key = 'leaves'
  ),
  array['admin:11110', 'finance:10000', 'hr:11010', 'operations:00000', 'viewer:00000'],
  'leaves role templates mirror the frontend defaults'
);

insert into auth.users (id, email)
values
  ('b1000000-0000-0000-0000-000000000002', 'leaves-finance@example.test'),
  ('b1000000-0000-0000-0000-000000000003', 'leaves-hr-denied@example.test'),
  ('b1000000-0000-0000-0000-000000000004', 'leaves-finance-granted@example.test'),
  ('b1000000-0000-0000-0000-000000000005', 'leaves-hr-defaults@example.test');

update public.profiles
set is_active = true, is_super_admin = false
where id in (
  'b1000000-0000-0000-0000-000000000002',
  'b1000000-0000-0000-0000-000000000003',
  'b1000000-0000-0000-0000-000000000004',
  'b1000000-0000-0000-0000-000000000005'
);

insert into public.user_roles (user_id, role)
values
  ('b1000000-0000-0000-0000-000000000002', 'finance'),
  ('b1000000-0000-0000-0000-000000000003', 'hr'),
  ('b1000000-0000-0000-0000-000000000004', 'finance'),
  ('b1000000-0000-0000-0000-000000000005', 'hr');

-- Rows exactly as the screen saves them.
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
values
  ('b1000000-0000-0000-0000-000000000003', 'leaves', true, true, false, false, false),
  ('b1000000-0000-0000-0000-000000000004', 'leaves', true, false, false, true, false);

-- Rows as the screen prefills them from the role defaults (user create,
-- role change or "reset to role defaults").
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
select user_role.user_id, template.permission_key, template.can_view, template.can_edit,
       template.can_delete, template.can_approve, template.can_pay
from public.user_roles as user_role
join private.role_permission_templates as template
  on template.role = user_role.role and template.permission_key = 'leaves'
where user_role.user_id in (
  'b1000000-0000-0000-0000-000000000002',
  'b1000000-0000-0000-0000-000000000005'
);

-- hr with the role-default rows.
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000005","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000005', true);
select ok(private.has_permission('leaves', 'approve'), 'hr approves leaves with the role-default row');
select ok(private.has_permission('leaves', 'write'), 'hr edits leaves with the role-default row');
select ok(not private.has_permission('leaves', 'delete'), 'hr cannot delete leaves with the role-default row');

-- finance with the role-default rows.
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000002', true);
select ok(private.has_permission('leaves', 'view'), 'finance views leaves with the role-default row');
select ok(not private.has_permission('leaves', 'approve'), 'finance cannot approve leaves with the role-default row');

-- Saved rows decide in both directions.
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000003', true);
select ok(not private.has_permission('leaves', 'approve'), 'an approval unticked on the screen removes it from hr');

select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000004', true);
select ok(private.has_permission('leaves', 'approve'), 'an approval ticked on the screen grants it to finance');

select result from finish() as tap(result);
rollback;
