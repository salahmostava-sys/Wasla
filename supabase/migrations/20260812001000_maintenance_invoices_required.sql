-- One invoice is the source of truth for all purchased spare parts.
-- Existing inventory is preserved as legacy data; only new purchases must have an invoice.

BEGIN;

CREATE TABLE IF NOT EXISTS public.maintenance_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL CHECK (length(btrim(invoice_number)) > 0),
  invoice_date DATE NOT NULL,
  supplier TEXT NOT NULL CHECK (length(btrim(supplier)) > 0),
  attachment_url TEXT NOT NULL CHECK (length(btrim(attachment_url)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT maintenance_invoices_supplier_number_key UNIQUE (supplier, invoice_number)
);

ALTER TABLE public.maintenance_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Active users can view maintenance_invoices" ON public.maintenance_invoices;
CREATE POLICY "Active users can view maintenance_invoices"
  ON public.maintenance_invoices FOR SELECT TO authenticated
  USING (is_active_user(auth.uid()));

DROP POLICY IF EXISTS "Admin/operations can manage maintenance_invoices" ON public.maintenance_invoices;
CREATE POLICY "Admin/operations can manage maintenance_invoices"
  ON public.maintenance_invoices FOR ALL TO authenticated
  USING (
    is_active_user(auth.uid())
    AND (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'operations'))
  )
  WITH CHECK (
    is_active_user(auth.uid())
    AND (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'operations'))
  );

DROP TRIGGER IF EXISTS update_maintenance_invoices_updated_at ON public.maintenance_invoices;
CREATE TRIGGER update_maintenance_invoices_updated_at
  BEFORE UPDATE ON public.maintenance_invoices
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.spare_parts
  ADD COLUMN IF NOT EXISTS invoice_id UUID REFERENCES public.maintenance_invoices(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_spare_parts_invoice_id ON public.spare_parts(invoice_id);

-- Backfill only records that already contain complete, verifiable invoice details.
INSERT INTO public.maintenance_invoices (invoice_number, invoice_date, supplier, attachment_url)
SELECT DISTINCT invoice_number, invoice_date, supplier, invoice_attachment_url
FROM public.spare_parts
WHERE invoice_number IS NOT NULL
  AND invoice_date IS NOT NULL
  AND supplier IS NOT NULL
  AND invoice_attachment_url IS NOT NULL
  AND length(btrim(invoice_number)) > 0
  AND length(btrim(supplier)) > 0
  AND length(btrim(invoice_attachment_url)) > 0
ON CONFLICT (supplier, invoice_number) DO NOTHING;

UPDATE public.spare_parts AS part
SET invoice_id = invoice.id
FROM public.maintenance_invoices AS invoice
WHERE part.invoice_id IS NULL
  AND part.invoice_number = invoice.invoice_number
  AND part.invoice_date = invoice.invoice_date
  AND part.supplier = invoice.supplier
  AND part.invoice_attachment_url = invoice.attachment_url;

-- New purchases must be linked to an invoice. Legacy inventory remains editable
-- so staff can correct its stock before attaching its historical invoice later.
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

CREATE OR REPLACE FUNCTION public.create_maintenance_invoice_with_items(
  p_invoice_number TEXT,
  p_invoice_date DATE,
  p_supplier TEXT,
  p_attachment_url TEXT,
  p_items JSONB
)
RETURNS TABLE (
  id UUID,
  invoice_number TEXT,
  invoice_date DATE,
  supplier TEXT,
  attachment_url TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_invoice_id UUID;
  v_item JSONB;
  v_name TEXT;
  v_quantity NUMERIC;
  v_unit_cost NUMERIC;
BEGIN
  IF length(btrim(coalesce(p_invoice_number, ''))) = 0
     OR p_invoice_date IS NULL
     OR length(btrim(coalesce(p_supplier, ''))) = 0
     OR length(btrim(coalesce(p_attachment_url, ''))) = 0 THEN
    RAISE EXCEPTION 'رقم الفاتورة وتاريخها والمورد وملفها حقول إلزامية';
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'يجب إضافة بند واحد على الأقل إلى الفاتورة';
  END IF;

  INSERT INTO public.maintenance_invoices (invoice_number, invoice_date, supplier, attachment_url)
  VALUES (btrim(p_invoice_number), p_invoice_date, btrim(p_supplier), btrim(p_attachment_url))
  RETURNING maintenance_invoices.id INTO v_invoice_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_name := btrim(coalesce(v_item ->> 'name_ar', ''));
    v_quantity := (v_item ->> 'quantity')::NUMERIC;
    v_unit_cost := (v_item ->> 'unit_cost')::NUMERIC;

    IF length(v_name) = 0 OR v_quantity IS NULL OR v_quantity <= 0 OR v_unit_cost IS NULL OR v_unit_cost < 0 THEN
      RAISE EXCEPTION 'كل بند يحتاج اسماً وكمية موجبة وسعر شراء صحيحاً';
    END IF;

    INSERT INTO public.spare_parts (
      name_ar, stock_quantity, min_stock_alert, unit, unit_cost, supplier,
      invoice_id, invoice_number, invoice_date, invoice_attachment_url
    ) VALUES (
      v_name, v_quantity, 5, 'قطعة', v_unit_cost, btrim(p_supplier),
      v_invoice_id, btrim(p_invoice_number), p_invoice_date, btrim(p_attachment_url)
    );
  END LOOP;

  RETURN QUERY
  SELECT invoice.id, invoice.invoice_number, invoice.invoice_date, invoice.supplier, invoice.attachment_url, invoice.created_at
  FROM public.maintenance_invoices AS invoice
  WHERE invoice.id = v_invoice_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_maintenance_invoice_with_items(TEXT, DATE, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_maintenance_invoice_with_items(TEXT, DATE, TEXT, TEXT, JSONB) TO authenticated;

COMMIT;
