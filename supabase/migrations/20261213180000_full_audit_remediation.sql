-- ============================================================================
-- Full System Audit Remediation Migration (20261213180000)
-- ============================================================================
-- 1. Transactional RPCs for previously non-atomic multi-step client writes:
--      - public.permanent_delete_app(uuid)
--      - public.save_salary_scheme_with_tiers(...)
--      - public.save_maintenance_log_with_parts(...)
-- 2. Audit log forgery lock:
--      - REVOKE direct INSERT on public.audit_log & public.admin_action_log from authenticated
--      - Drop permissive client INSERT policies
--      - Add narrowly allowlisted SECURITY DEFINER public.log_client_audit_event(...)
-- 3. daily_shifts data & payroll integrity:
--      - Add daily_shifts_hours_worked_max_24 CHECK (hours_worked <= 24)
--      - Add private.guard_daily_shift_month() trigger matching daily_orders locked_months
-- 4. Optimize public.calculate_employee_platform_pay(uuid, text):
--      - Merge duplicate daily_shifts scan
--      - Replace 31-day hybrid N+1 loop with set-based aggregate
--      - Exclude 'hours_target' from order-pricing fallback
-- 5. December 2026 workflow edge cases (letters & leaves):
--      - private.guard_letter_update(): block NEW.status = 'cancelled' + printed_at and
--        block setting printed_at while stamp_status = 'pending'
--      - public.approve_letter_stamp(): clear stale request fields when re-approving non-pending letters
--      - public.record_leave_return(): tighten search_path & revoke unnecessary service_role EXECUTE
--      - public.cancel_leave_request(): tighten search_path & clear returned_on/return_recorded_*
-- 6. Missing indexes & RLS cleanup:
--      - idx_audit_log_created_at (created_at DESC)
--      - FK indexes on public.letters user columns
--      - Merge duplicate permissive policies on public.employee_apps into single
--        TO authenticated InitPlan policies
-- 7. Defense-in-depth routine ACLs:
--      - Explicit REVOKE ALL FROM PUBLIC, anon, authenticated, service_role on internal trigger helpers
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Atomic RPC: public.permanent_delete_app
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.permanent_delete_app(p_app_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_app_id uuid;
BEGIN
  IF p_app_id IS NULL THEN
    RAISE EXCEPTION 'App ID is required' USING ERRCODE = '22023';
  END IF;

  IF auth.uid() IS NULL
     OR NOT COALESCE(private.is_active_user(auth.uid()), false)
     OR NOT COALESCE(private.has_permission('apps', 'delete'), false)
     OR NOT COALESCE(private.has_permission('salary_schemes', 'delete'), false) THEN
    RAISE EXCEPTION 'Apps delete and salary scheme delete permissions are required'
      USING ERRCODE = '42501';
  END IF;

  SELECT a.id INTO v_app_id
  FROM public.apps AS a
  WHERE a.id = p_app_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'app_not_found' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.employee_apps WHERE app_id = p_app_id;
  DELETE FROM public.daily_orders WHERE app_id = p_app_id;
  DELETE FROM public.app_targets WHERE app_id = p_app_id;
  DELETE FROM public.pricing_rules WHERE app_id = p_app_id;
  DELETE FROM public.daily_shifts WHERE app_id = p_app_id;
  DELETE FROM public.app_hybrid_rules WHERE app_id = p_app_id;
  DELETE FROM public.app_monthly_activations WHERE app_id = p_app_id;
  DELETE FROM public.salary_tiers WHERE app_id = p_app_id;
  DELETE FROM public.apps WHERE id = p_app_id;
END;
$$;

REVOKE ALL ON FUNCTION public.permanent_delete_app(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.permanent_delete_app(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Atomic RPC: public.save_salary_scheme_with_tiers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_salary_scheme_with_tiers(
  p_scheme_id uuid,
  p_name text,
  p_scheme_type text,
  p_contract_rule jsonb,
  p_monthly_amount numeric,
  p_target_orders integer,
  p_target_bonus numeric,
  p_tiers jsonb DEFAULT '[]'::jsonb,
  p_assign_app_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_scheme_id uuid;
  v_name text := NULLIF(btrim(COALESCE(p_name, '')), '');
  v_tiers jsonb := COALESCE(p_tiers, '[]'::jsonb);
  v_existing_tiers integer;
  v_deleted_tiers integer;
  v_rows integer;
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(public.is_active_user(auth.uid()), false)
     OR NOT COALESCE(public.has_permission('salary_schemes', 'edit'), false) THEN
    RAISE EXCEPTION 'Salary scheme edit permission is required' USING ERRCODE = '42501';
  END IF;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Scheme name is required' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_tiers) <> 'array' THEN
    RAISE EXCEPTION 'Tiers must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF p_scheme_id IS NOT NULL THEN
    UPDATE public.salary_schemes
       SET name = v_name,
           scheme_type = p_scheme_type,
           contract_rule = p_contract_rule,
           monthly_amount = p_monthly_amount,
           target_orders = p_target_orders,
           target_bonus = p_target_bonus,
           updated_at = now()
     WHERE id = p_scheme_id
    RETURNING id INTO v_scheme_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'salary_scheme_not_found' USING ERRCODE = 'P0002';
    END IF;

    -- SECURITY INVOKER + RLS: a caller without salary_schemes.delete would see
    -- the DELETE silently match zero rows and the INSERT below would then
    -- leave old and new tiers side by side. Fail the whole save instead.
    SELECT count(*)::integer INTO v_existing_tiers
      FROM public.salary_scheme_tiers
     WHERE scheme_id = v_scheme_id;

    DELETE FROM public.salary_scheme_tiers
     WHERE scheme_id = v_scheme_id;
    GET DIAGNOSTICS v_deleted_tiers = ROW_COUNT;

    IF v_deleted_tiers < v_existing_tiers THEN
      RAISE EXCEPTION 'Replacing salary scheme tiers requires salary scheme delete permission'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    INSERT INTO public.salary_schemes (
      name,
      scheme_type,
      contract_rule,
      monthly_amount,
      target_orders,
      target_bonus
    )
    VALUES (
      v_name,
      p_scheme_type,
      p_contract_rule,
      p_monthly_amount,
      p_target_orders,
      p_target_bonus
    )
    RETURNING id INTO v_scheme_id;
  END IF;

  IF p_scheme_type = 'order_based' AND jsonb_array_length(v_tiers) > 0 THEN
    INSERT INTO public.salary_scheme_tiers (
      scheme_id,
      from_orders,
      to_orders,
      price_per_order,
      tier_order,
      tier_type,
      incremental_threshold,
      incremental_price
    )
    SELECT
      v_scheme_id,
      t.from_orders,
      t.to_orders,
      t.price_per_order,
      t.tier_order,
      COALESCE(t.tier_type, 'total_multiplier'),
      t.incremental_threshold,
      t.incremental_price
    FROM jsonb_to_recordset(v_tiers) AS t(
      from_orders integer,
      to_orders integer,
      price_per_order numeric,
      tier_order integer,
      tier_type text,
      incremental_threshold integer,
      incremental_price numeric
    );
  END IF;

  IF p_scheme_id IS NULL AND p_assign_app_id IS NOT NULL THEN
    UPDATE public.apps
       SET scheme_id = v_scheme_id
     WHERE id = p_assign_app_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;

    -- RLS or a bad id can make the UPDATE match nothing; do not report a
    -- successful save for a scheme that never got linked to its platform.
    IF v_rows = 0 THEN
      RAISE EXCEPTION 'Cannot assign salary scheme to the requested app'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN v_scheme_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_salary_scheme_with_tiers(
  uuid, text, text, jsonb, numeric, integer, numeric, jsonb, uuid
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_salary_scheme_with_tiers(
  uuid, text, text, jsonb, numeric, integer, numeric, jsonb, uuid
) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Atomic RPC: public.save_maintenance_log_with_parts
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_maintenance_log_with_parts(
  p_log_id uuid,
  p_log jsonb,
  p_replace_parts boolean DEFAULT true,
  p_parts jsonb DEFAULT '[]'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_log_id uuid;
  v_log jsonb := COALESCE(p_log, '{}'::jsonb);
  v_parts jsonb := COALESCE(p_parts, '[]'::jsonb);
  v_computed_cost numeric := 0;
  v_vehicle_id uuid;
  v_type text;
  v_existing_parts integer;
  v_deleted_parts integer;
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(public.is_active_user(auth.uid()), false)
     OR NOT COALESCE(public.has_permission('maintenance', 'edit'), false) THEN
    RAISE EXCEPTION 'Maintenance edit permission is required' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(v_log) <> 'object' THEN
    RAISE EXCEPTION 'Log payload must be a JSON object' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_parts) <> 'array' THEN
    RAISE EXCEPTION 'Parts must be a JSON array' USING ERRCODE = '22023';
  END IF;

  -- maintenance_parts is unique on (log, part), so repeated parts are merged.
  -- Merging rows with different unit costs would store a cost that no longer
  -- matches the computed total, so reject that input instead of picking one.
  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(v_parts) AS p(part_id uuid, cost_at_time numeric)
     GROUP BY p.part_id
    HAVING count(DISTINCT p.cost_at_time) > 1
  ) THEN
    RAISE EXCEPTION 'The same part cannot be listed with different unit costs'
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(p.quantity_used * p.cost_at_time), 0)
    INTO v_computed_cost
    FROM jsonb_to_recordset(v_parts) AS p(
      part_id uuid,
      quantity_used numeric,
      cost_at_time numeric
    );

  IF p_log_id IS NULL THEN
    v_vehicle_id := NULLIF(v_log ->> 'vehicle_id', '')::uuid;
    v_type := NULLIF(btrim(COALESCE(v_log ->> 'type', '')), '');
    IF v_vehicle_id IS NULL OR v_type IS NULL THEN
      RAISE EXCEPTION 'Vehicle and maintenance type are required' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.maintenance_logs (
      vehicle_id,
      maintenance_date,
      type,
      notes,
      total_cost,
      odometer_reading,
      created_by
    )
    VALUES (
      v_vehicle_id,
      COALESCE(NULLIF(v_log ->> 'maintenance_date', '')::date, (now() AT TIME ZONE 'Asia/Riyadh')::date),
      v_type,
      CASE WHEN v_log ? 'notes' THEN v_log ->> 'notes' ELSE NULL END,
      COALESCE(NULLIF(v_log ->> 'total_cost', '')::numeric, v_computed_cost),
      CASE WHEN v_log ? 'odometer_reading' THEN NULLIF(v_log ->> 'odometer_reading', '')::numeric ELSE NULL END,
      auth.uid()
    )
    RETURNING id INTO v_log_id;
  ELSE
    UPDATE public.maintenance_logs
       SET vehicle_id = CASE WHEN v_log ? 'vehicle_id' THEN (v_log ->> 'vehicle_id')::uuid ELSE vehicle_id END,
           maintenance_date = CASE WHEN v_log ? 'maintenance_date' THEN (v_log ->> 'maintenance_date')::date ELSE maintenance_date END,
           type = CASE WHEN v_log ? 'type' THEN v_log ->> 'type' ELSE type END,
           notes = CASE WHEN v_log ? 'notes' THEN v_log ->> 'notes' ELSE notes END,
           total_cost = CASE WHEN v_log ? 'total_cost' THEN (v_log ->> 'total_cost')::numeric ELSE total_cost END,
           odometer_reading = CASE WHEN v_log ? 'odometer_reading' THEN NULLIF(v_log ->> 'odometer_reading', '')::numeric ELSE odometer_reading END,
           updated_at = now()
     WHERE id = p_log_id
    RETURNING id INTO v_log_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'maintenance_log_not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF COALESCE(p_replace_parts, false) THEN
    -- SECURITY INVOKER + RLS: without maintenance.delete the DELETE would match
    -- zero rows and the old parts would silently survive next to the new ones.
    SELECT count(*)::integer INTO v_existing_parts
      FROM public.maintenance_parts
     WHERE maintenance_log_id = v_log_id;

    DELETE FROM public.maintenance_parts
     WHERE maintenance_log_id = v_log_id;
    GET DIAGNOSTICS v_deleted_parts = ROW_COUNT;

    IF v_deleted_parts < v_existing_parts THEN
      RAISE EXCEPTION 'Replacing maintenance parts requires maintenance delete permission'
        USING ERRCODE = '42501';
    END IF;

    IF jsonb_array_length(v_parts) > 0 THEN
      INSERT INTO public.maintenance_parts (
        maintenance_log_id,
        part_id,
        quantity_used,
        cost_at_time
      )
      SELECT
        v_log_id,
        aggregated.part_id,
        aggregated.quantity_used,
        aggregated.cost_at_time
      FROM (
        SELECT
          p.part_id,
          SUM(p.quantity_used) AS quantity_used,
          (ARRAY_AGG(p.cost_at_time))[1] AS cost_at_time
        FROM jsonb_to_recordset(v_parts) AS p(
          part_id uuid,
          quantity_used numeric,
          cost_at_time numeric
        )
        GROUP BY p.part_id
      ) AS aggregated;
    END IF;
  END IF;

  RETURN v_log_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_maintenance_log_with_parts(
  uuid, jsonb, boolean, jsonb
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_maintenance_log_with_parts(
  uuid, jsonb, boolean, jsonb
) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Audit log forgery lock + allowlisted client RPC
-- ---------------------------------------------------------------------------
REVOKE INSERT ON public.audit_log FROM authenticated;
REVOKE INSERT ON public.admin_action_log FROM authenticated;

DROP POLICY IF EXISTS "unified_insert_policy" ON public.audit_log;
DROP POLICY IF EXISTS "unified_insert_policy" ON public.admin_action_log;

CREATE OR REPLACE FUNCTION public.log_client_audit_event(
  p_action text,
  p_table_name text,
  p_record_id uuid DEFAULT NULL,
  p_meta jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_action text := NULLIF(btrim(COALESCE(p_action, '')), '');
  v_table text := NULLIF(btrim(COALESCE(p_table_name, '')), '');
  v_meta jsonb := COALESCE(p_meta, '{}'::jsonb);
  v_record_id uuid := p_record_id;
  v_allowed boolean := false;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(private.is_active_user(auth.uid()), false) THEN
    RAISE EXCEPTION 'Active authenticated user is required' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(v_meta) <> 'object' OR pg_column_size(v_meta) > 4096 THEN
    RAISE EXCEPTION 'Audit metadata must be a bounded JSON object' USING ERRCODE = '22023';
  END IF;

  IF v_action = 'auth.login' AND v_table = 'auth.users' THEN
    v_allowed := true;
    v_record_id := auth.uid();
    v_meta := CASE
      WHEN v_meta ? 'email' AND jsonb_typeof(v_meta -> 'email') = 'string'
        THEN jsonb_build_object('email', left(v_meta ->> 'email', 254))
      ELSE '{}'::jsonb
    END;
  ELSIF v_table = 'employees'
        AND v_action IN ('employees.create', 'employees.update', 'employees.import_arabic_template') THEN
    v_allowed := COALESCE(private.has_permission('employees', 'edit'), false);
  ELSIF v_table = 'salary_records' AND v_action = 'salary_records.import_excel' THEN
    v_allowed := COALESCE(private.has_permission('salaries', 'edit'), false);
  ELSIF (v_table = 'user_roles' AND v_action = 'users.role_change')
        OR (v_table = 'auth.users' AND v_action IN ('users.update', 'users.delete'))
        OR (v_table = 'user_permissions' AND v_action IN ('permissions.reset_to_role_defaults', 'permissions.update')) THEN
    v_allowed := COALESCE(private.is_super_admin(auth.uid()), false)
      OR COALESCE(private.has_permission('settings', 'edit'), false);
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Unauthorized client audit event' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.audit_log (user_id, action, table_name, record_id, new_value)
  VALUES (
    auth.uid(),
    v_action,
    v_table,
    v_record_id,
    jsonb_build_object('meta', v_meta)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_client_audit_event(text, text, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_client_audit_event(text, text, uuid, jsonb)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. daily_shifts upper bound (<= 24 hours) and locked_months trigger guard
-- ---------------------------------------------------------------------------
-- Separate additive CHECK preserves reconciliation_baseline's exact check text
-- on daily_shifts_hours_worked_valid and avoids destructive DROP CONSTRAINT.
ALTER TABLE public.daily_shifts
  ADD CONSTRAINT daily_shifts_hours_worked_max_24
  CHECK (hours_worked <= 24);

CREATE OR REPLACE FUNCTION private.guard_daily_shift_month()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_months text[];
  v_month text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_months := ARRAY[to_char(NEW.date, 'YYYY-MM')];
  ELSIF TG_OP = 'DELETE' THEN
    v_months := ARRAY[to_char(OLD.date, 'YYYY-MM')];
  ELSE
    v_months := ARRAY[to_char(OLD.date, 'YYYY-MM'), to_char(NEW.date, 'YYYY-MM')];
  END IF;

  FOR v_month IN
    SELECT DISTINCT m FROM unnest(v_months) AS m WHERE m IS NOT NULL ORDER BY m
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('wasla-order-month:' || v_month, 0));
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.locked_months WHERE month_year = ANY(v_months)) THEN
    RAISE EXCEPTION 'This shift month is locked. Unlock it before editing.'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_daily_shift_month()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS guard_daily_shift_month_trigger ON public.daily_shifts;
CREATE TRIGGER guard_daily_shift_month_trigger
  BEFORE INSERT OR UPDATE OR DELETE ON public.daily_shifts
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_daily_shift_month();

-- ---------------------------------------------------------------------------
-- 6. Optimize public.calculate_employee_platform_pay(uuid, text)
-- ---------------------------------------------------------------------------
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
  v_app_orders INTEGER;
  v_app_shift_days INTEGER;
  v_app_earnings NUMERIC;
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
    v_app_hours := 0;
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
        SELECT COUNT(*)::INTEGER, COALESCE(SUM(ds.hours_worked), 0)
        INTO v_app_shift_days, v_app_hours
        FROM public.daily_shifts ds
        WHERE ds.employee_id = p_employee_id
          AND ds.app_id = v_app.app_id
          AND ds.date BETWEEN v_start AND v_end
          AND ds.hours_worked > 0;

        IF v_app.track_hours IS TRUE AND v_app.scheme_type = 'hours_target' THEN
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
        -- Set-based replacement for the previous 31-day per-day query loop.
        SELECT COUNT(*)::INTEGER
        INTO v_app_shift_days
        FROM public.daily_shifts ds
        WHERE ds.employee_id = p_employee_id
          AND ds.app_id = v_app.app_id
          AND ds.date BETWEEN v_start AND v_end
          AND ds.hours_worked > 0;

        v_app_earnings := v_app_shift_days * v_hybrid_rule.shift_rate;

        IF v_hybrid_rule.fallback_to_orders THEN
          SELECT COALESCE(SUM(d.orders_count), 0)::INTEGER
          INTO v_app_orders
          FROM public.daily_orders d
          WHERE d.employee_id = p_employee_id
            AND d.app_id = v_app.app_id
            AND d.date BETWEEN v_start AND v_end
            AND (d.status IS NULL OR d.status <> c_cancelled)
            AND NOT EXISTS (
              SELECT 1
              FROM public.daily_shifts ds
              WHERE ds.employee_id = p_employee_id
                AND ds.app_id = v_app.app_id
                AND ds.date = d.date
                AND ds.hours_worked > 0
            );

          v_total_orders := v_total_orders + v_app_orders;
        END IF;

        IF v_app_orders > 0
          AND COALESCE(v_app.scheme_type, 'order_based') NOT IN ('target_salary', 'revenue_share', 'hours_target') THEN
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
      AND COALESCE(v_app.scheme_type, 'order_based') NOT IN ('target_salary', 'revenue_share', 'hours_target') THEN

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

-- ---------------------------------------------------------------------------
-- 7. December 2026 letters & leaves workflow edge cases
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.guard_letter_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_employee_cleared boolean := NEW.employee_id IS NULL AND OLD.employee_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.employees AS e WHERE e.id = OLD.employee_id);
  v_printer_cleared boolean := NEW.printed_by IS NULL AND OLD.printed_by IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = OLD.printed_by);
  v_creator_cleared boolean := NEW.created_by IS NULL AND OLD.created_by IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = OLD.created_by);
  v_source_cleared boolean := NEW.source_letter_id IS NULL AND OLD.source_letter_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.letters AS l WHERE l.id = OLD.source_letter_id);
  v_req_to_cleared boolean := NEW.stamp_requested_to IS NULL AND OLD.stamp_requested_to IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = OLD.stamp_requested_to);
  v_approver_cleared boolean := NEW.stamp_approved_by IS NULL AND OLD.stamp_approved_by IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = OLD.stamp_approved_by);
  v_in_stamp_rpc boolean := COALESCE(current_setting('app.letter_stamp_rpc', true), '') = '1';
  v_stamp_changed boolean :=
    NEW.stamp_status IS DISTINCT FROM OLD.stamp_status
    OR (NEW.stamp_requested_to IS DISTINCT FROM OLD.stamp_requested_to AND NOT v_req_to_cleared)
    OR NEW.stamp_requested_to_name IS DISTINCT FROM OLD.stamp_requested_to_name
    OR NEW.stamp_requested_at IS DISTINCT FROM OLD.stamp_requested_at
    OR NEW.stamp_request_note IS DISTINCT FROM OLD.stamp_request_note
    OR (NEW.stamp_approved_by IS DISTINCT FROM OLD.stamp_approved_by AND NOT v_approver_cleared)
    OR NEW.stamp_approved_by_name IS DISTINCT FROM OLD.stamp_approved_by_name
    OR NEW.stamp_approved_at IS DISTINCT FROM OLD.stamp_approved_at
    OR NEW.stamp_rejection_reason IS DISTINCT FROM OLD.stamp_rejection_reason;
  v_content_changed boolean :=
    NEW.template_key IS DISTINCT FROM OLD.template_key
    OR (NEW.employee_id IS DISTINCT FROM OLD.employee_id AND NOT v_employee_cleared)
    OR NEW.letter_date IS DISTINCT FROM OLD.letter_date
    OR NEW.recipient IS DISTINCT FROM OLD.recipient
    OR NEW.salutation IS DISTINCT FROM OLD.salutation
    OR NEW.subject IS DISTINCT FROM OLD.subject
    OR NEW.body IS DISTINCT FROM OLD.body
    OR NEW.fields IS DISTINCT FROM OLD.fields
    OR (NEW.letterhead IS DISTINCT FROM OLD.letterhead AND NOT v_in_stamp_rpc)
    OR (NEW.source_letter_id IS DISTINCT FROM OLD.source_letter_id AND NOT v_source_cleared);
