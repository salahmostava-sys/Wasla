-- Route every remaining role-only authorization gate through the effective
-- permission matrix (private.has_permission).
--
-- docs/permissions/PER_USER_PERMISSIONS_IMPLEMENTATION.md: roles never
-- override an explicit user_permissions row unless the user is an explicit
-- Super Admin. These policies and routines predate that contract and still
-- authorized on has_role(...) alone, so an explicit deny row was ignored on
-- the direct PostgREST path. has_permission keeps role behaviour for users
-- without an explicit row (it falls back to private.role_permission_templates,
-- which mirror the frontend DEFAULT_PERMISSIONS), so the change is a no-op
-- for default users except where the template is narrower than the old role
-- list; those tightenings are listed per table below.
--
-- supabase/tests/permission_matrix_gates.test.sql fails if a role-only gate
-- reappears in any policy or routine.

BEGIN;

-- ---------------------------------------------------------------------------
-- The dashboard RPCs need a matrix key. The frontend has always granted
-- dashboard view to admin/hr/finance/operations and denied it to viewer;
-- the database had no template row, so has_permission('dashboard', ...)
-- would deny every role.
-- ---------------------------------------------------------------------------

INSERT INTO private.role_permission_templates (
  role, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
)
VALUES
  ('admin'::public.app_role, 'dashboard', true, false, false, false, false),
  ('hr'::public.app_role, 'dashboard', true, false, false, false, false),
  ('finance'::public.app_role, 'dashboard', true, false, false, false, false),
  ('operations'::public.app_role, 'dashboard', true, false, false, false, false),
  ('viewer'::public.app_role, 'dashboard', false, false, false, false, false)
ON CONFLICT (role, permission_key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Finance and treasury: key 'finance' / 'treasury'. Templates match the old
-- admin/finance role list exactly.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "finance_transactions_select" ON public.finance_transactions;
CREATE POLICY "finance_transactions_select" ON public.finance_transactions FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('finance', 'view'));

DROP POLICY IF EXISTS "finance_transactions_insert" ON public.finance_transactions;
CREATE POLICY "finance_transactions_insert" ON public.finance_transactions FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('finance', 'edit'));

DROP POLICY IF EXISTS "finance_transactions_update" ON public.finance_transactions;
CREATE POLICY "finance_transactions_update" ON public.finance_transactions FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('finance', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('finance', 'edit'));

DROP POLICY IF EXISTS "finance_transactions_delete" ON public.finance_transactions;
CREATE POLICY "finance_transactions_delete" ON public.finance_transactions FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('finance', 'delete'));

DROP POLICY IF EXISTS "treasury_accounts_select" ON public.treasury_accounts;
CREATE POLICY "treasury_accounts_select" ON public.treasury_accounts FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'view'));

DROP POLICY IF EXISTS "treasury_accounts_insert" ON public.treasury_accounts;
CREATE POLICY "treasury_accounts_insert" ON public.treasury_accounts FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'));

DROP POLICY IF EXISTS "treasury_accounts_update" ON public.treasury_accounts;
CREATE POLICY "treasury_accounts_update" ON public.treasury_accounts FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'));

DROP POLICY IF EXISTS "treasury_accounts_delete" ON public.treasury_accounts;
CREATE POLICY "treasury_accounts_delete" ON public.treasury_accounts FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'delete'));

DROP POLICY IF EXISTS "treasury_categories_select" ON public.treasury_categories;
CREATE POLICY "treasury_categories_select" ON public.treasury_categories FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'view'));

DROP POLICY IF EXISTS "treasury_categories_insert" ON public.treasury_categories;
CREATE POLICY "treasury_categories_insert" ON public.treasury_categories FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'));

DROP POLICY IF EXISTS "treasury_categories_update" ON public.treasury_categories;
CREATE POLICY "treasury_categories_update" ON public.treasury_categories FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'));

DROP POLICY IF EXISTS "treasury_categories_delete" ON public.treasury_categories;
CREATE POLICY "treasury_categories_delete" ON public.treasury_categories FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'delete'));

