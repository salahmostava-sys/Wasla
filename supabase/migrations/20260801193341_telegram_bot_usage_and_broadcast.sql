BEGIN;

-- Keep the dashboard summary on the employee row so listing linked riders stays
-- a single indexed query. The append-only activity table below remains the
-- idempotency/audit source for inbound Telegram updates.
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS telegram_first_used_at timestamptz,
  ADD COLUMN IF NOT EXISTS telegram_last_used_at timestamptz,
  ADD COLUMN IF NOT EXISTS telegram_usage_count bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS telegram_last_action text;

ALTER TABLE public.employees
  DROP CONSTRAINT IF EXISTS employees_telegram_usage_count_check;
ALTER TABLE public.employees
  ADD CONSTRAINT employees_telegram_usage_count_check
  CHECK (telegram_usage_count >= 0);

CREATE INDEX IF NOT EXISTS employees_telegram_last_used_idx
  ON public.employees (telegram_last_used_at DESC)
  WHERE telegram_chat_id IS NOT NULL;

CREATE TABLE public.telegram_bot_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  update_id bigint NOT NULL UNIQUE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  telegram_chat_id bigint NOT NULL,
  action text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT telegram_bot_activity_action_check
    CHECK (char_length(btrim(action)) BETWEEN 1 AND 64)
);

CREATE INDEX telegram_bot_activity_employee_occurred_idx
  ON public.telegram_bot_activity (employee_id, occurred_at DESC);

ALTER TABLE public.telegram_bot_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_bot_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.telegram_bot_activity TO service_role;

-- Telegram can retry a webhook. The activity row's unique update_id makes the
-- counter exactly-once, while the single UPDATE keeps concurrent interactions
-- atomic. SECURITY INVOKER is sufficient because only service_role may execute it.
CREATE OR REPLACE FUNCTION public.record_telegram_bot_activity(
  p_employee_id uuid,
  p_update_id bigint,
  p_telegram_chat_id bigint,
  p_action text,
  p_telegram_username text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  activity_recorded boolean;
  normalized_action text := left(btrim(p_action), 64);
  normalized_username text := nullif(left(btrim(p_telegram_username), 64), '');
BEGIN
  IF normalized_action = '' THEN
    RAISE EXCEPTION 'Telegram activity action cannot be empty'
      USING ERRCODE = '22023';
  END IF;

  WITH inserted AS (
    INSERT INTO public.telegram_bot_activity (
      update_id,
      employee_id,
      telegram_chat_id,
      action
    )
    VALUES (
      p_update_id,
      p_employee_id,
      p_telegram_chat_id,
      normalized_action
    )
    ON CONFLICT (update_id) DO NOTHING
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM inserted) INTO activity_recorded;

  IF NOT activity_recorded THEN
    RETURN false;
  END IF;

  UPDATE public.employees
  SET
    telegram_first_used_at = COALESCE(telegram_first_used_at, now()),
    telegram_last_used_at = now(),
    telegram_usage_count = telegram_usage_count + 1,
    telegram_last_action = normalized_action,
    telegram_username = COALESCE(normalized_username, telegram_username)
  WHERE id = p_employee_id;

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_telegram_bot_activity(uuid, bigint, bigint, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_telegram_bot_activity(uuid, bigint, bigint, text, text)
  TO service_role;

COMMENT ON TABLE public.telegram_bot_activity IS
  'Private, append-only record of linked employee interactions received by the Telegram webhook.';
COMMENT ON FUNCTION public.record_telegram_bot_activity(uuid, bigint, bigint, text, text) IS
  'Records an inbound Telegram update exactly once and updates the employee usage summary.';

COMMIT;
