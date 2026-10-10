-- Telegram photo check-in / check-out — database-level regression coverage for
-- 20260816170000_telegram_rider_photo_checkin.sql.
--
-- Three things are asserted here that cannot be asserted anywhere else: the CHECK
-- constraints (a shape the application could otherwise violate), the partial
-- unique index that carries the real one-live-request-per-rider-per-day rule, and
-- resolve_telegram_rider_request's atomicity — the whole reason the approval flow
-- moved out of Node.

begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

-- Pending until pushed, so detect by observable effect rather than version number
-- (the convention target_bonus_once_per_month.test.sql established).
select case when exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'resolve_telegram_rider_request'
) then 'true' else 'false' end as checkin_applied \gset

\if :checkin_applied

select plan(38);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, email) values
  ('e1000000-0000-4000-8000-000000000001', 'checkin-admin@example.test');
insert into public.profiles (id, email, is_active)
values ('e1000000-0000-4000-8000-000000000001', 'checkin-admin@example.test', true)
on conflict (id) do update set is_active = true;

insert into public.employees (id, name, status) values
  ('e2000000-0000-4000-8000-000000000001', 'رايدر الحضور', 'active'),
  ('e2000000-0000-4000-8000-000000000002', 'رايدر آخر', 'active');

insert into public.vehicles (id, plate_number) values
  ('e3000000-0000-4000-8000-000000000001', 'CHK-0001');

-- ═══ 1. Request types ═══════════════════════════════════════════════════════
select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id)
    values ('e4000000-0000-4000-8000-000000000001','e2000000-0000-4000-8000-000000000001',
            'attendance_correction','2099-01-01','تصحيح حضور',1,1)$$,
  'existing type attendance_correction is still accepted'
);

select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, vehicle_id, request_type, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('e4000000-0000-4000-8000-000000000002','e2000000-0000-4000-8000-000000000001',
            'e3000000-0000-4000-8000-000000000001','vehicle_fault','عطل',1,2,'file-fault')$$,
  'existing type vehicle_fault is still accepted'
);

select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, request_type, description, telegram_chat_id, telegram_message_id, new_iban)
    values ('e4000000-0000-4000-8000-000000000003','e2000000-0000-4000-8000-000000000001',
            'iban_update','ايبان',1,3,'SA1234567890123456789012')$$,
  'existing type iban_update is still accepted'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id)
    values ('e2000000-0000-4000-8000-000000000001','not_a_type','2099-01-02','x',1,90)$$,
  '23514', null, 'an unknown request_type is rejected by the type check'
);

-- ═══ 2. check_in shape — photo is mandatory ═════════════════════════════════
select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id, submitted_at)
    values ('e4000000-0000-4000-8000-000000000010','e2000000-0000-4000-8000-000000000001',
            'check_in','2099-02-01','حضور',1,10,'file-checkin','2099-02-01T06:05:00Z')$$,
  'a valid check_in (dated, with photo) is accepted'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id)
    values ('e2000000-0000-4000-8000-000000000002','check_in','2099-02-01','حضور بلا صورة',1,11)$$,
  '23514', null,
  'check_in WITHOUT a photo is rejected — the proof is the whole point of photo check-in'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('e2000000-0000-4000-8000-000000000002','check_in','حضور بلا تاريخ',1,12,'f')$$,
  '23514', null, 'check_in without requested_date is rejected'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, vehicle_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('e2000000-0000-4000-8000-000000000002','e3000000-0000-4000-8000-000000000001',
            'check_in','2099-02-02','حضور بمركبة',1,13,'f')$$,
  '23514', null, 'check_in carrying a vehicle_id is rejected'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id, new_iban)
    values ('e2000000-0000-4000-8000-000000000002','check_in','2099-02-03','حضور بايبان',1,14,'f','SA1234567890123456789012')$$,
  '23514', null, 'check_in carrying an IBAN is rejected'
);

-- ═══ 3. check_out shape ═════════════════════════════════════════════════════
select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, submitted_at)
    values ('e4000000-0000-4000-8000-000000000020','e2000000-0000-4000-8000-000000000001',
            'check_out','2099-02-01','انصراف',1,20,'2099-02-01T15:40:00Z')$$,
  'a valid check_out (dated, no photo) is accepted'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('e2000000-0000-4000-8000-000000000002','check_out','2099-02-01','انصراف بصورة',1,21,'f')$$,
  '23514', null, 'check_out carrying a photo is rejected — that shape is a check_in'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, telegram_chat_id, telegram_message_id)
    values ('e2000000-0000-4000-8000-000000000002','check_out','انصراف بلا تاريخ',1,22)$$,
  '23514', null, 'check_out without requested_date is rejected'
);

