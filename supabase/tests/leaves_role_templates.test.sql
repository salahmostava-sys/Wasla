-- Leave permissions resolve like every other page: an explicit
-- user_permissions row (written by the Users & Permissions screen) is
-- authoritative, otherwise the role template applies. Admin and hr approve
-- leave requests by default.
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
  ('b1000000-0000-0000-0000-000000000001', 'leaves-hr@example.test'),
  ('b1000000-0000-0000-0000-000000000002', 'leaves-finance@example.test'),
  ('b1000000-0000-0000-0000-000000000003', 'leaves-hr-denied@example.test'),
  ('b1000000-0000-0000-0000-000000000004', 'leaves-finance-granted@example.test');

update public.profiles
set is_active = true, is_super_admin = false
where id in (
  'b1000000-0000-0000-0000-000000000001',
  'b1000000-0000-0000-0000-000000000002',
  'b1000000-0000-0000-0000-000000000003',
  'b1000000-0000-0000-0000-000000000004'
);

insert into public.user_roles (user_id, role)
values
  ('b1000000-0000-0000-0000-000000000001', 'hr'),
  ('b1000000-0000-0000-0000-000000000002', 'finance'),
  ('b1000000-0000-0000-0000-000000000003', 'hr'),
  ('b1000000-0000-0000-0000-000000000004', 'finance');

-- Rows exactly as the screen saves them.
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
values
  ('b1000000-0000-0000-0000-000000000003', 'leaves', true, true, false, false, false),
  ('b1000000-0000-0000-0000-000000000004', 'leaves', true, false, false, true, false);

-- hr without a saved row: template.
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000001', true);
select ok(private.has_permission('leaves', 'approve'), 'hr approves leaves by role template');
select ok(private.has_permission('leaves', 'write'), 'hr edits leaves by role template');
select ok(not private.has_permission('leaves', 'delete'), 'hr cannot delete leaves by role template');

-- finance without a saved row: template.
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000002', true);
select ok(private.has_permission('leaves', 'view'), 'finance views leaves by role template');
select ok(not private.has_permission('leaves', 'approve'), 'finance cannot approve leaves by role template');

-- Saved rows override the template in both directions.
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000003', true);
select ok(not private.has_permission('leaves', 'approve'), 'an approval unticked on the screen removes it from hr');

select set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000004', true);
select ok(private.has_permission('leaves', 'approve'), 'an approval ticked on the screen grants it to finance');

rollback;
