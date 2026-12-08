-- Letters: DB-allocated yearly numbering, lock after first print, no deletes,
-- has_permission('letters', ...) RLS, letterhead row and permission seed.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(21);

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

select throws_ok(
  $$delete from public.letters where id = '1e700000-0000-0000-0000-00000000a002'$$,
  '42501',
  null,
  'letters cannot be deleted, even with delete permission'
);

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

select * from finish();
rollback;
