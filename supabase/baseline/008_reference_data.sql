-- ==================================================
-- WASLA BASELINE - 008 REFERENCE DATA
-- Required seed data for fresh database
-- Generated from migration source of truth
-- ==================================================

-- Apps seed data (from 20260226083236)
INSERT INTO public.apps (name, name_en, is_active) VALUES
  ('هنقر', 'Hunger Station', true),
  ('كيتا', 'Keeta', true),
  ('طبو', 'Tobo', true),
  ('جاهز', 'Jahiz', true),
  ('نينجا', 'Ninja', true)
ON CONFLICT DO NOTHING;

-- Roles seed data (from 20260324193000 + 20260324220000 finance role)
INSERT INTO public.roles (title, permissions) VALUES
  ('admin', '{"*": {"view": true, "edit": true, "delete": true}}'::jsonb),
  ('hr', '{"employees": {"view": true, "edit": true}, "attendance": {"view": true, "edit": true}}'::jsonb),
  ('finance', '{"salary": {"view": true, "edit": true}, "orders": {"view": true}}'::jsonb),
  ('accountant', '{"salary": {"view": true, "edit": true}, "orders": {"view": true}}'::jsonb),
  ('viewer', '{"*": {"view": true, "edit": false, "delete": false}}'::jsonb),
  ('operations', '{"orders": {"view": true, "edit": true}, "platform_accounts": {"view": true, "edit": true}}'::jsonb)
ON CONFLICT (title) DO NOTHING;

-- Source: 20260712002000_backfill_user_permissions_source_of_truth.sql
-- Bootstrap per-user permission rows (no-op when auth.users is empty).
WITH role_permissions(role_name, permission_key, can_view, can_edit, can_delete) AS (
  VALUES
    ('admin', 'employees', true, true, true),
    ('admin', 'attendance', true, true, true),
    ('admin', 'orders', true, true, true),
    ('admin', 'ai_analytics', true, true, true),
    ('admin', 'salaries', true, true, true),
    ('admin', 'advances', true, true, true),
    ('admin', 'vehicles', true, true, true),
    ('admin', 'alerts', true, true, true),
    ('admin', 'settings', true, true, true),
    ('admin', 'apps', true, true, true),
    ('admin', 'violation_resolver', true, true, true),
    ('admin', 'vehicle_assignment', true, true, true),
    ('admin', 'fuel', true, true, true),
    ('admin', 'maintenance', true, true, true),
    ('admin', 'employee_tiers', true, true, true),
    ('admin', 'salary_schemes', true, true, true),
    ('admin', 'finance', true, true, true),
    ('admin', 'wallet', true, true, true),
    ('admin', 'treasury', true, true, true),
    ('hr', 'employees', true, true, false),
    ('hr', 'attendance', true, true, false),
    ('hr', 'orders', true, false, false),
    ('hr', 'ai_analytics', true, false, false),
    ('hr', 'salaries', true, false, false),
    ('hr', 'advances', true, false, false),
    ('hr', 'vehicles', true, false, false),
    ('hr', 'alerts', true, true, false),
    ('hr', 'settings', false, false, false),
    ('hr', 'apps', true, false, false),
    ('hr', 'violation_resolver', false, false, false),
    ('hr', 'vehicle_assignment', true, false, false),
    ('hr', 'fuel', true, false, false),
    ('hr', 'maintenance', false, false, false),
    ('hr', 'employee_tiers', true, true, true),
    ('hr', 'salary_schemes', true, false, false),
    ('hr', 'finance', false, false, false),
    ('hr', 'wallet', false, false, false),
    ('hr', 'treasury', false, false, false),
    ('finance', 'employees', true, false, false),
    ('finance', 'attendance', true, false, false),
    ('finance', 'orders', true, false, false),
    ('finance', 'ai_analytics', true, false, false),
    ('finance', 'salaries', true, true, false),
    ('finance', 'advances', true, true, false),
    ('finance', 'vehicles', false, false, false),
    ('finance', 'alerts', true, false, false),
    ('finance', 'settings', false, false, false),
    ('finance', 'apps', true, false, false),
    ('finance', 'violation_resolver', true, true, true),
    ('finance', 'vehicle_assignment', true, false, false),
    ('finance', 'fuel', true, true, true),
    ('finance', 'maintenance', true, false, false),
    ('finance', 'employee_tiers', true, false, false),
    ('finance', 'salary_schemes', true, true, false),
    ('finance', 'finance', true, true, true),
    ('finance', 'wallet', true, true, false),
    ('finance', 'treasury', true, true, true),
    ('operations', 'employees', true, true, false),
    ('operations', 'attendance', false, false, false),
    ('operations', 'orders', true, true, false),
    ('operations', 'ai_analytics', true, false, false),
    ('operations', 'finance', false, false, false),
    ('operations', 'salaries', false, false, false),
    ('operations', 'advances', false, false, false),
    ('operations', 'vehicles', true, true, false),
    ('operations', 'alerts', true, false, false),
    ('operations', 'settings', false, false, false),
    ('operations', 'apps', true, false, false),
    ('operations', 'violation_resolver', false, false, false),
    ('operations', 'vehicle_assignment', true, false, false),
    ('operations', 'fuel', true, false, false),
    ('operations', 'maintenance', true, true, true),
    ('operations', 'employee_tiers', true, false, false),
    ('operations', 'salary_schemes', false, false, false),
    ('operations', 'wallet', true, false, false),
    ('operations', 'treasury', false, false, false),
    ('viewer', 'employees', false, false, false),
    ('viewer', 'attendance', false, false, false),
    ('viewer', 'orders', false, false, false),
    ('viewer', 'ai_analytics', false, false, false),
    ('viewer', 'finance', false, false, false),
    ('viewer', 'salaries', false, false, false),
    ('viewer', 'advances', false, false, false),
    ('viewer', 'vehicles', false, false, false),
    ('viewer', 'alerts', true, false, false),
    ('viewer', 'settings', false, false, false),
    ('viewer', 'apps', false, false, false),
    ('viewer', 'violation_resolver', false, false, false),
    ('viewer', 'vehicle_assignment', false, false, false),
    ('viewer', 'fuel', false, false, false),
    ('viewer', 'maintenance', true, false, false),
    ('viewer', 'employee_tiers', false, false, false),
    ('viewer', 'salary_schemes', false, false, false),
    ('viewer', 'wallet', false, false, false),
    ('viewer', 'treasury', false, false, false)
),
user_role_templates AS (
  SELECT
    users.id AS user_id,
    COALESCE((user_roles.role)::text, 'viewer') AS role_name
  FROM auth.users AS users
  LEFT JOIN LATERAL (
    SELECT role
    FROM public.user_roles
    WHERE user_roles.user_id = users.id
    ORDER BY role::text
    LIMIT 1
  ) AS user_roles ON true
)
INSERT INTO public.user_permissions (
  user_id,
  permission_key,
  can_view,
  can_edit,
  can_delete
)
SELECT
  user_role_templates.user_id,
  role_permissions.permission_key,
  role_permissions.can_view,
  role_permissions.can_edit,
  role_permissions.can_delete
