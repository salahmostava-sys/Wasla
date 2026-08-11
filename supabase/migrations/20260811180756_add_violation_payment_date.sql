BEGIN;

ALTER TABLE public.external_deductions
  ADD COLUMN IF NOT EXISTS payment_date date;

UPDATE public.external_deductions
SET payment_date = COALESCE(payment_date, incident_date)
WHERE type = 'fine' AND payment_status = 'paid' AND payment_date IS NULL;

COMMIT;
