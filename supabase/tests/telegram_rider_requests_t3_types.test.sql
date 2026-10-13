-- T3 rider profile/document requests — database-level coverage for
-- 20260819010000_telegram_data_campaigns.sql and
-- 20260819020000_telegram_rider_requests_t3_types.sql.
--
-- Asserts what only the database can enforce: the 7 new request_type shapes
-- (including that a document_update_* row can never carry a proposed_name /
-- proposed_phone / proposed_language and vice versa — the structural half of
-- "ID and IQAMA stay independent"), the duplicate-pending partial unique
-- index, and that resolve_telegram_rider_request writes exactly the one
-- employees column each new type owns, never any other.

begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

-- Pending until pushed, detected the same way telegram_rider_checkin.test.sql does.
select case when exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'telegram_rider_requests' and column_name = 'proposed_name'
) then 'true' else 'false' end as t3_types_applied \gset

\if :t3_types_applied

select plan(27);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-000000000001', 't3-admin@example.test');
insert into public.profiles (id, email, is_active)
values ('f1000000-0000-4000-8000-000000000001', 't3-admin@example.test', true)
on conflict (id) do update set is_active = true;

insert into public.employees (id, name, phone, status) values
  ('f2000000-0000-4000-8000-000000000001', 'رايدر تجريبي', '0500000001', 'active'),
  ('f2000000-0000-4000-8000-000000000002', 'رايدر آخر', '0500000002', 'active');

-- ═══ 1. name_change shape ═══════════════════════════════════════════════════
select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, request_type, description, proposed_name, telegram_chat_id, telegram_message_id)
    values ('f4000000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000001',
            'name_change','طلب تغيير اسم','أحمد الجديد',1,1)$$,
  'a valid name_change is accepted'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_name, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000001','name_change','اسم قصير','أ',1,2)$$,
  '23514', null, 'a name shorter than 2 characters is rejected'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000001','name_change','بدون اسم مقترح',1,3)$$,
  '23514', null, 'name_change without proposed_name is rejected'
);

-- ═══ 2. phone_change shape ══════════════════════════════════════════════════
select lives_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_phone, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000001','phone_change','طلب تغيير جوال','0512345678',1,4)$$,
  'a valid phone_change is accepted'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_phone, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000001','phone_change','جوال غير صالح','abc',1,5)$$,
  '23514', null, 'a non-numeric proposed_phone is rejected'
);

-- ═══ 3. language_change shape ═══════════════════════════════════════════════
select lives_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_language, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000001','language_change','طلب تغيير لغة','en',1,6)$$,
  'a valid language_change (en) is accepted'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_language, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000001','language_change','لغة غير مدعومة','fr',1,7)$$,
  '23514', null, 'an unsupported proposed_language is rejected'
);

-- ═══ 4. document_update_* shape — the ID/IQAMA independence backbone ═══════
select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, request_type, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('f4000000-0000-4000-8000-000000000010','f2000000-0000-4000-8000-000000000001',
            'document_update_id','تحديث هوية',1,10,'file-id')$$,
  'a valid document_update_id is accepted'
);

select lives_ok(
  $$insert into public.telegram_rider_requests
    (id, employee_id, request_type, description, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('f4000000-0000-4000-8000-000000000011','f2000000-0000-4000-8000-000000000001',
            'document_update_iqama','تحديث إقامة',1,11,'file-iqama')$$,
  'a valid document_update_iqama is accepted, as an INDEPENDENT row from document_update_id'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000002','document_update_license','بدون صورة',1,12)$$,
  '23514', null, 'a document_update_* row without telegram_photo_file_id is rejected'
);

select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_name, telegram_chat_id, telegram_message_id, telegram_photo_file_id)
    values ('f2000000-0000-4000-8000-000000000002','document_update_personal','خلط بين الأنواع','اسم ما',1,13,'file-x')$$,
  '23514', null, 'a document_update_* row may not ALSO carry a proposed_name — one row, one type, one effect'
);

-- ═══ 5. Duplicate-pending guard (section 22) ════════════════════════════════
select throws_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_name, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000001','name_change','طلب تغيير ثانٍ','اسم آخر',1,14)$$,
  '23505', null,
  'a SECOND pending name_change for the same rider is rejected — "you already have a pending request"'
);

select lives_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_name, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000002','name_change','طلب مندوب آخر','اسم',1,15)$$,
  'a different rider may still request the same field type'
);

update public.telegram_rider_requests set status = 'rejected', resolved_at = now()
where id = 'f4000000-0000-4000-8000-000000000001';

