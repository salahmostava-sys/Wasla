-- Telegram multi-bot foundation: configuration shape and credential isolation.

begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select case when exists (
  select 1
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'telegram_settings'
    and column_name = 'operations_bot_token'
) then 'true' else 'false' end as telegram_multi_bot_applied \gset

\if :telegram_multi_bot_applied

select plan(21);

select ok(
  exists (
    select 1
    from pg_constraint
    where conrelid = 'public.telegram_settings'::regclass
      and conname = 'telegram_settings_group_language_mode_check'
      and contype = 'c'
  ),
  'group_language_mode has its CHECK constraint'
);

select lives_ok(
  $$insert into public.telegram_settings (group_language_mode) values ('ar')$$,
  'Arabic group mode is accepted'
);
select lives_ok(
  $$insert into public.telegram_settings (group_language_mode) values ('en')$$,
  'English group mode is accepted'
);
select lives_ok(
  $$insert into public.telegram_settings (group_language_mode) values ('bilingual')$$,
  'bilingual group mode is accepted'
);
select lives_ok(
  $$insert into public.telegram_settings (group_language_mode) values (null)$$,
  'NULL group mode is accepted for backward compatibility'
);
select throws_ok(
  $$insert into public.telegram_settings (group_language_mode) values ('all')$$,
  '23514', null,
  'an unsupported group mode is rejected'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.telegram_settings'::regclass),
  'RLS remains enabled on telegram_settings'
);
select ok(
  not has_table_privilege('anon', 'public.telegram_settings', 'SELECT'),
  'anon has no table SELECT on telegram_settings'
);
select ok(
  not has_table_privilege('authenticated', 'public.telegram_settings', 'SELECT'),
  'authenticated has no table SELECT on telegram_settings'
);

select ok(not has_column_privilege('anon', 'public.telegram_settings', 'operations_bot_token', 'SELECT'),
  'anon cannot select the operations token');
select ok(not has_column_privilege('anon', 'public.telegram_settings', 'executive_bot_token', 'SELECT'),
  'anon cannot select the executive token');
select ok(not has_column_privilege('anon', 'public.telegram_settings', 'operations_group_id', 'SELECT'),
  'anon cannot select the operations group id');
select ok(not has_column_privilege('anon', 'public.telegram_settings', 'group_language_mode', 'SELECT'),
  'anon cannot select the group language mode');
select ok(not has_column_privilege('authenticated', 'public.telegram_settings', 'operations_bot_token', 'SELECT'),
  'authenticated cannot select the operations token');
select ok(not has_column_privilege('authenticated', 'public.telegram_settings', 'executive_bot_token', 'SELECT'),
  'authenticated cannot select the executive token');
select ok(not has_column_privilege('authenticated', 'public.telegram_settings', 'operations_group_id', 'SELECT'),
  'authenticated cannot select the operations group id');
select ok(not has_column_privilege('authenticated', 'public.telegram_settings', 'group_language_mode', 'SELECT'),
  'authenticated cannot select the group language mode');

select ok(has_column_privilege('service_role', 'public.telegram_settings', 'operations_bot_token', 'SELECT'),
  'service_role retains access to the operations token');
select ok(has_column_privilege('service_role', 'public.telegram_settings', 'executive_bot_token', 'SELECT'),
  'service_role retains access to the executive token');
select ok(has_column_privilege('service_role', 'public.telegram_settings', 'operations_group_id', 'SELECT'),
  'service_role retains access to the operations group id');
select ok(has_column_privilege('service_role', 'public.telegram_settings', 'group_language_mode', 'SELECT'),
  'service_role retains access to the group language mode');

\else

select plan(1);
select skip('telegram multi-bot migration 20260817120000 is not applied in this replay; run via db:prepush', 1);

\endif

select * from finish();
rollback;
