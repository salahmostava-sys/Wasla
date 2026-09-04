-- Disposable local validation only: mirror Production after 20260718000000 + 20260726001000.
-- Production has private.advance_in_my_company and public.employee_in_my_company,
-- but intentionally NO public.advance_in_my_company wrapper.
DROP FUNCTION IF EXISTS public.advance_in_my_company(uuid) CASCADE;

DO $$
BEGIN
  IF to_regprocedure('private.advance_in_my_company(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Expected private.advance_in_my_company(uuid) before permissions migrations';
  END IF;

  IF to_regprocedure('public.advance_in_my_company(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'Production parity requires public.advance_in_my_company to be absent';
  END IF;
END;
$$;
