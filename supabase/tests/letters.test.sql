-- Letters: DB-allocated yearly numbering, lock after first print, delete with
-- letters.delete (copies unlink),
-- has_permission('letters', ...) RLS, letterhead row and permission seed.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select exists (
  select 1
  from supabase_migrations.schema_migrations
  where version = '20261211201500'
)::text as letters_upgrade_applied,
exists (
  select 1
  from supabase_migrations.schema_migrations
  where version = '20261211201600'
)::text as letters_stamp_guard_fixed,
exists (
  select 1
  from supabase_migrations.schema_migrations
  where version = '20261211201700'
)::text as letters_new_templates_applied,
(
  37
  + case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261211201500') then 19 else 0 end
  + case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261211201600') then 1 else 0 end
  + case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261211201700') then 1 else 0 end
)::int as expected_plan \gset

select plan(:expected_plan);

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

\if :letters_upgrade_applied
select throws_ok(
  $$update public.letters set status = 'active', body = 'tampered during restore'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'P0001',
  'letter_locked',
  'restoring a cancelled letter cannot alter its content in the same update'
);

select lives_ok(
  $$update public.letters set status = 'active'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'a cancelled printed letter can be restored to active'
);

select throws_ok(
  $$update public.letters set body = 'after restore'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'P0001',
  'letter_locked',
  'a restored printed letter remains locked against content edits'
);

select lives_ok(
  $$update public.letters set status = 'cancelled'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'a restored letter can be cancelled again'
);

select lives_ok(
  $$update public.letters set status = 'cancelled'
    where id = '1e700000-0000-0000-0000-00000000a002';
    update public.letters set status = 'active'
    where id = '1e700000-0000-0000-0000-00000000a002';
    update public.letters set body = 'B2 restored'
    where id = '1e700000-0000-0000-0000-00000000a002';
    update public.letters set body = 'B2'
    where id = '1e700000-0000-0000-0000-00000000a002'$$,
  'an unprinted draft becomes editable again after cancelling and restoring'
);
\else
select throws_ok(
  $$update public.letters set status = 'active'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'P0001',
  'letter_status_invalid',
  'a cancelled letter cannot be reactivated'
);
\endif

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

\if :letters_upgrade_applied
select lives_ok(
  $$update public.letters set status = 'active'
    where id = '1e700000-0000-0000-0000-00000000a001'$$,
  'a letters viewer restore runs but matches no rows'
);

select is(
  (select status from public.letters where id = '1e700000-0000-0000-0000-00000000a001'),
  'cancelled',
  'a letters viewer cannot restore a cancelled letter'
);
\endif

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

\if :letters_upgrade_applied
-- ---------------------------------------------------------------------------
-- New templates, server-owned created_by_name, and stamp approval workflow
-- ---------------------------------------------------------------------------
insert into auth.users (id, email)
values
  ('1e700000-0000-0000-0000-000000000005', 'letters-approver@example.test'),
  ('1e700000-0000-0000-0000-000000000006', 'letters-approver-2@example.test');

update public.profiles
   set is_active = true,
       name = case id
         when '1e700000-0000-0000-0000-000000000001' then 'محرر الخطابات'
         when '1e700000-0000-0000-0000-000000000005' then 'مدير الاعتماد الأول'
         when '1e700000-0000-0000-0000-000000000006' then 'مدير الاعتماد الثاني'
         else name
       end
 where id in (
   '1e700000-0000-0000-0000-000000000001',
   '1e700000-0000-0000-0000-000000000005',
   '1e700000-0000-0000-0000-000000000006'
 );

insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve)
values
  ('1e700000-0000-0000-0000-000000000005', 'letters', true, false, false, true),
  ('1e700000-0000-0000-0000-000000000006', 'letters', true, false, false, true);

select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

insert into public.letters (id, template_key, letter_date, subject, body, created_by_name, stamp_status)
values
  ('1e700000-0000-0000-0000-00000000c001', 'blank', '2026-07-03', 'مخالصة نهائية وإبراء ذمة', 'نص المخالصة', 'spoofed', 'approved');

\if :letters_new_templates_applied
select lives_ok(
  $$insert into public.letters (id, template_key, letter_date, subject, body)
    values
      ('1e700000-0000-0000-0000-00000000c004', 'final_settlement', '2026-07-03', 'مخالصة نهائية وإبراء ذمة', 'نص المخالصة'),
      ('1e700000-0000-0000-0000-00000000c002', 'waiver_release', '2026-07-04', 'إقرار تنازل وإبراء ذمة', 'نص التنازل'),
      ('1e700000-0000-0000-0000-00000000c003', 'policy_violation_pledge', '2026-07-05', 'تعهد وإقرار بمخالفة أنظمة العمل', 'نص التعهد')$$,
  'final_settlement, waiver_release, and policy_violation_pledge letters can be created'
);
\endif

