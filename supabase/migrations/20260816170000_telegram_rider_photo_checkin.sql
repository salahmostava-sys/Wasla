-- Telegram photo check-in / check-out.
--
-- Adds two rider request types and, with them, the invariants and the atomic
-- approval path they need. Written as one migration because the constraints and
-- the resolver are a single contract: the resolver relies on the shape check to
-- know a check_in always carries a photo, and on the idempotency index to know a
-- rider cannot have two open check-ins for one day.
--
-- Everything here is additive. No applied migration is touched.

BEGIN;

-- ── 1. Request types ─────────────────────────────────────────────────────────
ALTER TABLE public.telegram_rider_requests
  DROP CONSTRAINT IF EXISTS telegram_rider_requests_type_check;

ALTER TABLE public.telegram_rider_requests
  ADD CONSTRAINT telegram_rider_requests_type_check
  CHECK (request_type IN ('attendance_correction', 'vehicle_fault', 'iban_update', 'check_in', 'check_out'));

-- ── 2. Submission time ───────────────────────────────────────────────────────
-- The rider's attendance time is when they sent the message, not when this
-- database happened to process it. Those differ by retries, webhook backlog and
-- redeploys, and created_at is an audit fact about our own write — using it as
-- the attendance time silently backdates or postdates a rider's day.
--
-- Stored as timestamptz (an absolute instant taken from Telegram's `date`, which
-- is Unix epoch seconds and therefore unambiguous). Rendering it as a local
-- clock time is the resolver's job, and it uses Asia/Riyadh — the same zone
-- riyadhDate() in server/lib/telegramRiderSelfService.js already uses for every
-- other date decision in this feature.
ALTER TABLE public.telegram_rider_requests
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz;

COMMENT ON COLUMN public.telegram_rider_requests.submitted_at IS
  'Telegram message timestamp — when the rider actually submitted. Attendance times derive from this; created_at remains the processing/audit time.';

-- ── 3. Shape ─────────────────────────────────────────────────────────────────
-- check_in REQUIRES a photo: the whole point of photo check-in is the proof, and
-- a photoless check_in would be an attendance-correction request wearing another
-- name. check_out carries no photo, no vehicle and no IBAN. Both are dated.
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
      AND char_length(btrim(new_iban)) = 24
      AND requested_date IS NULL
      AND vehicle_id IS NULL
      AND telegram_photo_file_id IS NULL
    )
    OR (
      request_type = 'check_in'
      AND requested_date IS NOT NULL
      AND telegram_photo_file_id IS NOT NULL
      AND vehicle_id IS NULL
      AND new_iban IS NULL
    )
    OR (
      request_type = 'check_out'
      AND requested_date IS NOT NULL
      AND telegram_photo_file_id IS NULL
      AND vehicle_id IS NULL
      AND new_iban IS NULL
    )
  );

-- ── 4. Idempotency ───────────────────────────────────────────────────────────
-- The pre-existing UNIQUE (telegram_chat_id, telegram_message_id, request_type)
-- only makes replaying ONE Telegram message idempotent. It does nothing about
-- the actual business invariant, because every fresh tap of the button is a new
-- message_id: a rider could stack ten pending check-ins for the same day.
--
-- The real rule is one live check_in and one live check_out per rider per
-- attendance date. 'Live' means pending or resolved — a rejected or cancelled
-- request must not block a corrected resubmission, which is exactly why this is
-- a partial index rather than a table constraint.
--
-- requested_date is already the Riyadh calendar date (riyadhDate()), so no
-- timezone conversion happens here; the date semantics are the caller's and are
-- unchanged by this index.
CREATE UNIQUE INDEX IF NOT EXISTS telegram_rider_requests_live_attendance_unique
  ON public.telegram_rider_requests (employee_id, requested_date, request_type)
  WHERE request_type IN ('check_in', 'check_out')
    AND status IN ('pending', 'resolved');

