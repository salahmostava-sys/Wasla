BEGIN;

-- Daily rider notification figures, computed in the database.
--
-- Why this exists: the `rider_daily` Telegram action trusts order counts supplied
-- by the caller, and only the browser could produce them. A scheduled job has no
-- browser, so the figures must be derived here instead.
--
-- The logic deliberately mirrors frontend/modules/orders/utils/dailyAppReportModel.ts
-- so a rider is never told a number that differs from the screen:
--   * only active, order-capable apps count (work_type is anything but 'shift')
--   * no daily_orders.status filter — the orders grid does not filter either
--   * the target is app_targets.employee_target_orders for the app the employee
--     actually works most, preferring apps they are assigned to in employee_apps
--   * ties break on app name, matching the name-ordered app list in the UI
--
-- target_orders is NULL when no target is configured for that app and month.
-- Callers must skip those riders rather than substitute a default — nobody should
-- receive a target figure the system invented.
CREATE OR REPLACE FUNCTION public.rider_daily_notification_rows(
  p_month_year text,
  p_date date
)
RETURNS TABLE (
  employee_id uuid,
  employee_name text,
  telegram_chat_id bigint,
  phone text,
  daily_orders integer,
  month_total integer,
  target_orders integer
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
  -- phone is returned for the future WhatsApp channel. When that channel lands,
  -- relax the telegram_chat_id predicate to "reachable on any enabled channel",
  -- otherwise WhatsApp-only riders are silently excluded here.
  eligible AS (
    SELECT emp.id, emp.name, emp.telegram_chat_id, emp.phone
    FROM public.employees AS emp
    WHERE emp.telegram_chat_id IS NOT NULL
      AND emp.telegram_notifications_enabled IS DISTINCT FROM false
      AND emp.status::text NOT IN ('inactive', 'ended')
      AND COALESCE(emp.sponsorship_status::text, '') NOT IN ('absconded', 'terminated')
      -- Stricter than the orders grid, which cannot apply this rule because it
      -- never selects job_title: warehouse staff must not be sent a rider target.
      AND COALESCE(emp.job_title, '') !~* '(مخزون|مستودع|inventory|warehouse)'
  ),
  per_app AS (
    SELECT
      ord.employee_id,
      ord.app_id,
      SUM(ord.orders_count)::integer AS app_month_total,
      COALESCE((SUM(ord.orders_count) FILTER (WHERE ord.date = p_date)), 0)::integer AS app_day_total
    FROM public.daily_orders AS ord
    JOIN order_apps ON order_apps.id = ord.app_id
    JOIN eligible ON eligible.id = ord.employee_id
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
  -- Every order-capable app is a target candidate, including ones the employee has
  -- no orders on: an employee assigned to a platform keeps that platform's target
  -- even on a zero day. This matches resolveEmployeeTargetApp in the frontend.
  candidates AS (
    SELECT
      eligible.id AS employee_id,
      order_apps.id AS app_id,
      order_apps.name AS app_name,
      COALESCE(per_app.app_month_total, 0) AS app_month_total,
      (assignment.employee_id IS NOT NULL) AS assigned
    FROM eligible
    CROSS JOIN order_apps
    LEFT JOIN public.employee_apps AS assignment
      ON assignment.employee_id = eligible.id
     AND assignment.app_id = order_apps.id
    LEFT JOIN per_app
      ON per_app.employee_id = eligible.id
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
    totals.employee_id,
    eligible.name AS employee_name,
    eligible.telegram_chat_id,
    eligible.phone,
    totals.daily_orders,
    totals.month_total,
    target.employee_target_orders AS target_orders
  FROM totals
  JOIN eligible ON eligible.id = totals.employee_id
  LEFT JOIN dominant_app ON dominant_app.employee_id = totals.employee_id
  LEFT JOIN public.app_targets AS target
    ON target.app_id = dominant_app.app_id
   AND target.month_year = p_month_year
  -- Riders with no orders this month get no message, same as the manual send.
  WHERE totals.month_total > 0
  ORDER BY eligible.name;
$$;

-- Only the server calls this, through the service_role client. It is not needed
-- by the browser, which computes the same figures from data it already holds.
REVOKE ALL ON FUNCTION public.rider_daily_notification_rows(text, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rider_daily_notification_rows(text, date)
  TO service_role;

COMMIT;
