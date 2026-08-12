-- ==================================================
-- SECURITY REMEDIATION MIGRATION (CANDIDATE ONLY)
-- DO NOT place in supabase/migrations/ until human review approves.
-- Targets: public.vehicle_mileage, public.locked_months,
--          public.maintenance_logs, public.vehicle_mileage_daily
-- ==================================================

-- --------------------------------------------------------------------------
-- public.vehicle_mileage
-- --------------------------------------------------------------------------

-- Reason: Obsolete parallel policies superseded by unified_* (20260606000007)
--         but never dropped. Permissive OR makes effective access depend on
--         the broadest surviving policy and blocks clean hardening.
-- Source history: Created 20260309003853 / 20260320100000; unified added
--                 20260606000007; unified hardened 20260628130500.
-- Intended effective access:
--   SELECT/INSERT/UPDATE/DELETE → is_active_user AND (admin OR operations)

DROP POLICY IF EXISTS "Admin/operations can manage vehicle_mileage" ON public.vehicle_mileage;
DROP POLICY IF EXISTS "Ops/admin can view vehicle_mileage" ON public.vehicle_mileage;

-- No new CREATE required: unified_* policies from 20260628130500 remain final.

-- --------------------------------------------------------------------------
-- public.locked_months
-- --------------------------------------------------------------------------

-- Reason: unified_select_policy trailing `OR is_active_user()` reduces SELECT
--         to any active account, contradicting admin/finance write controls.
-- Source history: Writes restricted admin/finance since 20260324002310;
--                 SELECT broadened 20260323150000–20260606000006;
--                 20260606000007 added privileged OR paths but kept broad tail;
--                 20260628130500 copied broad tail forward.
-- Intended effective access:
--   SELECT → is_active_user AND (admin OR finance)
--   INSERT/UPDATE/DELETE → is_active_user AND (admin OR finance) (unchanged intent)

DROP POLICY IF EXISTS "unified_select_policy" ON public.locked_months;

CREATE POLICY "unified_select_policy"
  ON public.locked_months
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- public.maintenance_logs
-- --------------------------------------------------------------------------

-- Reason: unified_select_policy trailing `OR is_active_user()` re-broadened
--         SELECT after deliberate narrowing in restrict_pii.
-- Source history: Narrowed 20260320100000_restrict_pii_rls.sql (admin/ops);
--                 table recreated broad 20260328221000; unified OR-tail
--                 20260606000007 / 20260628130500.
-- Intended effective access:
--   SELECT → is_active_user AND (admin OR operations)
--   INSERT/UPDATE/DELETE → unchanged (admin OR operations)

DROP POLICY IF EXISTS "unified_select_policy" ON public.maintenance_logs;

CREATE POLICY "unified_select_policy"
  ON public.maintenance_logs
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'operations'::public.app_role)
    )
  );

-- --------------------------------------------------------------------------
-- public.vehicle_mileage_daily
-- --------------------------------------------------------------------------

-- Reason: unified_select_policy trailing `OR is_active_user()` re-broadened
--         SELECT after deliberate role-scoped policies.
-- Source history: Narrowed 20260320100000 (admin/ops); expanded intentionally
--                 20260324120001_vehicle_mileage_daily_rls_finance.sql to
--                 admin + operations + finance + hr; OR-tail introduced
--                 20260606000006 / 20260606000007 / 20260628130500.
-- Intended effective access:
--   SELECT → is_active_user AND (admin OR operations OR finance OR hr)
--   INSERT/UPDATE/DELETE → unchanged (admin OR operations OR finance)

DROP POLICY IF EXISTS "unified_select_policy" ON public.vehicle_mileage_daily;

CREATE POLICY "unified_select_policy"
  ON public.vehicle_mileage_daily
  FOR SELECT
  TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (
      has_role(auth.uid(), 'admin'::public.app_role)
      OR has_role(auth.uid(), 'operations'::public.app_role)
      OR has_role(auth.uid(), 'finance'::public.app_role)
      OR has_role(auth.uid(), 'hr'::public.app_role)
    )
  );