DROP POLICY IF EXISTS "treasury_transactions_select" ON public.treasury_transactions;
CREATE POLICY "treasury_transactions_select" ON public.treasury_transactions FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'view'));

DROP POLICY IF EXISTS "treasury_transactions_insert" ON public.treasury_transactions;
CREATE POLICY "treasury_transactions_insert" ON public.treasury_transactions FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'));

DROP POLICY IF EXISTS "treasury_transactions_update" ON public.treasury_transactions;
CREATE POLICY "treasury_transactions_update" ON public.treasury_transactions FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'edit'));

DROP POLICY IF EXISTS "treasury_transactions_delete" ON public.treasury_transactions;
CREATE POLICY "treasury_transactions_delete" ON public.treasury_transactions FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('treasury', 'delete'));

-- Wallet: key 'wallet'. Tightens: finance loses delete (template can_delete
-- false); operations gains read (template can_view true).
DROP POLICY IF EXISTS "wallet_select_policy" ON public.employee_wallet_transactions;
CREATE POLICY "wallet_select_policy" ON public.employee_wallet_transactions FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('wallet', 'view'));

DROP POLICY IF EXISTS "wallet_insert_policy" ON public.employee_wallet_transactions;
CREATE POLICY "wallet_insert_policy" ON public.employee_wallet_transactions FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('wallet', 'edit'));

DROP POLICY IF EXISTS "wallet_update_policy" ON public.employee_wallet_transactions;
CREATE POLICY "wallet_update_policy" ON public.employee_wallet_transactions FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('wallet', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('wallet', 'edit'));

DROP POLICY IF EXISTS "wallet_delete_policy" ON public.employee_wallet_transactions;
CREATE POLICY "wallet_delete_policy" ON public.employee_wallet_transactions FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('wallet', 'delete'));

-- ---------------------------------------------------------------------------
-- Settings-owned tables: key 'settings' (admin-only template, matching the
-- old admin-only role list). audit_log maps to 'settings' through
-- public._permission_resource_key('audit').
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_insert_policy" ON public.trade_registers;
CREATE POLICY "unified_insert_policy" ON public.trade_registers FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.trade_registers;
CREATE POLICY "unified_update_policy" ON public.trade_registers FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.trade_registers;
CREATE POLICY "unified_delete_policy" ON public.trade_registers FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'delete'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.attendance_status_configs;
CREATE POLICY "unified_insert_policy" ON public.attendance_status_configs FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.attendance_status_configs;
CREATE POLICY "unified_update_policy" ON public.attendance_status_configs FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.attendance_status_configs;
CREATE POLICY "unified_delete_policy" ON public.attendance_status_configs FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.audit_log;
CREATE POLICY "unified_select_policy" ON public.audit_log FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('audit', 'view'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.edge_rate_limits;
CREATE POLICY "unified_select_policy" ON public.edge_rate_limits FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.edge_rate_limits;
CREATE POLICY "unified_insert_policy" ON public.edge_rate_limits FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.edge_rate_limits;
CREATE POLICY "unified_update_policy" ON public.edge_rate_limits FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.edge_rate_limits;
CREATE POLICY "unified_delete_policy" ON public.edge_rate_limits FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('settings', 'delete'));

