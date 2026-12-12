-- Hours-based shifts, part 2: price an hours app's month against its target
-- and treat the hours settings as payroll-affecting app configuration.
-- Split from 20261211160000 so the schema change and these routines deploy as
-- separate gate batches.
BEGIN;

CREATE FUNCTION private.calculate_hours_contract_pay(
  p_hours NUMERIC, p_target NUMERIC, p_rule JSONB
)
RETURNS NUMERIC
LANGUAGE SQL
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT round(greatest(0, CASE
    WHEN COALESCE(p_hours, 0) <= 0 OR COALESCE(p_target, 0) <= 0 THEN 0
    WHEN p_hours >= p_target THEN (p_rule ->> 'targetSalary')::NUMERIC
      + (p_hours - p_target) * (p_rule ->> 'extraRate')::NUMERIC
    WHEN p_rule ->> 'shortfallMode' = 'prorate' THEN
      (p_rule ->> 'targetSalary')::NUMERIC * p_hours / p_target
    WHEN p_rule ->> 'shortfallMode' = 'deduct' THEN (p_rule ->> 'targetSalary')::NUMERIC
      - (p_target - p_hours) * (p_rule ->> 'shortfallRate')::NUMERIC
    WHEN p_rule ->> 'shortfallMode' = 'hourly' THEN
      p_hours * (p_rule ->> 'shortfallRate')::NUMERIC
    ELSE 0
  END));
$$;
REVOKE ALL ON FUNCTION private.calculate_hours_contract_pay(NUMERIC, NUMERIC, JSONB)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.enforce_financial_app_configuration_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_requires_financial_authority boolean := false;
BEGIN
  -- Database migrations and maintenance operate without an end-user JWT. All
  -- authenticated requests continue through the permission check below.
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_requires_financial_authority := true;
  ELSIF TG_OP = 'INSERT' THEN
    v_requires_financial_authority :=
      NEW.scheme_id IS NOT NULL
      OR COALESCE(NEW.work_type, 'orders') <> 'orders'
      OR COALESCE(NEW.custom_columns, '{}'::jsonb) <> '{}'::jsonb
      OR NEW.is_active IS NOT TRUE
      OR NEW.track_hours IS TRUE;
  ELSE
    v_requires_financial_authority :=
      NEW.scheme_id IS DISTINCT FROM OLD.scheme_id
      OR NEW.work_type IS DISTINCT FROM OLD.work_type
      OR NEW.custom_columns IS DISTINCT FROM OLD.custom_columns
      OR NEW.is_active IS DISTINCT FROM OLD.is_active
      OR NEW.track_hours IS DISTINCT FROM OLD.track_hours
      OR NEW.monthly_hours_target IS DISTINCT FROM OLD.monthly_hours_target
      OR NEW.default_shift_hours IS DISTINCT FROM OLD.default_shift_hours;
  END IF;

  IF v_requires_financial_authority
    AND NOT private.has_permission(
      'salary_schemes',
      CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'edit' END
    )
  THEN
    RAISE EXCEPTION 'Salary scheme permission is required to change payroll-affecting application configuration'
      USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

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
SET search_path = '' /* NOSONAR */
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
  v_app_hours NUMERIC;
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
  v_contract_scheme RECORD;
  v_contract_earnings NUMERIC;
  v_contract_platform RECORD;
  v_contract_orders_to_date INTEGER;
  v_contract_allocated NUMERIC;
  v_contract_next_allocation NUMERIC;
  c_cancelled TEXT := public._const_order_cancelled();
  c_orders TEXT := public._const_work_orders();
  c_shift TEXT := public._const_work_shift();
  c_hybrid TEXT := public._const_work_hybrid();
  c_days_per_month NUMERIC := public._const_days_per_month();