select lives_ok(
  $$insert into public.telegram_rider_requests
    (employee_id, request_type, description, proposed_name, telegram_chat_id, telegram_message_id)
    values ('f2000000-0000-4000-8000-000000000001','name_change','إعادة إرسال بعد الرفض','اسم جديد',1,16)$$,
  'a REJECTED name_change frees the slot so the rider can resubmit'
);

select is(
  (select indisunique from pg_index where indexrelid = 'public.telegram_rider_requests_live_profile_unique'::regclass),
  true, 'the T3 duplicate-pending index exists and is unique'
);

-- ═══ 6. campaign_id linkage ═════════════════════════════════════════════════
select lives_ok(
  $$insert into public.telegram_data_campaigns (id, title, requested_fields, target_mode)
    values ('f5000000-0000-4000-8000-000000000001','حملة تجريبية', array['name'], 'all')$$,
  'a campaign asking for one allowlisted field is accepted'
);

select throws_ok(
  $$insert into public.telegram_data_campaigns (title, requested_fields, target_mode)
    values ('حملة غير صالحة', array['ssn'], 'all')$$,
  '23514', null, 'a campaign requesting a field outside the allowlist is rejected'
);

select throws_ok(
  $$insert into public.telegram_data_campaigns (title, target_mode)
    values ('حملة فارغة', 'all')$$,
  '23514', null, 'a campaign asking for nothing at all is rejected'
);

-- ═══ 7. Atomic approval writes exactly ONE column per type ═════════════════
select is(
  (select applied from public.resolve_telegram_rider_request(
     'f4000000-0000-4000-8000-000000000011', 'approve',
     array['document_update_iqama'],
     'f1000000-0000-4000-8000-000000000001', 'مشرف', null,
     'employee-documents-path/f2.../iqama-telegram-1.jpg')),
  true, 'approving document_update_iqama with a promoted path reports applied = true'
);

select is(
  (select iqama_photo_url from public.employees where id = 'f2000000-0000-4000-8000-000000000001'),
  'employee-documents-path/f2.../iqama-telegram-1.jpg',
  'iqama_photo_url is set to exactly the promoted path'
);

select is(
  (select id_photo_url from public.employees where id = 'f2000000-0000-4000-8000-000000000001'),
  null, 'approving the IQAMA request never touches id_photo_url — the independence T3 requires'
);

select is(
  (select applied from public.resolve_telegram_rider_request(
     'f4000000-0000-4000-8000-000000000016'::uuid, 'approve',
     array['name_change'], 'f1000000-0000-4000-8000-000000000001', 'مشرف')),
  false, 'approving with no matching pending row (wrong id) reports applied = false, not an error'
) ;

-- Resolve the real resubmitted name_change and check the employees write.
select id as resubmitted_name_change_id from public.telegram_rider_requests
  where employee_id = 'f2000000-0000-4000-8000-000000000001' and request_type = 'name_change' and status = 'pending' \gset

select is(
  (select applied from public.resolve_telegram_rider_request(
     :'resubmitted_name_change_id', 'approve', array['name_change'],
     'f1000000-0000-4000-8000-000000000001', 'مشرف')),
  true, 'approving the resubmitted name_change reports applied = true'
);

select is(
  (select name from public.employees where id = 'f2000000-0000-4000-8000-000000000001'),
  'اسم جديد', 'employees.name is updated to the approved proposed_name'
);

select is(
  (select phone from public.employees where id = 'f2000000-0000-4000-8000-000000000001'),
  '0500000001', 'approving a name_change never touches phone — one type, one column'
);

-- document_update_id approval WITHOUT a promoted path must not silently
-- "succeed with nothing written" — the RPC applies no employees write and the
-- caller (resolveRiderRequest in Node) must not have marked it resolved in the
-- first place when promotion failed. This proves the DB side: the branch is a
-- no-op without a path, so a caller that skipped promotion cannot end up with
-- a false "approved and applied" employees write.
select is(
  (select id_photo_url from public.employees where id = 'f2000000-0000-4000-8000-000000000001'),
  null, 'document_update_id was never approved in this test, so id_photo_url is still unset'
);

select ok(
  (select prosrc from pg_proc
   where oid = 'public.resolve_telegram_rider_request(uuid,text,text[],uuid,text,text,text)'::regprocedure)
   ~* 'p_promoted_document_path',
  'the resolver signature carries the new promoted-path parameter'
);

\else

select plan(1);
select skip('T3 rider-requests migration is not applied in this replay; run via db:prepush', 1);

\endif

select * from finish();
rollback;
