-- The performance dashboard now refreshes from Postgres Changes instead of a
-- five-minute polling loop. daily_orders is already published; publish the
-- remaining month-scoped source used by performance_dashboard_rpc.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'employee_targets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.employee_targets;
  END IF;
END
$$;
