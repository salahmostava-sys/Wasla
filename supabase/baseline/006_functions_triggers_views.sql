-- ==================================================
-- WASLA BASELINE - 006 FUNCTIONS, TRIGGERS & VIEWS
-- Canonical RPC Functions (Single-Org), Triggers & Views
-- ==================================================

CREATE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.has_permission(p_resource text, p_action text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.has_settings_management_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.is_active_user(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.is_admin_or_hr(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.is_internal_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.alerts_summary_rpc(
  p_expiry_horizon date,
  p_urgent_horizon date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.assign_platform_account(
  p_account_id uuid,
  p_employee_id uuid,
  p_start_date date,
  p_notes text DEFAULT NULL,
  p_created_by uuid DEFAULT NULL
)
RETURNS public.account_assignments
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.performance_dashboard_rpc(
  p_month_year text,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.replace_daily_orders_month_rpc(
  p_month_year text,
  p_rows jsonb DEFAULT '[]'::jsonb,
  p_source_type text DEFAULT 'manual',
  p_file_name text DEFAULT NULL,
  p_target_app_id uuid DEFAULT NULL
)
RETURNS TABLE(batch_id uuid, saved_rows integer, failed_rows integer)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE FUNCTION public.rider_profile_performance_rpc(
  p_employee_id uuid,
  p_month_year text,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS;

CREATE OR REPLACE FUNCTION public.refresh_dashboard_materialized_views()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS;

CREATE OR REPLACE FUNCTION public.performance_dashboard_rpc(
  p_month_year TEXT,
  p_today DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public' /* NOSONAR */
AS;

CREATE OR REPLACE FUNCTION private.has_permission(
  p_resource text,
  p_action text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS;

CREATE OR REPLACE FUNCTION public.protect_approved_salary_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS;

CREATE OR REPLACE FUNCTION private.approve_salary_records(p_records jsonb)
RETURNS TABLE (
  employee_id uuid,
  id uuid,
  version integer
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS;

CREATE OR REPLACE FUNCTION private.unapprove_salary_record(
  p_employee_id uuid,
  p_month_year text,
  p_expected_version integer
)
RETURNS TABLE (
  employee_id uuid,
  id uuid,
  version integer
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS;

CREATE OR REPLACE FUNCTION public.approve_salary_records(p_records jsonb)
RETURNS TABLE (
  employee_id uuid,
  id uuid,
  version integer
)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

CREATE OR REPLACE FUNCTION public.unapprove_salary_record(
  p_employee_id uuid,
  p_month_year text,
  p_expected_version integer
)
RETURNS TABLE (
  employee_id uuid,
  id uuid,
  version integer
)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, private
AS;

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
AS;

CREATE OR REPLACE FUNCTION public.leave_requests_reject_overlap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.leave_ledger_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.accrue_monthly_leave(p_as_of date DEFAULT CURRENT_DATE)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.approve_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.reject_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.cancel_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.apply_leave_to_attendance(p_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.revoke_leave_from_attendance(p_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.approve_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.cancel_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.settle_leave_balance(
  p_employee_id uuid,
  p_daily_wage  numeric,
  p_note        text DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SET search_path = public
AS;

CREATE OR REPLACE FUNCTION public.transfer_assigned_violation_reviews(p_review_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS;

CREATE OR REPLACE FUNCTION public.transfer_assigned_violation_reviews(p_review_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS;