-- ---------------------------------------------------------------------------
-- Alerts: key 'alerts'. Tightens: hr loses delete (template can_delete
-- false). Every template grants view, so SELECT changes only for an explicit
-- can_view = false row.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.alerts;
CREATE POLICY "unified_select_policy" ON public.alerts FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('alerts', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.alerts;
CREATE POLICY "unified_insert_policy" ON public.alerts FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('alerts', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.alerts;
CREATE POLICY "unified_update_policy" ON public.alerts FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('alerts', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('alerts', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.alerts;
CREATE POLICY "unified_delete_policy" ON public.alerts FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('alerts', 'delete'));

-- ---------------------------------------------------------------------------
-- Maintenance: key 'maintenance'. Templates match the old admin/operations
-- role list. The role-based FOR ALL policy also admitted SELECT, so admins
-- with maintenance view denied could still read invoices; the existing
-- "Active users can view maintenance_invoices" policy is now the only read
-- path. spare_parts reads were open to every active user and now follow
-- maintenance view like maintenance_parts and maintenance_invoices (hr loses
-- read, matching its template).
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Admin/operations can manage maintenance_invoices" ON public.maintenance_invoices;

DROP POLICY IF EXISTS "unified_insert_policy" ON public.maintenance_invoices;
CREATE POLICY "unified_insert_policy" ON public.maintenance_invoices FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.maintenance_invoices;
CREATE POLICY "unified_update_policy" ON public.maintenance_invoices FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.maintenance_invoices;
CREATE POLICY "unified_delete_policy" ON public.maintenance_invoices FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.spare_parts;
CREATE POLICY "unified_select_policy" ON public.spare_parts FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.spare_parts;
CREATE POLICY "unified_insert_policy" ON public.spare_parts FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.spare_parts;
CREATE POLICY "unified_update_policy" ON public.spare_parts FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.spare_parts;
CREATE POLICY "unified_delete_policy" ON public.spare_parts FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('maintenance', 'delete'));

-- ---------------------------------------------------------------------------
-- Employee tiers: key 'employee_tiers'. The old shape was "role OR positive
-- permission row", so an explicit false row never removed role access.
-- Tightens: operations loses write (template view-only). finance and
-- operations gain read (template can_view true).
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.employee_tiers;
CREATE POLICY "unified_select_policy" ON public.employee_tiers FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employee_tiers', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.employee_tiers;
CREATE POLICY "unified_insert_policy" ON public.employee_tiers FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('employee_tiers', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.employee_tiers;
CREATE POLICY "unified_update_policy" ON public.employee_tiers FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employee_tiers', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('employee_tiers', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.employee_tiers;
CREATE POLICY "unified_delete_policy" ON public.employee_tiers FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employee_tiers', 'delete'));

-- ---------------------------------------------------------------------------
-- App/platform tables: key 'apps', like employee_apps writes and apps.
-- Tightens: hr loses platform-account and assignment writes (template
-- view-only); finance gains read.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.apps;
CREATE POLICY "unified_select_policy" ON public.apps FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()));

DROP POLICY IF EXISTS "unified_select_policy" ON public.employee_apps;
CREATE POLICY "unified_select_policy" ON public.employee_apps FOR SELECT TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('apps', 'view')
  );

DROP POLICY IF EXISTS "unified_select_policy" ON public.platform_accounts;
CREATE POLICY "unified_select_policy" ON public.platform_accounts FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.platform_accounts;
CREATE POLICY "unified_insert_policy" ON public.platform_accounts FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.platform_accounts;
CREATE POLICY "unified_update_policy" ON public.platform_accounts FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.platform_accounts;
CREATE POLICY "unified_delete_policy" ON public.platform_accounts FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.account_assignments;
CREATE POLICY "unified_select_policy" ON public.account_assignments FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'view'));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.account_assignments;
CREATE POLICY "unified_insert_policy" ON public.account_assignments FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.account_assignments;
CREATE POLICY "unified_update_policy" ON public.account_assignments FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('apps', 'edit'));

