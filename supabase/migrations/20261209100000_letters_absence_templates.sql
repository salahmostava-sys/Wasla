-- Three more letter templates: an absence warning, a rider absconding report
-- and a promissory note. The template list lives in code; this only widens
-- the allowed keys.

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
    'promissory_note',
    'blank'
  ));
