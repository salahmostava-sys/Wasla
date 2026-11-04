-- READ-ONLY precheck for 20261104150000_leave_ledger_write_guard.sql.
-- Apply AFTER 20261104130000 (it copies approve/cancel from that migration).
begin read only;

-- 1) 20261104130000 must already be applied (the guard trigger exists). Expect 1 row.
select tgname from pg_trigger
where tgrelid = 'public.leave_requests'::regclass and tgname = 'trg_leave_requests_guard_transition';

-- 2) Must not be applied yet. Expect 0 rows.
select tgname from pg_trigger
where tgrelid = 'public.leave_ledger'::regclass and tgname = 'trg_leave_ledger_guard_insert';

-- 3) Direct-insert history: manual 'adjustment' / 'opening' rows with large or
--    suspicious amounts (what F-03 allowed). Review; nothing is changed.
select employee_id, source, days, entry_date, created_by, note
from public.leave_ledger
where (source = 'adjustment' and ref_id is null and abs(days) >= 30)
   or (source = 'opening' and abs(days) > 365)
order by entry_date desc;

-- 4) Information: past encashments (what a minted balance would have paid).
select employee_id, days, entry_date, created_by from public.leave_ledger
where source = 'encashment' order by entry_date desc;

-- 5) Accrual jobs must be SECURITY DEFINER (they keep working as non end-user roles).
select proname, prosecdef from pg_proc
where pronamespace = 'public'::regnamespace and proname in ('accrue_monthly_leave', 'backfill_leave_accrual');

rollback;
