-- Replace a dead-code RLS clause on attendance_status_configs.
--
-- 20260628130500_fix_all_remaining_rls.sql:515 reads:
--   USING ( ((is_active_user(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role)) OR true) )
-- The trailing `OR true` makes the role check unreachable — the policy always
-- evaluates to true. Not a data leak (this table only holds attendance-status
-- label/config metadata, already readable by every active user before this
-- policy existed, per docs/SUPABASE_USAGE_CLASSIFICATION.md), but it reads as
-- an admin-gated policy while behaving as an open one. Replaced with the
-- policy that actually reflects intent: any active user may read this
-- reference config, matching how the table is consumed by every user's
-- attendance UI.

BEGIN;

DROP POLICY IF EXISTS "unified_select_policy" ON public."attendance_status_configs";
CREATE POLICY "unified_select_policy" ON public."attendance_status_configs" FOR SELECT
  USING ( is_active_user(auth.uid()) );

COMMIT;
