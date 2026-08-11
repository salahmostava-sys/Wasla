begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into public.employees (
  id,
  name,
  sponsorship_status,
  telegram_chat_id,
  telegram_notifications_enabled
)
values (
  '82000000-0000-0000-0000-000000000001',
  'Telegram status test rider',
  'sponsored',
  820000001,
  true
);

update public.employees
set sponsorship_status = 'absconded'
where id = '82000000-0000-0000-0000-000000000001';

select is(
  (select telegram_notifications_enabled from public.employees where id = '82000000-0000-0000-0000-000000000001'),
  false,
  'marking an employee absconded disables Telegram automatically'
);

update public.employees
set sponsorship_status = 'sponsored'
where id = '82000000-0000-0000-0000-000000000001';

select is(
  (select telegram_notifications_enabled from public.employees where id = '82000000-0000-0000-0000-000000000001'),
  true,
  'returning an absconded employee enables Telegram automatically'
);

update public.employees
set telegram_notifications_enabled = false,
    name = 'Telegram status test rider updated'
where id = '82000000-0000-0000-0000-000000000001';

select is(
  (select telegram_notifications_enabled from public.employees where id = '82000000-0000-0000-0000-000000000001'),
  false,
  'unrelated employee updates preserve a manually disabled Telegram preference'
);

select * from finish();
rollback;

