-- delete_maintenance_invoice — the transactional RPC that fixes the invoice
-- ghost-record bug: deleting an invoice's spare parts left maintenance_invoices
-- and maintenance_invoice_items untouched, so the invoice kept reappearing in
-- the archive. This RPC deletes the invoice, the spare parts it created, and
-- (by FK cascade) its item snapshots, in one transaction — refusing outright
-- when any of those parts has already been consumed in maintenance history.
--
-- Fixture shape: one admin caller (deletes), one 'viewer' caller who can see
-- maintenance data but holds neither the admin nor operations role (blocked at
-- the DELETE, not the SELECT), and one caller who can see nothing at all
-- (blocked at the SELECT). Five invoices, each isolating exactly one behaviour,
-- so a failure in one scenario cannot be explained away by cross-contamination
-- from another. See the Callers block below for why "sees nothing" requires
-- denying BOTH the view permission and the role.
--
-- The suite runs only under `db:prepush`, which supplies this pending migration
-- to the replay as an extra. A plain `db:baseline-reset` replays only migrations
-- already applied to Production, so the guard below stands the suite down there.

begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

-- This suite asserts the state produced by
-- 20260816130000_delete_maintenance_invoice.sql, which is a pending migration
-- until it is pushed. Detect it by its observable effect rather than by
-- version number, matching the convention in target_bonus_once_per_month.test.sql.
select case when exists (
  select 1
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'delete_maintenance_invoice'
) then 'true' else 'false' end as delete_rpc_applied \gset

\if :delete_rpc_applied

select plan(31);

-- ── Callers ──────────────────────────────────────────────────────────────────
--
-- Reading maintenance_invoices passes on EITHER of two permissive policies —
-- has_permission('maintenance','view') OR the admin/operations-role ALL policy,
-- since permissive policies are OR'd and an ALL policy covers SELECT. Reading
-- maintenance_parts (the guard) has no role-based sibling and is
-- permission-only. Deleting either table is role-only. The three callers below
-- are chosen to separate those surfaces:
--
-- U1: admin WITH maintenance view+delete — satisfies every read and both
--     DELETE policies. Used for the successful delete and the consumed-part block.
-- U2: viewer WITH maintenance view, no admin/operations role — reads the invoice
--     via the permission branch, but both DELETE policies filter every row out.
--     Isolates the ROW_COUNT/WS003 path specifically.
-- U3: no role AND maintenance view explicitly denied — fails both read branches,
--     so it cannot see the invoice at all and the function stops at its first
--     SELECT, before the guard or either DELETE runs. Denying view alone would
--     not be enough for a caller that held the admin or operations role, which
--     is why U3 has no role row either.
insert into auth.users (id, email)
values
  ('af000000-0000-0000-0000-000000000001', 'invoice-delete-admin@example.test'),
  ('af000000-0000-0000-0000-000000000002', 'invoice-delete-viewer@example.test'),
  ('af000000-0000-0000-0000-000000000003', 'invoice-delete-noaccess@example.test');

update public.profiles set is_active = true
where id in (
  'af000000-0000-0000-0000-000000000001',
  'af000000-0000-0000-0000-000000000002',
  'af000000-0000-0000-0000-000000000003'
);

insert into public.user_roles (user_id, role) values
  ('af000000-0000-0000-0000-000000000001', 'admin'),
  ('af000000-0000-0000-0000-000000000002', 'viewer');
-- U3 deliberately has no role row at all.

-- U3's explicit can_view=false is deliberate, not an omission left to default:
-- has_permission() falls back to a per-role default template when a user has
-- no override row at all, and every role's template except 'hr' grants
-- maintenance view by default — 'viewer', the template a role-less user falls
-- back to, included. A user without any row here would therefore still see
-- the invoice. An explicit false is the only way to model "this caller
-- genuinely cannot view maintenance data" regardless of role-default nuances.
insert into public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete) values
  ('af000000-0000-0000-0000-000000000001', 'maintenance', true, true, true),
  ('af000000-0000-0000-0000-000000000002', 'maintenance', true, false, false),
  ('af000000-0000-0000-0000-000000000003', 'maintenance', false, false, false);

