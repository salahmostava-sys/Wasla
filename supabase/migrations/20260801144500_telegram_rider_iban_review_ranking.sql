BEGIN;

-- Add iban_update request type and store the proposed new IBAN value.
-- The server records the request; a human admin must apply the change
-- from the dashboard after verifying the rider's identity.

ALTER TABLE public.telegram_rider_requests
  ADD COLUMN IF NOT EXISTS new_iban text;

-- Widen the type check to include the new request kind.
ALTER TABLE public.telegram_rider_requests
  DROP CONSTRAINT telegram_rider_requests_type_check;
ALTER TABLE public.telegram_rider_requests
  ADD CONSTRAINT telegram_rider_requests_type_check
    CHECK (request_type IN ('attendance_correction', 'vehicle_fault', 'iban_update'));

-- Extend the shape invariant to allow iban_update rows.
-- iban_update: new_iban required; vehicle, photo and requested_date forbidden.
ALTER TABLE public.telegram_rider_requests
  DROP CONSTRAINT telegram_rider_requests_shape_check;
ALTER TABLE public.telegram_rider_requests
  ADD CONSTRAINT telegram_rider_requests_shape_check CHECK (
    (
      request_type = 'attendance_correction'
      AND requested_date IS NOT NULL
      AND vehicle_id IS NULL
      AND telegram_photo_file_id IS NULL
      AND new_iban IS NULL
    )
    OR (
      request_type = 'vehicle_fault'
      AND requested_date IS NULL
      AND vehicle_id IS NOT NULL
      AND telegram_photo_file_id IS NOT NULL
      AND new_iban IS NULL
    )
    OR (
      request_type = 'iban_update'
      AND new_iban IS NOT NULL
      AND char_length(btrim(new_iban)) BETWEEN 24 AND 24
      AND requested_date IS NULL
      AND vehicle_id IS NULL
      AND telegram_photo_file_id IS NULL
    )
  );

COMMENT ON COLUMN public.telegram_rider_requests.new_iban IS
  'Proposed Saudi IBAN (SA + 22 digits). Set only for iban_update requests. '
  'The actual employees.iban column is updated by an admin after approval.';

COMMIT;
