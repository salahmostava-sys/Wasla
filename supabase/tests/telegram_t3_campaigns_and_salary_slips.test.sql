-- T3 campaigns + private salary-slip delivery — database-level coverage for
-- 20260819010000_telegram_data_campaigns.sql and
-- 20260819030000_payroll_slips_storage.sql.
--
-- Focuses on what only the database enforces: the new tables are locked to
-- service_role exactly like telegram_rider_requests (no RLS policy grants
-- broad frontend access to pending proposals or payroll deliveries), the
-- payroll-slips bucket is private and PDF-only, and the delivery table's
-- idempotency index actually blocks a second concurrent "sent" row while
-- still allowing a deliberate superseded-then-resend.

begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select case when exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'telegram_salary_slip_deliveries'
) then 'true' else 'false' end as t3_salary_slips_applied \gset

\if :t3_salary_slips_applied

select plan(14);

insert into public.employees (id, name, status) values
  ('f6000000-0000-4000-8000-000000000001', 'رايدر الرواتب', 'active');
insert into public.salary_records (id, employee_id, month_year) values
  ('f6000000-0000-4000-8000-000000000010', 'f6000000-0000-4000-8000-000000000001', '2026-07');

-- ═══ 1. RLS lockdown, matching telegram_rider_requests' own convention ═════
select is(
  (select relrowsecurity from pg_class where oid = 'public.telegram_data_campaigns'::regclass),
  true, 'telegram_data_campaigns has RLS enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.telegram_campaign_recipients'::regclass),
  true, 'telegram_campaign_recipients has RLS enabled'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.telegram_salary_slip_deliveries'::regclass),
  true, 'telegram_salary_slip_deliveries has RLS enabled'
);

select is(
  has_table_privilege('authenticated', 'public.telegram_data_campaigns', 'SELECT'),
  false, 'authenticated has no direct SELECT on campaigns — access only via the server domain'
);
select is(
  has_table_privilege('authenticated', 'public.telegram_salary_slip_deliveries', 'SELECT'),
  false, 'authenticated has no direct SELECT on the salary-slip delivery log'
);
select is(
  has_table_privilege('anon', 'public.telegram_salary_slip_deliveries', 'INSERT'),
  false, 'anon cannot insert a salary-slip delivery row'
);
select is(
  has_table_privilege('service_role', 'public.telegram_salary_slip_deliveries', 'INSERT'),
  true, 'the server''s service-role client can still write delivery rows'
);

-- ═══ 2. payroll-slips bucket ════════════════════════════════════════════════
select is(
  (select public from storage.buckets where id = 'payroll-slips'),
  false, 'the payroll-slips bucket is private, not public'
);
select is(
  (select allowed_mime_types from storage.buckets where id = 'payroll-slips'),
  array['application/pdf'], 'the bucket accepts PDF only'
);

-- ═══ 3. Campaign allowlist round-trip ═══════════════════════════════════════
select lives_ok(
  $$insert into public.telegram_data_campaigns (title, requested_documents, target_mode)
    values ('حملة مستندات', array['iqama','license'], 'all')$$,
  'a campaign requesting only allowlisted documents is accepted'
);

-- ═══ 4. Salary-slip delivery idempotency ════════════════════════════════════
select lives_ok(
  $$insert into public.telegram_salary_slip_deliveries
    (employee_id, month_year, storage_path, status)
    values ('f6000000-0000-4000-8000-000000000001','2026-07','f6.../2026-07.pdf','sent')$$,
  'a first salary-slip delivery row is accepted'
);

select throws_ok(
  $$insert into public.telegram_salary_slip_deliveries
    (employee_id, month_year, storage_path, status)
    values ('f6000000-0000-4000-8000-000000000001','2026-07','f6.../2026-07.pdf','pending')$$,
  '23505', null,
  'a second concurrent claim for the same employee+month is rejected — the idempotency the claim/settle pattern relies on'
);

update public.telegram_salary_slip_deliveries set status = 'superseded'
where employee_id = 'f6000000-0000-4000-8000-000000000001' and month_year = '2026-07';

select lives_ok(
  $$insert into public.telegram_salary_slip_deliveries
    (employee_id, month_year, storage_path, status)
    values ('f6000000-0000-4000-8000-000000000001','2026-07','f6.../2026-07.pdf','pending')$$,
  'after superseding the old row, a deliberate resend can claim a fresh one'
);

select throws_ok(
  $$insert into public.telegram_salary_slip_deliveries
    (employee_id, month_year, storage_path)
    values ('f6000000-0000-4000-8000-000000000001','2099-01','no-such-month.pdf')$$,
  '23503', null,
  'a salary slip for a month with no salary_records row is rejected by the FK — no orphan slip association'
);

\else

select plan(1);
select skip('T3 campaigns/salary-slip migrations are not applied in this replay; run via db:prepush', 1);

\endif

select * from finish();
rollback;
