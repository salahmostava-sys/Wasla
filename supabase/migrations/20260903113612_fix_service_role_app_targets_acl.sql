BEGIN;

-- The rider_daily_notification_rows() RPC is SECURITY INVOKER and is called
-- through the service-role client. Its query joins public.app_targets, so the
-- post-remediation deny-by-default ACL must retain the least privilege needed
-- for that server-side read path.
GRANT SELECT ON TABLE public.app_targets TO service_role;

COMMIT;
