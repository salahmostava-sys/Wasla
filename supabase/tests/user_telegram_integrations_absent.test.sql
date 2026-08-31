BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT plan(1);

SELECT ok(
  to_regclass('public.user_telegram_integrations') IS NULL,
  'obsolete user_telegram_integrations table is absent after forward removal'
);

SELECT * FROM finish();

ROLLBACK;
