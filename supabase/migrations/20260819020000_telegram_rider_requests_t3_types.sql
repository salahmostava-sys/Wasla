-- T3: rider data/document update requests.
--
-- Extends telegram_rider_requests with 7 additive request types instead of a
-- generic "profile_update"/"document_update" + JSON payload. Each type gets
-- its own shape check, exactly like every type before it
-- (attendance_correction, vehicle_fault, iban_update, check_in, check_out).
-- That makes "reject an unknown field" free — the CHECK constraint already
-- fails closed — and makes ID/IQAMA independence structural: they are
-- different request_types with different target columns, never one row that
-- could touch both.
--
-- document_update_* rows never carry a client-declared destination column.
-- telegram_photo_file_id (existing column, reused as-is for any document
-- slot — a Telegram document/photo file_id regardless of source) is the
-- rider's submission; on approval, resolve_telegram_rider_request writes
-- p_promoted_document_path into the ONE employees.*_photo_url column implied
-- by the row's own request_type, read under lock. The Node layer downloads
-- the file from Telegram and uploads it into the employee-documents bucket
-- BEFORE calling this RPC (Postgres cannot call the Telegram/Storage APIs),
-- then hands the resulting path in — so a rejected or still-pending request
-- never touches employees at all, and an approved one can only ever move its
-- own type's column.
--
-- Everything here is additive. No applied migration is touched.

BEGIN;

-- ── 1. Request types ─────────────────────────────────────────────────────────
ALTER TABLE public.telegram_rider_requests
  DROP CONSTRAINT IF EXISTS telegram_rider_requests_type_check;

ALTER TABLE public.telegram_rider_requests
  ADD CONSTRAINT telegram_rider_requests_type_check
  CHECK (request_type IN (
    'attendance_correction', 'vehicle_fault', 'iban_update', 'check_in', 'check_out',
    'name_change', 'phone_change', 'language_change',
    'document_update_id', 'document_update_iqama', 'document_update_license', 'document_update_personal'
  ));