-- ═══ 4. Idempotency ═════════════════════════════════════════════════════════
select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('e2000000-0000-4000-8000-000000000001','check_in','2099-02-01','حضور مكرر',1,30,'file-dup')$$,
  '23505', null,
  'a SECOND pending check_in for the same rider and date is rejected — the old (chat,message,type) key never stopped this'
);

select lives_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('e2000000-0000-4000-8000-000000000002','check_in','2099-02-01','حضور مندوب آخر',1,31,'file-other')$$,
  'a different rider may check in on the same date'
);

select lives_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('e2000000-0000-4000-8000-000000000001','check_in','2099-02-02','حضور يوم آخر',1,32,'file-nextday')$$,
  'the same rider may check in on a different date'
);

select lives_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id)
    values ('e2000000-0000-4000-8000-000000000001','check_out','2099-02-02','انصراف يوم آخر',1,33)$$,
  'check_in and check_out for one rider/date do not collide with each other'
);

-- A rejected request must not block a corrected resubmission: that is exactly why
-- the index is partial on status rather than a plain table constraint.
update public.telegram_rider_requests
set status = 'rejected', resolved_at = now()
where id = 'e4000000-0000-4000-8000-000000000010';

select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, request_type, requested_date, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id, submitted_at)
    values ('e4000000-0000-4000-8000-000000000011','e2000000-0000-4000-8000-000000000001',
            'check_in','2099-02-01','إعادة إرسال بعد الرفض',1,34,'file-resubmit','2099-02-01T07:00:00Z')$$,
  'a REJECTED check_in frees the slot so the rider can resubmit'
);

select is(
  (select indisunique from pg_index where indexrelid = 'public.telegram_rider_requests_live_attendance_unique'::regclass),
  true,
  'the live-attendance idempotency index exists and is unique'
);

-- ═══ 5. submitted_at ════════════════════════════════════════════════════════
select is(
  (select data_type from information_schema.columns
   where table_schema='public' and table_name='telegram_rider_requests' and column_name='submitted_at'),
  'timestamp with time zone',
  'submitted_at is timestamptz — an absolute instant, not a local clock reading'
);

select is(
  (select submitted_at from public.telegram_rider_requests where id='e4000000-0000-4000-8000-000000000011'),
  timestamptz '2099-02-01T07:00:00Z',
  'submitted_at stores the rider''s own submission instant'
);

-- ═══ 6. Atomic resolver ═════════════════════════════════════════════════════
select is(
  (select prosecdef from pg_proc where oid = 'public.resolve_telegram_rider_request(uuid,text,text[],uuid,text,text,text)'::regprocedure),
  false,
  'resolver stays SECURITY INVOKER — no privilege escalation route'
);

-- Approve the resubmitted check_in. submitted_at 07:00Z = 10:00 Riyadh.
select is(
  (select applied from public.resolve_telegram_rider_request(
     'e4000000-0000-4000-8000-000000000011', 'approve',
     array['check_in','check_out','attendance_correction'],
     'e1000000-0000-4000-8000-000000000001', 'مشرف الحضور')),
  true,
  'approving a pending check_in reports applied = true'
);

select is(
  (select status from public.telegram_rider_requests where id='e4000000-0000-4000-8000-000000000011'),
  'resolved', 'the request is marked resolved in the same transaction'
);

select is(
  (select resolved_by from public.telegram_rider_requests where id='e4000000-0000-4000-8000-000000000011'),
  'e1000000-0000-4000-8000-000000000001'::uuid,
  'resolved_by stores the real acting user UUID, not just a display name'
);

select is(
  (select check_in from public.attendance
   where employee_id='e2000000-0000-4000-8000-000000000001' and date='2099-02-01'),
  time '10:00:00',
  'attendance check_in is derived from submitted_at rendered in Asia/Riyadh (07:00Z -> 10:00)'
);

select is(
  (select status::text from public.attendance
   where employee_id='e2000000-0000-4000-8000-000000000001' and date='2099-02-01'),
  'present', 'the approved check_in marks the rider present'
);

-- ═══ 7. Replay ══════════════════════════════════════════════════════════════
update public.attendance set check_in = time '23:59:00'
where employee_id='e2000000-0000-4000-8000-000000000001' and date='2099-02-01';

select is(
  (select applied from public.resolve_telegram_rider_request(
     'e4000000-0000-4000-8000-000000000011', 'approve',
     array['check_in','check_out','attendance_correction'],
     'e1000000-0000-4000-8000-000000000001', 'مشرف ثانٍ')),
  false,
  'a replayed approval reports applied = false instead of re-applying'
);

