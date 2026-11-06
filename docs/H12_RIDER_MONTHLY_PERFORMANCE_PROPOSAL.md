# H12: date-ranged rider monthly performance (proposal, not migrated)

Status: **proposal only, no migration created.** I could not prove that the two dashboard
RPCs return byte-identical JSON after the rewrite, which this change requires
(see "Why no migration yet"). This note has the analysis and the SQL to start from.

## Problem

`public.v_rider_monthly_performance` (20260722143039) is:

```
monthly_base     = GROUP BY employee, to_char(date,'YYYY-MM') over v_rider_daily_performance
consistency_base = v_rider_daily_performance JOIN monthly_base, grouped again
SELECT ... FROM monthly_base LEFT JOIN consistency_base LEFT JOIN employee_targets
```

`monthly_base` is referenced twice, so Postgres materializes it. The caller's
`WHERE month_year = '2026-10'` is applied **after** the CTE, and even if it were pushed
down it filters on `to_char(date, ...)`, which no index on `daily_orders(date)` can serve.
So each read of the view aggregates **all of daily_orders history** (through
`v_rider_daily_platform_orders` → `v_rider_daily_performance`), with RLS evaluated per row.

Readers (current definitions are the baseline bodies plus later text patches, e.g.
`20261027120000_permission_matrix_rls_gates.sql` patches `rider_profile_performance_rpc`):

| RPC | reads of the view |
|-----|-------------------|
| `private.performance_dashboard_rpc(text, date)` (public wrapper calls it) | `current_month`, `prev_month`, and a 6-month trend `LEFT JOIN ... ON mp.month_year = ms.month_year` |
| `private.rider_profile_performance_rpc(uuid, text, date)` | `current_month`, `prev_month`, `current_rank` (all riders of the month), 6-month series |

That is 3 and 4+ full-history aggregations per call.

## Proposed SQL

A STABLE, SECURITY INVOKER SQL function with the same columns as the view but which
filters `daily_orders` by a date range **before** aggregating. It must be called with
whole months (first day .. last day), because every metric is per calendar month.

```sql
CREATE OR REPLACE FUNCTION public.rider_monthly_performance_between(p_from date, p_to date)
RETURNS TABLE (
  employee_id uuid, employee_name text, city text, month_year text,
  total_orders integer, active_days integer, avg_orders_per_day numeric,
  consistency_days integer, consistency_ratio numeric, best_day_orders integer,
  last_active_date date, monthly_target_orders integer, daily_target_orders integer,
  target_achievement_pct numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
-- no SET clause: keeps the function inlinable so the planner sees p_from / p_to
AS $$
  WITH platform AS (          -- v_rider_daily_platform_orders, date-bounded
    SELECT d.employee_id, COALESCE(e.name, '') AS employee_name, e.city, d.date,
           SUM(d.orders_count)::integer AS total_orders
    FROM public.daily_orders AS d
    JOIN public.employees AS e ON e.id = d.employee_id
    JOIN public.apps AS a ON a.id = d.app_id
    WHERE d.date BETWEEN p_from AND p_to
      AND d.orders_count > 0
      AND (d.status IS NULL OR d.status <> 'cancelled')
    GROUP BY d.employee_id, e.name, e.city, d.date, d.app_id, a.name, a.brand_color
  ),
  daily AS (                  -- v_rider_daily_performance without platform_breakdown
    SELECT employee_id, employee_name, city, date, SUM(total_orders)::integer AS total_orders
    FROM platform
    GROUP BY employee_id, employee_name, city, date
  ),
  daily_m AS (
    SELECT daily.*,
           to_char(date, 'YYYY-MM') AS month_year,
           SUM(total_orders) OVER w AS m_total,
           COUNT(*) FILTER (WHERE total_orders > 0) OVER w AS m_active_days
    FROM daily
    WINDOW w AS (PARTITION BY employee_id, employee_name, city, to_char(date, 'YYYY-MM'))
  ),
  monthly AS (
    SELECT employee_id, employee_name, city, month_year,
           SUM(total_orders)::integer AS total_orders,
           COUNT(*) FILTER (WHERE total_orders > 0)::integer AS active_days,
           MAX(total_orders)::integer AS best_day_orders,
           MAX(date) FILTER (WHERE total_orders > 0) AS last_active_date,
           COUNT(*) FILTER (
             WHERE total_orders >= m_total::numeric / NULLIF(m_active_days, 0)
           )::integer AS consistency_days
    FROM daily_m
    GROUP BY employee_id, employee_name, city, month_year
  )
  SELECT m.employee_id, m.employee_name, m.city, m.month_year,
         m.total_orders, m.active_days,
         ROUND(m.total_orders::numeric / NULLIF(m.active_days, 0), 2),
         m.consistency_days,
         ROUND(m.consistency_days::numeric / NULLIF(m.active_days, 0), 2),
         m.best_day_orders, m.last_active_date,
         COALESCE(t.monthly_target_orders, 0), COALESCE(t.daily_target_orders, 0),
         CASE WHEN COALESCE(t.monthly_target_orders, 0) > 0
              THEN ROUND((m.total_orders::numeric / t.monthly_target_orders::numeric) * 100, 2)
              ELSE 0 END
  FROM monthly AS m
  LEFT JOIN public.employee_targets AS t
    ON t.employee_id = m.employee_id AND t.month_year = m.month_year;
$$;
REVOKE ALL ON FUNCTION public.rider_monthly_performance_between(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rider_monthly_performance_between(date, date) TO authenticated, service_role;
```

