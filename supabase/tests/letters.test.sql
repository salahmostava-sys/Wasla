-- Letters: DB-allocated yearly numbering, lock after first print, delete with
-- letters.delete (copies unlink),
-- has_permission('letters', ...) RLS, letterhead row and permission seed.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(37);

insert into auth.users (id, email)
values
  ('1e700000-0000-0000-0000-000000000001', 'letters-writer@example.test'),
  ('1e700000-0000-0000-0000-000000000002', 'letters-viewer@example.test'),
  ('1e700000-0000-0000-0000-000000000003', 'letters-none@example.test');

update public.profiles
set is_active = true
where id in (
  '1e700000-0000-0000-0000-000000000001',
  '1e700000-0000-0000-0000-000000000002',
  '1e700000-0000-0000-0000-000000000003'
);

insert into public.user_roles (user_id, role)
values
  ('1e700000-0000-0000-0000-000000000001', 'hr'),
  ('1e700000-0000-0000-0000-000000000002', 'viewer'),
  ('1e700000-0000-0000-0000-000000000003', 'viewer');

insert into public.user_permissions (
  user_id, permission_key, can_view, can_edit, can_delete, can_approve
)
values
  ('1e700000-0000-0000-0000-000000000001', 'letters', true, true, true, false),
  ('1e700000-0000-0000-0000-000000000002', 'letters', true, false, false, false),
  ('1e700000-0000-0000-0000-000000000001', 'settings', true, true, false, false);

-- ---------------------------------------------------------------------------
-- Schema and seed
-- ---------------------------------------------------------------------------

select has_table('public', 'letters', 'letters table exists');
select has_table('public', 'company_letterhead', 'company_letterhead table exists');
select ok(
  NOT has_table_privilege('authenticated', 'public.letter_counters', 'SELECT'),
  'authenticated cannot read the letter counters directly'
);
select ok(
  exists (select 1 from storage.buckets where id = 'company-letterhead' and public = false),
  'company-letterhead bucket exists and is private'
);

-- ---------------------------------------------------------------------------
-- Writer: numbering
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

insert into public.letters (id, template_key, letter_date, subject, body, letter_number)
values
  ('1e700000-0000-0000-0000-00000000a001', 'blank', '2026-03-01', 'S1', 'B1', '9999/9999'),
  ('1e700000-0000-0000-0000-00000000a002', 'blank', '2026-04-01', 'S2', 'B2', null),
  ('1e700000-0000-0000-0000-00000000a003', 'blank', '2027-01-05', 'S3', 'B3', null);

select results_eq(
  $$select letter_number from public.letters
    where id in ('1e700000-0000-0000-0000-00000000a001',
                 '1e700000-0000-0000-0000-00000000a002',
                 '1e700000-0000-0000-0000-00000000a003')
    order by letter_date$$,
  $$values ('2026/0001'::text), ('2026/0002'::text), ('2027/0001'::text)$$,
  'numbers are allocated per year and client-supplied numbers are overwritten'
);

select results_eq(
  $$select letter_year, letter_seq from public.letters
    where id = '1e700000-0000-0000-0000-00000000a002'$$,
  $$values (2026, 2)$$,
  'year and sequence columns are set with the number'
);

-- ---------------------------------------------------------------------------
-- Writer: edit until printed, then locked
-- ---------------------------------------------------------------------------

select lives_ok(
  $$update public.letters set body = 'B1 edited'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'an unprinted letter can be edited'
);

select throws_ok(
  $$update public.letters set letter_date = '2027-02-01'
    where id = '1e700000-0000-0000-0000-00000000a002'$$,
  'P0001',
  'letter_year_mismatch',
  'a saved letter cannot move to another year than its number'
);

select throws_ok(
  $$update public.letters set letter_number = '2026/0500'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'P0001',
  'letter_number_immutable',
  'the letter number can never change'
);

select lives_ok(
  $$update public.letters set printed_at = now()
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'a letter can be marked printed'
);

select isnt(
  (select printed_by from public.letters where id = '1e700000-0000-0000-0000-00000000a001'),
  null,
  'printed_by is stamped with the caller when printed'
);

select throws_ok(
  $$update public.letters set body = 'after print'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'P0001',
  'letter_locked',
  'a printed letter body cannot change'
);

select throws_ok(
  $$update public.letters set printed_at = null
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'P0001',
  'letter_locked',
  'printed_at cannot be cleared'
);

select lives_ok(
  $$update public.letters set status = 'cancelled'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'a printed letter can be cancelled'
);

select throws_ok(
  $$update public.letters set status = 'active'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'P0001',
  'letter_status_invalid',
  'a cancelled letter cannot be reactivated'
);

select lives_ok(
  $$insert into public.letters (template_key, letter_date, subject, body, printed_at)
    values ('blank', '2026-05-01', 'S4', 'B4', now())$$,
  'a letter can be created already printed'
);

-- Deletion: a printed source and its printed copy; the copy's link is cleared.
insert into public.letters (id, template_key, letter_date, subject, body, printed_at, source_letter_id)
values
  ('1e700000-0000-0000-0000-00000000a005', 'blank', '2026-05-02', 'S5', 'B5', now(), null),
  ('1e700000-0000-0000-0000-00000000a006', 'blank', '2026-05-03', 'S6', 'B6', now(),
   '1e700000-0000-0000-0000-00000000a005');

select lives_ok(
  $$delete from public.letters where id = '1e700000-0000-0000-0000-00000000a005'$$,
  'a letters deleter can delete a printed letter that was duplicated'
);

