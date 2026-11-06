-- Performance audit H10 / M11: indexes for the date and month filters the app
-- runs on every page load. Before this migration each of these reads scanned
-- the whole table (and evaluated RLS on every scanned row):
--
--   attendance(date)                      month reads filter on date only; every existing
--                                         index on attendance leads with employee_id
--   vehicle_mileage_daily(date)           same shape: only (employee_id, date) existed
--   employee_wallet_transactions          no index at all; the wallet page reads one
--     (employee_id, created_at DESC)      employee's history newest first
--   advance_installments                  salary/advance screens filter installments by
--     (month_year, status)                month and status
--   audit_log(table_name, created_at DESC) the activity log filters one table, newest first
--
-- Every column was verified against the current schema (baseline 003/004/005 and no
-- later migration renames or drops them).
--
-- CREATE INDEX (not CONCURRENTLY): migrations in this repository run inside a
-- transaction, where CONCURRENTLY is rejected, and no migration in the history uses
-- it. A plain build takes a SHARE lock (reads continue, writes wait) for the duration
-- of the build; these tables are small enough that the build is short. If one of them
-- has grown large on Production, build that index by hand with CONCURRENTLY first;
-- IF NOT EXISTS then makes this migration a no-op for it.
--
-- No data, policy or function changes.
-- Rollback: DROP INDEX IF EXISTS for each index name below.

CREATE INDEX IF NOT EXISTS idx_attendance_date
  ON public.attendance (date);

CREATE INDEX IF NOT EXISTS idx_vehicle_mileage_daily_date
  ON public.vehicle_mileage_daily (date);

CREATE INDEX IF NOT EXISTS idx_employee_wallet_transactions_employee_created_at
  ON public.employee_wallet_transactions (employee_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_advance_installments_month_year_status
  ON public.advance_installments (month_year, status);

CREATE INDEX IF NOT EXISTS idx_audit_log_table_name_created_at
  ON public.audit_log (table_name, created_at DESC);