FROM user_role_templates
JOIN role_permissions
  ON role_permissions.role_name = user_role_templates.role_name
ON CONFLICT (user_id, permission_key) DO NOTHING;

-- Source: 20260726000000_salary_approval_endpoint.sql
UPDATE public.user_permissions AS permission
SET can_approve = true
FROM public.user_roles AS user_role
WHERE permission.user_id = user_role.user_id
  AND permission.permission_key = 'salaries'
  AND permission.can_edit
  AND user_role.role IN ('admin'::public.app_role, 'finance'::public.app_role);

-- ============================================================
-- Reconciliation corrections for the validated final baseline.
-- These statements preserve migration-proven final state without replaying the
-- historical migration chain. Sources are recorded beside each correction.
-- ============================================================

-- Source: 20260504000001_fix_security_warnings_v3.sql.
-- Public RPCs that do not require elevated table access must not bypass RLS.
ALTER FUNCTION public.calculate_employee_salary(uuid, text, text, numeric, text) SECURITY INVOKER;
ALTER FUNCTION public.calculate_order_salary_for_app(uuid, integer, integer, uuid[], boolean) SECURITY INVOKER;
ALTER FUNCTION public.calculate_salary(uuid, text, text, numeric, text) SECURITY INVOKER;
ALTER FUNCTION public.capture_salary_month_snapshot(text) SECURITY INVOKER;
ALTER FUNCTION public.check_employee_operational_records(uuid) SECURITY INVOKER;
ALTER FUNCTION public.check_in(uuid, timestamp with time zone) SECURITY INVOKER;
ALTER FUNCTION public.dashboard_overview_rpc(integer, integer, date) SECURITY INVOKER;
ALTER FUNCTION public.dashboard_overview_rpc(text, date) SECURITY INVOKER;
ALTER FUNCTION public.dashboard_overview_rpc(text, integer, integer, date) SECURITY INVOKER;
ALTER FUNCTION public.dashboard_overview_rpc(text, text, date) SECURITY INVOKER;
ALTER FUNCTION public.is_salary_month_visible_employee(uuid, text, text, text, text) SECURITY INVOKER;

