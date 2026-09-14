-- ============================================================================
-- تتبع تذاكر الطيران وسياسة دورة التذاكر التعاقدية
-- ============================================================================

BEGIN;

-- 1) إضافة أعمدة صريحة لتتبع تذاكر الطيران في جدول طلبات الإجازة
ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS includes_flight_ticket boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS flight_ticket_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS flight_ticket_issued_at timestamptz,
  ADD COLUMN IF NOT EXISTS flight_ticket_notes text;

ALTER TABLE public.leave_requests
  DROP CONSTRAINT IF EXISTS leave_requests_flight_ticket_status_check;

ALTER TABLE public.leave_requests
  ADD CONSTRAINT leave_requests_flight_ticket_status_check
  CHECK (flight_ticket_status IN ('none', 'requested', 'issued', 'rejected', 'cancelled'));

-- دعم رجعي للطلبات التي كانت تسجل التذكرة داخل نص السبب قبل إضافة الأعمدة الصريحة.
UPDATE public.leave_requests
SET
  includes_flight_ticket = true,
  flight_ticket_status = CASE
    WHEN status = 'approved' THEN 'issued'
    WHEN status = 'rejected' THEN 'rejected'
    WHEN status = 'cancelled' THEN 'cancelled'
    ELSE 'requested'
  END,
  flight_ticket_issued_at = CASE
    WHEN status = 'approved' THEN COALESCE(reviewed_at, end_date::timestamptz)
    ELSE NULL
  END
WHERE
  (reason LIKE '%تذكرة طيران%' OR reason LIKE '%تذكرة سفر%' OR reason LIKE '%[FLIGHT_TICKET%')
  AND (flight_ticket_status = 'none' OR flight_ticket_status IS NULL);

CREATE INDEX IF NOT EXISTS idx_leave_requests_flight_ticket
  ON public.leave_requests (employee_id, flight_ticket_status)
  WHERE flight_ticket_status = 'issued';

-- 2) إضافة دورة استحقاق التذكرة إلى جدول السياسات (مفصولة عن المادة 109 - سياسة المنشأة / العقد)
ALTER TABLE public.leave_policies
  ADD COLUMN IF NOT EXISTS flight_ticket_cycle_years integer NOT NULL DEFAULT 2;

ALTER TABLE public.leave_policies
  DROP CONSTRAINT IF EXISTS leave_policies_flight_ticket_cycle_check;

ALTER TABLE public.leave_policies
  ADD CONSTRAINT leave_policies_flight_ticket_cycle_check
  CHECK (flight_ticket_cycle_years > 0);

COMMIT;
