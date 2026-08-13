-- FORWARD-ONLY remediation (NOT in supabase/migrations/)
-- Apply to existing databases that received baseline before trigger fix.
-- Source: 20260726000000_salary_approval_endpoint.sql (trigger definition)

DROP TRIGGER IF EXISTS protect_approved_salary_record ON public.salary_records;

CREATE TRIGGER protect_approved_salary_record
  BEFORE INSERT OR UPDATE OR DELETE ON public.salary_records
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_approved_salary_record();
