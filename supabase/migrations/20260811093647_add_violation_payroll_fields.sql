ALTER TABLE public.external_deductions ADD COLUMN IF NOT EXISTS payment_status text;
ALTER TABLE public.external_deductions ADD COLUMN IF NOT EXISTS payroll_note text;
ALTER TABLE public.external_deductions DROP CONSTRAINT IF EXISTS external_deductions_payment_status_check;
ALTER TABLE public.external_deductions ADD CONSTRAINT external_deductions_payment_status_check
  CHECK (payment_status IS NULL OR payment_status IN ('unpaid', 'paid'));
UPDATE public.external_deductions
SET payment_status = 'unpaid', approval_status = CASE WHEN approval_status = 'pending' THEN 'approved' ELSE approval_status END
WHERE type = 'fine';
COMMENT ON COLUMN public.external_deductions.payment_status IS 'Fine settlement state. Only unpaid fines are deducted from payroll.';
COMMENT ON COLUMN public.external_deductions.payroll_note IS 'Rider-facing note printed on the payslip for apply_month.';
CREATE INDEX IF NOT EXISTS idx_external_deductions_payroll_fines ON public.external_deductions (apply_month, employee_id)
  WHERE type = 'fine' AND approval_status = 'approved' AND payment_status = 'unpaid';

CREATE OR REPLACE FUNCTION public.transfer_assigned_violation_reviews(p_review_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE review_row public.violation_review_queue%ROWTYPE; deduction_id uuid; transferred_count integer := 0;
BEGIN
  FOR review_row IN SELECT * FROM public.violation_review_queue
    WHERE id = ANY(p_review_ids) AND status = 'pending' AND assigned_employee_id IS NOT NULL FOR UPDATE
  LOOP
    INSERT INTO public.external_deductions (
      employee_id, amount, type, apply_month, incident_date, approval_status, payment_status, note, payroll_note,
      violation_number, violation_time, violation_city, violation_description, violation_plate_number, violation_vehicle_brand
    ) VALUES (
      review_row.assigned_employee_id, review_row.amount, 'fine', to_char(review_row.incident_date, 'YYYY-MM'),
      review_row.incident_date, 'approved', 'unpaid', review_row.note, review_row.note, review_row.violation_number,
      review_row.violation_time, review_row.violation_city, review_row.violation_description,
      review_row.violation_plate_number, review_row.violation_vehicle_brand
    ) RETURNING id INTO deduction_id;
    UPDATE public.violation_review_queue SET status = 'transferred', transferred_deduction_id = deduction_id, updated_at = now()
      WHERE id = review_row.id;
    transferred_count := transferred_count + 1;
  END LOOP;
  RETURN transferred_count;
END; $$;
