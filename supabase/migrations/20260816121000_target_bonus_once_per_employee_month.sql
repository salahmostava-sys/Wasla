-- Batch B — target bonus is awarded ONCE PER EMPLOYEE PER MONTH.
--
-- Approved business rule:
--   For each employee + salary month, target_bonus_awards <= 1, and
--   monthly_target_bonus = COALESCE(MAX(target_bonus), 0) across every scheme
--   the employee qualified under that month. Base/platform earnings continue to
--   sum normally; only the bonus is collapsed to a single highest-eligible
--   award.
--
-- Before this migration the bonus was added inside
-- calculate_order_salary_for_app, i.e. once per call, which produced two
-- distinct duplication routes:
--
--   D1  An employee spanning two or more DIFFERENT qualifying schemes received
--       every qualifying scheme's bonus, summed.
--   D3  When a hybrid app referenced a shared scheme, the grouped branch's
--       NOT EXISTS (... app_hybrid_rules ...) guard failed and every app on
--       that scheme fell through to the ungrouped ELSE branch, which has no
--       v_paid_order_scheme_ids guard — so the SAME scheme's bonus was added
--       once per app.
--
-- Both are eliminated structurally rather than by additional guards: the bonus
-- is no longer added per call at all. It is evaluated exactly once, after the
-- platform loop, from a scheme_id -> qualifying_orders map, with a set-based
-- MAX. That is independent of app/scheme iteration order, never sums, and never
-- depends on first-match ordering.
--
-- Hybrid qualification (approved default): orders earned on hybrid
-- fallback-to-orders days DO count toward target qualification, because
-- qualification is an employee/month property and is not tied to the branch
-- that happened to price the work.
--
-- Deliberately NOT dropped here (recorded as follow-up only):
--   public.calc_tier_salary(integer, uuid)
--   public.preview_salary_for_month_v2(text)
-- Both are application-dead but remain service_role-invocable, so removing them
-- requires separate approval.

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. calculate_order_salary_for_app — platform/scheme BASE EARNINGS ONLY.
--
-- The target-bonus block is removed. p_allow_target_bonus is retained in the
-- signature as a deprecated no-op so the function's identity is unchanged and
-- any existing (including manual/service-role) caller keeps working; it is
-- ignored entirely. Everything else is byte-for-byte the behaviour established
-- by 20260628000004_prioritize_app_scheme_over_pricing_rules.sql.
--
-- SECURITY INVOKER is deliberate and must not be changed back. The hardening in
-- 20260504000001_fix_security_warnings_v3.sql demoted this function with
-- ALTER FUNCTION ... SECURITY INVOKER, but the later CREATE OR REPLACE in
-- 20260628000004 silently re-elevated it to SECURITY DEFINER because it restated
-- the clause. The settled state re-asserts INVOKER (supabase/baseline/
-- 008_reference_data.sql:175), so this rewrite states it explicitly rather than
-- reintroducing the same accidental privilege escalation. CREATE OR REPLACE
-- resets any attribute it does not restate, so the search_path is repeated here
-- for the same reason; EXECUTE grants are preserved by REPLACE and unchanged
-- (REVOKE ALL, then service_role only).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.calculate_order_salary_for_app(
  p_app_id UUID,
  p_orders INTEGER,
  p_attendance_days INTEGER DEFAULT 0,
  p_fixed_scheme_ids UUID[] DEFAULT ARRAY[]::UUID[],
  p_allow_target_bonus BOOLEAN DEFAULT true
)
RETURNS TABLE (
  earnings NUMERIC,
  calculation_method TEXT,
  fixed_scheme_ids UUID[]
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_orders INTEGER := GREATEST(COALESCE(p_orders, 0), 0);
  v_attendance_days INTEGER := GREATEST(COALESCE(p_attendance_days, 0), 0);
  v_rule RECORD;
  v_scheme RECORD;
  v_tier RECORD;
  v_total NUMERIC := 0;
  v_tier_orders INTEGER;
  v_fixed_ids UUID[] := COALESCE(p_fixed_scheme_ids, ARRAY[]::UUID[]);
  v_threshold INTEGER;
  v_incremental_price NUMERIC;
BEGIN
  earnings := 0;
  calculation_method := _const_work_orders();
  fixed_scheme_ids := v_fixed_ids;

  -- 1. Check for attached salary scheme FIRST
  SELECT
    ss.id,
    ss.scheme_type,
    ss.monthly_amount,
    ss.target_orders,
    ss.target_bonus
  INTO v_scheme
  FROM public.apps a
  LEFT JOIN public.salary_schemes ss ON ss.id = a.scheme_id
  WHERE a.id = p_app_id;

  IF FOUND AND v_scheme.id IS NOT NULL THEN
    IF COALESCE(v_scheme.scheme_type, 'order_based') = 'fixed_monthly' THEN
      calculation_method := _const_work_shift();
      IF v_scheme.id = ANY(v_fixed_ids) THEN
        earnings := 0;
      ELSE
        earnings := ROUND((COALESCE(v_scheme.monthly_amount, 0) / _const_days_per_month()) * v_attendance_days);
        fixed_scheme_ids := array_append(v_fixed_ids, v_scheme.id);
      END IF;
      RETURN NEXT;
      RETURN;
    END IF;

    IF v_orders <= 0 THEN
      RETURN NEXT;
      RETURN;
    END IF;

    SELECT t.*
    INTO v_tier
    FROM public.salary_scheme_tiers t
    WHERE t.scheme_id = v_scheme.id
      AND v_orders >= t.from_orders
      AND (t.to_orders IS NULL OR v_orders <= t.to_orders)
    ORDER BY t.tier_order
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT t.*
      INTO v_tier
      FROM public.salary_scheme_tiers t
      WHERE t.scheme_id = v_scheme.id
      ORDER BY t.tier_order DESC
      LIMIT 1;
    END IF;

    IF FOUND THEN
      IF COALESCE(v_tier.tier_type, 'total_multiplier') = _const_tier_fixed() THEN
        v_total := COALESCE(v_tier.price_per_order, 0);
      ELSIF COALESCE(v_tier.tier_type, 'total_multiplier') = _const_tier_incremental() THEN
        v_threshold := COALESCE(v_tier.incremental_threshold, v_tier.from_orders);
        v_incremental_price := COALESCE(v_tier.incremental_price, 0);
        v_total :=
          COALESCE(v_tier.price_per_order, 0)
          + (GREATEST(v_orders - v_threshold, 0) * v_incremental_price);
      ELSIF COALESCE(v_tier.tier_type, 'total_multiplier') = 'per_order_band' THEN
        v_total := v_orders * COALESCE(v_tier.price_per_order, 0);
      ELSE
        v_total := 0;
        FOR v_tier IN
          SELECT *
          FROM public.salary_scheme_tiers
          WHERE scheme_id = v_scheme.id
          ORDER BY tier_order
        LOOP
          EXIT WHEN v_orders < v_tier.from_orders;
          v_tier_orders :=
            LEAST(v_orders, COALESCE(v_tier.to_orders, v_orders)) - v_tier.from_orders + 1;
          IF v_tier_orders > 0 THEN
            v_total := v_total + (v_tier_orders * COALESCE(v_tier.price_per_order, 0));
          END IF;
        END LOOP;
      END IF;

      -- Target bonus intentionally NOT applied here. It is awarded once per
      -- employee/month by public.calculate_employee_platform_pay.
      -- p_allow_target_bonus is a deprecated no-op retained for signature
      -- compatibility.

      earnings := ROUND(v_total);
      RETURN NEXT;
      RETURN;
    END IF;
  END IF;

  -- 2. Fallback to legacy pricing_rules if no scheme is linked (or if it unexpectedly had no tiers)
  SELECT pr.*
  INTO v_rule
  FROM public.pricing_rules pr
  WHERE pr.app_id = p_app_id
    AND pr.is_active IS TRUE
    AND v_orders >= COALESCE(pr.min_orders, 0)
    AND (pr.max_orders IS NULL OR v_orders <= pr.max_orders)
  ORDER BY pr.priority DESC, pr.min_orders ASC
  LIMIT 1;

  IF FOUND THEN
    IF v_rule.rule_type = 'fixed' THEN
      earnings := ROUND(COALESCE(v_rule.fixed_salary, 0));
    ELSIF v_rule.rule_type = _const_work_hybrid() THEN
      earnings := ROUND(
        COALESCE(v_rule.fixed_salary, 0) + (v_orders * COALESCE(v_rule.rate_per_order, 0))
      );
    ELSE
      earnings := ROUND(v_orders * COALESCE(v_rule.rate_per_order, 0));
    END IF;
    RETURN NEXT;
    RETURN;
  END IF;

  RETURN NEXT;
END;
$$;

COMMENT ON FUNCTION public.calculate_order_salary_for_app(UUID, INTEGER, INTEGER, UUID[], BOOLEAN) IS
  'Platform/scheme base earnings only. Never awards the monthly target bonus — that is applied once per employee/month by calculate_employee_platform_pay. p_allow_target_bonus is a deprecated no-op.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. calculate_employee_platform_pay — the monthly aggregator that awards the
--    single highest eligible target bonus.
--
-- RETURNS TABLE gains target_bonus so the awarded amount is observable and
-- testable rather than being an unexplained delta inside base_salary.
-- base_salary CONTINUES to include the bonus, so every downstream net_salary
-- calculation is unchanged.
-- ─────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.calculate_employee_platform_pay(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.calculate_employee_platform_pay(
  p_employee_id UUID,
  p_month_year TEXT
)
RETURNS TABLE (
  total_orders INTEGER,
  total_shift_days INTEGER,
  base_salary NUMERIC,
  target_bonus NUMERIC,
  platform_breakdown JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public /* NOSONAR */
AS $$
DECLARE
  v_start DATE := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_end DATE := (v_start + INTERVAL '1 month - 1 day')::DATE;
  v_app RECORD;
  v_hybrid_rule RECORD;
  v_day RECORD;
  v_day_orders INTEGER;
  v_app_orders INTEGER;
  v_app_shift_days INTEGER;
  v_app_earnings NUMERIC;
  v_hours_worked NUMERIC;
  v_monthly_amount NUMERIC;
  v_calculation_method TEXT;
  v_is_groupable_order_activity BOOLEAN;
  v_scheme_total_orders INTEGER;
  v_fixed_scheme_ids UUID[] := ARRAY[]::UUID[];
  v_paid_order_scheme_ids UUID[] := ARRAY[]::UUID[];
  v_total_orders INTEGER := 0;
  v_total_shift_days INTEGER := 0;
  v_base_salary NUMERIC := 0;
  v_platform_breakdown JSONB := '[]'::JSONB;
  -- scheme_id (text) -> orders that count toward that scheme's target.
  -- Accumulated per app with SUM semantics, so apps sharing one scheme
  -- contribute to a single entry and a scheme can never be evaluated twice.
  v_scheme_orders JSONB := '{}'::JSONB;
  v_scheme_key TEXT;
  v_target_bonus NUMERIC := 0;
  c_cancelled TEXT := _const_order_cancelled();
  c_orders TEXT := _const_work_orders();
  c_shift TEXT := _const_work_shift();
  c_hybrid TEXT := _const_work_hybrid();
  c_days_per_month NUMERIC := _const_days_per_month();
BEGIN
  FOR v_app IN
    SELECT
      a.id AS app_id,
      a.name AS app_name,
      a.work_type,
      s.id AS scheme_id,
      s.scheme_type,
      s.monthly_amount
    FROM public.apps a
    LEFT JOIN public.salary_schemes s ON s.id = a.scheme_id
    WHERE a.is_active IS TRUE
    ORDER BY a.id
  LOOP
    v_app_orders := 0;
    v_app_shift_days := 0;
    v_app_earnings := 0;
    v_scheme_total_orders := NULL;
    v_calculation_method := c_orders;
    v_is_groupable_order_activity := false;

    IF v_app.work_type = c_orders OR v_app.work_type IS NULL THEN
      SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
      INTO v_app_orders
      FROM public.daily_orders d
      WHERE d.employee_id = p_employee_id
        AND d.app_id = v_app.app_id
        AND d.date BETWEEN v_start AND v_end
        AND (d.status IS NULL OR d.status <> c_cancelled);

      v_is_groupable_order_activity := true;

    ELSIF v_app.work_type = c_shift THEN
      v_calculation_method := _const_calc_method_shift_fixed();
      IF EXISTS (
        SELECT 1
        FROM public.employee_apps ea
        WHERE ea.employee_id = p_employee_id
          AND ea.app_id = v_app.app_id
      ) THEN
        SELECT COUNT(*)::INTEGER
        INTO v_app_shift_days
        FROM public.daily_shifts ds
        WHERE ds.employee_id = p_employee_id
          AND ds.app_id = v_app.app_id
          AND ds.date BETWEEN v_start AND v_end
          AND ds.hours_worked > 0;

        v_monthly_amount := COALESCE(v_app.monthly_amount, 0);
        IF v_monthly_amount > 0 AND v_app_shift_days > 0 THEN
          v_app_earnings := ROUND((v_monthly_amount / c_days_per_month) * v_app_shift_days);
        END IF;
      END IF;

    ELSIF v_app.work_type = c_hybrid THEN
      v_calculation_method := _const_calc_method_mixed();
      SELECT *
      INTO v_hybrid_rule
      FROM public.app_hybrid_rules
      WHERE app_id = v_app.app_id;

      IF v_hybrid_rule IS NULL THEN
        v_calculation_method := _const_calc_method_orders_fallback();
        SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
        INTO v_app_orders
        FROM public.daily_orders d
        WHERE d.employee_id = p_employee_id
          AND d.app_id = v_app.app_id
          AND d.date BETWEEN v_start AND v_end
          AND (d.status IS NULL OR d.status <> c_cancelled);

        v_is_groupable_order_activity := true;
      ELSE
        FOR v_day IN
          SELECT generate_series(v_start, v_end, '1 day'::INTERVAL)::DATE AS day_date
        LOOP
          SELECT ds.hours_worked
          INTO v_hours_worked
          FROM public.daily_shifts ds
          WHERE ds.employee_id = p_employee_id
            AND ds.app_id = v_app.app_id
            AND ds.date = v_day.day_date;

          IF v_hours_worked IS NOT NULL AND v_hours_worked > 0 THEN
            v_app_earnings := v_app_earnings + v_hybrid_rule.shift_rate;
            v_app_shift_days := v_app_shift_days + 1;
          ELSIF v_hybrid_rule.fallback_to_orders THEN
            SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
            INTO v_day_orders
            FROM public.daily_orders d
            WHERE d.employee_id = p_employee_id
              AND d.app_id = v_app.app_id
              AND d.date = v_day.day_date
              AND (d.status IS NULL OR d.status <> c_cancelled);

            v_app_orders := v_app_orders + v_day_orders;
            v_total_orders := v_total_orders + v_day_orders;
          END IF;
        END LOOP;

        -- Price the whole month's fallback orders in one call so tier
        -- thresholds see the cumulative count, not one day at a time.
        IF v_app_orders > 0 THEN
          v_app_earnings := v_app_earnings + (
            SELECT earnings
            FROM public.calculate_order_salary_for_app(
              v_app.app_id,
              v_app_orders,
              0,
              v_fixed_scheme_ids,
              false
            )
          );
        END IF;
      END IF;
    END IF;

    IF v_is_groupable_order_activity THEN
      v_total_orders := v_total_orders + v_app_orders;

      IF v_app.scheme_id IS NOT NULL
        AND COALESCE(v_app.scheme_type, 'order_based') = 'order_based'
        AND EXISTS (
          SELECT 1
          FROM public.salary_scheme_tiers tier
          WHERE tier.scheme_id = v_app.scheme_id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.apps grouped_hybrid
          JOIN public.app_hybrid_rules hybrid_rule ON hybrid_rule.app_id = grouped_hybrid.id
          WHERE grouped_hybrid.scheme_id = v_app.scheme_id
            AND grouped_hybrid.is_active IS TRUE
        ) THEN
        SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
        INTO v_scheme_total_orders
        FROM public.daily_orders d
        JOIN public.apps grouped_app ON grouped_app.id = d.app_id
        WHERE d.employee_id = p_employee_id
          AND grouped_app.scheme_id = v_app.scheme_id
          AND grouped_app.is_active IS TRUE
          AND (
            grouped_app.work_type = c_orders
            OR grouped_app.work_type IS NULL
            OR (
              grouped_app.work_type = c_hybrid
              AND NOT EXISTS (
                SELECT 1
                FROM public.app_hybrid_rules grouped_rule
                WHERE grouped_rule.app_id = grouped_app.id
              )
            )
          )
          AND d.date BETWEEN v_start AND v_end
          AND (d.status IS NULL OR d.status <> c_cancelled);

        IF v_scheme_total_orders > 0
          AND NOT (v_app.scheme_id = ANY(v_paid_order_scheme_ids)) THEN
          SELECT earnings, calculation_method, fixed_scheme_ids
          INTO v_app_earnings, v_calculation_method, v_fixed_scheme_ids
          FROM public.calculate_order_salary_for_app(
            v_app.app_id,
            v_scheme_total_orders,
            0,
            v_fixed_scheme_ids,
            false
          );
          v_paid_order_scheme_ids := array_append(v_paid_order_scheme_ids, v_app.scheme_id);
        ELSE
          v_app_earnings := 0;
        END IF;
      ELSE
        SELECT earnings, calculation_method, fixed_scheme_ids
        INTO v_app_earnings, v_calculation_method, v_fixed_scheme_ids
        FROM public.calculate_order_salary_for_app(
          v_app.app_id,
          v_app_orders,
          0,
          v_fixed_scheme_ids,
          false
        );
      END IF;
    END IF;

    -- Accumulate this app's orders against its scheme for target qualification.
    -- This runs for every branch that produced order activity, including hybrid
    -- fallback-to-orders days (approved rule: those orders DO count toward
    -- qualification). Accumulating per app and SUMming means apps sharing one
    -- scheme collapse into a single entry, so neither D1 nor D3 can award a
    -- scheme's bonus more than once.
    IF v_app.scheme_id IS NOT NULL AND v_app_orders > 0 THEN
      v_scheme_key := v_app.scheme_id::TEXT;
      v_scheme_orders := jsonb_set(
        v_scheme_orders,
        ARRAY[v_scheme_key],
        to_jsonb(
          COALESCE((v_scheme_orders ->> v_scheme_key)::INTEGER, 0) + v_app_orders
        )
      );
    END IF;

    v_total_shift_days := v_total_shift_days + v_app_shift_days;
    v_base_salary := v_base_salary + v_app_earnings;

    IF v_app_orders > 0 OR v_app_shift_days > 0 OR v_app_earnings > 0 THEN
      v_platform_breakdown := v_platform_breakdown || jsonb_build_object(
        'app_id', v_app.app_id,
        'app_name', v_app.app_name,
        'scheme_id', v_app.scheme_id,
        'scheme_total_orders', v_scheme_total_orders,
        'work_type', COALESCE(v_app.work_type, c_orders),
        'calculation_method', v_calculation_method,
        'orders_count', v_app_orders,
        'shift_days', v_app_shift_days,
        'earnings', v_app_earnings
      );
    END IF;
  END LOOP;

  -- Award the single highest eligible target bonus for this employee/month.
  --
  -- Set-based MAX over the accumulated map: order-independent, never summed,
  -- ties collapse to the same value, and an empty qualifying set yields NULL
  -- which COALESCEs to 0.
  --
  -- Eligibility mirrors the pre-existing semantics exactly:
  --   * target_orders and target_bonus must both be configured and > 0
  --     (guards against a NULL/0 target making ">= 0" trivially true),
  --   * fixed_monthly schemes never carried a target bonus,
  --   * the scheme must have at least one tier, which is what the old
  --     "IF FOUND" tier lookup effectively required before applying a bonus.
  SELECT COALESCE(MAX(scheme.target_bonus), 0)
  INTO v_target_bonus
  FROM jsonb_each_text(v_scheme_orders) AS qualifying(scheme_id, order_count)
  JOIN public.salary_schemes AS scheme
    ON scheme.id = qualifying.scheme_id::UUID
  WHERE COALESCE(scheme.target_orders, 0) > 0
    AND COALESCE(scheme.target_bonus, 0) > 0
    AND COALESCE(scheme.scheme_type, 'order_based') <> 'fixed_monthly'
    AND EXISTS (
      SELECT 1
      FROM public.salary_scheme_tiers AS tier
      WHERE tier.scheme_id = scheme.id
    )
    AND qualifying.order_count::INTEGER >= scheme.target_orders;

  v_base_salary := ROUND(v_base_salary + v_target_bonus);

  total_orders := v_total_orders;
  total_shift_days := v_total_shift_days;
  base_salary := v_base_salary;
  target_bonus := v_target_bonus;
  platform_breakdown := v_platform_breakdown;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.calculate_employee_platform_pay(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_employee_platform_pay(UUID, TEXT)
  TO service_role;

COMMENT ON FUNCTION public.calculate_employee_platform_pay(UUID, TEXT) IS
  'Aggregates orders across active platforms sharing one order-based salary scheme and applies that scheme once. Awards the target bonus exactly once per employee/month as MAX(target_bonus) over all qualifying schemes; base_salary includes it and target_bonus reports it separately. Hybrid fallback-to-orders days are priced once per month against the accumulated order count and count toward target qualification.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. preview_salary_for_month — surface the awarded bonus.
--
-- calculate_salary_for_employee_month and calculate_salary_for_month are
-- deliberately left untouched: both consume calculate_employee_platform_pay via
-- SELECT * INTO a RECORD and reference fields by name, so the added column is
-- transparent to them, and calculate_salary_for_month's RETURN QUERY is tied to
-- calculate_salary_for_employee_month's row type — changing that shape would
-- break it. Only preview_salary_for_month, which no SQL function consumes,
-- gains the new output column.
-- ─────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.preview_salary_for_month(TEXT);

CREATE OR REPLACE FUNCTION public.preview_salary_for_month(p_month_year TEXT)
RETURNS TABLE (
  employee_id UUID,
  total_orders INTEGER,
  total_shift_days INTEGER,
  base_salary NUMERIC,
  target_bonus NUMERIC,
  external_deduction NUMERIC,
  advance_deduction NUMERIC,
  net_salary NUMERIC,
  platform_breakdown JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public /* NOSONAR */
AS $$
DECLARE
  v_employee RECORD;
  v_platform_pay RECORD;
  v_external_deduction NUMERIC;
  v_advance_deduction NUMERIC;
  c_active TEXT := _const_employee_active();
  c_approved TEXT := _const_approval_approved();
  c_pending TEXT := _const_installment_pending();
  c_deferred TEXT := _const_installment_deferred();
BEGIN
  FOR v_employee IN
    SELECT e.id
    FROM public.employees e
    WHERE e.status = c_active
  LOOP
    SELECT *
    INTO v_platform_pay
    FROM public.calculate_employee_platform_pay(v_employee.id, p_month_year);

    SELECT COALESCE(SUM(ed.amount), 0)
    INTO v_external_deduction
    FROM public.external_deductions ed
    WHERE ed.employee_id = v_employee.id
      AND ed.apply_month = p_month_year
      AND ed.approval_status = c_approved;

    SELECT COALESCE(SUM(ai.amount), 0)
    INTO v_advance_deduction
    FROM public.advances advance_record
    JOIN public.advance_installments ai ON ai.advance_id = advance_record.id
    WHERE advance_record.employee_id = v_employee.id
      AND ai.month_year = p_month_year
      AND ai.status IN (c_pending, c_deferred);

    employee_id := v_employee.id;
    total_orders := COALESCE(v_platform_pay.total_orders, 0);
    total_shift_days := COALESCE(v_platform_pay.total_shift_days, 0);
    base_salary := COALESCE(v_platform_pay.base_salary, 0);
    target_bonus := COALESCE(v_platform_pay.target_bonus, 0);
    external_deduction := v_external_deduction;
    advance_deduction := v_advance_deduction;
    net_salary := GREATEST(base_salary - external_deduction - advance_deduction, 0);
    platform_breakdown := COALESCE(v_platform_pay.platform_breakdown, '[]'::JSONB);
    RETURN NEXT;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.preview_salary_for_month(TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preview_salary_for_month(TEXT)
  TO service_role;

COMMENT ON FUNCTION public.preview_salary_for_month(TEXT) IS
  'Monthly salary preview. base_salary includes the once-per-employee/month target bonus; target_bonus reports that award separately.';

COMMIT;