-- ---------------------------------------------------------------------------
-- Targets: key 'orders' (the orders month summary upserts app_targets).
-- Reads stay open to every active user because the dashboard and orders
-- pages both read them. Tightens: finance (and hr on employee_targets) lose
-- write; only admin keeps delete.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.app_targets;
CREATE POLICY "unified_select_policy" ON public.app_targets FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.app_targets;
CREATE POLICY "unified_insert_policy" ON public.app_targets FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('orders', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.app_targets;
CREATE POLICY "unified_update_policy" ON public.app_targets FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('orders', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('orders', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.app_targets;
CREATE POLICY "unified_delete_policy" ON public.app_targets FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('orders', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.employee_targets;
CREATE POLICY "unified_select_policy" ON public.employee_targets FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.employee_targets;
CREATE POLICY "unified_insert_policy" ON public.employee_targets FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('orders', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.employee_targets;
CREATE POLICY "unified_update_policy" ON public.employee_targets FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('orders', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('orders', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.employee_targets;
CREATE POLICY "unified_delete_policy" ON public.employee_targets FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('orders', 'delete'));

-- ---------------------------------------------------------------------------
-- Organisation structure: key 'employees'. Reads stay open to every active
-- user. Changes: operations gains write (template can_edit true); hr and
-- operations lose delete (template admin-only delete).
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "unified_select_policy" ON public.departments;
CREATE POLICY "unified_select_policy" ON public.departments FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.departments;
CREATE POLICY "unified_insert_policy" ON public.departments FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.departments;
CREATE POLICY "unified_update_policy" ON public.departments FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.departments;
CREATE POLICY "unified_delete_policy" ON public.departments FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.positions;
CREATE POLICY "unified_select_policy" ON public.positions FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.positions;
CREATE POLICY "unified_insert_policy" ON public.positions FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.positions;
CREATE POLICY "unified_update_policy" ON public.positions FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.positions;
CREATE POLICY "unified_delete_policy" ON public.positions FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'delete'));

DROP POLICY IF EXISTS "unified_select_policy" ON public.supervisor_employee_assignments;
CREATE POLICY "unified_select_policy" ON public.supervisor_employee_assignments FOR SELECT TO authenticated
  USING (public.is_active_user(auth.uid()));

DROP POLICY IF EXISTS "unified_insert_policy" ON public.supervisor_employee_assignments;
CREATE POLICY "unified_insert_policy" ON public.supervisor_employee_assignments FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'));

DROP POLICY IF EXISTS "unified_update_policy" ON public.supervisor_employee_assignments;
CREATE POLICY "unified_update_policy" ON public.supervisor_employee_assignments FOR UPDATE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'))
  WITH CHECK (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'edit'));

DROP POLICY IF EXISTS "unified_delete_policy" ON public.supervisor_employee_assignments;
CREATE POLICY "unified_delete_policy" ON public.supervisor_employee_assignments FOR DELETE TO authenticated
  USING (public.is_active_user(auth.uid()) AND public.has_permission('employees', 'delete'));

-- Employee salary scheme links: key 'salary_schemes'. Changes: hr loses
-- write (template view-only), finance gains write; operations has no read.
DROP POLICY IF EXISTS "unified_select_policy" ON public.employee_scheme;
CREATE POLICY "unified_select_policy" ON public.employee_scheme FOR SELECT TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('salary_schemes', 'view')
  );

DROP POLICY IF EXISTS "unified_insert_policy" ON public.employee_scheme;
CREATE POLICY "unified_insert_policy" ON public.employee_scheme FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('salary_schemes', 'edit')
  );

DROP POLICY IF EXISTS "unified_update_policy" ON public.employee_scheme;
CREATE POLICY "unified_update_policy" ON public.employee_scheme FOR UPDATE TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('salary_schemes', 'edit')
  )
  WITH CHECK (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('salary_schemes', 'edit')
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON public.employee_scheme;
CREATE POLICY "unified_delete_policy" ON public.employee_scheme FOR DELETE TO authenticated
  USING (
    public.is_active_user(auth.uid())
    AND private.employee_in_my_company(employee_id)
    AND public.has_permission('salary_schemes', 'delete')
  );

-- ---------------------------------------------------------------------------
-- Policies that already checked the matrix but OR'd a role branch beside it,
-- which let the role override an explicit deny. The role branch is dropped;
-- every role it named already holds the permission in its template.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "advance_import_batches_read" ON public.advance_import_batches;
CREATE POLICY "advance_import_batches_read" ON public.advance_import_batches FOR SELECT TO authenticated
  USING (public.is_internal_user() AND public.has_permission('financials', 'write'));

DROP POLICY IF EXISTS "advance_import_batches_insert" ON public.advance_import_batches;
CREATE POLICY "advance_import_batches_insert" ON public.advance_import_batches FOR INSERT TO authenticated
  WITH CHECK (public.is_internal_user() AND public.has_permission('financials', 'write'));

DROP POLICY IF EXISTS "unified_select_policy" ON storage.objects;
CREATE POLICY "unified_select_policy" ON storage.objects FOR SELECT
  USING (
    bucket_id = 'avatars'
    OR (
      bucket_id = 'employee-documents'
      AND private.is_internal_user()
      AND private.has_permission('employees', 'view')
    )
  );

DROP POLICY IF EXISTS "unified_delete_policy" ON storage.objects;
CREATE POLICY "unified_delete_policy" ON storage.objects FOR DELETE
  USING (
    (
      bucket_id = 'avatars'
      AND (storage.foldername(name))[1] = auth.uid()::text
    )
    OR (
      bucket_id = 'employee-documents'
      AND private.is_internal_user()
      AND private.has_permission('employees', 'write')
    )
  );

-- ---------------------------------------------------------------------------
-- Routines. Their bodies are hundreds of lines, so only the authorization
-- guard is replaced in place (the 20260802232024 pattern). CREATE OR REPLACE
-- keeps the owner, ACL and security mode.
--
-- Production's routine bodies drifted textually from the replayed ones: the
-- same role disjunction is written with 'admin', 'admin'::app_role,
-- 'admin'::public.app_role or _const_role_admin(), with or without the
-- public. prefix and with CRLF line endings. replace_role_gate therefore
-- matches the parenthesised has_role(auth.uid(), ...) OR ... group by
-- pattern, requires exactly one such group, and requires its role set to be
-- exactly the expected one before replacing it; anything else aborts the
-- migration.
-- ---------------------------------------------------------------------------

CREATE FUNCTION pg_temp.replace_role_gate(
  p_routine regprocedure,
  p_expected_roles text[],
  p_replacement text
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  -- One has_role(auth.uid(), <role>) call in any of the deployed spellings.
  c_call constant text :=
    '(?:public\.)?has_role\(auth\.uid\(\),\s*(?:''[a-z_]+''(?:::(?:public\.)?app_role)?|(?:public\.)?_const_role_[a-z_]+\(\))\)';
  v_group text := '\(\s*' || c_call || '(?:\s+OR\s+' || c_call || ')*\s*\)';
  v_definition text := replace(pg_get_functiondef(p_routine), E'\r', '');
  v_matches text[];
  v_roles text[];
BEGIN
  SELECT array_agg(match[1])
  INTO v_matches
  FROM regexp_matches(v_definition, '(' || v_group || ')', 'g') AS match;

  IF coalesce(array_length(v_matches, 1), 0) <> 1 THEN
    RAISE EXCEPTION 'Expected one role gate in %, found %',
      p_routine, coalesce(array_length(v_matches, 1), 0);
  END IF;

  SELECT array_agg(DISTINCT role.name ORDER BY role.name)
  INTO v_roles
  FROM regexp_matches(
    v_matches[1],
    '(?:''([a-z_]+)''|_const_role_([a-z_]+)\(\))',
    'g'
  ) AS role_match,
  LATERAL (SELECT coalesce(role_match[1], role_match[2]) AS name) AS role;

  IF v_roles IS DISTINCT FROM (
    SELECT array_agg(expected ORDER BY expected) FROM unnest(p_expected_roles) AS expected
  ) THEN
    RAISE EXCEPTION 'Role gate in % names roles %, expected %',
      p_routine, v_roles, p_expected_roles;
  END IF;

  -- Any other copy of the group's text would have matched the pattern too,
  -- so a literal replace touches only this group.
  EXECUTE replace(v_definition, v_matches[1], p_replacement);
END;
$$;

CREATE FUNCTION pg_temp.replace_routine_text(
  p_routine regprocedure,
  p_old text,
  p_new text
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_definition text := replace(pg_get_functiondef(p_routine), E'\r', '');
  v_old text := replace(p_old, E'\r', '');
  v_new text := replace(p_new, E'\r', '');
  v_count integer;
BEGIN
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected one guard text in %, found %', p_routine, v_count;
  END IF;
  EXECUTE replace(v_definition, v_old, v_new);
END;
$$;

-- Dashboard payloads: key 'dashboard' (template rows added above).
SELECT pg_temp.replace_role_gate(
  'private.performance_dashboard_rpc_linter_impl(text, date)'::regprocedure,
  ARRAY['admin', 'hr', 'finance', 'operations'],
  $new$public.has_permission('dashboard', 'view')$new$
);

SELECT pg_temp.replace_role_gate(
  'private.performance_dashboard_rpc(text, date)'::regprocedure,
  ARRAY['admin', 'hr', 'finance', 'operations'],
  $new$public.has_permission('dashboard', 'view')$new$
);

SELECT pg_temp.replace_role_gate(
  'public.dashboard_overview_rpc(text, date)'::regprocedure,
  ARRAY['admin', 'hr', 'finance', 'operations'],
  $new$public.has_permission('dashboard', 'view')$new$
);

-- Rider profile (Employees > performance tab): key 'employees'. The salary
-- snapshot is returned only to callers who may view salaries; the card
-- already renders a null salary as "no record". Tightens: operations no
-- longer receives rider salary figures (template salaries view false).
SELECT pg_temp.replace_role_gate(
  'private.rider_profile_performance_rpc(uuid, text, date)'::regprocedure,
  ARRAY['admin', 'hr', 'finance', 'operations'],
  $new$public.has_permission('employees', 'view')$new$
);

SELECT pg_temp.replace_routine_text(
  'private.rider_profile_performance_rpc(uuid, text, date)'::regprocedure,
  $old$
      FROM public.salary_records
      WHERE employee_id = p_employee_id
        AND month_year = p_month_year
      LIMIT 1$old$,
  $new$
      FROM public.salary_records
      WHERE employee_id = p_employee_id
        AND month_year = p_month_year
        AND public.has_permission('salaries', 'view')
      LIMIT 1$new$
);

-- Whole-month order replace: key 'orders' edit. Tightens: hr can no longer
-- replace a month (template orders view-only).
SELECT pg_temp.replace_role_gate(
  'private.replace_daily_orders_month_rpc(text, jsonb, text, text, uuid)'::regprocedure,
  ARRAY['admin', 'operations', 'hr'],
  $new$public.has_permission('orders', 'edit')$new$
);

-- Platform account assignment: key 'apps', like account_assignments writes.
SELECT pg_temp.replace_role_gate(
  'private.assign_platform_account(uuid, uuid, date, text, uuid)'::regprocedure,
  ARRAY['admin', 'hr'],
  $new$public.has_permission('apps', 'edit')$new$
);

-- Salary month snapshot: key 'salaries' edit (admin/finance template, same
-- as the old role list).
SELECT pg_temp.replace_role_gate(
  'public.capture_salary_month_snapshot(text)'::regprocedure,
  ARRAY['admin', 'finance'],
  $new$public.has_permission('salaries', 'edit')$new$
);

-- Finance carry-over: key 'finance' edit (same as the old role list).
SELECT pg_temp.replace_role_gate(
  'public.carry_over_finance_expenses(text, text)'::regprocedure,
  ARRAY['admin', 'finance'],
  $new$public.has_permission('finance', 'edit')$new$
);

-- Salary preview: key 'salaries' view (finance gains preview, matching its
-- salaries page access).
SELECT pg_temp.replace_routine_text(
  'public.preview_salary_for_month_v2(text)'::regprocedure,
  $old$
  -- Authorization check: only admin/HR may preview salary data for others.
  IF NOT public.is_admin_or_hr(auth.uid()) THEN
    RAISE EXCEPTION 'Access denied: admin or HR role required'$old$,
  $new$
  -- Authorization check: salary view permission is required to preview
  -- salary data for others.
  IF NOT public.has_permission('salaries', 'view') THEN
    RAISE EXCEPTION 'Access denied: salary view permission required'$new$
);

DROP FUNCTION pg_temp.replace_role_gate(regprocedure, text[], text);
DROP FUNCTION pg_temp.replace_routine_text(regprocedure, text, text);

COMMIT;
