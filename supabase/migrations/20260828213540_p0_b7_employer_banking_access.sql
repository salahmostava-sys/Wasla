-- B7 / W-014: separate employer banking data from ordinary establishment reads.
--
-- The public trade_registers relation contains both harmless company identity
-- fields and employer bank credentials used by WPS. PostgreSQL RLS is row-level
-- only, so the base table is reduced to safe column privileges for client roles.
-- Sensitive fields remain available only through private, permission-checked
-- implementations with small public invoker wrappers.

BEGIN;

-- Preserve safe metadata reads while making employer banking columns unavailable
-- through PostgREST/table queries made by anon or authenticated clients.
REVOKE SELECT ON TABLE public.trade_registers
  FROM PUBLIC, anon, authenticated;

GRANT SELECT (
  id,
  name,
  name_en,
  cr_number,
  notes,
  created_at,
  mol_establishment_number,
  address,
  tax_number
)
  ON TABLE public.trade_registers
  TO authenticated;

-- Only the settings authority may read the employer banking fields. The
-- implementation is deliberately private; the public functions below are
-- SECURITY INVOKER compatibility surfaces and cannot bypass this check.
CREATE OR REPLACE FUNCTION private.get_trade_register_for_settings()
RETURNS TABLE (
  id uuid,
  name text,
  name_en text,
  cr_number text,
  notes text,
  created_at timestamptz,
  mol_establishment_number text,
  address text,
  employer_iban text,
  employer_bank_code text,
  tax_number text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_active_user(auth.uid())
     OR NOT private.has_permission('settings', 'view') THEN
    RAISE EXCEPTION 'Employer banking-data permission is required'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    trade_register.id,
    trade_register.name,
    trade_register.name_en,
    trade_register.cr_number,
    trade_register.notes,
    trade_register.created_at,
    trade_register.mol_establishment_number,
    trade_register.address,
    trade_register.employer_iban,
    trade_register.employer_bank_code,
    trade_register.tax_number
  FROM public.trade_registers AS trade_register
  ORDER BY trade_register.created_at
  LIMIT 1;
END;
$$;

COMMENT ON FUNCTION private.get_trade_register_for_settings() IS
  'Settings-only read of employer banking data. Uses the caller settings.view permission; never accepts an actor id.';

REVOKE ALL ON FUNCTION private.get_trade_register_for_settings()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.get_trade_register_for_settings()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_trade_register_for_settings()
RETURNS TABLE (
  id uuid,
  name text,
  name_en text,
  cr_number text,
  notes text,
  created_at timestamptz,
  mol_establishment_number text,
  address text,
  employer_iban text,
  employer_bank_code text,
  tax_number text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT *
  FROM private.get_trade_register_for_settings();
$$;

REVOKE ALL ON FUNCTION public.get_trade_register_for_settings()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_trade_register_for_settings()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.get_trade_register_for_wps()
RETURNS TABLE (
  name text,
  mol_establishment_number text,
  employer_iban text,
  employer_bank_code text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_active_user(auth.uid())
     OR NOT private.has_permission('settings', 'view') THEN
    RAISE EXCEPTION 'Employer banking-data permission is required'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    trade_register.name,
    trade_register.mol_establishment_number,
    trade_register.employer_iban,
    trade_register.employer_bank_code
  FROM public.trade_registers AS trade_register
  ORDER BY trade_register.created_at
  LIMIT 1;
END;
$$;

COMMENT ON FUNCTION private.get_trade_register_for_wps() IS
  'WPS-only read of employer banking data. Uses the caller settings.view permission; never accepts an actor id.';

REVOKE ALL ON FUNCTION private.get_trade_register_for_wps()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.get_trade_register_for_wps()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_trade_register_for_wps()
RETURNS TABLE (
  name text,
  mol_establishment_number text,
  employer_iban text,
  employer_bank_code text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS $$
  SELECT *
  FROM private.get_trade_register_for_wps();
$$;

REVOKE ALL ON FUNCTION public.get_trade_register_for_wps()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_trade_register_for_wps()
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
