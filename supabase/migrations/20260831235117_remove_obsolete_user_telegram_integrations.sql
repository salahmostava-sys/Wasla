-- Remove the obsolete pre-T4 Telegram linking table.
--
-- The single Production row was exported and encrypted outside GitHub before
-- this migration was prepared. No row values are selected, emitted, or logged
-- by this migration. Production execution remains a separately approved step.
--
-- The catalog guard keeps fresh local replays deterministic: the table was
-- never part of the repository baseline, so an already-absent relation is a
-- successful no-op. When present, revoke all table privileges before the drop
-- so no grant survives until the destructive statement completes.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.user_telegram_integrations') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public.user_telegram_integrations FROM PUBLIC, anon, authenticated, service_role';
  END IF;
END
$$;

DROP TABLE IF EXISTS public.user_telegram_integrations;

COMMIT;
