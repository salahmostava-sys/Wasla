-- Batch A — reconcile approved Production drift.
--
-- Scope is deliberately limited to the eight drift findings that were
-- independently reclassified as TRUE_PRODUCTION_DRIFT and approved for a
-- forward migration. Every other reconciliation finding (semantically
-- equivalent representations, accepted hotfixes, manual Production changes and
-- baseline-only staleness) is intentionally NOT touched here.
--
-- Explicitly out of scope for this migration:
--   * user_telegram_integrations
--   * fresh-project default ACL differences
--   * dead-code drops (calc_tier_salary, preview_salary_for_month_v2)
--   * any other schema cleanup
--
-- Every statement is idempotent so this replays cleanly onto a fresh baseline
-- build (where the intended state is already present) and onto Production
-- (where it is not).

BEGIN;

-- ── 1-2. system_settings client-company name defaults ────────────────────────
-- Source of intent: 20260723000000_rebrand_to_wasla.sql, which set both
-- defaults to '' and documented that project_name_* is the CLIENT COMPANY name,
-- not the product name — the product name («وصلة / Wasla») lives in the
-- frontend and is only used as a display fallback when the company name is
-- blank. Production drifted back to holding the product name as the column
-- default, contradicting that decision.
--
-- Only the DEFAULT is reset. Existing row values are deliberately left alone:
-- an administrator may have set a legitimate company name since, and rewriting
-- stored data is not part of the approved scope.
ALTER TABLE public.system_settings
  ALTER COLUMN project_name_ar SET DEFAULT '',
  ALTER COLUMN project_name_en SET DEFAULT '';

-- ── 3-7. stale pre-unification RLS policies ──────────────────────────────────
-- Source of intent: 20260606000007_unified_rls_policies.sql, which dropped each
-- of these legacy policies immediately before creating its unified_* successor.
-- In Production the CREATE half took effect but the DROP half did not, leaving
-- redundant permissive policies alongside their replacements. They encode
-- equivalent authorization logic (PostgreSQL OR-combines permissive policies),
-- so this is cruft removal rather than a privilege change.
--
-- Guard: refuse to drop a legacy policy unless its unified replacement is
-- actually present, so a partially-applied unified_rls_policies migration can
-- never leave a table with no permissive policy at all.
DO $$
DECLARE
  missing TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'admin_action_log'
      AND policyname = 'unified_insert_policy'
  ) THEN
    missing := array_append(missing, 'admin_action_log.unified_insert_policy');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'maintenance_parts'
      AND policyname = 'unified_select_policy'
  ) THEN
    missing := array_append(missing, 'maintenance_parts.unified_select_policy');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'spare_parts'
      AND policyname = 'unified_select_policy'
  ) THEN
    missing := array_append(missing, 'spare_parts.unified_select_policy');
  END IF;

  IF array_length(missing, 1) IS NOT NULL THEN
    RAISE EXCEPTION
      'Refusing to drop legacy policies; unified replacement(s) missing: %',
      array_to_string(missing, ', ');
  END IF;
END;
$$;

DROP POLICY IF EXISTS "admin_action_log_insert_policy" ON public.admin_action_log;
DROP POLICY IF EXISTS "Operations/admin can manage maintenance_parts" ON public.maintenance_parts;
DROP POLICY IF EXISTS "Active users can view maintenance_parts" ON public.maintenance_parts;
DROP POLICY IF EXISTS "Admin/operations can manage spare_parts" ON public.spare_parts;
DROP POLICY IF EXISTS "Active users can view spare_parts" ON public.spare_parts;

-- ── 8. restore the missing updated_at trigger ────────────────────────────────
-- Source of intent: 20260801013156_telegram_rider_self_service.sql, which
-- created the table and this trigger in one atomic block. In Production the
-- table, its constraints, indexes and sibling audit trigger are all present but
-- this BEFORE UPDATE trigger is not, so backend writes in
-- server/lib/telegramRiderSelfService.js and server/lib/domains/telegram.js
-- that do not set updated_at explicitly leave the column stale.
DROP TRIGGER IF EXISTS telegram_rider_requests_updated_at ON public.telegram_rider_requests;
CREATE TRIGGER telegram_rider_requests_updated_at
  BEFORE UPDATE ON public.telegram_rider_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

COMMIT;
