BEGIN;

-- One "unpaid violations" notice per rider per Riyadh business day.
--
-- The notice is sent on demand from the violations page, so an operator pressing
-- the button twice — or two operators pressing it at once — would otherwise
-- deliver the same list of fines to the same rider more than once. Same shape as
-- the daily-orders and rider-alert guards: partial on the message type, limited to
-- 'pending'/'sent' so a failed attempt stays retryable, and 'superseded' falls
-- outside the predicate so an explicit admin resend can take the slot.
CREATE UNIQUE INDEX telegram_notification_logs_violation_notice_once
  ON public.telegram_notification_logs (employee_id, notification_date, message_type)
  WHERE message_type = 'unpaid_violation_notice'
    AND status IN ('pending', 'sent')
    AND employee_id IS NOT NULL
    AND notification_date IS NOT NULL;

COMMIT;