-- Source: 20260810120000_leave_management_system.sql.
-- The archival table is in public and must preserve the row-security posture
-- of the pre-rename relation.
ALTER TABLE public.leave_requests_archived_20260503 ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_leave_requests_archived_employee
  ON public.leave_requests_archived_20260503 (employee_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_archived_status
  ON public.leave_requests_archived_20260503 (status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_type
  ON public.leave_requests_archived_20260503 (type);
CREATE INDEX IF NOT EXISTS idx_leave_requests_start_date
  ON public.leave_requests_archived_20260503 (start_date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_reviewer_id
  ON public.leave_requests_archived_20260503 (reviewer_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_created_by
  ON public.leave_requests_archived_20260503 (created_by);

-- Source: 20260722143039_harden_dashboard_views_and_live_data.sql.
ALTER VIEW public.v_rider_daily_platform_orders SET (security_invoker = true);
ALTER VIEW public.v_rider_daily_performance SET (security_invoker = true);
ALTER VIEW public.v_rider_monthly_performance SET (security_invoker = true);

-- Sources: 20260712230000_reduce_audit_and_realtime_load.sql and
-- 20260714000000_system_integration_performance.sql. These audit/admin-log
-- triggers were intentionally removed to reduce write amplification. Do not
-- drop business triggers, including telegram_rider_requests_updated_at.
DROP TRIGGER IF EXISTS trg_advance_installments_admin_log ON public.advance_installments;
DROP TRIGGER IF EXISTS audit_advances ON public.advances;
DROP TRIGGER IF EXISTS trg_advances_admin_log ON public.advances;
DROP TRIGGER IF EXISTS audit_apps ON public.apps;
DROP TRIGGER IF EXISTS audit_attendance ON public.attendance;
DROP TRIGGER IF EXISTS trg_attendance_admin_log ON public.attendance;
DROP TRIGGER IF EXISTS audit_daily_orders ON public.daily_orders;
DROP TRIGGER IF EXISTS trg_daily_orders_admin_log ON public.daily_orders;
DROP TRIGGER IF EXISTS audit_employee_wallet_transactions ON public.employee_wallet_transactions;
DROP TRIGGER IF EXISTS audit_employees ON public.employees;
DROP TRIGGER IF EXISTS trg_employees_admin_log ON public.employees;
DROP TRIGGER IF EXISTS audit_external_deductions ON public.external_deductions;
DROP TRIGGER IF EXISTS trg_external_deductions_admin_log ON public.external_deductions;
DROP TRIGGER IF EXISTS trg_pl_records_admin_log ON public.pl_records;
DROP TRIGGER IF EXISTS audit_salary_records ON public.salary_records;
DROP TRIGGER IF EXISTS trg_salary_records_admin_log ON public.salary_records;
DROP TRIGGER IF EXISTS audit_spare_parts ON public.spare_parts;
DROP TRIGGER IF EXISTS audit_system_settings ON public.system_settings;
DROP TRIGGER IF EXISTS audit_treasury_accounts ON public.treasury_accounts;
DROP TRIGGER IF EXISTS audit_treasury_categories ON public.treasury_categories;
DROP TRIGGER IF EXISTS audit_treasury_transactions ON public.treasury_transactions;
DROP TRIGGER IF EXISTS audit_user_roles ON public.user_roles;
DROP TRIGGER IF EXISTS trg_user_roles_admin_log ON public.user_roles;
DROP TRIGGER IF EXISTS audit_vehicle_assignments ON public.vehicle_assignments;
DROP TRIGGER IF EXISTS audit_vehicles ON public.vehicles;

-- Source: 20260712230000_reduce_audit_and_realtime_load.sql.
DROP TRIGGER IF EXISTS audit_maintenance_logs ON public.maintenance_logs;
DROP FUNCTION IF EXISTS public.log_admin_action_cud();

-- Source: 20260606000007_unified_rls_policies.sql. The original migration
-- resolves the unqualified security helpers against the hardened private
-- implementations in the final catalog.
SET search_path = private, public, auth, extensions, pg_catalog;
DROP POLICY IF EXISTS "unified_select_policy" ON storage.objects;
CREATE POLICY "unified_select_policy" ON storage.objects FOR SELECT
  USING (
    bucket_id = 'avatars'::text
    OR (bucket_id = 'employee-documents'::text
        AND is_internal_user()
        AND has_permission('employees'::text, 'view'::text))
    OR (bucket_id = 'employee-documents'::text
        AND (has_role(auth.uid(), 'admin'::public.app_role)
             OR has_role(auth.uid(), 'hr'::public.app_role)))
  );
DROP POLICY IF EXISTS "unified_insert_policy" ON storage.objects;
CREATE POLICY "unified_insert_policy" ON storage.objects FOR INSERT
  WITH CHECK (
    (bucket_id = 'employee-documents'::text
     AND is_internal_user()
     AND has_permission('employees'::text, 'write'::text))
    OR (bucket_id = 'avatars'::text
        AND (storage.foldername(name))[1] = auth.uid()::text)
  );
DROP POLICY IF EXISTS "unified_update_policy" ON storage.objects;
CREATE POLICY "unified_update_policy" ON storage.objects FOR UPDATE
  USING (
    (bucket_id = 'avatars'::text
     AND (storage.foldername(name))[1] = auth.uid()::text)
    OR (bucket_id = 'employee-documents'::text
        AND is_internal_user()
        AND has_permission('employees'::text, 'write'::text))
  )
  WITH CHECK (
    (bucket_id = 'avatars'::text
     AND (storage.foldername(name))[1] = auth.uid()::text)
    OR (bucket_id = 'employee-documents'::text
        AND is_internal_user()
        AND has_permission('employees'::text, 'write'::text))
  );
DROP POLICY IF EXISTS "unified_delete_policy" ON storage.objects;
CREATE POLICY "unified_delete_policy" ON storage.objects FOR DELETE
  USING (
    (bucket_id = 'avatars'::text
     AND (storage.foldername(name))[1] = auth.uid()::text)
    OR (bucket_id = 'employee-documents'::text
        AND is_internal_user()
        AND has_permission('employees'::text, 'write'::text))
    OR (bucket_id = 'employee-documents'::text
        AND (has_role(auth.uid(), 'admin'::public.app_role)
             OR has_role(auth.uid(), 'hr'::public.app_role)))
  );
RESET search_path;

-- Sources: 20260716000000_harden_active_users_and_file_access.sql and
-- 20260718000000_harden_exposed_security_definer_rpcs.sql. The latter moves
-- the already policy-bound helper OID into private; these policies supplement
-- rather than replace the unified storage policies.
DROP POLICY IF EXISTS "Authenticated users can upload vehicle documents" ON storage.objects;
CREATE POLICY "Authenticated users can upload vehicle documents"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'vehicle-documents'
              AND private.has_permission('vehicles', 'write'));
DROP POLICY IF EXISTS "Authenticated users can update their vehicle documents" ON storage.objects;
CREATE POLICY "Authenticated users can update their vehicle documents"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'vehicle-documents'
         AND private.has_permission('vehicles', 'write'))
  WITH CHECK (bucket_id = 'vehicle-documents'
              AND private.has_permission('vehicles', 'write'));
DROP POLICY IF EXISTS "Authenticated users can delete vehicle documents" ON storage.objects;
CREATE POLICY "Authenticated users can delete vehicle documents"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'vehicle-documents'
         AND private.has_permission('vehicles', 'delete'));
DROP POLICY IF EXISTS "Authenticated users can view vehicle document files" ON storage.objects;
CREATE POLICY "Authenticated users can view vehicle document files"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'vehicle-documents'
         AND private.has_permission('vehicles', 'view'));

DROP POLICY IF EXISTS "Authenticated users can upload advance attachments" ON storage.objects;
CREATE POLICY "Authenticated users can upload advance attachments"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'advance-attachments'
              AND (private.has_permission('advances', 'write')
                   OR private.has_permission('finance', 'write')));
DROP POLICY IF EXISTS "Authenticated users can update their advance attachments" ON storage.objects;
CREATE POLICY "Authenticated users can update their advance attachments"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'advance-attachments'
         AND (private.has_permission('advances', 'write')
              OR private.has_permission('finance', 'write')))
  WITH CHECK (bucket_id = 'advance-attachments'
              AND (private.has_permission('advances', 'write')
                   OR private.has_permission('finance', 'write')));
DROP POLICY IF EXISTS "Authenticated users can delete advance attachments" ON storage.objects;
CREATE POLICY "Authenticated users can delete advance attachments"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'advance-attachments'
         AND (private.has_permission('advances', 'delete')
              OR private.has_permission('finance', 'delete')));
DROP POLICY IF EXISTS "Authenticated users can view advance attachments" ON storage.objects;
CREATE POLICY "Authenticated users can view advance attachments"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'advance-attachments'
         AND (private.has_permission('advances', 'view')
              OR private.has_permission('finance', 'view')));

DROP POLICY IF EXISTS "Authenticated users can upload invoice attachments" ON storage.objects;
CREATE POLICY "Authenticated users can upload invoice attachments"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'invoice-attachments'
              AND private.has_permission('maintenance', 'write'));
