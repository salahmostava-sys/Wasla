BEGIN;

-- Rider-originated requests are accepted only by the server-side Telegram
-- webhook (service_role). They are deliberately not exposed through the Data
-- API to browser roles; an admin workflow can be added later through a
-- permission-checked RPC without weakening this boundary.
CREATE TABLE public.telegram_rider_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  request_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  requested_date date,
  description text NOT NULL,
  telegram_chat_id bigint NOT NULL,
  telegram_message_id bigint NOT NULL,
  telegram_photo_file_id text,
  resolution_note text,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT telegram_rider_requests_type_check
    CHECK (request_type IN ('attendance_correction', 'vehicle_fault')),
  CONSTRAINT telegram_rider_requests_status_check
    CHECK (status IN ('pending', 'resolved', 'rejected', 'cancelled')),
  CONSTRAINT telegram_rider_requests_description_check
    CHECK (char_length(btrim(description)) BETWEEN 3 AND 1000),
  CONSTRAINT telegram_rider_requests_shape_check CHECK (
    (request_type = 'attendance_correction'
      AND requested_date IS NOT NULL
      AND vehicle_id IS NULL
      AND telegram_photo_file_id IS NULL)
    OR
    (request_type = 'vehicle_fault'
      AND requested_date IS NULL
      AND vehicle_id IS NOT NULL
      AND telegram_photo_file_id IS NOT NULL)
  ),
  CONSTRAINT telegram_rider_requests_resolution_check CHECK (
    (status = 'pending' AND resolved_at IS NULL AND resolved_by IS NULL)
    OR
    (status IN ('resolved', 'rejected', 'cancelled') AND resolved_at IS NOT NULL)
  ),
  CONSTRAINT telegram_rider_requests_telegram_message_unique
    UNIQUE (telegram_chat_id, telegram_message_id, request_type)
);

CREATE INDEX telegram_rider_requests_employee_created_idx
  ON public.telegram_rider_requests (employee_id, created_at DESC);
CREATE INDEX telegram_rider_requests_pending_idx
  ON public.telegram_rider_requests (created_at)
  WHERE status = 'pending';

ALTER TABLE public.telegram_rider_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_rider_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.telegram_rider_requests TO service_role;

CREATE TRIGGER telegram_rider_requests_updated_at
  BEFORE UPDATE ON public.telegram_rider_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Acknowledgements are immutable evidence that the linked rider explicitly
-- opened a fine. The trigger prevents an application bug from acknowledging a
-- different employee's deduction or a non-fine deduction.
CREATE TABLE public.telegram_violation_acknowledgements (
  violation_id uuid NOT NULL REFERENCES public.external_deductions(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  telegram_chat_id bigint NOT NULL,
  telegram_message_id bigint,
  PRIMARY KEY (violation_id, employee_id)
);

CREATE OR REPLACE FUNCTION public.validate_telegram_violation_acknowledgement()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.external_deductions AS deduction
    WHERE deduction.id = NEW.violation_id
      AND deduction.employee_id = NEW.employee_id
      AND deduction.type::text = 'fine'
  ) THEN
    RAISE EXCEPTION 'Violation does not belong to the rider'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_telegram_violation_acknowledgement
  BEFORE INSERT OR UPDATE ON public.telegram_violation_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION public.validate_telegram_violation_acknowledgement();

ALTER TABLE public.telegram_violation_acknowledgements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_violation_acknowledgements FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.telegram_violation_acknowledgements TO service_role;

-- One proactive message of each kind per rider and Riyadh business day. Failed
-- attempts remain retryable, matching the existing daily-orders semantics.
CREATE UNIQUE INDEX telegram_notification_logs_rider_alert_once
  ON public.telegram_notification_logs (employee_id, notification_date, message_type)
  WHERE message_type IN ('document_expiry', 'unacknowledged_violations')
    AND status IN ('pending', 'sent')
    AND employee_id IS NOT NULL
    AND notification_date IS NOT NULL;

-- Alert texts now contain personal document and fine details. The historical
-- table was readable/insertable by every authenticated account, despite all
-- legitimate writes already going through the service-role API.
DROP POLICY IF EXISTS "Allow authenticated users to read telegram_notification_logs"
  ON public.telegram_notification_logs;
DROP POLICY IF EXISTS "Allow authenticated users to insert telegram_notification_logs"
  ON public.telegram_notification_logs;
REVOKE ALL ON TABLE public.telegram_notification_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.telegram_notification_logs TO service_role;

CREATE TRIGGER audit_telegram_rider_requests
  AFTER INSERT OR UPDATE OR DELETE ON public.telegram_rider_requests
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();
CREATE TRIGGER audit_telegram_violation_acknowledgements
  AFTER INSERT OR UPDATE OR DELETE ON public.telegram_violation_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

COMMIT;
