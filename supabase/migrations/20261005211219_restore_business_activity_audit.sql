BEGIN;

-- Restore automatic business-data auditing removed by the July load reduction.
-- Audit/transport/rate-limit tables are excluded to avoid recursion and noise.
-- Existing audit retention and read permissions remain in force.

CREATE OR REPLACE FUNCTION private.redact_activity_payload(p_value jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_result jsonb;
  v_key text;
  v_value jsonb;
  v_secret_setting boolean;
BEGIN
  IF jsonb_typeof(p_value) = 'array' THEN
    SELECT COALESCE(jsonb_agg(private.redact_activity_payload(item)), '[]'::jsonb)
      INTO v_result FROM jsonb_array_elements(p_value) AS elements(item);
    RETURN v_result;
  END IF;
  IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' THEN RETURN p_value; END IF;

  v_result := '{}'::jsonb;
  v_secret_setting := COALESCE(p_value ->> 'key', '') ~*
    'password|secret|token|api[_-]?key|authorization|credential|challenge_code|otp|session_id';
  FOR v_key, v_value IN SELECT key, value FROM jsonb_each(p_value) LOOP
    IF v_key ~* 'password|secret|token|api[_-]?key|authorization|credential|challenge_code|otp|session_id'
      OR (v_key = 'value' AND v_secret_setting) THEN
      v_result := v_result || jsonb_build_object(v_key, '[REDACTED]');
    ELSIF jsonb_typeof(v_value) IN ('object', 'array') THEN
      v_result := v_result || jsonb_build_object(v_key, private.redact_activity_payload(v_value));
    ELSE
      v_result := v_result || jsonb_build_object(v_key, v_value);
    END IF;
  END LOOP;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION private.redact_activity_payload(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_id_text text;
  v_record_id uuid;
  v_changed_fields jsonb;
BEGIN
  -- Existing telemetry triggers can keep recording creates/deletes without
  -- filling the business activity log with background location refreshes.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('driver_locations', 'app_logs') THEN RETURN NEW; END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new := to_jsonb(NEW); END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT COALESCE(jsonb_agg(key ORDER BY key), '[]'::jsonb) INTO v_changed_fields
    FROM jsonb_object_keys(v_old || v_new) AS fields(key)
    WHERE key NOT IN ('created_at', 'updated_at') AND v_old -> key IS DISTINCT FROM v_new -> key;
    IF v_changed_fields = '[]'::jsonb THEN RETURN NEW; END IF;
  END IF;

  v_row := COALESCE(v_new, v_old);
  v_id_text := v_row ->> 'id';
  IF v_id_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_record_id := v_id_text::uuid;
  END IF;
  v_old := private.redact_activity_payload(v_old);
  v_new := private.redact_activity_payload(v_new);
  IF TG_OP = 'UPDATE' THEN
    v_new := v_new || jsonb_build_object('__audit_changed_fields', v_changed_fields);
  END IF;

  INSERT INTO public.audit_log(user_id, table_name, action, record_id, old_value, new_value)
  VALUES (auth.uid(), TG_TABLE_NAME, TG_OP, v_record_id, v_old, v_new);
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.log_audit_event() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'account_assignments',
    'advance_installments',
    'advances',
    'alerts',
    'app_hybrid_rules',
    'app_monthly_activations',
    'app_targets',
    'apps',
    'attendance',
    'attendance_status_configs',
    'commercial_records',
    'daily_orders',
    'daily_shifts',
    'departments',
    'employee_apps',
    'employee_roles',
    'employee_scheme',
    'employee_targets',
    'employee_tiers',
    'employee_wallet_transactions',
    'employees',
    'external_deductions',
    'finance_transactions',
    'hr_performance_reviews',
    'leave_ledger',
    'leave_policies',
    'leave_requests',
    'leave_types',
    'locked_months',
    'maintenance_invoice_items',
    'maintenance_invoices',
    'maintenance_logs',
    'maintenance_parts',
    'order_import_batches',
    'pl_records',
    'platform_accounts',
    'positions',
    'pricing_rules',
    'profiles',
    'public_holidays',
    'rental_violation_charges',
    'roles',
    'salary_drafts',
    'salary_month_snapshots',
    'salary_records',
    'salary_scheme_tiers',
    'salary_schemes',
    'salary_slip_templates',
    'salary_tiers',
    'scheme_month_snapshots',
    'spare_parts',
    'supervisor_employee_assignments',
    'system_settings',
    'telegram_actor_mappings',
    'telegram_data_campaigns',
    'telegram_operations_alert_config',
    'telegram_rider_requests',
    'telegram_settings',
    'telegram_violation_acknowledgements',
    'trade_registers',
    'treasury_accounts',
    'treasury_categories',
    'treasury_transactions',
    'user_permissions',
    'user_roles',
    'vehicle_assignments',
    'vehicle_documents',
    'vehicle_mileage',
    'vehicle_mileage_daily',
    'vehicle_rental_assignments',
    'vehicles',
    'violation_review_queue'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    IF to_regclass(format('public.%I', v_table)) IS NULL THEN CONTINUE; END IF;
    -- Replace only this audit hook, retaining every business-validation trigger.
    EXECUTE format('DROP TRIGGER IF EXISTS audit_%I ON public.%I', v_table, v_table);
    EXECUTE format(
      'CREATE TRIGGER audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.log_audit_event()',
      v_table, v_table
    );
  END LOOP;
END;
$$;

COMMIT;
