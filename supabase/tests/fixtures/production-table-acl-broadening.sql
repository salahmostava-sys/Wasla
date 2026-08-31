-- Test-only reproduction of the confirmed Production table/default-ACL broadening.
-- Apply with psql and PGOPTIONS='-c wasla.allow_acl_compromise_fixture=on'.
-- The reconnects are intentional: ALTER DEFAULT PRIVILEGES is owner-specific.
-- This file must never be applied outside a disposable local validation stack.

\connect postgres postgres

DO $$
BEGIN
  IF current_setting('wasla.allow_acl_compromise_fixture', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION
      'production ACL fixture refused: set wasla.allow_acl_compromise_fixture=on in a disposable local session';
  END IF;
END
$$;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO anon, authenticated, service_role;

\connect postgres supabase_admin

DO $$
BEGIN
  IF current_setting('wasla.allow_acl_compromise_fixture', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION
      'production ACL fixture refused: set wasla.allow_acl_compromise_fixture=on in a disposable local session';
  END IF;
END
$$;

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO anon, authenticated, service_role;

\connect postgres postgres

DO $$
BEGIN
  IF current_setting('wasla.allow_acl_compromise_fixture', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION
      'production ACL fixture refused: set wasla.allow_acl_compromise_fixture=on in a disposable local session';
  END IF;
END
$$;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
  TO anon, authenticated, service_role;
