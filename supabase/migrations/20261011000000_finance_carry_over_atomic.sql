-- Carry-over is one transaction; the partial unique index is the concurrency guard.
BEGIN;
CREATE UNIQUE INDEX finance_carry_over_source_month_uidx
  ON public.finance_transactions (month_year, reference_id)
  WHERE reference_type = 'carry_over' AND reference_id IS NOT NULL;

CREATE FUNCTION public.carry_over_finance_expenses(p_source_month text, p_month_label text)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_target_month text;
  v_copied integer;
BEGIN
  IF p_source_month IS NULL OR p_source_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
     OR left(p_source_month, 4) IN ('0000', '9999')
     OR p_month_label IS NULL OR length(p_month_label) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid carry-over month or label' USING ERRCODE = '22023';
  END IF;
  IF NOT (public.is_active_user(auth.uid()) AND
      (public.has_role(auth.uid(), 'admin'::public.app_role) OR
       public.has_role(auth.uid(), 'finance'::public.app_role))) THEN
    RAISE EXCEPTION 'Finance access required' USING ERRCODE = '42501';
  END IF;
  v_target_month := to_char(((p_source_month || '-01')::date + interval '1 month')::date, 'YYYY-MM');

  WITH inserted AS (
    INSERT INTO public.finance_transactions
      (type, category, description, amount, month_year, date, is_auto, reference_type, reference_id, notes, created_by)
    SELECT 'expense', source.category,
      coalesce(nullif(source.description, ''), source.category) || ' (مرحّل من ' || p_month_label || ')',
      source.amount, v_target_month, (v_target_month || '-01')::date,
      false, 'carry_over', source.id,
      'carry-over:' || p_source_month || ':' || source.id::text, auth.uid()
    FROM public.finance_transactions AS source
    WHERE source.month_year = p_source_month AND source.type = 'expense' AND NOT source.is_auto
      AND NOT EXISTS (
        SELECT 1 FROM public.finance_transactions AS existing
        WHERE existing.month_year = v_target_month
          AND (existing.notes = 'carry-over:' || p_source_month || ':' || source.id::text
            OR (existing.type = 'expense' AND existing.category = source.category
              AND existing.amount = source.amount AND existing.is_auto = false
              AND existing.notes IS NULL AND existing.reference_type IS NULL
              AND existing.reference_id IS NULL
              AND existing.description = coalesce(nullif(source.description, ''), source.category)
                || ' (مرحّل من ' || p_month_label || ')'))
      )
    ON CONFLICT (month_year, reference_id)
      WHERE reference_type = 'carry_over' AND reference_id IS NOT NULL DO NOTHING
    RETURNING id
  )
  SELECT count(*)::integer INTO v_copied FROM inserted;
  RETURN v_copied;
END;
$$;
REVOKE ALL ON FUNCTION public.carry_over_finance_expenses(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.carry_over_finance_expenses(text, text) TO authenticated;
COMMIT;
