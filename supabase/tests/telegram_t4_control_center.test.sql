-- Telegram T4 canonical history, actor mapping, alert dedupe and privilege posture.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select case when to_regclass('public.telegram_delivery_log') is not null then 'true' else 'false' end as telegram_t4_applied \gset

\if :telegram_t4_applied
select plan(40);

select has_table('public', 'telegram_delivery_log', 'canonical delivery history exists');
select has_table('public', 'telegram_delivery_attempts', 'delivery attempts exist');
select has_table('public', 'telegram_actor_mappings', 'actor mappings exist');
select has_table('public', 'telegram_link_challenges', 'link challenges exist');
select has_table('public', 'telegram_operations_alert_config', 'alert config exists');
select has_table('public', 'telegram_alert_deliveries', 'alert dedupe history exists');

select ok((select relrowsecurity from pg_class where oid = 'public.telegram_delivery_log'::regclass), 'delivery history has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.telegram_delivery_attempts'::regclass), 'attempts have RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.telegram_actor_mappings'::regclass), 'mappings have RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.telegram_link_challenges'::regclass), 'challenges have RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.telegram_operations_alert_config'::regclass), 'alert config has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.telegram_alert_deliveries'::regclass), 'alert deliveries have RLS');

select ok(not has_table_privilege('anon', 'public.telegram_delivery_log', 'SELECT'), 'anon cannot read delivery history');
select ok(not has_table_privilege('authenticated', 'public.telegram_delivery_log', 'SELECT'), 'authenticated cannot read delivery history');
select ok(not has_table_privilege('anon', 'public.telegram_actor_mappings', 'SELECT'), 'anon cannot read mappings');
select ok(not has_table_privilege('authenticated', 'public.telegram_actor_mappings', 'SELECT'), 'authenticated cannot read mappings');
select ok(has_table_privilege('service_role', 'public.telegram_delivery_log', 'SELECT'), 'service role can read delivery history');
select ok(has_table_privilege('service_role', 'public.telegram_actor_mappings', 'SELECT'), 'service role can read mappings');

select has_function('public', 'begin_telegram_delivery_attempt', array['uuid'], 'begin-attempt RPC exists');
select has_function('public', 'settle_telegram_delivery_attempt', array['uuid','integer','text','bigint','text'], 'settle-attempt RPC exists');
select ok(not has_function_privilege('anon', 'public.begin_telegram_delivery_attempt(uuid)', 'EXECUTE'), 'anon cannot begin attempts');
select ok(not has_function_privilege('authenticated', 'public.settle_telegram_delivery_attempt(uuid,integer,text,bigint,text)', 'EXECUTE'), 'authenticated cannot settle attempts');

select has_function(
  'public', 'claim_telegram_link_challenge', array['text','text','timestamp with time zone'],
  'atomic one-time actor-link claim RPC exists'
);
select ok(
  not has_function_privilege('authenticated', 'public.claim_telegram_link_challenge(text,text,timestamp with time zone)', 'EXECUTE'),
  'browser users cannot claim actor-link challenges directly'
);

insert into auth.users (id, email) values
  ('f7000000-0000-4000-8000-000000000101', 't4-link-target@example.test'),
  ('f7000000-0000-4000-8000-000000000102', 't4-link-admin@example.test');
insert into public.telegram_link_challenges (
  id, user_id, code_hash, requested_roles, expires_at, created_by, created_at
) values (
  'f7000000-0000-4000-8000-000000000103',
  'f7000000-0000-4000-8000-000000000101', repeat('a', 64), array['operations'],
  '2026-08-21T12:10:00Z', 'f7000000-0000-4000-8000-000000000102', '2026-08-21T12:00:00Z'
);
select is(
  (select count(*)::integer from public.claim_telegram_link_challenge(
    repeat('a', 64), 'executive', '2026-08-21T12:01:00Z'
  )),
  0,
  'a code cannot be claimed through the wrong bot role'
);
select is(
  (select count(*)::integer from public.claim_telegram_link_challenge(
    repeat('a', 64), 'operations', '2026-08-21T12:01:00Z'
  )),
  1,
  'the correct bot atomically claims an unexpired actor-link code once'
);
select is(
  (select count(*)::integer from public.claim_telegram_link_challenge(
    repeat('a', 64), 'operations', '2026-08-21T12:01:01Z'
  )),
  0,
  'a concurrent or repeated claim cannot reuse the consumed code'
);

