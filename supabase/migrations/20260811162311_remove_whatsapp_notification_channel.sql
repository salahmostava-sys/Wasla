BEGIN;

-- Preserve delivery history while normalizing legacy rows to the sole supported
-- notification channel.
UPDATE public.telegram_notification_logs
SET channel = 'telegram'
WHERE channel IS DISTINCT FROM 'telegram';

ALTER TABLE public.telegram_notification_logs
  DROP CONSTRAINT IF EXISTS telegram_notification_logs_channel_check;

ALTER TABLE public.telegram_notification_logs
  ADD CONSTRAINT telegram_notification_logs_channel_check
  CHECK (channel = 'telegram');

COMMIT;
