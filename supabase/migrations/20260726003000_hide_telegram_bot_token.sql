BEGIN;

-- Telegram settings contain a bearer credential. All reads and writes now go
-- through the authenticated server endpoint, which returns only a configured
-- indicator and never the stored token.
DROP POLICY IF EXISTS "Allow authenticated users to read telegram_settings"
  ON public.telegram_settings;
DROP POLICY IF EXISTS "Allow authenticated users to update telegram_settings"
  ON public.telegram_settings;
DROP POLICY IF EXISTS "Notification users can read telegram settings"
  ON public.telegram_settings;
DROP POLICY IF EXISTS "Settings managers can insert telegram settings"
  ON public.telegram_settings;
DROP POLICY IF EXISTS "Settings managers can update telegram settings"
  ON public.telegram_settings;
DROP POLICY IF EXISTS "Settings managers can delete telegram settings"
  ON public.telegram_settings;

REVOKE ALL ON TABLE public.telegram_settings FROM anon, authenticated;

COMMIT;
