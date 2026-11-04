-- F-07 and F-08 (docs/BUG_REPORT_2026-11-04.md).
--
-- F-07: leave_ledger.employee_id is ON DELETE CASCADE, but trg_leave_ledger_append_only
-- rejected every DELETE, so deleting any employee with leave history failed with an
-- error that did not explain why. The trigger now lets a DELETE through only when the
-- owning employee row is already gone (the foreign-key cascade); deleting a ledger row
-- of an existing employee is still refused, for every role. SECURITY DEFINER so the
-- existence check is not filtered by the caller's RLS.
--
-- F-08: advances and external_deductions accept negative amounts and zero installments,
-- and the salary engine subtracts them, so a negative "deduction" raises net pay.
-- CHECKs are added NOT VALID: they apply to every new or updated row without scanning
-- (or failing on) rows that already exist; run the precheck, fix any listed rows, then
-- optionally VALIDATE CONSTRAINT.
BEGIN;

CREATE OR REPLACE FUNCTION public.leave_ledger_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND NOT EXISTS (SELECT 1 FROM public.employees e WHERE e.id = OLD.employee_id) THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION
    'leave_ledger دفتر غير قابل للتعديل — استخدم حركة adjustment معاكسة بدل التعديل أو الحذف';
END;
$$;

REVOKE ALL ON FUNCTION public.leave_ledger_block_mutation() FROM PUBLIC;

ALTER TABLE public.advances
  ADD CONSTRAINT advances_amount_positive CHECK (amount > 0) NOT VALID,
  ADD CONSTRAINT advances_monthly_amount_positive CHECK (monthly_amount > 0) NOT VALID,
  ADD CONSTRAINT advances_installments_positive CHECK (total_installments >= 1) NOT VALID;

ALTER TABLE public.external_deductions
  ADD CONSTRAINT external_deductions_amount_nonnegative CHECK (amount >= 0) NOT VALID;

ALTER TABLE public.employee_wallet_transactions
  ADD CONSTRAINT employee_wallet_transactions_amount_nonnegative CHECK (amount >= 0) NOT VALID;

COMMIT;
