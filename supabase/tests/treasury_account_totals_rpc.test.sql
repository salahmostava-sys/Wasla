-- 20261106100200: get_treasury_account_totals sums the ledger with the client's
-- arithmetic (income in; expense and outgoing transfer out; incoming transfer in)
-- and treasury_transactions RLS still decides what a caller sees.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

select ok(
  not (select prosecdef from pg_proc
       where oid = 'public.get_treasury_account_totals()'::regprocedure),
  'get_treasury_account_totals is SECURITY INVOKER'
);
select ok(
  has_function_privilege('authenticated', 'public.get_treasury_account_totals()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.get_treasury_account_totals()', 'EXECUTE'),
  'authenticated may execute it, anon may not'
);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into auth.users (id, email) values
  ('c8000000-0000-4000-8000-000000000001', 'treasury-viewer@example.test'),
  ('c8000000-0000-4000-8000-000000000002', 'treasury-denied@example.test');
update public.profiles set is_active = true, is_super_admin = false where id::text like 'c8000000-%';

delete from public.user_roles where user_id::text like 'c8000000-%';
insert into public.user_roles (user_id, role) values
  ('c8000000-0000-4000-8000-000000000001', 'viewer'),
  ('c8000000-0000-4000-8000-000000000002', 'viewer');

delete from public.user_permissions where user_id::text like 'c8000000-%';
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve) values
  ('c8000000-0000-4000-8000-000000000001', 'treasury', true, false, false, false);

insert into public.treasury_accounts (id, name, type, initial_balance, is_active) values
  ('c8000000-0000-4000-8000-0000000000a1', 'Totals bank', 'bank', 1000, true),
  ('c8000000-0000-4000-8000-0000000000a2', 'Totals cash', 'cash', 0, true),
  ('c8000000-0000-4000-8000-0000000000a3', 'Totals closed', 'custody', 0, false),
  ('c8000000-0000-4000-8000-0000000000a4', 'Totals untouched', 'cash', 0, true);
insert into public.treasury_categories (id, name, type) values
  ('c8000000-0000-4000-8000-0000000000c1', 'Totals income', 'income'),
  ('c8000000-0000-4000-8000-0000000000c2', 'Totals expense', 'expense');

insert into public.treasury_transactions (account_id, category_id, transfer_to_account_id, type, amount) values
  ('c8000000-0000-4000-8000-0000000000a1', 'c8000000-0000-4000-8000-0000000000c1', null, 'income', 100.10),
  ('c8000000-0000-4000-8000-0000000000a1', 'c8000000-0000-4000-8000-0000000000c1', null, 'income', 0.20),
  ('c8000000-0000-4000-8000-0000000000a1', 'c8000000-0000-4000-8000-0000000000c2', null, 'expense', 30.05),
  ('c8000000-0000-4000-8000-0000000000a1', null, 'c8000000-0000-4000-8000-0000000000a2', 'transfer', 20.00),
  ('c8000000-0000-4000-8000-0000000000a2', 'c8000000-0000-4000-8000-0000000000c1', null, 'income', 5.00),
  -- a transfer out of an inactive account still credits the destination
  ('c8000000-0000-4000-8000-0000000000a3', null, 'c8000000-0000-4000-8000-0000000000a2', 'transfer', 7.50);

-- ── Caller with treasury view ───────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c8000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select is(
  (select row(total_in, total_out)::text from public.get_treasury_account_totals()
   where account_id = 'c8000000-0000-4000-8000-0000000000a1'),
  '(100.30,50.05)',
  'source account: incomes in; expense plus outgoing transfer out'
);
select is(
  (select row(total_in, total_out)::text from public.get_treasury_account_totals()
   where account_id = 'c8000000-0000-4000-8000-0000000000a2'),
  '(32.50,0)',
  'destination account: own income plus both incoming transfers'
);
select is(
  (select row(total_in, total_out)::text from public.get_treasury_account_totals()
   where account_id = 'c8000000-0000-4000-8000-0000000000a3'),
  '(0,7.50)',
  'inactive account totals are still returned'
);
select is(
  (select count(*)::integer from public.get_treasury_account_totals()
   where account_id = 'c8000000-0000-4000-8000-0000000000a4'),
  0,
  'an account without ledger rows has no row (the client starts it at zero)'
);

-- Equivalence with the client loop over the same visible ledger.
select set_eq(
  $$select account_id, total_in, total_out from public.get_treasury_account_totals()$$,
  $$select acct, sum(amount_in) as total_in, sum(amount_out) as total_out from (
      select account_id as acct,
             case when type = 'income' then amount else 0 end as amount_in,
             case when type in ('expense', 'transfer') then amount else 0 end as amount_out
      from public.treasury_transactions
      union all
      select transfer_to_account_id, amount, 0
      from public.treasury_transactions where type = 'transfer'
    ) as ledger group by acct$$,
  'totals equal the client arithmetic over every visible ledger row'
);

-- ── Caller without treasury view: RLS hides the ledger ──────────────────────
reset role;
select set_config('request.jwt.claims', '{"sub":"c8000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000002', true);
set local role authenticated;

select is(
  (select count(*)::integer from public.get_treasury_account_totals()),
  0,
  'a caller without treasury view gets no totals'
);

reset role;
set local role anon;
select throws_ok(
  $$select * from public.get_treasury_account_totals()$$,
  '42501', null, 'anon cannot call it'
);

reset role;
rollback;
