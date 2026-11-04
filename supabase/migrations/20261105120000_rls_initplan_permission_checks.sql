-- Performance: RLS policies evaluated their permission helpers once per row.
--
-- Nearly every policy in public and storage combines row-independent checks such as
--   is_internal_user() AND has_permission('attendance'::text, 'view'::text)
-- with the row filter. Inside a policy Postgres evaluates those calls for every
-- candidate row, and each helper is a SECURITY DEFINER function with its own
-- search_path that the planner cannot inline. Measured on Production
-- (2026-11-05): one month of attendance (1,489 rows) took 927 ms; with the
-- helpers evaluated once as InitPlans the same read took 185 ms, and the
-- remaining time is the row-dependent employee_in_my_company(employee_id).
-- user_permissions (160 rows) had been index-scanned 106 million times.
--
-- Fix (Supabase lint 0003_auth_rls_initplan): wrap each row-independent call in a
-- scalar subquery, `(SELECT has_permission(...))`, so it runs once per statement.
-- The wrapped helpers are all STABLE and take only literals or auth.uid(), so
-- every policy returns exactly the same rows; InitPlans are evaluated lazily, so
-- AND/OR short-circuiting is unchanged.
--
-- The rewrite reads each policy's current expression and wraps only the matching
-- calls, instead of restating policy text from the repository. Production policy
-- text has drifted from the replay before, and restating it here would silently
-- overwrite that drift. ALTER POLICY keeps each policy's name, roles and command.
-- Scope: every policy in public and storage whose USING or WITH CHECK contains one
-- of the calls below (252 public and 16 storage policies on Production). Running
-- it again is a no-op: a call already preceded by SELECT is left alone.
-- Row-dependent helpers (employee_in_my_company, advance_in_my_company,
-- storage.foldername) are deliberately untouched.
--
-- Recursion guard: the rewriter raises "infinite recursion detected in policy"
-- when it expands a relation that is already being expanded AND whose policies
-- contain a sublink. user_roles' INSERT check reads user_roles (and profiles), so
-- turning a sublink-free policy on a table that policies read from into one with
-- (SELECT ...) would close that cycle. Policies on such tables (today: profiles,
-- user_roles) are rewritten only if they already contain a sublink; on Production
-- that leaves 5 policies, all on single-row-per-user tables, as they are.
BEGIN;

SET LOCAL search_path = public;

DO $migration$
DECLARE
  -- One alternative per row-independent call shape, as pg_get_expr deparses it.
  -- The lookbehinds skip identifier suffixes (xis_internal_user()), calls that are
  -- already wrapped ("( SELECT auth.uid() AS uid)"), and the auth.uid() argument
  -- of a helper call that is itself already wrapped.
  row_independent_call CONSTANT text :=
    '(?<![[:alnum:]_.])(?<!SELECT )('
    || '(?:private\.|public\.)?(?:is_active_user|is_super_admin)\(auth\.uid\(\)\)'
    || '|(?:private\.|public\.)?(?:is_internal_user|has_settings_management_access)\(\)'
    || '|(?:private\.|public\.)?has_permission\(''[a-z_]+''::text, ''[a-z_]+''::text\)'
    || '|(?:public\.)?has_role\(auth\.uid\(\), ''[a-z_]+''::app_role\)'
    || '|(?<!is_active_user\()(?<!is_super_admin\()(?<!has_role\()auth\.uid\(\)'
    || ')';
  target record;
  new_using text;
  new_check text;
  rewritten integer := 0;
BEGIN
  FOR target IN
    WITH sublink_read_relation AS (
      SELECT DISTINCT reference[1]::oid AS relid
      FROM pg_catalog.pg_policy AS policy,
        regexp_matches(
          coalesce(policy.polqual::text, '') || coalesce(policy.polwithcheck::text, ''),
          ':relid (\d+)', 'g'
        ) AS reference
    )
    SELECT
      namespace.nspname AS schema_name,
      relation.relname AS table_name,
      policy.polname AS policy_name,
      pg_get_expr(policy.polqual, policy.polrelid) AS using_expr,
      pg_get_expr(policy.polwithcheck, policy.polrelid) AS check_expr
    FROM pg_catalog.pg_policy AS policy
    JOIN pg_catalog.pg_class AS relation ON relation.oid = policy.polrelid
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname IN ('public', 'storage')
      AND NOT (
        relation.oid IN (SELECT relid FROM sublink_read_relation)
        AND coalesce(policy.polqual::text, '') || coalesce(policy.polwithcheck::text, '') !~ '\{SUBLINK'
      )
    ORDER BY 1, 2, 3
  LOOP
    new_using := regexp_replace(target.using_expr, row_independent_call, '(SELECT \1)', 'g');
    new_check := regexp_replace(target.check_expr, row_independent_call, '(SELECT \1)', 'g');

    CONTINUE WHEN new_using IS NOT DISTINCT FROM target.using_expr
      AND new_check IS NOT DISTINCT FROM target.check_expr;

    EXECUTE format('ALTER POLICY %I ON %I.%I', target.policy_name, target.schema_name, target.table_name)
      || coalesce(' USING (' || new_using || ')', '')
      || coalesce(' WITH CHECK (' || new_check || ')', '');
    rewritten := rewritten + 1;
  END LOOP;

  RAISE NOTICE 'rls_initplan_permission_checks: rewrote % policies', rewritten;
END
$migration$;

COMMIT;