DROP POLICY IF EXISTS "Authenticated users can update invoice attachments" ON storage.objects;
CREATE POLICY "Authenticated users can update invoice attachments"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'invoice-attachments'
         AND private.has_permission('maintenance', 'write'))
  WITH CHECK (bucket_id = 'invoice-attachments'
              AND private.has_permission('maintenance', 'write'));
DROP POLICY IF EXISTS "Authenticated users can delete invoice attachments" ON storage.objects;
CREATE POLICY "Authenticated users can delete invoice attachments"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'invoice-attachments'
         AND private.has_permission('maintenance', 'delete'));
DROP POLICY IF EXISTS "Authenticated users can view invoice attachments" ON storage.objects;
CREATE POLICY "Authenticated users can view invoice attachments"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'invoice-attachments'
         AND private.has_permission('maintenance', 'view'));

-- Source: 20260706202929_drop_supervisor_targets.sql.
-- The obsolete target table and all dependent policies/indexes/triggers are
-- absent from the final baseline.
DROP TABLE IF EXISTS public.supervisor_targets CASCADE;

-- Sources: 20260702000001_employee_wallets.sql,
-- 20260722143039_harden_dashboard_views_and_live_data.sql, and
-- 20260810120000_leave_management_system.sql.
CREATE OR REPLACE VIEW public.employee_wallet_balances
WITH (security_invoker = true)
AS
SELECT
  employee.id AS employee_id,
  employee.name AS employee_name,
  employee.status AS employee_status,
  COALESCE(SUM(
    CASE
      WHEN transaction.transaction_type = 'collection' THEN transaction.amount
      WHEN transaction.transaction_type = 'deposit' THEN -transaction.amount
      ELSE 0
    END
  ), 0) AS balance
FROM public.employees AS employee
LEFT JOIN public.employee_wallet_transactions AS transaction
  ON employee.id = transaction.employee_id
GROUP BY employee.id, employee.name, employee.status;

DROP MATERIALIZED VIEW IF EXISTS public.mv_rider_daily_performance;
DROP VIEW IF EXISTS public.mv_rider_daily_performance;
CREATE VIEW public.mv_rider_daily_performance
WITH (security_invoker = true)
AS
SELECT
  employee_id,
  employee_name,
  city,
  date,
  total_orders,
  active_platforms,
  platform_breakdown
FROM public.v_rider_daily_performance;

CREATE OR REPLACE VIEW public.leave_balances
WITH (security_invoker = true)
AS
SELECT
  employee.id AS employee_id,
  employee.name AS employee_name,
  COALESCE(SUM(ledger.days) FILTER (WHERE ledger.source = 'opening'), 0) AS opening_days,
  COALESCE(SUM(ledger.days) FILTER (WHERE ledger.source = 'accrual'), 0) AS accrued_days,
  COALESCE(SUM(ledger.days) FILTER (
    WHERE ledger.source IN ('carryover', 'carryover_expiry')
  ), 0) AS carryover_days,
  COALESCE(SUM(ledger.days) FILTER (WHERE ledger.source = 'adjustment'), 0) AS adjustment_days,
  COALESCE(-SUM(ledger.days) FILTER (WHERE ledger.source = 'request'), 0) AS used_days,
  COALESCE(-SUM(ledger.days) FILTER (WHERE ledger.source = 'encashment'), 0) AS encashed_days,
  COALESCE(SUM(ledger.days), 0) AS settled_days,
  COALESCE(pending.pending_days, 0) AS pending_days,
  COALESCE(SUM(ledger.days), 0) - COALESCE(pending.pending_days, 0) AS available_days
FROM public.employees AS employee
LEFT JOIN public.leave_ledger AS ledger ON ledger.employee_id = employee.id
LEFT JOIN LATERAL (
  SELECT SUM(request.deducted_days) AS pending_days
  FROM public.leave_requests AS request
  JOIN public.leave_types AS leave_type ON leave_type.id = request.leave_type_id
  WHERE request.employee_id = employee.id
    AND request.status = 'pending'
    AND leave_type.affects_balance
) AS pending ON true
GROUP BY employee.id, employee.name, pending.pending_days;

REVOKE ALL ON public.employee_wallet_balances FROM PUBLIC, anon, service_role;
GRANT SELECT ON public.employee_wallet_balances TO authenticated;
REVOKE ALL ON public.mv_rider_daily_performance FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mv_rider_daily_performance TO service_role;

-- Source: 20260722153804_archive_pre_fleet_maintenance_cleanup.sql. The
-- archive is reconstructed directly because the fresh baseline intentionally
-- does not recreate the deleted public legacy relation.
CREATE SCHEMA IF NOT EXISTS app_archive AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA app_archive FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS app_archive.maintenance_logs_pre_fleet_20260328 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL,
  -- Final archived catalog state preserved by LIKE INCLUDING ALL in
  -- 20260722153804_archive_pre_fleet_maintenance_cleanup.sql.
  type text COLLATE pg_catalog."default" NOT NULL
    DEFAULT 'routine'::public.maintenance_type,
  description text,
  cost numeric(10,2) DEFAULT 0,
  paid_by text DEFAULT 'company',
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text DEFAULT 'completed',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  employee_id uuid,
  maintenance_date date NOT NULL,
  odometer_reading numeric(10,0),
  total_cost numeric(10,2) NOT NULL DEFAULT 0,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS maintenance_logs_pre_fleet_20260328_vehicle_id_idx
  ON app_archive.maintenance_logs_pre_fleet_20260328 (vehicle_id);
CREATE INDEX IF NOT EXISTS maintenance_logs_pre_fleet_20260328_employee_id_idx
  ON app_archive.maintenance_logs_pre_fleet_20260328 (employee_id);
CREATE INDEX IF NOT EXISTS maintenance_logs_pre_fleet_20260328_created_by_idx
  ON app_archive.maintenance_logs_pre_fleet_20260328 (created_by);
ALTER TABLE app_archive.maintenance_logs_pre_fleet_20260328 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_archive.maintenance_logs_pre_fleet_20260328
  FROM PUBLIC, anon, authenticated, service_role;