BEGIN
  IF NEW.letter_number IS DISTINCT FROM OLD.letter_number
     OR NEW.letter_year IS DISTINCT FROM OLD.letter_year
     OR NEW.letter_seq IS DISTINCT FROM OLD.letter_seq THEN
    RAISE EXCEPTION 'letter_number_immutable';
  END IF;

  IF v_stamp_changed AND NOT v_in_stamp_rpc THEN
    RAISE EXCEPTION 'letter_stamp_rpc_required';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (
       (OLD.status = 'active' AND NEW.status = 'cancelled')
       OR (OLD.status = 'cancelled' AND NEW.status = 'active')
     ) THEN
    RAISE EXCEPTION 'letter_status_invalid';
  END IF;

  -- Content is locked once printed, cancelled (including in the same UPDATE), pending, or approved.
  IF OLD.printed_at IS NOT NULL
     OR OLD.status = 'cancelled'
     OR NEW.status = 'cancelled'
     OR OLD.stamp_status IN ('pending', 'approved') THEN
    IF v_content_changed THEN
      RAISE EXCEPTION 'letter_locked';
    END IF;
  END IF;

  -- printed_at may be set once while active and not awaiting stamp approval.
  IF OLD.printed_at IS NOT NULL OR OLD.status = 'cancelled' OR NEW.status = 'cancelled' THEN
    IF NEW.printed_at IS DISTINCT FROM OLD.printed_at
       OR (NEW.printed_by IS DISTINCT FROM OLD.printed_by AND NOT v_printer_cleared) THEN
      RAISE EXCEPTION 'letter_locked';
    END IF;
  ELSIF NEW.printed_at IS NOT NULL THEN
    IF COALESCE(NEW.stamp_status, OLD.stamp_status) = 'pending' THEN
      RAISE EXCEPTION 'letter_stamp_pending';
    END IF;
    NEW.printed_at := now();
    NEW.printed_by := auth.uid();
  ELSE
    NEW.printed_by := NULL;
  END IF;

  IF extract(year FROM NEW.letter_date)::integer <> OLD.letter_year THEN
    RAISE EXCEPTION 'letter_year_mismatch';
  END IF;

  NEW.created_at := OLD.created_at;
  NEW.created_by := CASE WHEN v_creator_cleared THEN NULL ELSE OLD.created_by END;
  NEW.created_by_name := OLD.created_by_name;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_letter_stamp(p_letter_id uuid)