Then, in a migration that `CREATE OR REPLACE`s the two RPCs from their **live** bodies
(`pg_get_functiondef` on a replayed DB — the baseline text is out of date because of the
later `replace_routine_text` patches), replace only the view references:

- `current_month`: `FROM public.rider_monthly_performance_between(v_start, v_end)` (drop the month filter or keep it, it is now redundant)
- `prev_month`: `... between(<prev month start>, <prev month end>)`
- 6-month trend / series: `... between(<start of month - 5>, v_end)` once, in a MATERIALIZED CTE, then the same `LEFT JOIN ... ON month_year`
- `current_rank`: the `current_month` range

The view stays in place, unchanged, for any other reader.

## Equivalence points to verify before shipping

1. `consistency_days`: the view compares each day with `monthly.total_orders / active_days`
   (integer sum cast to numeric). The window version uses `SUM(...) OVER` (bigint) cast
   to numeric — same value, but confirm on data where the division is not exact.
2. Days with `total_orders = 0` cannot exist in `daily` (the platform view drops
   `orders_count <= 0` rows), so `COUNT(*)` vs `COUNT(*) FILTER (> 0)` behave the same as in the view.
3. Grouping keys include `employee_name` and `city` exactly like the view; an employee
   renamed mid-history still has one name at query time (joined live), so no row split.
4. `rider_profile_performance_rpc` uses `LIMIT 1` without `ORDER BY` on the current/prev
   month rows; with one row per employee-month this is deterministic in both versions.
5. Ranking ties (`ORDER BY total_orders DESC, avg_orders_per_day DESC, employee_name`)
   are unchanged because the inputs are identical.
6. RLS: both paths are SECURITY INVOKER over the same base tables.

## Why no migration yet

The rewrite has to replace two large RPC bodies that were later modified by text patches,
and the acceptance bar is identical output JSON. Proving that needs both RPCs run against
the same realistic seeded month (several riders, multiple apps, cancelled/zero rows,
targets, previous months) before and after, comparing `jsonb` equality, plus an
`EXPLAIN (ANALYZE, BUFFERS)` showing the date-range index scan. That fixture and
before/after harness do not exist yet. Suggested test: a pgTAP file that seeds two months,
captures both RPC outputs into temp tables, applies the replacement inside the same
transaction, and asserts `is(new_json, old_json)` for the dashboard and for a few riders.

Related: `idx_daily_orders_*` — check that an index leading with `date` exists on
`daily_orders` (the audit's H10 covered attendance and vehicle_mileage_daily only).