-- ── Fixtures ─────────────────────────────────────────────────────────────────
-- inv_success: two unconsumed parts — the clean delete case (A).
insert into public.maintenance_invoices (id, invoice_number, invoice_date, supplier, attachment_url)
values ('a1000000-0000-0000-0000-000000000001', 'TEST-SUCCESS', '2026-08-01', 'Test Supplier Success', 'invoices/test-success.jpg');
insert into public.spare_parts (id, name_ar, stock_quantity, unit_cost, invoice_id) values
  ('a2000000-0000-0000-0000-000000000001', 'ok part 1', 5, 10, 'a1000000-0000-0000-0000-000000000001'),
  ('a2000000-0000-0000-0000-000000000002', 'ok part 2', 3, 20, 'a1000000-0000-0000-0000-000000000001');

-- inv_blocked: one part already consumed in maintenance history — the refusal
-- case (B), the rollback case (H), and the FK-restrict defence-in-depth case (G).
insert into public.maintenance_invoices (id, invoice_number, invoice_date, supplier, attachment_url)
values ('a1000000-0000-0000-0000-000000000002', 'TEST-BLOCKED', '2026-08-02', 'Test Supplier Blocked', 'invoices/test-blocked.jpg');
insert into public.spare_parts (id, name_ar, stock_quantity, unit_cost, invoice_id) values
  ('a2000000-0000-0000-0000-000000000003', 'consumed part', 7, 30, 'a1000000-0000-0000-0000-000000000002');

insert into public.vehicles (id, plate_number) values ('a3000000-0000-0000-0000-000000000001', 'TEST-INV-DEL');
-- maintenance_logs.type is CHECK-constrained to a fixed Arabic vocabulary; take
-- the first allowed literal straight from the constraint rather than guessing
-- or hard-coding a value that could drift out of sync with it.
insert into public.maintenance_logs (id, vehicle_id, type)
select
  'a4000000-0000-0000-0000-000000000001',
  'a3000000-0000-0000-0000-000000000001',
  (regexp_match(pg_get_constraintdef(oid), $re$'([^']+)'$re$))[1]
from pg_constraint
where conname = 'maintenance_logs_type_check';

insert into public.maintenance_parts (maintenance_log_id, part_id, quantity_used, cost_at_time)
values ('a4000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000003', 1, 30);

-- inv_no_access: invisible to U3 — the "hidden by RLS at the first SELECT" case (D).
insert into public.maintenance_invoices (id, invoice_number, invoice_date, supplier, attachment_url)
values ('a1000000-0000-0000-0000-000000000003', 'TEST-NOACCESS', '2026-08-03', 'Test Supplier NoAccess', 'invoices/test-noaccess.jpg');

-- inv_rls_block: zero parts, so the guard and the parts delete are both no-ops —
-- isolates the ROW_COUNT/WS003 path (E) to the invoice DELETE alone.
insert into public.maintenance_invoices (id, invoice_number, invoice_date, supplier, attachment_url)
values ('a1000000-0000-0000-0000-000000000004', 'TEST-RLSBLOCK', '2026-08-04', 'Test Supplier RlsBlock', 'invoices/test-rlsblock.jpg');

-- inv_control: never targeted by any delete attempt below — the untouched-data
-- control (F), asserted at the very end.
insert into public.maintenance_invoices (id, invoice_number, invoice_date, supplier, attachment_url)
values ('a1000000-0000-0000-0000-000000000005', 'TEST-CONTROL', '2026-08-05', 'Test Supplier Control', 'invoices/test-control.jpg');
insert into public.spare_parts (id, name_ar, stock_quantity, unit_cost, invoice_id) values
  ('a2000000-0000-0000-0000-000000000004', 'control part', 4, 15, 'a1000000-0000-0000-0000-000000000005');