RETURNS public.letters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_letter public.letters;
  v_approver_name text;
  v_letterhead jsonb;
  v_was_pending boolean;
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_active_user(auth.uid())
     OR NOT private.has_permission('letters', 'approve') THEN
    RAISE EXCEPTION 'letter_stamp_approve_denied';
  END IF;

  SELECT * INTO v_letter FROM public.letters WHERE id = p_letter_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'letter_not_found';
  END IF;

  IF v_letter.status <> 'active' THEN
    RAISE EXCEPTION 'letter_cancelled';
  END IF;

  IF v_letter.stamp_status = 'approved' THEN
    RETURN v_letter;
  END IF;

  v_was_pending := (v_letter.stamp_status = 'pending');

  IF v_was_pending
     AND v_letter.stamp_requested_to IS NOT NULL
     AND v_letter.stamp_requested_to <> auth.uid()
     AND NOT private.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'letter_stamp_wrong_approver';
  END IF;

  SELECT COALESCE(NULLIF(btrim(p.name), ''), NULLIF(btrim(p.email), ''))
    INTO v_approver_name
    FROM public.profiles AS p
   WHERE p.id = auth.uid();

  v_letterhead := v_letter.letterhead;
  IF v_letter.printed_at IS NULL THEN
    SELECT jsonb_build_object(
      'managerName', COALESCE(lh.manager_name, ''),
      'managerTitle', COALESCE(lh.manager_title, ''),
      'stampPath', lh.stamp_path,
      'signaturePath', lh.signature_path
    )
      INTO v_letterhead
      FROM public.company_letterhead AS lh
     WHERE lh.id = true;
    v_letterhead := COALESCE(v_letterhead, v_letter.letterhead);
  END IF;

  PERFORM set_config('app.letter_stamp_rpc', '1', true);
  UPDATE public.letters
     SET stamp_status = 'approved',
         stamp_requested_to = CASE WHEN v_was_pending THEN stamp_requested_to ELSE NULL END,
         stamp_requested_to_name = CASE WHEN v_was_pending THEN stamp_requested_to_name ELSE NULL END,
         stamp_requested_at = CASE WHEN v_was_pending THEN stamp_requested_at ELSE NULL END,
         stamp_request_note = CASE WHEN v_was_pending THEN stamp_request_note ELSE NULL END,
         stamp_approved_by = auth.uid(),
         stamp_approved_by_name = v_approver_name,
         stamp_approved_at = now(),
         stamp_rejection_reason = NULL,
         letterhead = v_letterhead
   WHERE id = p_letter_id
  RETURNING * INTO v_letter;
  PERFORM set_config('app.letter_stamp_rpc', '', true);

  RETURN v_letter;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_letter_stamp(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_letter_stamp(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_leave_return(
  p_request_id  uuid,
  p_returned_on date,
  p_note        text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_req public.leave_requests%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  IF NOT public.has_permission('leaves', 'write') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تسجيل المباشرة'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status <> 'approved' THEN
    RAISE EXCEPTION 'لا تُسجَّل المباشرة إلا لإجازة معتمدة';
  END IF;
  IF p_returned_on IS NOT NULL
     AND (p_returned_on < v_req.start_date OR p_returned_on > v_today) THEN
    RAISE EXCEPTION 'تاريخ المباشرة يجب أن يكون بين بداية الإجازة واليوم';
  END IF;

  PERFORM set_config('wasla.leave_return', 'on', true);
  UPDATE public.leave_requests
  SET returned_on        = p_returned_on,
      return_recorded_by = CASE WHEN p_returned_on IS NULL THEN NULL ELSE auth.uid() END,
      return_recorded_at = CASE WHEN p_returned_on IS NULL THEN NULL ELSE now() END,
      return_note        = CASE WHEN p_returned_on IS NULL THEN NULL ELSE NULLIF(btrim(p_note), '') END,
      updated_at         = now()
  WHERE id = p_request_id;
  PERFORM set_config('wasla.leave_return', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION public.record_leave_return(uuid, date, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_leave_return(uuid, date, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_req      public.leave_requests%ROWTYPE;
  v_deducted numeric(6,2);
BEGIN
  IF NOT public.has_permission('leaves', 'write') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تعديل الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن إلغاؤه', v_req.status;
  END IF;

  PERFORM set_config('wasla.leave_transition', 'on', true);
  PERFORM set_config('wasla.leave_return', 'on', true);
  UPDATE public.leave_requests
  SET status             = 'cancelled',
      returned_on        = NULL,
      return_recorded_by = NULL,
      return_recorded_at = NULL,
      return_note        = NULL,
      updated_at         = now()
  WHERE id = p_request_id;
  PERFORM set_config('wasla.leave_return', 'off', true);
  PERFORM set_config('wasla.leave_transition', 'off', true);

  SELECT -days INTO v_deducted
  FROM public.leave_ledger
  WHERE ref_id = p_request_id AND source = 'request';

  IF v_deducted IS NOT NULL AND v_deducted <> 0 THEN
    PERFORM pg_advisory_xact_lock(hashtext('leave_ledger:' || v_req.employee_id::text));
    PERFORM set_config('wasla.leave_ledger_write', 'on', true);
    INSERT INTO public.leave_ledger
      (employee_id, entry_date, days, source, ref_id, note, created_by)
    VALUES (
      v_req.employee_id,
      CURRENT_DATE,
      v_deducted,
      'adjustment',
      p_request_id,
      COALESCE(p_note, format('إعادة رصيد بعد إلغاء إجازة %s → %s', v_req.start_date, v_req.end_date)),
      auth.uid()
    );
    PERFORM set_config('wasla.leave_ledger_write', 'off', true);
  END IF;

  PERFORM public.revoke_leave_from_attendance(p_request_id);
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Missing indexes & merged employee_apps InitPlan RLS policies
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at
  ON public.audit_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_letters_printed_by
  ON public.letters (printed_by)
  WHERE printed_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_letters_created_by
  ON public.letters (created_by)
  WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_letters_updated_by
  ON public.letters (updated_by)
  WHERE updated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_letters_stamp_approved_by
  ON public.letters (stamp_approved_by)
  WHERE stamp_approved_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_letters_stamp_requested_to
  ON public.letters (stamp_requested_to)
  WHERE stamp_requested_to IS NOT NULL;

-- Merge duplicate permissive policies on public.employee_apps into single
-- TO authenticated InitPlan policies (eliminating 0006_multiple_permissive_policies).
DROP POLICY IF EXISTS "employee_page_read_assignments" ON public.employee_apps;
DROP POLICY IF EXISTS "employee_page_add_assignments" ON public.employee_apps;
DROP POLICY IF EXISTS "employee_page_remove_assignments" ON public.employee_apps;

DROP POLICY IF EXISTS "unified_select_policy" ON public.employee_apps;
CREATE POLICY "unified_select_policy" ON public.employee_apps
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_active_user(auth.uid()))
    AND private.employee_in_my_company(employee_id)
    AND (
      (SELECT public.has_permission('apps', 'view'))
      OR (SELECT public.has_permission('employees', 'view'))
    )
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.employee_apps;
CREATE POLICY "unified_insert_policy" ON public.employee_apps
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_active_user(auth.uid()))
    AND private.employee_in_my_company(employee_id)
    AND (
      (SELECT public.has_permission('apps', 'edit'))
      OR (SELECT public.has_permission('employees', 'edit'))
    )
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.employee_apps;
CREATE POLICY "unified_update_policy" ON public.employee_apps
  FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_active_user(auth.uid()))
    AND (
      (SELECT public.has_permission('apps', 'edit'))
      OR (SELECT public.has_permission('employees', 'edit'))
    )
  )
  WITH CHECK (
    (SELECT public.is_active_user(auth.uid()))
    AND (
      (SELECT public.has_permission('apps', 'edit'))
      OR (SELECT public.has_permission('employees', 'edit'))
    )
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.employee_apps;
CREATE POLICY "unified_delete_policy" ON public.employee_apps
  FOR DELETE TO authenticated
  USING (
    (SELECT public.is_active_user(auth.uid()))
    AND private.employee_in_my_company(employee_id)
    AND (
      (SELECT public.has_permission('apps', 'delete'))
      OR (
        (SELECT public.has_permission('employees', 'edit'))
        AND (SELECT public.has_permission('employees', 'delete'))
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 9. Defense-in-depth routine ACLs for internal trigger helpers
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.leave_ledger_block_mutation() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.assign_letter_number() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.guard_letter_update() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.log_letter_activity() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.touch_company_letterhead() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.guard_daily_order_month() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.serialize_order_month_lock() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
