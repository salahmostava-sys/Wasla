-- Leave balances were all zero: public.accrue_monthly_leave() existed since
-- 20260810120000 but nothing ever called it, so the ledger never received a single
-- 'accrual' row and every balance stayed at the opening value (none entered).
--
-- 1) backfill_leave_accrual() posts every missing month from each active
--    employee's join month up to the given date, through accrue_monthly_leave()
--    itself, so the amount, seniority step and rounding are the existing rule.
--    It is idempotent: leave_ledger_accrual_unique makes repeated months a no-op.
-- 2) The backfill runs once here (decision 2026-10-23: accrue from each
--    employee's join date, not from the system start).
-- 3) pg_cron posts each new month on the 1st, so balances do not freeze again.
BEGIN;

CREATE OR REPLACE FUNCTION public.backfill_leave_accrual(p_through date DEFAULT CURRENT_DATE)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_first_month date;
  v_month       date;
  v_last_month  date := date_trunc('month', p_through)::date;
  v_inserted    integer := 0;
BEGIN
  IF p_through IS NULL THEN
    RAISE EXCEPTION 'p_through is required' USING ERRCODE = '22004';
  END IF;

  SELECT date_trunc('month', min(e.join_date))::date
    INTO v_first_month
  FROM public.employees e
  WHERE e.status = 'active'
    AND e.join_date IS NOT NULL;

  IF v_first_month IS NULL THEN
    RETURN 0;
  END IF;

  v_month := v_first_month;
  WHILE v_month <= v_last_month LOOP
    v_inserted := v_inserted + public.accrue_monthly_leave(v_month);
    v_month := (v_month + INTERVAL '1 month')::date;
  END LOOP;

  RETURN v_inserted;
END;
$$;

COMMENT ON FUNCTION public.backfill_leave_accrual(date) IS
  'Posts every missing monthly leave accrual up to p_through by calling accrue_monthly_leave() per month. Idempotent.';

REVOKE ALL ON FUNCTION public.backfill_leave_accrual(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_leave_accrual(date) TO service_role;

-- Same exposure as the existing accrual function: server-side only.
REVOKE ALL ON FUNCTION public.accrue_monthly_leave(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accrue_monthly_leave(date) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.leave_policies WHERE is_active) THEN
    PERFORM public.backfill_leave_accrual(CURRENT_DATE);
  ELSE
    RAISE NOTICE 'No active leave policy: accrual backfill skipped';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'cron' AND p.proname = 'unschedule'
  ) THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'accrue-monthly-leave';
  END IF;
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;

-- 00:10 UTC on the 1st = 03:10 Riyadh. backfill (not just the current month) so a
-- missed run, or an employee whose join date was entered late, catches up by itself.
SELECT cron.schedule(
  'accrue-monthly-leave',
  '10 0 1 * *',
  $$SELECT public.backfill_leave_accrual(CURRENT_DATE);$$
);

COMMIT;
