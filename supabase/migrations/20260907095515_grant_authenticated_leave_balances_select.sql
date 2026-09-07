BEGIN;

-- The browser reads the security-invoker view directly. The production ACL
-- hardening migration intentionally revoked all relation privileges, but omitted
-- the minimum read grant for this application-facing view.
REVOKE ALL PRIVILEGES ON TABLE public.leave_balances FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.leave_balances TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