-- ── 5. Atomic approval ───────────────────────────────────────────────────────
-- Replaces a read → attendance upsert → mark resolved sequence issued as three
-- separate statements from Node. That sequence has two failure modes this fixes:
-- a crash between steps left attendance written against a still-pending request
-- (so approving again wrote it twice), and two administrators approving at once
-- both passed the pending check and both wrote.
--
-- SELECT ... FOR UPDATE serialises concurrent approvals on the request row: the
-- second waits, then sees status <> 'pending' and returns applied = false rather
-- than replaying the write.
--
-- p_allowed_types is authorization carried into the transaction. The Node layer
-- already authorizes by request type, but passing the caller's permitted set
-- here means the check cannot be bypassed by any other caller of this RPC, and
-- it is enforced against the row's REAL type, read under lock — not against
-- whatever type the caller believed it was resolving.
--
-- SECURITY INVOKER: the only caller is the server's service-role client, which
-- bypasses RLS anyway. DEFINER would add nothing and would make this function a
-- privilege-escalation route for any role that later gains EXECUTE.
CREATE OR REPLACE FUNCTION public.resolve_telegram_rider_request(
  p_request_id UUID,
  p_decision TEXT,
  p_allowed_types TEXT[],
  p_resolved_by UUID DEFAULT NULL,
  p_resolved_by_label TEXT DEFAULT NULL,
  p_resolution_note TEXT DEFAULT NULL
)
-- Output columns are deliberately NOT named `employee_id` / `request_type`.
-- A RETURNS TABLE column is an ordinary PL/pgSQL variable, so those names would
-- shadow the identically-named columns of `attendance` and
-- `telegram_rider_requests` — and `ON CONFLICT (employee_id, date)` then fails
-- with "column reference employee_id is ambiguous" at runtime, on every single
-- approval. Prefixing the outputs keeps the conflict target unambiguous.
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

  -- Authorization against the row's real type, read under lock.
  IF p_allowed_types IS NULL OR NOT (v_request.request_type = ANY (p_allowed_types)) THEN
    RAISE EXCEPTION 'not authorized to resolve request type %', v_request.request_type
      USING ERRCODE = 'WS011';
  END IF;

  -- Replayed or concurrent second approval: report, never re-apply.
  IF v_request.status <> 'pending' THEN
    RETURN QUERY SELECT false, 'already_resolved'::TEXT, v_request.request_type,
                        v_request.employee_id, v_request.status;
    RETURN;
  END IF;

  v_new_status := CASE WHEN p_decision = 'approve' THEN 'resolved' ELSE 'rejected' END;

  IF p_decision = 'approve' THEN
    -- The rider's own submission instant decides the attendance clock time.
    -- COALESCE keeps rows written before submitted_at existed working.
    v_attendance_time := (COALESCE(v_request.submitted_at, v_request.created_at)
                          AT TIME ZONE 'Asia/Riyadh')::TIME;

    IF v_request.request_type = 'iban_update' THEN
      UPDATE public.employees
      SET iban = v_request.new_iban
      WHERE id = v_request.employee_id;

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
      -- Only the check_out column is written, so approving a check-out never
      -- erases a check_in already recorded for that day. attendance's
      -- check_out >= check_in constraint still applies and will abort the whole
      -- transaction — request included — if the times contradict.
      INSERT INTO public.attendance (employee_id, date, status, check_out, note, updated_by)
      VALUES (v_request.employee_id, v_request.requested_date, 'present', v_attendance_time,
              format('انصراف تليجرام معتمد من %s', v_label), p_resolved_by)
      ON CONFLICT (employee_id, date) DO UPDATE
        SET check_out = EXCLUDED.check_out,
            note = EXCLUDED.note,
            updated_by = EXCLUDED.updated_by;
    END IF;
    -- vehicle_fault approval has no side effect beyond resolution.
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

REVOKE ALL ON FUNCTION public.resolve_telegram_rider_request(UUID, TEXT, TEXT[], UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_telegram_rider_request(UUID, TEXT, TEXT[], UUID, TEXT, TEXT)
  TO service_role;

COMMENT ON FUNCTION public.resolve_telegram_rider_request(UUID, TEXT, TEXT[], UUID, TEXT, TEXT) IS
  'Atomically resolves one telegram_rider_request: locks the row, enforces p_allowed_types against its real request_type, applies the type-specific effect, and marks it resolved in the same transaction. Returns applied=false for an unknown or already-resolved request instead of replaying the effect.';

COMMIT;
