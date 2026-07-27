BEGIN;

-- Report why a rider is not messaged instead of dropping them.
--
-- The previous version filtered riders out inside the query: not linked, opted
-- out, inactive, warehouse staff, or no orders this month all simply produced no
-- row. The frontend applied its own, narrower notion of who was eligible, so it
-- would ask for a rider the query then discarded — every outcome counter came
-- back zero and the UI showed nothing at all. Pressing the button appeared to do
-- nothing whatsoever.
--
-- Two changes fix that class of bug rather than the instance:
--   * one row per requested rider, always, carrying skip_reason (NULL = sendable),
--     so a rider can never disappear without an explanation the UI can show;
--   * eligibility lives here only. The caller passes ids and displays reasons; it
--     no longer keeps a second copy of the rules in another language.
--
-- The month_total > 0 filter is gone as well: a rider with nothing this month is
-- sendable and simply reports zero, which is what the operator asked for.
DROP FUNCTION IF EXISTS public.rider_daily_notification_rows(text, date);

CREATE OR REPLACE FUNCTION public.rider_daily_notification_rows(
  p_month_year text,
  p_date date,
  p_employee_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  employee_id uuid,
  employee_name text,
  telegram_chat_id bigint,
  phone text,
  daily_orders integer,
  month_total integer,
  target_orders integer,
  -- NULL means "send it". Any other value is a machine-readable reason the caller
  -- turns into a message: not_linked, notifications_disabled, inactive,
  -- sponsorship_excluded, warehouse_role, no_target.
  skip_reason text
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
  WITH bounds AS (
    SELECT
      (p_month_year || '-01')::date AS month_start,
      ((p_month_year || '-01')::date + interval '1 month' - interval '1 day')::date AS month_end
  ),
  order_apps AS (
    SELECT app.id, app.name
    FROM public.apps AS app
    WHERE app.is_active
      AND app.work_type IS DISTINCT FROM 'shift'
  ),
  -- Every rider the caller asked about, with nothing filtered away yet. phone is
  -- carried for the future WhatsApp channel.
  requested AS (
    SELECT
      emp.id,
      emp.name,
      emp.telegram_chat_id,
      emp.phone,
      emp.telegram_notifications_enabled,
      emp.status::text AS status,
      COALESCE(emp.sponsorship_status::text, '') AS sponsorship_status,
      COALESCE(emp.job_title, '') AS job_title
    FROM public.employees AS emp
    WHERE p_employee_ids IS NULL OR emp.id = ANY (p_employee_ids)
  ),
  per_app AS (
    SELECT
      ord.employee_id,
      ord.app_id,
      SUM(ord.orders_count)::integer AS app_month_total,
      COALESCE((SUM(ord.orders_count) FILTER (WHERE ord.date = p_date)), 0)::integer AS app_day_total
    FROM public.daily_orders AS ord
    JOIN order_apps ON order_apps.id = ord.app_id
    JOIN requested ON requested.id = ord.employee_id
    CROSS JOIN bounds
    WHERE ord.date BETWEEN bounds.month_start AND bounds.month_end
    GROUP BY ord.employee_id, ord.app_id
  ),
  totals AS (
    SELECT
      per_app.employee_id,
      SUM(per_app.app_month_total)::integer AS month_total,
      SUM(per_app.app_day_total)::integer AS daily_orders
    FROM per_app
    GROUP BY per_app.employee_id
  ),
  -- Every order-capable app is a target candidate, including ones the rider has no
  -- orders on: a rider assigned to a platform keeps that platform's target even on
  -- a zero day. Mirrors resolveEmployeeTargetApp in the frontend report.
  candidates AS (
    SELECT
      requested.id AS employee_id,
      order_apps.id AS app_id,
      order_apps.name AS app_name,
      COALESCE(per_app.app_month_total, 0) AS app_month_total,
      (assignment.employee_id IS NOT NULL) AS assigned
    FROM requested
    CROSS JOIN order_apps
    LEFT JOIN public.employee_apps AS assignment
      ON assignment.employee_id = requested.id
     AND assignment.app_id = order_apps.id
    LEFT JOIN per_app
      ON per_app.employee_id = requested.id
     AND per_app.app_id = order_apps.id
  ),
  assignment_state AS (
    SELECT candidates.employee_id, bool_or(candidates.assigned) AS any_assigned
    FROM candidates
    GROUP BY candidates.employee_id
  ),
  dominant_app AS (
    SELECT DISTINCT ON (candidates.employee_id)
      candidates.employee_id,
      candidates.app_id
    FROM candidates
    JOIN assignment_state
      ON assignment_state.employee_id = candidates.employee_id
    WHERE NOT assignment_state.any_assigned OR candidates.assigned
    ORDER BY candidates.employee_id, candidates.app_month_total DESC, candidates.app_name
  )
  SELECT
    requested.id AS employee_id,
    requested.name AS employee_name,
    requested.telegram_chat_id,
    requested.phone,
    COALESCE(totals.daily_orders, 0) AS daily_orders,
    COALESCE(totals.month_total, 0) AS month_total,
    target.employee_target_orders AS target_orders,
    -- Ordered most fundamental first, so the reason shown is the one to act on.
    CASE
      WHEN requested.telegram_chat_id IS NULL THEN 'not_linked'
      WHEN requested.telegram_notifications_enabled IS FALSE THEN 'notifications_disabled'
      WHEN requested.status IN ('inactive', 'ended') THEN 'inactive'
      WHEN requested.sponsorship_status IN ('absconded', 'terminated') THEN 'sponsorship_excluded'
      -- Stricter than the orders grid, which cannot apply this rule because it
      -- never selects job_title: warehouse staff must not be sent a rider target.
      WHEN requested.job_title ~* '(مخزون|مستودع|inventory|warehouse)' THEN 'warehouse_role'
      WHEN COALESCE(target.employee_target_orders, 0) <= 0 THEN 'no_target'
      ELSE NULL
    END AS skip_reason
  FROM requested
  LEFT JOIN totals ON totals.employee_id = requested.id
  LEFT JOIN dominant_app ON dominant_app.employee_id = requested.id
  LEFT JOIN public.app_targets AS target
    ON target.app_id = dominant_app.app_id
   AND target.month_year = p_month_year
  ORDER BY requested.name;
$$;

-- Only the server calls this, through the service_role client.
REVOKE ALL ON FUNCTION public.rider_daily_notification_rows(text, date, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rider_daily_notification_rows(text, date, uuid[])
  TO service_role;

COMMIT;
