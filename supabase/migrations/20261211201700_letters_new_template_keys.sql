-- Allow the three new official letter template keys:
-- final_settlement, waiver_release, and policy_violation_pledge.

BEGIN;

ALTER TABLE public.letters
  DROP CONSTRAINT IF EXISTS letters_template_key_check,
  ADD CONSTRAINT letters_template_key_check CHECK (template_key IN (
    'traffic_authorization',
    'dues_receipt',
    'final_settlement',
    'waiver_release',
    'policy_violation_pledge',
    'payment_voucher',
    'leave_start',
    'return_to_work',
    'email_approval',
    'absence_warning',
    'absconding_report',
    'promissory_note',
    'blank'
  ));

COMMIT;
