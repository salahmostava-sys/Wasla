-- Keep historical stock editable while requiring every new purchase to have an invoice.

BEGIN;

ALTER TABLE public.spare_parts
  DROP CONSTRAINT IF EXISTS spare_parts_invoice_id_required;

CREATE OR REPLACE FUNCTION public.require_invoice_for_new_spare_part()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.invoice_id IS NULL AND (TG_OP = 'INSERT' OR OLD.invoice_id IS NOT NULL) THEN
    RAISE EXCEPTION 'لا يمكن تسجيل قطعة غيار جديدة بدون فاتورة';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS require_invoice_for_new_spare_part ON public.spare_parts;
CREATE TRIGGER require_invoice_for_new_spare_part
  BEFORE INSERT OR UPDATE OF invoice_id ON public.spare_parts
  FOR EACH ROW EXECUTE FUNCTION public.require_invoice_for_new_spare_part();

COMMIT;
