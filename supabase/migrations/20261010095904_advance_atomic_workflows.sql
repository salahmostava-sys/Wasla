-- New financial workflows only; existing advances and payroll routines are unchanged.
BEGIN;
CREATE FUNCTION public.advance_installment_schedule(p_first_month text, p_amount numeric, p_count integer)
RETURNS TABLE(month_year text, amount numeric)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_start date;
  v_cents bigint;
  v_base bigint;
BEGIN
  IF p_first_month IS NULL OR p_first_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' OR left(p_first_month, 4) = '0000' OR
     p_amount IS NULL OR p_amount <= 0 OR p_amount > 99999999.99 OR p_amount <> round(p_amount, 2) OR
     p_count IS NULL OR p_count < 1 THEN
    RAISE EXCEPTION 'Invalid installment schedule' USING ERRCODE = '22023';
  END IF;
  v_start := (p_first_month || '-01')::date;
  v_cents := (p_amount * 100)::bigint;
  IF p_count > v_cents OR p_count > (10000 - extract(year FROM v_start)) * 12 - extract(month FROM v_start) + 1 THEN
    RAISE EXCEPTION 'Invalid installment count' USING ERRCODE = '22023';
  END IF;
  v_base := v_cents / p_count;
  RETURN QUERY SELECT to_char(v_start + make_interval(months => n), 'YYYY-MM'),
    (CASE WHEN n = p_count - 1 THEN v_cents - v_base * (p_count - 1) ELSE v_base END)::numeric / 100
    FROM generate_series(0, p_count - 1) AS n;