-- Sources: 20260320000003_profiles_realtime.sql,
-- 20260324120000_dashboard_alerts_realtime_publication.sql, and
-- 20260407000000_concurrent_editing_protection.sql.
DO $publication$
DECLARE
  relation_name text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH relation_name IN ARRAY ARRAY[
      'profiles', 'alerts', 'app_targets', 'apps', 'employees', 'vehicles',
      'salary_records', 'salary_drafts'
    ]
    LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = relation_name
      ) THEN
        EXECUTE format(
          'ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',
          relation_name
        );
      END IF;
    END LOOP;
  END IF;
END;
$publication$;

-- Sources: 20260323170000_platform_accounts_employee_id_and_alerts_trigger.sql,
-- 20260328221000_fleet_maintenance_logs_and_parts.sql,
-- 20260328222000_fleet_maintenance_triggers.sql,
-- 20260801013156_telegram_rider_self_service.sql,
-- 20260810120000_leave_management_system.sql,
-- 20260811143000_rental_violation_charges.sql,
-- 20260811172451_add_vehicle_rental_assignments.sql, and
-- 20260812002000_allow_legacy_spare_parts_without_invoice.sql.
DROP TRIGGER IF EXISTS trg_employee_sponsorship_alerts ON public.employees;
CREATE TRIGGER trg_employee_sponsorship_alerts
  AFTER UPDATE OF sponsorship_status ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.fn_handle_employee_sponsorship_alerts();

DROP TRIGGER IF EXISTS trg_fill_maintenance_employee ON public.maintenance_logs;
CREATE TRIGGER trg_fill_maintenance_employee
  BEFORE INSERT ON public.maintenance_logs
  FOR EACH ROW EXECUTE FUNCTION public.fill_maintenance_employee();

DROP TRIGGER IF EXISTS update_maintenance_logs_updated_at ON public.maintenance_logs;
CREATE TRIGGER update_maintenance_logs_updated_at
  BEFORE UPDATE ON public.maintenance_logs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_update_total_cost ON public.maintenance_parts;
CREATE TRIGGER trg_update_total_cost
  AFTER INSERT OR UPDATE OR DELETE ON public.maintenance_parts
  FOR EACH ROW EXECUTE FUNCTION public.update_maintenance_total_cost();

DROP TRIGGER IF EXISTS audit_rental_violation_charges ON public.rental_violation_charges;
CREATE TRIGGER audit_rental_violation_charges
  AFTER INSERT OR UPDATE OR DELETE ON public.rental_violation_charges
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS audit_telegram_rider_requests ON public.telegram_rider_requests;
CREATE TRIGGER audit_telegram_rider_requests
  AFTER INSERT OR UPDATE OR DELETE ON public.telegram_rider_requests
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS audit_telegram_violation_acknowledgements
  ON public.telegram_violation_acknowledgements;
CREATE TRIGGER audit_telegram_violation_acknowledgements
  AFTER INSERT OR UPDATE OR DELETE ON public.telegram_violation_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_leave_requests_reject_overlap ON public.leave_requests;
CREATE TRIGGER trg_leave_requests_reject_overlap
  BEFORE INSERT OR UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.leave_requests_reject_overlap();

DROP TRIGGER IF EXISTS require_invoice_for_new_spare_part ON public.spare_parts;
CREATE TRIGGER require_invoice_for_new_spare_part
  BEFORE INSERT OR UPDATE OF invoice_id ON public.spare_parts
  FOR EACH ROW EXECUTE FUNCTION public.require_invoice_for_new_spare_part();

DROP TRIGGER IF EXISTS prevent_overlapping_employee_vehicle_assignments
  ON public.vehicle_assignments;
CREATE TRIGGER prevent_overlapping_employee_vehicle_assignments
  BEFORE INSERT OR UPDATE OF vehicle_id, start_date, end_date
  ON public.vehicle_assignments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_overlapping_vehicle_custody();

DROP TRIGGER IF EXISTS prevent_overlapping_rental_vehicle_assignments
  ON public.vehicle_rental_assignments;
CREATE TRIGGER prevent_overlapping_rental_vehicle_assignments
  BEFORE INSERT OR UPDATE OF vehicle_id, start_date, end_date
  ON public.vehicle_rental_assignments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_overlapping_vehicle_custody();

