-- Fix an underpayment bug in calculate_employee_platform_pay
-- (20260716010000_group_platform_orders_by_salary_scheme.sql).
--
-- For a hybrid app whose app_hybrid_rules.fallback_to_orders is true, the
-- function looped day-by-day and, for each day without a qualifying shift,
-- called calculate_order_salary_for_app(app_id, v_day_orders, ...) — passing
-- that SINGLE DAY's order count into a function whose tier lookup
-- (salary_scheme_tiers.from_orders/to_orders, and the cumulative
-- 'total_multiplier' band loop) assumes it is being given the full
-- evaluation-period total. A rider whose daily fallback order count never
-- individually crosses a tier threshold was priced at the bottom tier for
-- every day, even when their monthly total would have reached a higher tier.
--
-- Fix: accumulate the month's fallback order count across the day loop (the
-- function already does this into v_app_orders/v_total_orders) and price it
-- with a single call after the loop, exactly like the plain order-based and
-- hybrid-with-no-rule paths already do. Shift-day earnings (a flat per-day
-- rate, not tiered) are unaffected and still added per day.

BEGIN;

CREATE OR REPLACE FUNCTION public.calculate_employee_platform_pay(
  p_employee_id UUID,
  p_month_year TEXT
)
RETURNS TABLE (
  total_orders INTEGER,
  total_shift_days INTEGER,
  base_salary NUMERIC,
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
            true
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
          true
        );
      END IF;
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

  total_orders := v_total_orders;
  total_shift_days := v_total_shift_days;
  base_salary := v_base_salary;
  platform_breakdown := v_platform_breakdown;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.calculate_employee_platform_pay(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_employee_platform_pay(UUID, TEXT)
  TO service_role;

COMMENT ON FUNCTION public.calculate_employee_platform_pay(UUID, TEXT) IS
  'Aggregates orders across active platforms sharing one order-based salary scheme and applies that scheme once. Hybrid fallback-to-orders days are priced once per month against the accumulated order count, not per day.';

COMMIT;
