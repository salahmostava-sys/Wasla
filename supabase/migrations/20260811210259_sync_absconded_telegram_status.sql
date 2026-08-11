-- Keep the Telegram link intact while automatically controlling whether the
-- rider can receive notifications or use self-service after an absconding report.
create or replace function public.sync_employee_telegram_with_sponsorship_status()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.sponsorship_status::text = 'absconded' then
    new.telegram_notifications_enabled := false;
  elsif tg_op = 'UPDATE'
    and old.sponsorship_status::text = 'absconded'
    and new.sponsorship_status::text is distinct from 'absconded' then
    new.telegram_notifications_enabled := true;
  end if;

  return new;
end;
$$;

drop trigger if exists sync_employee_telegram_with_sponsorship_status
  on public.employees;

create trigger sync_employee_telegram_with_sponsorship_status
before insert or update of sponsorship_status
on public.employees
for each row
execute function public.sync_employee_telegram_with_sponsorship_status();

-- Align existing absconded employees immediately without changing their saved
-- chat IDs, so returning them later can reactivate the same Telegram account.
update public.employees
set telegram_notifications_enabled = false
where sponsorship_status::text = 'absconded'
  and telegram_notifications_enabled is distinct from false;
