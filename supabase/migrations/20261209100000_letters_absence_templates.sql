-- Two more letter templates: an absence warning and a rider absconding report.
-- The template list lives in code; this only widens the allowed keys.

ALTER TABLE public.letters
  DROP CONSTRAINT IF EXISTS letters_template_key_check;

ALTER TABLE public.letters
  ADD CONSTRAINT letters_template_key_check CHECK (template_key IN (
    'traffic_authorization',
    'dues_receipt',
    'leave_start',
    'return_to_work',
    'email_approval',
    'absence_warning',
    'absconding_report',
    'blank'
  ));