-- ═════════════════════════════════════════════════════════════════════════════
-- Fixture sanity — the trigger-populated item snapshots exist before any test
-- runs, so a later "0 items" assertion is provably a deletion, not an absent
-- fixture.
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select count(*)::int from public.maintenance_invoice_items where invoice_id = 'a1000000-0000-0000-0000-000000000001'),
  2,
  'fixture: inv_success starts with 2 item snapshots'
);
select is(
  (select count(*)::int from public.maintenance_invoice_items where invoice_id = 'a1000000-0000-0000-0000-000000000002'),
  1,
  'fixture: inv_blocked starts with 1 item snapshot'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- A. Successful delete — invoice, its parts, and (by cascade) its items all go;
--    the attachment path for post-commit storage cleanup comes back correctly.
-- ═════════════════════════════════════════════════════════════════════════════
select set_config('request.jwt.claims', '{"sub":"af000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'af000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select results_eq(
  $$select attachment_url from public.delete_maintenance_invoice('a1000000-0000-0000-0000-000000000001')$$,
  $$values ('invoices/test-success.jpg'::text)$$,
  'A: the admin caller''s delete returns the invoice''s stored attachment path'
);

reset role;

select is(
  (select count(*)::int from public.maintenance_invoices where id = 'a1000000-0000-0000-0000-000000000001'),
  0, 'A: the invoice row is gone'
);
select is(
  (select count(*)::int from public.spare_parts where invoice_id = 'a1000000-0000-0000-0000-000000000001'),
  0, 'A: its spare parts are gone'
);
select is(
  (select count(*)::int from public.maintenance_invoice_items where invoice_id = 'a1000000-0000-0000-0000-000000000001'),
  0, 'A: its item snapshots are gone too, removed by the FK CASCADE'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- B/H. A part consumed in maintenance history blocks the whole delete, and the
--      failure leaves no partial state behind — invoice, parts, and items all
--      survive exactly as they were.
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select count(*)::int from public.maintenance_invoices where id = 'a1000000-0000-0000-0000-000000000002'),
  1, 'B: before the blocked attempt, inv_blocked is present'
);
select is(
  (select count(*)::int from public.spare_parts where invoice_id = 'a1000000-0000-0000-0000-000000000002'),
  1, 'B: before the blocked attempt, its part is present'
);
select is(
  (select count(*)::int from public.maintenance_invoice_items where invoice_id = 'a1000000-0000-0000-0000-000000000002'),
  1, 'B: before the blocked attempt, its item snapshot is present'
);

select set_config('request.jwt.claims', '{"sub":"af000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'af000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select * from public.delete_maintenance_invoice('a1000000-0000-0000-0000-000000000002')$$,
  'WS002',
  'لا يمكن حذف الفاتورة لأن بعض أصنافها مستخدمة في سجلات الصيانة',
  'B: a part referenced by maintenance history blocks the delete with WS002, even for an authorized caller'
);

reset role;

select is(
  (select count(*)::int from public.maintenance_invoices where id = 'a1000000-0000-0000-0000-000000000002'),
  1, 'H: after the refusal, inv_blocked still exists — no partial delete'
);
select is(
  (select count(*)::int from public.spare_parts where invoice_id = 'a1000000-0000-0000-0000-000000000002'),
  1, 'H: after the refusal, its spare part still exists'
);
select is(
  (select count(*)::int from public.maintenance_invoice_items where invoice_id = 'a1000000-0000-0000-0000-000000000002'),
  1, 'H: after the refusal, its item snapshot still exists'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- G. FK semantics — the cascade and restrict rules the RPC's design leans on,
--    proved structurally (delete_rule) and, for the consumed part, proved
--    functionally by bypassing the RPC's own guard entirely: even a raw DELETE
--    issued directly against spare_parts is stopped by the RESTRICT foreign key
--    from maintenance_parts. That is defence in depth — a bug in the guard
--    above would still not let a consumed part disappear.
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (
    select rc.delete_rule
    from information_schema.table_constraints tc
    join information_schema.referential_constraints rc on rc.constraint_name = tc.constraint_name
    where tc.table_name = 'maintenance_invoice_items' and tc.constraint_type = 'FOREIGN KEY'
      and tc.constraint_name = (
        select conname from pg_constraint
        where conrelid = 'public.maintenance_invoice_items'::regclass
          and confrelid = 'public.maintenance_invoices'::regclass
      )
  ),
  'CASCADE',
  'G: maintenance_invoice_items.invoice_id -> maintenance_invoices is ON DELETE CASCADE'
);
select is(
  (
    select rc.delete_rule
    from information_schema.table_constraints tc
    join information_schema.referential_constraints rc on rc.constraint_name = tc.constraint_name
    where tc.table_name = 'spare_parts' and tc.constraint_type = 'FOREIGN KEY'
      and tc.constraint_name = (
        select conname from pg_constraint
        where conrelid = 'public.spare_parts'::regclass
          and confrelid = 'public.maintenance_invoices'::regclass
      )
  ),
  'RESTRICT',
  'G: spare_parts.invoice_id -> maintenance_invoices is ON DELETE RESTRICT'
);
select is(
  (
    select rc.delete_rule
    from information_schema.table_constraints tc
    join information_schema.referential_constraints rc on rc.constraint_name = tc.constraint_name
    where tc.table_name = 'maintenance_parts' and tc.constraint_type = 'FOREIGN KEY'
      and tc.constraint_name = (
        select conname from pg_constraint
        where conrelid = 'public.maintenance_parts'::regclass
          and confrelid = 'public.spare_parts'::regclass
      )
  ),
  'RESTRICT',
  'G: maintenance_parts.part_id -> spare_parts is ON DELETE RESTRICT'
);

-- As the table owner, entirely outside the RPC — proves the RESTRICT FK itself
-- protects a consumed part, independent of delete_maintenance_invoice's guard.
-- The explicit NULL is required: every 3-arg throws_ok(sql, code, X) treats X as
-- an expected EXACT message, not a free-text label (verified against pgtap's own
-- source — the 3- and even the integer-typed 3-arg overload both delegate to the
-- 4-arg form with the message slot filled by that third argument). NULL there is
-- what skips the message comparison and lets the fourth argument be the label.
select throws_ok(
  $$delete from public.spare_parts where id = 'a2000000-0000-0000-0000-000000000003'$$,
  '23503', null,
  'G: a direct DELETE on a consumed spare part is stopped by the maintenance_parts FK, with or without the RPC''s own guard'
);

-- maintenance_invoice_items DOES carry a table-level DELETE grant for
-- `authenticated` (confirmed against the replayed catalog — it is broader than
-- the "SELECT and INSERT only" the migration's own comment claims, which this
-- discovery corrects). What actually stops a direct delete is RLS: the table
-- has policies for SELECT and INSERT only, and Postgres denies every row for a
-- command with no applicable policy — so the statement below runs to
-- completion but removes nothing, rather than raising an error.
select set_config('request.jwt.claims', '{"sub":"af000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'af000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select results_eq(
  $$delete from public.maintenance_invoice_items where invoice_id = 'a1000000-0000-0000-0000-000000000002' returning id$$,
  $$select id from public.maintenance_invoice_items where false$$,
  'G: maintenance_invoice_items has no DELETE policy, so RLS denies every row — a direct delete removes nothing; the FK CASCADE is the only path that can remove it'
);

reset role;

select is(
  (select count(*)::int from public.maintenance_invoice_items where invoice_id = 'a1000000-0000-0000-0000-000000000002'),
  1, 'G: the item snapshot is still there after the no-op direct delete attempt'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- C. An invoice id that does not exist at all raises WS001, for an otherwise
--    fully authorized caller — proves the message covers genuine absence, not
--    only RLS-hidden rows (see D below for that case).
-- ═════════════════════════════════════════════════════════════════════════════
select set_config('request.jwt.claims', '{"sub":"af000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'af000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select * from public.delete_maintenance_invoice('a1000000-0000-0000-0000-00000000ffff')$$,
  'WS001',
  'الفاتورة غير موجودة',
  'C: an unknown invoice id raises WS001'
);

select throws_ok(
  $$select * from public.delete_maintenance_invoice(null)$$,
  'WS001',
  'معرف الفاتورة مطلوب',
  'C: a null invoice id raises WS001 before any lookup'
);

reset role;

-- ═════════════════════════════════════════════════════════════════════════════
-- D. Unauthorized / RLS — a caller with no 'maintenance' permission at all
--    cannot even see the invoice, so it cannot silently "succeed": the delete
--    never reaches the guard or either DELETE statement, and the row survives.
-- ═════════════════════════════════════════════════════════════════════════════
select set_config('request.jwt.claims', '{"sub":"af000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'af000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select * from public.delete_maintenance_invoice('a1000000-0000-0000-0000-000000000003')$$,
  'WS001',
  'الفاتورة غير موجودة',
  'D: a caller with no maintenance permission cannot see the invoice, so it cannot delete it'
);

reset role;

select is(
  (select count(*)::int from public.maintenance_invoices where id = 'a1000000-0000-0000-0000-000000000003'),
  1, 'D: the invoice the unauthorized caller could not see is still there'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- E. RLS silently filtering a DELETE to 0 rows is caught, not reported as
--    success. This caller has maintenance VIEW (so the initial SELECT and the
--    guard both succeed) but holds neither the admin nor operations role, so
--    both DELETE policies filter every row out — reaching the ROW_COUNT check
--    that WS003 exists for.
-- ═════════════════════════════════════════════════════════════════════════════
select set_config('request.jwt.claims', '{"sub":"af000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'af000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select * from public.delete_maintenance_invoice('a1000000-0000-0000-0000-000000000004')$$,
  'WS003',
  'لا تملك صلاحية حذف الفواتير',
  'E: a viewer who can see the invoice but lacks the admin/operations role is refused with WS003, not a silent no-op success'
);

reset role;

select is(
  (select count(*)::int from public.maintenance_invoices where id = 'a1000000-0000-0000-0000-000000000004'),
  1, 'E: the invoice the viewer could see but not delete is still there'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- F. Unrelated data is untouched throughout — checked last, after every attempt
--    above (successful, blocked, and refused).
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select count(*)::int from public.maintenance_invoices where id = 'a1000000-0000-0000-0000-000000000005'),
  1, 'F: the untouched control invoice survives every attempt above'
);
select is(
  (select count(*)::int from public.spare_parts where invoice_id = 'a1000000-0000-0000-0000-000000000005'),
  1, 'F: its spare part survives too'
);
select is(
  (select count(*)::int from public.maintenance_invoice_items where invoice_id = 'a1000000-0000-0000-0000-000000000005'),
  1, 'F: its item snapshot survives too'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- I. Concurrency guard — NOT directly exercisable here. pgTAP runs a test file
--    as one script inside a single session/transaction, so there is no second,
--    genuinely concurrent backend to race against; simulating one would mean
--    introducing a new extension dependency (dblink/postgres_fdw) into a test
--    file for the sake of one locking assertion, which is a worse trade than
--    documenting the mechanism and pinning its structural precondition.
--
--    The claim being protected: `PERFORM ... FOR UPDATE` on the invoice's spare
--    parts, taken before the consumed-parts guard runs, closes the window where
--    a part could be consumed between the check and the delete. That relies on
--    two facts holding together:
--      1. inserting into maintenance_parts takes a lock on the spare_parts row
--         it references (required for any FK to be enforced at all), and
--      2. that lock is taken immediately at INSERT time, not deferred to COMMIT.
--    (2) is what the assertion below pins: an FK declared DEFERRABLE can push
--    its check — and so its lock — to commit time, which would reopen exactly
--    the race the FOR UPDATE is there to close. NOT DEFERRABLE is the default,
--    but the default is not the guarantee; this fixes it so a future migration
--    cannot silently make the FK deferrable and reopen the race unnoticed.
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (
    select condeferrable
    from pg_constraint
    where conrelid = 'public.maintenance_parts'::regclass
      and confrelid = 'public.spare_parts'::regclass
  ),
  false,
  'I: maintenance_parts.part_id -> spare_parts is NOT DEFERRABLE, so its row lock is taken at INSERT time, not deferred to COMMIT — the structural precondition the FOR UPDATE guard relies on'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- Privilege posture — pinned so a future rewrite of this function cannot
-- silently escalate it. CREATE OR REPLACE resets any attribute it does not
-- restate, which is exactly how a rewrite can widen privileges by accident
-- while "only" changing business logic (see the target-bonus migration's own
-- note on this for calculate_order_salary_for_app).
-- ═════════════════════════════════════════════════════════════════════════════
select ok(
  not (select prosecdef from pg_proc where oid = 'public.delete_maintenance_invoice(uuid)'::regprocedure),
  'privileges: delete_maintenance_invoice stays SECURITY INVOKER'
);
select ok(
  not has_function_privilege('anon', 'public.delete_maintenance_invoice(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.delete_maintenance_invoice(uuid)', 'EXECUTE'),
  'privileges: delete_maintenance_invoice EXECUTE is granted to authenticated only, not anon'
);

\else

select plan(1);
select skip(
  'delete_maintenance_invoice migration 20260816130000 is not applied in this replay; run via db:prepush',
  1
);

\endif

select * from finish();
rollback;
