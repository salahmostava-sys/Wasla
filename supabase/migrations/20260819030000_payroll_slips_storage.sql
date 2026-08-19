-- T3: private salary-slip delivery via the Rider Bot.
--
-- The payslip PDF is generated client-side (jsPDF) exactly as it is today for
-- print/export; nothing about salary calculation changes. This migration adds
-- only the private storage bucket the browser uploads that PDF into, and the
-- delivery-audit table the server writes after independently validating and
-- sending it. No RLS policy is added for the 'authenticated' or 'anon' roles
-- on this bucket (unlike the existing 'vehicle-documents' bucket, which grants
-- blanket authenticated access) — every read/write goes through the server's
-- service-role client, which enforces the salaries permission + payroll role
-- check before touching a file. See server/lib/domains/telegramSalarySlips.js.
--
-- Everything here is additive. No applied migration is touched.

BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payroll-slips',
  'payroll-slips',
  false, -- private
  5242880, -- 5 MB
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE TABLE public.telegram_salary_slip_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  month_year TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'superseded')),
  telegram_message_id BIGINT,
  -- A short, sanitized reason code — never the raw Telegram error text (which
  -- can echo request content) and never a token/secret. See
  -- telegramSalarySlips.js's SEND_ERROR_CODES.
  error_code TEXT,
  sent_by UUID REFERENCES auth.users(id),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT telegram_salary_slip_deliveries_salary_record_fk
    FOREIGN KEY (employee_id, month_year) REFERENCES public.salary_records (employee_id, month_year)
);

COMMENT ON TABLE public.telegram_salary_slip_deliveries IS
  'Delivery audit for salary slips sent privately to a rider via Telegram. Never stores the bot token, a public file URL, the PDF bytes, or raw payroll figures.';
COMMENT ON COLUMN public.telegram_salary_slip_deliveries.storage_path IS
  'Path inside the private payroll-slips bucket, e.g. {employee_id}/{month_year}.pdf.';

-- One successful send per employee+month at a time. 'superseded' sits outside
-- the index (mirroring telegram_notification_logs' claim/supersede pattern),
-- so a deliberate resend can retire the old row instead of being blocked by it.
CREATE UNIQUE INDEX telegram_salary_slip_deliveries_sent_unique
  ON public.telegram_salary_slip_deliveries (employee_id, month_year)
  WHERE status IN ('pending', 'sent');

CREATE INDEX idx_telegram_salary_slip_deliveries_employee ON public.telegram_salary_slip_deliveries (employee_id);

ALTER TABLE public.telegram_salary_slip_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_salary_slip_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.telegram_salary_slip_deliveries TO service_role;

COMMIT;
