-- Telegram multi-bot foundation (T1).
--
-- ── Why this is needed ──────────────────────────────────────────────────────
--
-- The platform is becoming three Telegram experiences — rider, operations group,
-- executive — with three independent bot identities and three separate
-- authorization boundaries. `telegram_settings` currently holds exactly one
-- credential (`bot_token`) and one operator chat (`admin_group_id`), so there is
-- nowhere to record the other two bots or the group's language preference.
--
-- ── What it changes ─────────────────────────────────────────────────────────
--
-- Tables:    public.telegram_settings — four columns added. No table created.
-- Columns:   operations_bot_token, executive_bot_token  (credentials, nullable)
--            operations_group_id                        (bigint, nullable)
--            group_language_mode                        (text, nullable)
-- Indexes:   none. The table holds a single configuration row; every read is the
--            existing `ORDER BY updated_at DESC LIMIT 1`, which an index on a
--            one-row table cannot improve.
-- Constraints: one CHECK on group_language_mode. The token columns get no format
--            CHECK on purpose — a regex on a credential ends up in error messages
--            and in pg_stat_statements, and Telegram is free to change the shape.
--            Validity is proved by the bot answering, not by a constraint.
-- Foreign keys: none. operations_group_id is a Telegram chat id, an identifier
--            from another system with no local table to reference.
-- RLS:       unchanged, and that is the security-relevant fact. 20260726003000
--            revoked all anon/authenticated access to this table and dropped its
--            permissive policies, leaving it service_role-only. New columns
--            inherit exactly that: no browser role can read them, so the two new
--            tokens are no more reachable than the existing one. No policy is
--            added, because a policy here would be a way in.
-- Cleanup:   nothing to clean up — additive nullable columns, no data written, no
--            backfill. Reverting means dropping four columns; no other object
--            depends on them.
--
-- ── Backward compatibility ──────────────────────────────────────────────────
--
-- Every column is nullable with no default beyond NULL, so the existing row keeps
-- working untouched and the rider bot's behaviour does not change. The server also
-- does not require this migration: readTelegramSettings() falls back to narrower
-- column sets when a select fails, and the bot registry reads each token from its
-- environment variable first. So code deployed before this migration runs behaves
-- as it does today, and this migration deployed before the code changes nothing.
--
-- Additive only. No applied migration, baseline file, or historical migration is
-- modified.

BEGIN;

ALTER TABLE public.telegram_settings
  ADD COLUMN IF NOT EXISTS operations_bot_token text,
  ADD COLUMN IF NOT EXISTS executive_bot_token text,
  ADD COLUMN IF NOT EXISTS operations_group_id bigint,
  ADD COLUMN IF NOT EXISTS group_language_mode text;

-- A group shows one message to every member, so per-member language is not
-- possible. 'bilingual' renders both on one line and is the recommended default;
-- NULL means "not configured" and the server resolves it to bilingual.
ALTER TABLE public.telegram_settings
  DROP CONSTRAINT IF EXISTS telegram_settings_group_language_mode_check;
ALTER TABLE public.telegram_settings
  ADD CONSTRAINT telegram_settings_group_language_mode_check
  CHECK (group_language_mode IS NULL OR group_language_mode IN ('ar', 'en', 'bilingual'));

COMMENT ON COLUMN public.telegram_settings.operations_bot_token IS
  'Bot token for the operations group bot. Server-only: this table is service_role-only and the value is never returned by any API. Prefer the TELEGRAM_OPERATIONS_BOT_TOKEN environment variable, which the server reads first.';
COMMENT ON COLUMN public.telegram_settings.executive_bot_token IS
  'Bot token for the executive bot. Server-only, same handling as operations_bot_token. Prefer TELEGRAM_EXECUTIVE_BOT_TOKEN.';
COMMENT ON COLUMN public.telegram_settings.operations_group_id IS
  'Telegram chat id of the approved operations group. Membership of this chat is NOT authorization: the sender must additionally resolve to an active Wasla user holding the relevant operations permission.';
COMMENT ON COLUMN public.telegram_settings.group_language_mode IS
  'Group message language: ar, en, or bilingual. NULL resolves to bilingual server-side.';

COMMIT;