select is(
  (select outcome from public.resolve_telegram_rider_request(
     'e4000000-0000-4000-8000-000000000011', 'approve',
     array['check_in','check_out','attendance_correction'],
     'e1000000-0000-4000-8000-000000000001', 'مشرف ثانٍ')),
  'already_resolved', 'the replay is reported as already_resolved'
);

select is(
  (select check_in from public.attendance
   where employee_id='e2000000-0000-4000-8000-000000000001' and date='2099-02-01'),
  time '23:59:00',
  'the replay did NOT overwrite attendance — the sentinel value survives'
);

-- ═══ 8. Authorization inside the transaction ════════════════════════════════
select throws_ok(
  $$select * from public.resolve_telegram_rider_request(
      'e4000000-0000-4000-8000-000000000003', 'approve',
      array['check_in','check_out','attendance_correction'],
      'e1000000-0000-4000-8000-000000000001', 'مشرف الحضور')$$,
  'WS011', null,
  'an attendance-scoped caller cannot resolve an iban_update even with a valid id'
);

select is(
  (select status from public.telegram_rider_requests where id='e4000000-0000-4000-8000-000000000003'),
  'pending', 'the refused IBAN request is still pending — nothing was mutated'
);

select is(
  (select iban from public.employees where id='e2000000-0000-4000-8000-000000000001'),
  null, 'the refused IBAN request did not touch the employee record'
);

-- ═══ 9. Rollback on a later failure ═════════════════════════════════════════
-- attendance carries CHECK (check_out >= check_in). Approving a check_out whose
-- time precedes the recorded check_in must abort the WHOLE transaction, leaving
-- the request pending and attendance untouched — proving the write and the
-- resolution are genuinely one unit rather than two statements in sequence.
-- Reuses the check_out already created for 2099-02-01 rather than inserting a
-- second one: the idempotency index above correctly forbids that, so creating a
-- fresh fixture here would be testing the wrong thing. Its submitted_at (15:40Z
-- = 18:40 Riyadh) precedes the 23:59 check_in the replay test left behind.
savepoint before_conflicting_checkout;
select throws_ok(
  $$select * from public.resolve_telegram_rider_request(
      'e4000000-0000-4000-8000-000000000020', 'approve',
      array['check_in','check_out','attendance_correction'],
      'e1000000-0000-4000-8000-000000000001', 'مشرف')$$,
  '23514', null,
  'a check_out earlier than the recorded check_in violates the attendance constraint'
);
rollback to savepoint before_conflicting_checkout;

select is(
  (select status from public.telegram_rider_requests where id='e4000000-0000-4000-8000-000000000020'),
  'pending', 'the failed approval left the request pending — no partial resolution'
);

select is(
  (select check_out from public.attendance
   where employee_id='e2000000-0000-4000-8000-000000000001' and date='2099-02-01'),
  null, 'the failed approval wrote no attendance — the mutation rolled back with it'
);

-- ═══ 10. Unknown request ════════════════════════════════════════════════════
select is(
  (select outcome from public.resolve_telegram_rider_request(
     'e4000000-0000-4000-8000-0000000000ff', 'approve',
     array['check_in'], 'e1000000-0000-4000-8000-000000000001', 'مشرف')),
  'not_found', 'an unknown request id reports not_found rather than raising'
);

select throws_ok(
  $$select * from public.resolve_telegram_rider_request(
      'e4000000-0000-4000-8000-000000000020', 'maybe',
      array['check_out'], 'e1000000-0000-4000-8000-000000000001', 'مشرف')$$,
  'WS010', null, 'an invalid decision is rejected'
);

-- ═══ 11. Concurrency ════════════════════════════════════════════════════════
-- NOT directly exercisable: pgTAP runs one script in one session, so there is no
-- second backend to race against, and simulating one would need dblink — a new
-- extension dependency for a single assertion. The mechanism protecting the
-- invariant is `SELECT ... FOR UPDATE` on the request row inside the resolver:
-- a concurrent approver blocks on that lock, then re-reads status and takes the
-- already_resolved path asserted above. What IS pinned deterministically here is
-- that the lock exists in the function body, since losing it would silently
-- reopen the double-apply window with every other test still passing.
select ok(
  (select prosrc from pg_proc
   where oid = 'public.resolve_telegram_rider_request(uuid,text,text[],uuid,text,text,text)'::regprocedure)
   ~* 'for\s+update',
  'the resolver still takes FOR UPDATE on the request row — the serialisation point for concurrent approvals'
);

\else

select plan(1);
select skip('telegram check-in migration 20260816170000 is not applied in this replay; run via db:prepush', 1);

\endif

select * from finish();
rollback;