select results_eq(
  $$select created_by_name, stamp_status from public.letters
    where id = '1e700000-0000-0000-0000-00000000c001'$$,
  $$values ('محرر الخطابات'::text, 'none'::text)$$,
  'created_by_name is populated from profiles and spoofed stamp_status is reset to none'
);

\if :letters_stamp_guard_fixed
select throws_ok(
  $$update public.letters set stamp_status = 'approved'
    where id = '1e700000-0000-0000-0000-00000000c001'$$,
  'P0001',
  'letter_stamp_rpc_required',
  'direct client update to stamp_status is blocked'
);
\endif

select ok(
  exists (select 1 from public.list_letter_approvers() where id = '1e700000-0000-0000-0000-000000000005')
  and not exists (select 1 from public.list_letter_approvers() where id = '1e700000-0000-0000-0000-000000000001'),
  'list_letter_approvers returns only active letters approvers'
);

select throws_ok(
  $$select public.request_letter_stamp('1e700000-0000-0000-0000-00000000c001', '1e700000-0000-0000-0000-000000000002', 'please')$$,
  'P0001',
  'letter_approver_invalid',
  'requesting stamp approval from a user without letters.approve is rejected'
);

select throws_ok(
  $$select public.approve_letter_stamp('1e700000-0000-0000-0000-00000000c001')$$,
  'P0001',
  'letter_stamp_approve_denied',
  'a letters editor without letters.approve cannot approve a stamp'
);

select is(
  (select (public.request_letter_stamp(
    '1e700000-0000-0000-0000-00000000c001',
    '1e700000-0000-0000-0000-000000000005',
    'يرجى اعتماد الختم'
  )).stamp_status),
  'pending',
  'request_letter_stamp moves the letter to pending'
);

select throws_ok(
  $$update public.letters set body = 'tampered while pending'
    where id = '1e700000-0000-0000-0000-00000000c001'$$,
  'P0001',
  'letter_locked',
  'content cannot be edited while stamp approval is pending'
);

-- Wrong approver cannot approve a request assigned to another manager.
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000006","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$select public.approve_letter_stamp('1e700000-0000-0000-0000-00000000c001')$$,
  'P0001',
  'letter_stamp_wrong_approver',
  'a different non-super-admin approver cannot approve a request assigned to another manager'
);

-- Assigned approver rejects (requires reason), then editor edits & re-requests, then approver approves.
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000005","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$select public.reject_letter_stamp('1e700000-0000-0000-0000-00000000c001', '   ')$$,
  'P0001',
  'letter_rejection_reason_required',
  'rejecting a stamp request requires a non-empty reason'
);

select is(
  (select (public.reject_letter_stamp('1e700000-0000-0000-0000-00000000c001', 'يرجى مراجعة المبلغ')).stamp_status),
  'rejected',
  'the assigned approver can reject a pending stamp request with a reason'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$do $block$
    begin
      update public.letters set body = 'نص المخالصة بعد المراجعة'
        where id = '1e700000-0000-0000-0000-00000000c001';
      perform public.request_letter_stamp('1e700000-0000-0000-0000-00000000c001', null, null);
      perform public.cancel_letter_stamp_request('1e700000-0000-0000-0000-00000000c001');
      perform public.request_letter_stamp('1e700000-0000-0000-0000-00000000c001', '1e700000-0000-0000-0000-000000000005', 'بعد التعديل');
    end
    $block$;$$,
  'a rejected draft is editable again and pending requests can be cancelled and re-sent'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000005","role":"authenticated"}',
  true
);
set local role authenticated;

select results_eq(
  $$select stamp_status, stamp_approved_by_name from public.approve_letter_stamp('1e700000-0000-0000-0000-00000000c001')$$,
  $$values ('approved'::text, 'مدير الاعتماد الأول'::text)$$,
  'a manager with letters.approve (even without letters.edit) can approve the stamp'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"1e700000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$update public.letters set body = 'tampered after approval'
    where id = '1e700000-0000-0000-0000-00000000c001'$$,
  'P0001',
  'letter_locked',
  'an approved letter is locked against content edits before printing'
);

select lives_ok(
  $$update public.letters set printed_at = now()
    where id = '1e700000-0000-0000-0000-00000000c001' and printed_at is null$$,
  'a stamp-approved unprinted letter can still be marked printed'
);

reset role;
\endif

select * from finish();
rollback;