BEGIN
  FOR v_app IN
    SELECT
      a.id AS app_id,
      a.name AS app_name,
      a.work_type,
      s.id AS scheme_id,
      s.scheme_type,
      s.monthly_amount,
      s.contract_rule,
      a.track_hours,
      a.monthly_hours_target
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
      v_calculation_method := public._const_calc_method_shift_fixed();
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

        IF v_app.track_hours IS TRUE AND v_app.scheme_type = 'hours_target' THEN
          -- Hours-based shift app: price the month's worked hours against the
          -- app's monthly target. Leave codes (-1, -2) add no hours.
          SELECT COALESCE(SUM(ds.hours_worked), 0)
          INTO v_app_hours
          FROM public.daily_shifts ds
          WHERE ds.employee_id = p_employee_id
            AND ds.app_id = v_app.app_id
            AND ds.date BETWEEN v_start AND v_end
            AND ds.hours_worked > 0;

          v_app_earnings := private.calculate_hours_contract_pay(
            v_app_hours, v_app.monthly_hours_target, v_app.contract_rule
          );
        ELSE
          v_monthly_amount := COALESCE(v_app.monthly_amount, 0);
          IF v_monthly_amount > 0 AND v_app_shift_days > 0 THEN
            v_app_earnings := ROUND((v_monthly_amount / c_days_per_month) * v_app_shift_days);
          END IF;
        END IF;
      END IF;

    ELSIF v_app.work_type = c_hybrid THEN
      v_calculation_method := public._const_calc_method_mixed();
      SELECT *
      INTO v_hybrid_rule
      FROM public.app_hybrid_rules
      WHERE app_id = v_app.app_id;

      IF v_hybrid_rule IS NULL THEN
        v_calculation_method := public._const_calc_method_orders_fallback();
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
        IF v_app_orders > 0
          AND COALESCE(v_app.scheme_type, 'order_based') NOT IN ('target_salary', 'revenue_share') THEN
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
    END IF;

    IF v_is_groupable_order_activity
      AND COALESCE(v_app.scheme_type, 'order_based') NOT IN ('target_salary', 'revenue_share') THEN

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

  -- Monthly contract amounts are evaluated once per scheme, including hybrid
  -- fallback orders. Split the amount by order count while preserving shift pay.
  FOR v_contract_scheme IN
    SELECT scheme.id, scheme.scheme_type, scheme.target_orders, scheme.contract_rule,
      monthly_orders.value::INTEGER AS order_count
    FROM jsonb_each_text(v_scheme_orders) AS monthly_orders(key, value)
    JOIN public.salary_schemes scheme ON scheme.id = monthly_orders.key::UUID
    WHERE scheme.scheme_type IN ('target_salary', 'revenue_share')
    ORDER BY scheme.id
  LOOP
    v_contract_earnings := private.calculate_salary_contract_rule(
      v_contract_scheme.scheme_type, v_contract_scheme.order_count,
      v_contract_scheme.target_orders, v_contract_scheme.contract_rule
    );
    v_base_salary := v_base_salary + v_contract_earnings;

    v_contract_orders_to_date := 0;
    v_contract_allocated := 0;
    FOR v_contract_platform IN
      SELECT (item.position - 1)::INTEGER AS array_index, item.detail,
        (item.detail ->> 'orders_count')::INTEGER AS orders
      FROM jsonb_array_elements(v_platform_breakdown) WITH ORDINALITY AS item(detail, position)
      WHERE item.detail ->> 'scheme_id' = v_contract_scheme.id::TEXT
        AND (item.detail ->> 'orders_count')::INTEGER > 0
      ORDER BY item.position
    LOOP
      v_contract_orders_to_date := v_contract_orders_to_date + v_contract_platform.orders;
      v_contract_next_allocation := ROUND(
        v_contract_earnings * v_contract_orders_to_date / v_contract_scheme.order_count, 2
      );
      v_platform_breakdown := jsonb_set(
        v_platform_breakdown, ARRAY[v_contract_platform.array_index::TEXT, 'earnings'],
        to_jsonb((v_contract_platform.detail ->> 'earnings')::NUMERIC
          + v_contract_next_allocation - v_contract_allocated)
      );
      v_contract_allocated := v_contract_next_allocation;
    END LOOP;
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
    AND COALESCE(scheme.scheme_type, 'order_based') = 'order_based'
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

COMMIT;