select results_eq(
  $$select source_letter_id, body from public.letters
    where id = '1e700000-0000-0000-0000-00000000a006'$$,
  $$values (null::uuid, 'B6'::text)$$,
  'the printed copy loses only its link to the deleted source'
);

select lives_ok(
  $$delete from public.letters where id = '1e700000-0000-0000-0000-00000000a006'$$,
  'a printed letter is deleted for good: the delete runs'
);

select is(
  (select count(*)::int from public.letters where id = '1e700000-0000-0000-0000-00000000a006'),
  0,
  'a printed letter is deleted for good'
);

reset role;
update public.user_permissions set can_delete = false
  where user_id = '1e700000-0000-0000-0000-000000000001' and permission_key = 'letters';
set local role authenticated;

select lives_ok(
  $$delete from public.letters where id = '1e700000-0000-0000-0000-00000000a002'$$,
  'a letters editor without delete permission deletes nothing: the delete runs'
);

select is(
  (select count(*)::int from public.letters where id = '1e700000-0000-0000-0000-00000000a002'),
  1,
  'a letters editor without delete permission deletes nothing'
);

reset role;
update public.user_permissions set can_delete = true
  where user_id = '1e700000-0000-0000-0000-000000000001' and permission_key = 'letters';
set local role authenticated;

select lives_ok(
  $$insert into public.company_letterhead (id, manager_name, manager_title)
    values (true, 'Manager', 'General Manager')$$,
  'a settings editor can write the letterhead'
);

-- ---------------------------------------------------------------------------
-- Viewer: read only
-- ---------------------------------------------------------------------------

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (select count(*)::int from public.letters),
  4,
  'a letters viewer sees all letters'
);

select throws_ok(
  $$insert into public.letters (template_key, letter_date, subject, body)
    values ('blank', '2026-06-01', 'S', 'B')$$,
  '42501',
  null,
  'a letters viewer cannot create letters'
);

select results_eq(
  $$select manager_name from public.company_letterhead$$,
  $$values ('Manager'::text)$$,
  'a letters viewer can read the letterhead'
);

select lives_ok(
  $$update public.letters set body = 'viewer edit'
    where id = '1e700000-0000-0000-0000-00000000a002'$$,
  'a letters viewer update runs but matches no rows'
);

select lives_ok(
  $$delete from public.letters where id = '1e700000-0000-0000-0000-00000000a002'$$,
  'a letters viewer deletes nothing: the delete runs'
);

select is(
  (select count(*)::int from public.letters where id = '1e700000-0000-0000-0000-00000000a002'),
  1,
  'a letters viewer deletes nothing'
);

select throws_ok(
  $$insert into public.company_letterhead (id, manager_name) values (true, 'Viewer')$$,
  '42501',
  null,
  'a user without settings edit cannot write the letterhead'
);

-- ---------------------------------------------------------------------------
-- No permission row: nothing visible
-- ---------------------------------------------------------------------------

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000003","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (select count(*)::int from public.letters),
  0,
  'a user without a letters row sees no letters'
);

reset role;

select is(
  (select body from public.letters where id = '1e700000-0000-0000-0000-00000000a002'),
  'B2',
  'the viewer update changed nothing'
);

-- ---------------------------------------------------------------------------
-- Referential actions: deleting the employee or user behind a locked letter
-- ---------------------------------------------------------------------------

insert into public.employees (id, name, status)
values ('1e700000-0000-0000-0000-0000000e0001', 'Letters rider', 'active');
insert into auth.users (id, email)
values ('1e700000-0000-0000-0000-000000000004', 'letters-printer@example.test');

select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000004","role":"authenticated"}',
  true
);
insert into public.letters (id, template_key, employee_id, letter_date, subject, body, fields, printed_at)
values
  ('1e700000-0000-0000-0000-00000000b001', 'return_to_work', '1e700000-0000-0000-0000-0000000e0001',
   '2026-07-01', 'S', 'B', '{"employee":{"name":"Letters rider"}}', now()),
  ('1e700000-0000-0000-0000-00000000b002', 'blank', null, '2026-07-02', 'S', 'B', '{}', null);
-- Admin deletions arrive without a user session.
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$update public.letters set employee_id = null
    where id = '1e700000-0000-0000-0000-00000000b001'$$,
  'P0001',
  'letter_locked',
  'a printed letter keeps its employee link while the employee exists'
);

select lives_ok(
  $$delete from public.employees where id = '1e700000-0000-0000-0000-0000000e0001'$$,
  'deleting the employee behind a printed letter succeeds'
);

select results_eq(
  $$select employee_id, fields->'employee'->>'name' from public.letters
    where id = '1e700000-0000-0000-0000-00000000b001'$$,
  $$values (null::uuid, 'Letters rider'::text)$$,
  'the printed letter keeps its employee snapshot'
);

select lives_ok(
  $$delete from auth.users where id = '1e700000-0000-0000-0000-000000000004'$$,
  'deleting a user who printed and drafted letters succeeds'
);

select results_eq(
  $$select printed_by, created_by from public.letters
    where id in ('1e700000-0000-0000-0000-00000000b001', '1e700000-0000-0000-0000-00000000b002')
    order by id$$,
  $$values (null::uuid, null::uuid), (null::uuid, null::uuid)$$,
  'printer and creator links are cleared, not left pointing at a deleted user'
);

select * from finish();
rollback;
