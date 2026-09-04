BEGIN;

-- rider_daily_notification_rows() executes through the service-role client
-- under invoker rights and directly reads public.apps.
-- Restore only the least privilege required for that server-side read path.
GRANT SELECT ON TABLE public.apps TO service_role;

COMMIT;