select throws_ok(
  $$insert into public.telegram_actor_mappings (user_id, telegram_user_id, executive_enabled, executive_domains, verified_at)
    values (gen_random_uuid(), 99999999, true, array['executive.operations'], now())$$,
  '23503', null, 'unknown Wasla users cannot be mapped'
);
select throws_ok(
  $$insert into public.telegram_delivery_log (bot_role, recipient_type, message_category, delivery_source, safe_preview_text, idempotency_key)
    values ('operations', 'operations_group', 'x', 'x', repeat('x', 501), 'pgtap:oversized')$$,
  '23514', null, 'safe previews are bounded'
);

select has_trigger(
  'public', 'telegram_salary_slip_deliveries', 'mirror_telegram_salary_delivery_trigger',
  'every T3 Payroll salary-slip attempt is mirrored into the T4 Outbox'
);

insert into public.employees (id, name, status, telegram_chat_id) values
  ('f7000000-0000-4000-8000-000000000001', 'Outbox salary fixture', 'active', 700001);
insert into public.salary_records (id, employee_id, month_year) values
  ('f7000000-0000-4000-8000-000000000010', 'f7000000-0000-4000-8000-000000000001', '2026-08');
insert into public.telegram_salary_slip_deliveries
  (id, employee_id, month_year, storage_path, status, telegram_message_id, sent_at) values
  ('f7000000-0000-4000-8000-000000000020', 'f7000000-0000-4000-8000-000000000001', '2026-08', 'salary-SAR-12345.pdf', 'sent', 77, now()),
  ('f7000000-0000-4000-8000-000000000021', 'f7000000-0000-4000-8000-000000000001', '2026-08', 'salary-SAR-99999.pdf', 'failed', null, null);

select is(
  (select count(*)::integer from public.telegram_delivery_log where idempotency_key like 'legacy:salary-slip:f7000000%'),
  2,
  'successful and failed Payroll sends both appear in canonical Outbox history'
);
select is(
  (select count(*)::integer from public.telegram_delivery_log
    where idempotency_key like 'legacy:salary-slip:f7000000%' and bot_role = 'rider' and recipient_type = 'rider'),
  2,
  'Payroll slips are recorded as Rider Bot private-rider deliveries only'
);
select is(
  (select count(*)::integer from public.telegram_delivery_log
    where idempotency_key like 'legacy:salary-slip:f7000000%' and safe_preview_text = 'Salary slip — 2026-08'),
  2,
  'generic Outbox preview contains only the salary-slip label and period'
);
select is(
  (select count(*)::integer from public.telegram_delivery_log
    where idempotency_key like 'legacy:salary-slip:f7000000%'
      and (safe_preview_text ~ '12345|99999|Outbox salary fixture'
        or metadata ?| array['salary_amount','net_salary','gross_salary','payroll'])),
  0,
  'Outbox rows contain no salary amount, employee name, or full payroll payload'
);
select results_eq(
  $$select status from public.telegram_delivery_log where idempotency_key like 'legacy:salary-slip:f7000000%' order by status$$,
  $$values ('failed'::text), ('sent'::text)$$,
  'Outbox preserves independent sent and failed delivery outcomes'
);

select has_function(
  'public', 'claim_telegram_salary_slip_delivery', array['uuid','text','text','uuid','boolean'],
  'atomic salary-slip claim/resend RPC exists'
);
select ok(
  not has_function_privilege('authenticated', 'public.claim_telegram_salary_slip_delivery(uuid,text,text,uuid,boolean)', 'EXECUTE'),
  'browser users cannot claim or resend salary slips directly'
);
select lives_ok(
  $$select public.claim_telegram_salary_slip_delivery(
    'f7000000-0000-4000-8000-000000000001', '2026-08', 'replacement.pdf', null, true
  )$$,
  'an explicit resend atomically supersedes the successful delivery and creates one replacement claim'
);
select throws_ok(
  $$select public.claim_telegram_salary_slip_delivery(
    'f7000000-0000-4000-8000-000000000001', '2026-08', 'second-replacement.pdf', null, true
  )$$,
  '55000', null,
  'a second resend without a current successful delivery is refused'
);
select is(
  (select count(*)::integer from public.telegram_salary_slip_deliveries
    where employee_id = 'f7000000-0000-4000-8000-000000000001'
      and month_year = '2026-08' and status = 'pending'),
  1,
  'a refused concurrent resend leaves exactly one active replacement claim'
);
\else
select plan(1);
select skip('Telegram T4 migration is not applied in this replay', 1);
\endif

select * from finish();
rollback;