-- Migration-proven function ACLs. These are explicit so the baseline never
-- inherits version-dependent fresh-project defaults.
-- Sources: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
-- and 20260716000000_harden_active_users_and_file_access.sql.
REVOKE ALL ON FUNCTION public.check_out(uuid, timestamptz)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.check_out(uuid, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.enforce_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_rate_limit(text, integer, integer)
  TO service_role;

-- Sources: 20260504000001_fix_security_warnings_v3.sql,
-- 20260712033000_harden_security_definer_execute_privileges.sql,
-- 20260718000000_harden_exposed_security_definer_rpcs.sql,
-- 20260725231000_protect_approved_salary_records.sql,
-- 20260726000000_salary_approval_endpoint.sql,
-- 20260726001000_fix_supabase_linter_findings.sql, and the object-specific
-- migrations through 20260812001000. Clear platform-generation defaults
-- first, then grant only the migration-proven application roles.
REVOKE ALL ON FUNCTION
  private.approve_salary_records(jsonb),
  private.performance_dashboard_rpc_linter_impl(text, date),
  private.unapprove_salary_record(uuid, text, integer),
  public._permission_resource_key(text),
  public.accrue_monthly_leave(date),
  public.alerts_summary_rpc(date, date),
  public.apply_leave_to_attendance(uuid),
  public.approve_leave_request(uuid, text),
  public.assign_platform_account(uuid, uuid, date, text, uuid),
  public.calculate_employee_platform_pay(uuid, text),
  public.calculate_employee_salary(uuid, text, text, numeric, text),
  public.calculate_order_salary_for_app(uuid, integer, integer, uuid[], boolean),
  public.calculate_salary_for_employee_month(uuid, text, text, numeric, text),
  public.calculate_salary_for_month(text, text),
  public.calculate_salary(uuid, text, text, numeric, text),
  public.cancel_leave_request(uuid, text),
  public.capture_salary_month_snapshot(text),
  public.check_employee_operational_records(uuid),
  public.check_in(uuid, timestamptz),
  public.create_maintenance_invoice_with_items(text, date, text, text, jsonb),
  public.dashboard_overview_rpc(integer, integer, date),
  public.dashboard_overview_rpc(text, date),
  public.dashboard_overview_rpc(text, integer, integer, date),
  public.dashboard_overview_rpc(text, text, date),
  public.dashboard_overview(integer, integer, date),
  public.dashboard_overview(text, integer, integer, date),
  public.dashboard_overview(text, text, date),
  public.find_rental_vehicle_for_violation(text, date),
  public.fn_handle_employee_sponsorship_alerts(),
  public.get_company_branding(),
  public.get_my_role(),
  public.handle_new_user_role(),
  public.handle_new_user(),
  public.has_permission(text, text),
  public.has_role(uuid, public.app_role),
  public.has_settings_management_access(),
  public.is_active_user(uuid),
  public.is_admin_or_hr(uuid),
  public.is_internal_user(),
  public.is_salary_month_visible_employee(uuid, text, text, text, text),
  public.log_audit_event(),
  public.preview_salary_for_month_v2(text),
  public.preview_salary_for_month(text),
  public.protect_approved_salary_record(),
  public.prune_activity_logs_two_months(),
  public.prune_audit_logs(integer, integer),
  public.record_telegram_bot_activity(uuid, bigint, bigint, text, text),
  public.reject_leave_request(uuid, text),
  public.replace_daily_orders_month_rpc(text, jsonb, text, text, uuid),
  public.revoke_leave_from_attendance(uuid),
  public.rider_daily_notification_rows(text, date, uuid[]),
  public.rider_profile_performance_rpc(uuid, text, date),
  public.set_audit_columns(),
  public.settle_leave_balance(uuid, numeric, text),
  public.transfer_assigned_violation_reviews(uuid[])
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
  private.performance_dashboard_rpc_linter_impl(text, date),
  public._permission_resource_key(text),
  public.alerts_summary_rpc(date, date),
  public.assign_platform_account(uuid, uuid, date, text, uuid),
  public.dashboard_overview_rpc(integer, integer, date),
  public.dashboard_overview_rpc(text, date),
  public.dashboard_overview_rpc(text, integer, integer, date),
  public.dashboard_overview_rpc(text, text, date),
  public.find_rental_vehicle_for_violation(text, date),
  public.get_company_branding(),
  public.get_my_role(),
  public.has_permission(text, text),
  public.has_role(uuid, public.app_role),
  public.has_settings_management_access(),
  public.is_active_user(uuid),
  public.is_admin_or_hr(uuid),
  public.is_internal_user(),
  public.is_salary_month_visible_employee(uuid, text, text, text, text),
  public.replace_daily_orders_month_rpc(text, jsonb, text, text, uuid),
  public.rider_profile_performance_rpc(uuid, text, date),
  public.transfer_assigned_violation_reviews(uuid[])
  TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION
  private.approve_salary_records(jsonb),
  private.unapprove_salary_record(uuid, text, integer),
  public.approve_leave_request(uuid, text),
  public.calculate_employee_salary(uuid, text, text, numeric, text),
  public.calculate_salary(uuid, text, text, numeric, text),
  public.cancel_leave_request(uuid, text),
  public.capture_salary_month_snapshot(text),
  public.check_employee_operational_records(uuid),
  public.check_in(uuid, timestamptz),
  public.create_maintenance_invoice_with_items(text, date, text, text, jsonb),
  public.reject_leave_request(uuid, text),
  public.settle_leave_balance(uuid, numeric, text)
  TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.calculate_employee_platform_pay(uuid, text),
  public.calculate_order_salary_for_app(uuid, integer, integer, uuid[], boolean),
  public.calculate_salary_for_employee_month(uuid, text, text, numeric, text),
  public.calculate_salary_for_month(text, text),
  public.dashboard_overview(integer, integer, date),
  public.dashboard_overview(text, integer, integer, date),
  public.dashboard_overview(text, text, date),
  public.fn_handle_employee_sponsorship_alerts(),
  public.preview_salary_for_month_v2(text),
  public.preview_salary_for_month(text),
  public.prune_audit_logs(integer, integer),
  public.record_telegram_bot_activity(uuid, bigint, bigint, text, text),
  public.rider_daily_notification_rows(text, date, uuid[])
  TO service_role;

-- Source: 20260702000000_fix_all_recursive_constants.sql. Preserve the
-- explicit planner-safety metadata from the final constant definitions.
ALTER FUNCTION public._const_calc_calculated() PARALLEL SAFE;
ALTER FUNCTION public._const_calc_method_mixed() PARALLEL SAFE;
ALTER FUNCTION public._const_calc_method_orders_fallback() PARALLEL SAFE;
ALTER FUNCTION public._const_calc_method_orders() PARALLEL SAFE;
ALTER FUNCTION public._const_calc_method_shift_fixed() PARALLEL SAFE;
ALTER FUNCTION public._const_calc_method_shift_full_month() PARALLEL SAFE;
ALTER FUNCTION public._const_calc_method_shift() PARALLEL SAFE;
ALTER FUNCTION public._const_calc_source_v6() PARALLEL SAFE;
ALTER FUNCTION public._const_calc_source_v7() PARALLEL SAFE;
ALTER FUNCTION public._const_days_per_month() PARALLEL SAFE;
ALTER FUNCTION public._const_order_cancelled() PARALLEL SAFE;
ALTER FUNCTION public._const_payment_bank() PARALLEL SAFE;
ALTER FUNCTION public._const_payment_cash() PARALLEL SAFE;
ALTER FUNCTION public._const_tier_fixed() PARALLEL SAFE;
ALTER FUNCTION public._const_tier_incremental() PARALLEL SAFE;
ALTER FUNCTION public._const_work_hybrid() PARALLEL SAFE;

-- Sources: 20260501000000_fix_security_warnings.sql,
-- 20260504000001_fix_security_warnings_v3.sql,
-- 20260628000003_fix_database_linter_warnings.sql, and the defining trigger
-- migrations. These are security metadata, not formatting differences.
ALTER FUNCTION public.calc_tier_salary(integer, uuid) SET search_path = public;
ALTER FUNCTION public.check_no_overlap_orders_shifts() SET search_path = public;
ALTER FUNCTION public.increment_salary_record_version() SET search_path = public;
ALTER FUNCTION public.is_salary_admin_job_title(text) SET search_path = public;
ALTER FUNCTION public.update_daily_shifts_updated_at() SET search_path = public;
ALTER FUNCTION public.update_salary_drafts_updated_at() SET search_path = public;
ALTER FUNCTION public.update_updated_at_column() SET search_path = public;

-- BASELINE RECOVERY EVIDENCE — not literal migration fidelity.
--
-- Historical source: 20260328221000_fleet_maintenance_logs_and_parts.sql.
--   That migration proves the object, the change location and the intent: it
--   creates maintenance_logs with a status default and status/type CHECK
--   constraints over a fixed Arabic domain.
-- Reason: the source migration's literals are encoding-damaged. Lines 44-45 of
--   that file contain '??????' rather than Arabic, so replaying its text
--   verbatim produces constraints that reject every value the application
--   actually writes.
-- Recovery evidence: the intended literals were recovered from the verified
--   Production catalog on 2026-08-16 —
--     maintenance_logs.status DEFAULT 'مكتملة'::text
--     status CHECK  (ANY (ARRAY['مكتملة','جارية','ملغاة']))
--     type   CHECK  (ANY (ARRAY['غيار زيت','صيانة دورية','إطارات','بطارية',
--                               'فرامل','أعطال','أخرى']))
--
-- The migration is authoritative for WHAT changed; Production is the evidence
-- for the literal VALUES, because the migration text cannot supply them.
ALTER TABLE public.maintenance_logs
  ALTER COLUMN status SET DEFAULT 'مكتملة';
ALTER TABLE public.maintenance_logs
  DROP CONSTRAINT IF EXISTS maintenance_logs_status_check;
ALTER TABLE public.maintenance_logs
  ADD CONSTRAINT maintenance_logs_status_check
  CHECK (status IN ('مكتملة', 'جارية', 'ملغاة'));
ALTER TABLE public.maintenance_logs
  DROP CONSTRAINT IF EXISTS maintenance_logs_type_check;
ALTER TABLE public.maintenance_logs
  ADD CONSTRAINT maintenance_logs_type_check
  CHECK (type IN (
    'غيار زيت', 'صيانة دورية', 'إطارات', 'بطارية', 'فرامل', 'أعطال', 'أخرى'
  ));

-- Source: 20260606000009_index_foreign_keys.sql. Reconstruct the final
-- migration-proven FK indexes that were absent from the extracted baseline
-- registry. Historical indexes for company_id, the deleted legacy maintenance
-- table, and supervisor_targets are excluded.
CREATE INDEX IF NOT EXISTS idx_salary_scheme_tiers_scheme_id ON public.salary_scheme_tiers (scheme_id);
CREATE INDEX IF NOT EXISTS idx_employee_scheme_employee_id ON public.employee_scheme (employee_id);
CREATE INDEX IF NOT EXISTS idx_employee_scheme_scheme_id ON public.employee_scheme (scheme_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_assignments_vehicle_id ON public.vehicle_assignments (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_assignments_employee_id ON public.vehicle_assignments (employee_id);
CREATE INDEX IF NOT EXISTS idx_advances_employee_id ON public.advances (employee_id);
CREATE INDEX IF NOT EXISTS idx_advance_installments_advance_id ON public.advance_installments (advance_id);
CREATE INDEX IF NOT EXISTS idx_external_deductions_employee_id ON public.external_deductions (employee_id);
CREATE INDEX IF NOT EXISTS idx_external_deductions_source_app_id ON public.external_deductions (source_app_id);
CREATE INDEX IF NOT EXISTS idx_apps_scheme_id ON public.apps (scheme_id);
CREATE INDEX IF NOT EXISTS idx_positions_department_id ON public.positions (department_id);
CREATE INDEX IF NOT EXISTS idx_employees_department_id ON public.employees (department_id);
CREATE INDEX IF NOT EXISTS idx_employees_position_id ON public.employees (position_id);
CREATE INDEX IF NOT EXISTS idx_employee_tiers_employee_id ON public.employee_tiers (employee_id);
CREATE INDEX IF NOT EXISTS idx_employee_scheme_assigned_by ON public.employee_scheme (assigned_by);
CREATE INDEX IF NOT EXISTS idx_vehicle_assignments_created_by ON public.vehicle_assignments (created_by);
CREATE INDEX IF NOT EXISTS idx_maintenance_logs_created_by ON public.maintenance_logs (created_by);
CREATE INDEX IF NOT EXISTS idx_platform_accounts_app_id ON public.platform_accounts (app_id);
CREATE INDEX IF NOT EXISTS idx_platform_accounts_employee_id ON public.platform_accounts (employee_id);
CREATE INDEX IF NOT EXISTS idx_employee_roles_assigned_by ON public.employee_roles (assigned_by);
CREATE INDEX IF NOT EXISTS idx_attendance_created_by ON public.attendance (created_by);
CREATE INDEX IF NOT EXISTS idx_daily_orders_created_by ON public.daily_orders (created_by);
CREATE INDEX IF NOT EXISTS idx_advances_approved_by ON public.advances (approved_by);
CREATE INDEX IF NOT EXISTS idx_external_deductions_approved_by ON public.external_deductions (approved_by);
CREATE INDEX IF NOT EXISTS idx_salary_records_approved_by ON public.salary_records (approved_by);
CREATE INDEX IF NOT EXISTS idx_pl_records_created_by ON public.pl_records (created_by);
CREATE INDEX IF NOT EXISTS idx_alerts_resolved_by ON public.alerts (resolved_by);
CREATE INDEX IF NOT EXISTS idx_audit_log_user_id ON public.audit_log (user_id);
CREATE INDEX IF NOT EXISTS idx_admin_action_log_user_id ON public.admin_action_log (user_id);
CREATE INDEX IF NOT EXISTS idx_employees_created_by ON public.employees (created_by);
CREATE INDEX IF NOT EXISTS idx_employees_updated_by ON public.employees (updated_by);
CREATE INDEX IF NOT EXISTS idx_daily_orders_updated_by ON public.daily_orders (updated_by);
CREATE INDEX IF NOT EXISTS idx_attendance_updated_by ON public.attendance (updated_by);
CREATE INDEX IF NOT EXISTS idx_advances_created_by ON public.advances (created_by);
CREATE INDEX IF NOT EXISTS idx_advances_updated_by ON public.advances (updated_by);
CREATE INDEX IF NOT EXISTS idx_advance_installments_created_by ON public.advance_installments (created_by);
CREATE INDEX IF NOT EXISTS idx_advance_installments_updated_by ON public.advance_installments (updated_by);
CREATE INDEX IF NOT EXISTS idx_external_deductions_created_by ON public.external_deductions (created_by);
CREATE INDEX IF NOT EXISTS idx_external_deductions_updated_by ON public.external_deductions (updated_by);
CREATE INDEX IF NOT EXISTS idx_salary_records_created_by ON public.salary_records (created_by);
CREATE INDEX IF NOT EXISTS idx_salary_records_updated_by ON public.salary_records (updated_by);
CREATE INDEX IF NOT EXISTS idx_pl_records_updated_by ON public.pl_records (updated_by);
CREATE INDEX IF NOT EXISTS idx_user_roles_created_by ON public.user_roles (created_by);
CREATE INDEX IF NOT EXISTS idx_user_roles_updated_by ON public.user_roles (updated_by);
CREATE INDEX IF NOT EXISTS idx_locked_months_locked_by ON public.locked_months (locked_by);
CREATE INDEX IF NOT EXISTS idx_salary_slip_templates_created_by
  ON public.salary_slip_templates (created_by);
CREATE INDEX IF NOT EXISTS idx_supervisor_employee_assignments_created_by
  ON public.supervisor_employee_assignments (created_by);
CREATE INDEX IF NOT EXISTS idx_hr_performance_reviews_reviewer_id
  ON public.hr_performance_reviews (reviewer_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_logs_employee_id ON public.maintenance_logs (employee_id);
CREATE INDEX IF NOT EXISTS idx_account_assignments_created_by ON public.account_assignments (created_by);
CREATE INDEX IF NOT EXISTS idx_finance_transactions_created_by ON public.finance_transactions (created_by);
CREATE INDEX IF NOT EXISTS idx_salary_month_snapshots_captured_by
  ON public.salary_month_snapshots (captured_by);
CREATE INDEX IF NOT EXISTS idx_employee_targets_created_by ON public.employee_targets (created_by);
CREATE INDEX IF NOT EXISTS idx_order_import_batches_target_app_id
  ON public.order_import_batches (target_app_id);
CREATE INDEX IF NOT EXISTS idx_order_import_batches_started_by
  ON public.order_import_batches (started_by);
-- Sources: 20260324193000_erd_foundation_roles_salary_structure.sql,
-- 20260325234500_admin_action_log.sql, and
-- 20260606000012_fix_remaining_fkeys.sql.
CREATE INDEX IF NOT EXISTS idx_daily_orders_status ON public.daily_orders (status);
CREATE INDEX IF NOT EXISTS idx_admin_action_log_created_at
  ON public.admin_action_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_employee_apps_app_id ON public.employee_apps (app_id);
CREATE INDEX IF NOT EXISTS idx_salary_drafts_employee_id ON public.salary_drafts (employee_id);

-- Sources: 20260410020000_fix_auth_users_fk_cascade_for_delete.sql and
-- 20260504000000_fix_remaining_auth_users_fk.sql. User deletion must preserve
-- business rows while clearing their actor references.
ALTER TABLE public.employee_scheme DROP CONSTRAINT IF EXISTS employee_scheme_assigned_by_fkey;
ALTER TABLE public.employee_scheme ADD CONSTRAINT employee_scheme_assigned_by_fkey
  FOREIGN KEY (assigned_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.vehicle_assignments DROP CONSTRAINT IF EXISTS vehicle_assignments_created_by_fkey;
ALTER TABLE public.vehicle_assignments ADD CONSTRAINT vehicle_assignments_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_created_by_fkey;
ALTER TABLE public.attendance ADD CONSTRAINT attendance_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.daily_orders DROP CONSTRAINT IF EXISTS daily_orders_created_by_fkey;
ALTER TABLE public.daily_orders ADD CONSTRAINT daily_orders_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.advances DROP CONSTRAINT IF EXISTS advances_approved_by_fkey;
ALTER TABLE public.advances ADD CONSTRAINT advances_approved_by_fkey
  FOREIGN KEY (approved_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.external_deductions DROP CONSTRAINT IF EXISTS external_deductions_approved_by_fkey;
ALTER TABLE public.external_deductions ADD CONSTRAINT external_deductions_approved_by_fkey
  FOREIGN KEY (approved_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.salary_records DROP CONSTRAINT IF EXISTS salary_records_approved_by_fkey;
ALTER TABLE public.salary_records ADD CONSTRAINT salary_records_approved_by_fkey
  FOREIGN KEY (approved_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.pl_records DROP CONSTRAINT IF EXISTS pl_records_created_by_fkey;
ALTER TABLE public.pl_records ADD CONSTRAINT pl_records_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.alerts DROP CONSTRAINT IF EXISTS alerts_resolved_by_fkey;
ALTER TABLE public.alerts ADD CONSTRAINT alerts_resolved_by_fkey
  FOREIGN KEY (resolved_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.audit_log DROP CONSTRAINT IF EXISTS audit_log_user_id_fkey;
ALTER TABLE public.audit_log ADD CONSTRAINT audit_log_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.account_assignments DROP CONSTRAINT IF EXISTS account_assignments_created_by_fkey;
ALTER TABLE public.account_assignments ADD CONSTRAINT account_assignments_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.locked_months DROP CONSTRAINT IF EXISTS locked_months_locked_by_fkey;
ALTER TABLE public.locked_months ADD CONSTRAINT locked_months_locked_by_fkey
  FOREIGN KEY (locked_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.finance_transactions DROP CONSTRAINT IF EXISTS finance_transactions_created_by_fkey;
ALTER TABLE public.finance_transactions ADD CONSTRAINT finance_transactions_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