-- ── 2. New columns ───────────────────────────────────────────────────────────
ALTER TABLE public.telegram_rider_requests
  ADD COLUMN IF NOT EXISTS proposed_name TEXT,
  ADD COLUMN IF NOT EXISTS proposed_phone TEXT,
  ADD COLUMN IF NOT EXISTS proposed_language TEXT,
  ADD COLUMN IF NOT EXISTS telegram_document_mime_type TEXT,
  ADD COLUMN IF NOT EXISTS telegram_document_file_size INTEGER,
  ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES public.telegram_data_campaigns(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.telegram_rider_requests.proposed_name IS 'name_change: the rider-proposed name. Never written to employees until approved.';
COMMENT ON COLUMN public.telegram_rider_requests.proposed_phone IS 'phone_change: the rider-proposed phone number.';
COMMENT ON COLUMN public.telegram_rider_requests.proposed_language IS 'language_change: ar or en — the bot-supported subset of employees.preferred_language.';
COMMENT ON COLUMN public.telegram_rider_requests.campaign_id IS 'Set when this request was submitted in response to a data-update campaign. Purely for tracking/progress — authorization and approval are unchanged.';

CREATE INDEX IF NOT EXISTS idx_telegram_rider_requests_campaign_id
  ON public.telegram_rider_requests (campaign_id) WHERE campaign_id IS NOT NULL;

-- ── 3. Shape ─────────────────────────────────────────────────────────────────
ALTER TABLE public.telegram_rider_requests
  DROP CONSTRAINT IF EXISTS telegram_rider_requests_shape_check;

ALTER TABLE public.telegram_rider_requests
  ADD CONSTRAINT telegram_rider_requests_shape_check CHECK (
    (
      request_type = 'attendance_correction'
      AND requested_date IS NOT NULL
      AND vehicle_id IS NULL
      AND telegram_photo_file_id IS NULL
      AND new_iban IS NULL
      AND proposed_name IS NULL AND proposed_phone IS NULL AND proposed_language IS NULL
    )
    OR (
      request_type = 'vehicle_fault'
      AND requested_date IS NULL
      AND vehicle_id IS NOT NULL
      AND telegram_photo_file_id IS NOT NULL
      AND new_iban IS NULL
      AND proposed_name IS NULL AND proposed_phone IS NULL AND proposed_language IS NULL
    )
    OR (
      request_type = 'iban_update'
      AND new_iban IS NOT NULL
      AND char_length(btrim(new_iban)) = 24
      AND requested_date IS NULL
      AND vehicle_id IS NULL
      AND telegram_photo_file_id IS NULL
      AND proposed_name IS NULL AND proposed_phone IS NULL AND proposed_language IS NULL
    )
    OR (
      request_type = 'check_in'
      AND requested_date IS NOT NULL
      AND telegram_photo_file_id IS NOT NULL
      AND vehicle_id IS NULL
      AND new_iban IS NULL
      AND proposed_name IS NULL AND proposed_phone IS NULL AND proposed_language IS NULL
    )
    OR (
      request_type = 'check_out'
      AND requested_date IS NOT NULL
      AND telegram_photo_file_id IS NULL
      AND vehicle_id IS NULL
      AND new_iban IS NULL
      AND proposed_name IS NULL AND proposed_phone IS NULL AND proposed_language IS NULL
    )
    OR (
      request_type = 'name_change'
      AND proposed_name IS NOT NULL
      AND char_length(btrim(proposed_name)) BETWEEN 2 AND 120
      -- No control characters (Cc). Unicode letters/marks/spaces/punctuation
      -- otherwise allowed, so an Arabic or Latin name both pass.
      AND proposed_name !~ '[\x00-\x1F\x7F]'
      AND requested_date IS NULL AND vehicle_id IS NULL AND telegram_photo_file_id IS NULL
      AND new_iban IS NULL AND proposed_phone IS NULL AND proposed_language IS NULL
    )
    OR (
      request_type = 'phone_change'
      AND proposed_phone IS NOT NULL
      AND proposed_phone ~ '^\+?[0-9]{7,15}$'
      AND requested_date IS NULL AND vehicle_id IS NULL AND telegram_photo_file_id IS NULL
      AND new_iban IS NULL AND proposed_name IS NULL AND proposed_language IS NULL
    )
    OR (
      request_type = 'language_change'
      AND proposed_language IN ('ar', 'en')
      AND requested_date IS NULL AND vehicle_id IS NULL AND telegram_photo_file_id IS NULL
      AND new_iban IS NULL AND proposed_name IS NULL AND proposed_phone IS NULL
    )
    OR (
      request_type IN ('document_update_id', 'document_update_iqama', 'document_update_license', 'document_update_personal')
      AND telegram_photo_file_id IS NOT NULL
      AND requested_date IS NULL AND vehicle_id IS NULL AND new_iban IS NULL
      AND proposed_name IS NULL AND proposed_phone IS NULL AND proposed_language IS NULL
    )
  );

-- ── 4. Duplicate-pending guard ───────────────────────────────────────────────
-- "You already have a pending request for this item" — one live (pending)
-- request per employee per T3 request type. Scoped to the new types only:
-- the pre-existing types' duplicate behaviour is unchanged.
CREATE UNIQUE INDEX IF NOT EXISTS telegram_rider_requests_live_profile_unique
  ON public.telegram_rider_requests (employee_id, request_type)
  WHERE status = 'pending'
    AND request_type IN (
      'name_change', 'phone_change', 'language_change',
      'document_update_id', 'document_update_iqama', 'document_update_license', 'document_update_personal'
    );

-- ── 5. Atomic approval, extended ─────────────────────────────────────────────
-- p_promoted_document_path is used only for document_update_* approvals — see
-- header comment. It is ignored for every other type.
--
-- The old 6-argument signature is dropped explicitly rather than left to
-- CREATE OR REPLACE: a different parameter list is a distinct overload to
-- Postgres, not a replacement, and every existing caller invokes this RPC
-- positionally with fewer than 7 arguments (relying on trailing defaults) —
-- which would otherwise become ambiguous between the two overloads the moment
-- both exist.
DROP FUNCTION IF EXISTS public.resolve_telegram_rider_request(UUID, TEXT, TEXT[], UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.resolve_telegram_rider_request(
  p_request_id UUID,
  p_decision TEXT,
  p_allowed_types TEXT[],
  p_resolved_by UUID DEFAULT NULL,
  p_resolved_by_label TEXT DEFAULT NULL,
  p_resolution_note TEXT DEFAULT NULL,
  p_promoted_document_path TEXT DEFAULT NULL
)
RETURNS TABLE (
  applied BOOLEAN,
  outcome TEXT,
  resolved_request_type TEXT,
  resolved_employee_id UUID,
  current_status TEXT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_request public.telegram_rider_requests%ROWTYPE;
  v_new_status TEXT;
  v_attendance_time TIME;
  v_label TEXT := COALESCE(NULLIF(btrim(p_resolved_by_label), ''), 'الإدارة');
  v_note TEXT;
BEGIN
  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'decision must be approve or reject' USING ERRCODE = 'WS010';
  END IF;

  SELECT * INTO v_request
  FROM public.telegram_rider_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'not_found'::TEXT, NULL::TEXT, NULL::UUID, NULL::TEXT;
    RETURN;
  END IF;

  IF p_allowed_types IS NULL OR NOT (v_request.request_type = ANY (p_allowed_types)) THEN
    RAISE EXCEPTION 'not authorized to resolve request type %', v_request.request_type
      USING ERRCODE = 'WS011';
  END IF;

  IF v_request.status <> 'pending' THEN
    RETURN QUERY SELECT false, 'already_resolved'::TEXT, v_request.request_type,
                        v_request.employee_id, v_request.status;
    RETURN;
  END IF;

  v_new_status := CASE WHEN p_decision = 'approve' THEN 'resolved' ELSE 'rejected' END;

  IF p_decision = 'approve' THEN
    v_attendance_time := (COALESCE(v_request.submitted_at, v_request.created_at)
                          AT TIME ZONE 'Asia/Riyadh')::TIME;

    IF v_request.request_type = 'iban_update' THEN
      UPDATE public.employees
      SET iban = v_request.new_iban
      WHERE id = v_request.employee_id;

    ELSIF v_request.request_type = 'name_change' THEN
      UPDATE public.employees
      SET name = v_request.proposed_name
      WHERE id = v_request.employee_id;

    ELSIF v_request.request_type = 'phone_change' THEN
      UPDATE public.employees
      SET phone = v_request.proposed_phone
      WHERE id = v_request.employee_id;

    ELSIF v_request.request_type = 'language_change' THEN
      UPDATE public.employees
      SET preferred_language = v_request.proposed_language
      WHERE id = v_request.employee_id;

    ELSIF v_request.request_type = 'document_update_id' AND p_promoted_document_path IS NOT NULL THEN
      UPDATE public.employees SET id_photo_url = p_promoted_document_path WHERE id = v_request.employee_id;

    ELSIF v_request.request_type = 'document_update_iqama' AND p_promoted_document_path IS NOT NULL THEN
      UPDATE public.employees SET iqama_photo_url = p_promoted_document_path WHERE id = v_request.employee_id;

    ELSIF v_request.request_type = 'document_update_license' AND p_promoted_document_path IS NOT NULL THEN
      UPDATE public.employees SET license_photo_url = p_promoted_document_path WHERE id = v_request.employee_id;

    ELSIF v_request.request_type = 'document_update_personal' AND p_promoted_document_path IS NOT NULL THEN
      UPDATE public.employees SET personal_photo_url = p_promoted_document_path WHERE id = v_request.employee_id;

    ELSIF v_request.request_type = 'attendance_correction' THEN
      INSERT INTO public.attendance (employee_id, date, status, note, updated_by)
      VALUES (v_request.employee_id, v_request.requested_date, 'present',
              format('تصحيح حضور معتمد من %s', v_label), p_resolved_by)
      ON CONFLICT (employee_id, date) DO UPDATE
        SET status = 'present',
            note = EXCLUDED.note,
            updated_by = EXCLUDED.updated_by;

    ELSIF v_request.request_type = 'check_in' THEN
      INSERT INTO public.attendance (employee_id, date, status, check_in, note, updated_by)
      VALUES (v_request.employee_id, v_request.requested_date, 'present', v_attendance_time,
              format('حضور تليجرام بصورة معتمد من %s', v_label), p_resolved_by)
      ON CONFLICT (employee_id, date) DO UPDATE
        SET status = 'present',
            check_in = EXCLUDED.check_in,
            note = EXCLUDED.note,
            updated_by = EXCLUDED.updated_by;

    ELSIF v_request.request_type = 'check_out' THEN
      INSERT INTO public.attendance (employee_id, date, status, check_out, note, updated_by)
      VALUES (v_request.employee_id, v_request.requested_date, 'present', v_attendance_time,
              format('انصراف تليجرام معتمد من %s', v_label), p_resolved_by)
      ON CONFLICT (employee_id, date) DO UPDATE
        SET check_out = EXCLUDED.check_out,
            note = EXCLUDED.note,
            updated_by = EXCLUDED.updated_by;
    END IF;
    -- vehicle_fault approval has no side effect beyond resolution. A document_update_*
    -- approval called without p_promoted_document_path (the Node-side promotion failed
    -- or was never attempted) intentionally falls through with no employees write —
    -- the caller must not mark it resolved in that case; see resolveRiderRequest.
  END IF;

  v_note := COALESCE(NULLIF(btrim(p_resolution_note), ''), format('%s: %s', v_new_status, v_label));

  UPDATE public.telegram_rider_requests
  SET status = v_new_status,
      resolved_at = now(),
      resolved_by = p_resolved_by,
      resolution_note = v_note,
      updated_at = now()
  WHERE id = p_request_id;

  RETURN QUERY SELECT true, v_new_status, v_request.request_type,
                      v_request.employee_id, v_new_status;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_telegram_rider_request(UUID, TEXT, TEXT[], UUID, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_telegram_rider_request(UUID, TEXT, TEXT[], UUID, TEXT, TEXT, TEXT)
  TO service_role;

COMMENT ON FUNCTION public.resolve_telegram_rider_request(UUID, TEXT, TEXT[], UUID, TEXT, TEXT, TEXT) IS
  'Atomically resolves one telegram_rider_request: locks the row, enforces p_allowed_types against its real request_type, applies the type-specific effect (including promoting a pre-uploaded document path for document_update_* types), and marks it resolved in the same transaction.';

COMMIT;
