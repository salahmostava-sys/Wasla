-- Disposable local validation: mirror CURRENT Production (131400 applied, 131500 pending).
-- Run before applying 20260813150000 through migration path.

DO $$
BEGIN
  IF to_regclass('private.role_permission_templates') IS NULL THEN
    RAISE EXCEPTION 'Expected 131400 state: private.role_permission_templates must exist';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'is_super_admin'
  ) THEN
    RAISE EXCEPTION 'Expected 131400-only state: profiles.is_super_admin must not exist yet';
  END IF;

  IF to_regprocedure('private.guard_profiles_super_admin()') IS NOT NULL THEN
    RAISE EXCEPTION 'Expected 131400-only state: guard_profiles_super_admin trigger function must not exist yet';
  END IF;
END;
$$;