END;
$$;
REVOKE ALL ON FUNCTION public.advance_installment_schedule(text, numeric, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_installment_schedule(text, numeric, integer) TO authenticated, service_role;

CREATE FUNCTION public.edit_advance_with_installments(p_advance_id uuid, p_payload jsonb, p_expected jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_advance public.advances%ROWTYPE;
  v_amount numeric := (p_payload ->> 'amount')::numeric;
  v_monthly numeric := (p_payload ->> 'monthly_amount')::numeric;
  v_first text := p_payload ->> 'first_deduction_month';
  v_preserved numeric;
  v_preserved_count integer;
  v_pending_count integer;
  v_deleted integer;
  v_count integer;
  v_remaining numeric;
  v_month date;
  v_last_paid text;
  v_installment record;
BEGIN
  IF v_amount IS NULL OR v_monthly IS NULL OR v_amount <= 0 OR v_monthly <= 0 OR
     v_amount > 99999999.99 OR v_monthly > 99999999.99 OR
     v_amount <> round(v_amount, 2) OR v_monthly <> round(v_monthly, 2) OR
     coalesce(p_payload ->> 'disbursement_date', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' OR
     (p_payload ->> 'status') IS NULL THEN
    RAISE EXCEPTION 'Invalid advance fields' USING ERRCODE = '22023';
  END IF;
  PERFORM * FROM public.advance_installment_schedule(v_first, v_amount, 1);
  SELECT * INTO v_advance FROM public.advances WHERE id = p_advance_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Advance unavailable or not authorized' USING ERRCODE = '42501'; END IF;
  IF p_expected IS DISTINCT FROM jsonb_build_object(
    'amount', v_advance.amount, 'monthly_amount', v_advance.monthly_amount,
    'total_installments', v_advance.total_installments, 'first_deduction_month', v_advance.first_deduction_month,
    'disbursement_date', v_advance.disbursement_date, 'status', v_advance.status,
    'note', v_advance.note, 'attachment_url', v_advance.attachment_url) THEN
    RAISE EXCEPTION 'Advance changed; reload before editing' USING ERRCODE = '40001';
  END IF;
  PERFORM id FROM public.advance_installments WHERE advance_id = p_advance_id ORDER BY id FOR UPDATE;
  SELECT coalesce(sum(amount) FILTER (WHERE status IN ('deducted', 'deferred')), 0),
    count(*) FILTER (WHERE status IN ('deducted', 'deferred')),
    count(*) FILTER (WHERE status = 'pending'), max(month_year) FILTER (WHERE status = 'deducted')
    INTO v_preserved, v_preserved_count, v_pending_count, v_last_paid
    FROM public.advance_installments WHERE advance_id = p_advance_id;
  IF v_amount < v_preserved THEN
    RAISE EXCEPTION 'Amount is below paid or deferred installments' USING ERRCODE = '22023';
  END IF;
  v_count := v_advance.total_installments;
  IF v_amount IS DISTINCT FROM v_advance.amount OR v_monthly IS DISTINCT FROM v_advance.monthly_amount OR
     v_first IS DISTINCT FROM v_advance.first_deduction_month THEN
    v_remaining := v_amount - v_preserved;
    v_count := CASE WHEN v_remaining = 0 THEN 0 ELSE least((v_remaining * 100)::bigint,
      greatest(ceil(v_amount / v_monthly) - v_preserved_count, 1))::integer END;
    DELETE FROM public.advance_installments WHERE advance_id = p_advance_id AND status = 'pending';
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    IF v_deleted <> v_pending_count THEN
      RAISE EXCEPTION 'Installment deletion not authorized' USING ERRCODE = '42501';
    END IF;
    v_month := (v_first || '-01')::date;
    IF v_last_paid IS NOT NULL THEN v_month := greatest(v_month, (v_last_paid || '-01')::date + interval '1 month'); END IF;
    IF v_count > 0 THEN
      FOR v_installment IN SELECT * FROM public.advance_installment_schedule(to_char(v_month, 'YYYY-MM'), v_remaining, v_count) LOOP
        WHILE EXISTS (SELECT 1 FROM public.advance_installments WHERE advance_id = p_advance_id AND month_year = to_char(v_month, 'YYYY-MM')) LOOP
          v_month := v_month + interval '1 month';
        END LOOP;
        IF extract(year FROM v_month) > 9999 THEN RAISE EXCEPTION 'Schedule exceeds supported dates' USING ERRCODE = '22023'; END IF;
        INSERT INTO public.advance_installments(advance_id, month_year, amount, status)
          VALUES (p_advance_id, to_char(v_month, 'YYYY-MM'), v_installment.amount, 'pending');
        v_month := v_month + interval '1 month';
      END LOOP;
    END IF;
    v_count := v_count + v_preserved_count;
  END IF;
  UPDATE public.advances SET amount = v_amount, monthly_amount = v_monthly,
    total_installments = v_count, first_deduction_month = v_first,
    disbursement_date = (p_payload ->> 'disbursement_date')::date,
    status = (p_payload ->> 'status')::public.advance_status,
    note = p_payload ->> 'note', attachment_url = p_payload ->> 'attachment_url'
    WHERE id = p_advance_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Advance update not authorized' USING ERRCODE = '42501'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.edit_advance_with_installments(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_advance_with_installments(uuid, jsonb, jsonb) TO authenticated, service_role;

CREATE TABLE public.advance_import_batches (
  fingerprint text PRIMARY KEY CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  payload_hash text NOT NULL,
  row_count integer NOT NULL CHECK (row_count > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.advance_import_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.advance_import_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.advance_import_batches TO authenticated;
GRANT ALL ON public.advance_import_batches TO service_role;
CREATE POLICY advance_import_batches_read ON public.advance_import_batches FOR SELECT TO authenticated
  USING ((public.is_internal_user() AND public.has_permission('financials', 'write')) OR
    (public.is_active_user(auth.uid()) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'finance'::public.app_role))));
CREATE POLICY advance_import_batches_insert ON public.advance_import_batches FOR INSERT TO authenticated
  WITH CHECK ((public.is_internal_user() AND public.has_permission('financials', 'write')) OR
    (public.is_active_user(auth.uid()) AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'finance'::public.app_role))));

CREATE FUNCTION public.import_advances_with_installments(p_fingerprint text, p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_hash text;
  v_claimed integer;
  v_existing text;
  v_row jsonb;
  v_id uuid;
  v_amount numeric;
  v_monthly numeric;
  v_count integer;
BEGIN
  IF p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$' OR
     p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Invalid advance import' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_rows) = 0 THEN RAISE EXCEPTION 'Empty advance import' USING ERRCODE = '22023'; END IF;
  v_hash := encode(extensions.digest(p_rows::text, 'sha256'), 'hex');
  INSERT INTO public.advance_import_batches(fingerprint, payload_hash, row_count)
    VALUES (p_fingerprint, v_hash, jsonb_array_length(p_rows)) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_claimed = ROW_COUNT;
  IF v_claimed = 0 THEN
    SELECT payload_hash INTO v_existing FROM public.advance_import_batches WHERE fingerprint = p_fingerprint;
    IF v_existing IS DISTINCT FROM v_hash THEN
      RAISE EXCEPTION 'Import fingerprint payload mismatch' USING ERRCODE = '22023';
    END IF;
    RETURN 0;
  END IF;
  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    v_amount := (v_row ->> 'amount')::numeric;
    v_monthly := (v_row ->> 'monthly_amount')::numeric;
    IF v_amount IS NULL OR v_monthly IS NULL OR v_amount <= 0 OR v_monthly <= 0 OR
       v_amount > 99999999.99 OR v_monthly > 99999999.99 OR v_amount <> round(v_amount, 2) OR v_monthly <> round(v_monthly, 2) OR
       coalesce(v_row ->> 'disbursement_date', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' OR
       (v_row ->> 'status') IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Invalid imported amount or fields' USING ERRCODE = '22023';
    END IF;
    v_count := ceil(v_amount / v_monthly)::integer;
    IF (v_row ->> 'total_installments')::integer IS DISTINCT FROM v_count THEN
      RAISE EXCEPTION 'Invalid imported installment count' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.advances(employee_id, amount, monthly_amount, total_installments,
      disbursement_date, first_deduction_month, status, note, attachment_url)
      VALUES ((v_row ->> 'employee_id')::uuid, v_amount, v_monthly, v_count,
        (v_row ->> 'disbursement_date')::date, v_row ->> 'first_deduction_month', 'active',
        v_row ->> 'note', v_row ->> 'attachment_url') RETURNING id INTO v_id;
    INSERT INTO public.advance_installments(advance_id, month_year, amount, status)
      SELECT v_id, s.month_year, s.amount, 'pending'
      FROM public.advance_installment_schedule(v_row ->> 'first_deduction_month', v_amount, v_count) AS s;
  END LOOP;
  RETURN jsonb_array_length(p_rows);
END;
$$;
REVOKE ALL ON FUNCTION public.import_advances_with_installments(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_advances_with_installments(text, jsonb) TO authenticated, service_role;

CREATE FUNCTION public.create_advance_with_installments(p_request_id uuid, p_payload jsonb)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.import_advances_with_installments(
    encode(extensions.digest('quick-advance:' || p_request_id::text, 'sha256'), 'hex'),
    jsonb_build_array(p_payload));
$$;
REVOKE ALL ON FUNCTION public.create_advance_with_installments(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_advance_with_installments(uuid, jsonb) TO authenticated, service_role;
COMMIT;
