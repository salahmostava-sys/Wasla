create table if not exists public.maintenance_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.maintenance_invoices(id) on delete cascade,
  spare_part_id uuid unique references public.spare_parts(id) on delete set null,
  item_name text not null check (length(btrim(item_name)) > 0),
  quantity numeric not null check (quantity >= 0),
  unit_cost numeric not null check (unit_cost >= 0),
  created_at timestamptz not null default now()
);

create index if not exists maintenance_invoice_items_invoice_id_idx
  on public.maintenance_invoice_items(invoice_id);

alter table public.maintenance_invoice_items enable row level security;
grant select, insert on table public.maintenance_invoice_items to authenticated;

drop policy if exists "Active users can view maintenance invoice items"
  on public.maintenance_invoice_items;
create policy "Active users can view maintenance invoice items"
  on public.maintenance_invoice_items for select to authenticated
  using (is_active_user((select auth.uid())));

drop policy if exists "Admin operations can create maintenance invoice items"
  on public.maintenance_invoice_items;
create policy "Admin operations can create maintenance invoice items"
  on public.maintenance_invoice_items for insert to authenticated
  with check (
    is_active_user((select auth.uid()))
    and (has_role((select auth.uid()), 'admin') or has_role((select auth.uid()), 'operations'))
  );

-- Preserve the best available historical snapshot for invoices created before
-- this table existed. A zero quantity means the old stock was already depleted;
-- unit prices and suppliers remain useful for comparison.
insert into public.maintenance_invoice_items (
  invoice_id, spare_part_id, item_name, quantity, unit_cost, created_at
)
select
  part.invoice_id,
  part.id,
  part.name_ar,
  greatest(part.stock_quantity, 0),
  part.unit_cost,
  coalesce(part.created_at, now())
from public.spare_parts as part
where part.invoice_id is not null
on conflict (spare_part_id) do nothing;

create or replace function public.snapshot_maintenance_invoice_item()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.invoice_id is not null then
    insert into public.maintenance_invoice_items (
      invoice_id, spare_part_id, item_name, quantity, unit_cost
    ) values (
      new.invoice_id, new.id, new.name_ar, new.stock_quantity, new.unit_cost
    )
    on conflict (spare_part_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists snapshot_maintenance_invoice_item on public.spare_parts;
create trigger snapshot_maintenance_invoice_item
after insert on public.spare_parts
for each row execute function public.snapshot_maintenance_invoice_item();
