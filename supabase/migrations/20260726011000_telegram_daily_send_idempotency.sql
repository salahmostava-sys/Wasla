BEGIN;

-- One daily message per rider per day, whatever the channel.
--
-- telegram_notification_logs had no uniqueness of any kind, so a retried or
-- double-fired send re-delivered silently. Two pieces were missing: the business
-- date the figures describe, and a constraint. created_at is the send instant,
-- which rolls over midnight at a different moment in UTC than in Riyadh, so it
-- cannot serve as the business date on its own.
ALTER TABLE public.telegram_notification_logs
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'telegram',
  ADD COLUMN IF NOT EXISTS notification_date date;

ALTER TABLE public.telegram_notification_logs
  DROP CONSTRAINT IF EXISTS telegram_notification_logs_channel_check;
ALTER TABLE public.telegram_notification_logs
  ADD CONSTRAINT telegram_notification_logs_channel_check
  CHECK (channel IN ('telegram', 'whatsapp'));

-- Historical rows: created_at is the only signal available. Interpreted in Riyadh
-- time, because that is the day a rider would say the message was about.
UPDATE public.telegram_notification_logs
SET notification_date = (created_at AT TIME ZONE 'Asia/Riyadh')::date
WHERE notification_date IS NULL
  AND created_at IS NOT NULL;

-- Any pre-existing duplicates would make the unique index below fail to build.
-- Demote the later rows instead of deleting them: the delivery history stays
-- intact and 'superseded' falls outside the index predicate.
WITH ranked AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY employee_id, notification_date, message_type
      ORDER BY created_at, id
    ) AS duplicate_rank
  FROM public.telegram_notification_logs
  WHERE message_type = 'daily_orders'
    AND status IN ('pending', 'sent')
    AND employee_id IS NOT NULL
    AND notification_date IS NOT NULL
)
UPDATE public.telegram_notification_logs AS logs
SET status = 'superseded'
FROM ranked
WHERE ranked.id = logs.id
  AND ranked.duplicate_rank > 1;

-- Deliberately partial:
--   * daily_orders only — an admin pressing "test" twice must send twice
--   * 'pending'/'sent' only — a failed attempt has to stay retryable
--   * channel is NOT part of the key, so a rider still receives a single daily
--     message on the day even if a WhatsApp attempt falls back to Telegram
CREATE UNIQUE INDEX IF NOT EXISTS telegram_notification_logs_daily_once
  ON public.telegram_notification_logs (employee_id, notification_date, message_type)
  WHERE message_type = 'daily_orders'
    AND status IN ('pending', 'sent')
    AND employee_id IS NOT NULL
    AND notification_date IS NOT NULL;

COMMIT;
