-- READ-ONLY precheck for 20261104130000_leave_request_transition_guard.sql.
-- Run in the Supabase SQL editor BEFORE applying the migration. It changes nothing.
begin read only;

-- 1) The three RPCs must exist, be SECURITY INVOKER and keep their grants
--    (CREATE OR REPLACE in the migration preserves both). Expect 3 rows,
--    security_definer = false, authenticated_can_execute = true.
select p.proname,
       p.prosecdef as security_definer,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('approve_leave_request', 'reject_leave_request', 'cancel_leave_request')
order by p.proname;

-- 2) The migration must not already be applied. Expect 0 rows.
select tgname from pg_trigger
where tgrelid = 'public.leave_requests'::regclass and tgname = 'trg_leave_requests_guard_transition';

-- 3) The RPC bodies in production must match the repo (approve/cancel from
--    20260810140000, reject from 20260810130000): expect calls_apply_attendance true for approve
--    and calls_revoke_attendance true for cancel (both false for reject). If false, production drifted: stop and tell the developer.
select proname,
       prosrc like '%apply_leave_to_attendance%'   as calls_apply_attendance,
       prosrc like '%revoke_leave_from_attendance%' as calls_revoke_attendance
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('approve_leave_request', 'cancel_leave_request', 'reject_leave_request');

-- 4) (apply_leave_to_attendance / revoke_leave_from_attendance only read the table: ignore them.)
--    Anything else writing leave_requests under a user JWT would be refused
--    after the migration. Any other function body touching the table: review rows.
select p.oid::regprocedure as function_name
from pg_proc p
where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  and p.prosrc ilike '%leave_requests%'
  and p.proname not in ('approve_leave_request', 'reject_leave_request', 'cancel_leave_request',
                        'leave_requests_reject_overlap', 'leave_requests_guard_transition');

-- 5) Information: approved requests with a balance-affecting type but no ledger
--    deduction (what F-01 could have produced before the fix). Review, do not auto-fix.
select r.id, r.employee_id, r.deducted_days, r.reviewed_at
from public.leave_requests r
join public.leave_types t on t.id = r.leave_type_id
where r.status = 'approved' and t.affects_balance and r.deducted_days > 0
  and not exists (select 1 from public.leave_ledger l where l.ref_id = r.id and l.source = 'request');

rollback;
