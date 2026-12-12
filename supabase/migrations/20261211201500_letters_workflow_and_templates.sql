-- Letters upgrade:
-- 1. Add final_settlement, waiver_release, and policy_violation_pledge templates.
-- 2. Allow restoring a cancelled letter back to active while preserving content
--    immutability on printed or stamp-approved letters.
-- 3. Record immutable server-populated created_by_name on new letters.
-- 4. Add manager stamp-approval workflow gated by has_permission('letters', 'approve')
--    through SECURITY DEFINER RPCs (request, cancel request, approve, reject, list approvers).
-- 5. Track stamp workflow transitions in private.log_letter_activity().

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Schema: templates constraint, creator snapshot, stamp approval columns
-- ---------------------------------------------------------------------------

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

ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS created_by_name text,
  ADD COLUMN IF NOT EXISTS stamp_status text NOT NULL DEFAULT 'none'
    CHECK (stamp_status IN ('none', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS stamp_requested_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stamp_requested_to_name text,
  ADD COLUMN IF NOT EXISTS stamp_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS stamp_request_note text,
  ADD COLUMN IF NOT EXISTS stamp_approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stamp_approved_by_name text,
  ADD COLUMN IF NOT EXISTS stamp_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS stamp_rejection_reason text;

COMMENT ON COLUMN public.letters.created_by_name IS
  'Server-populated display name of the user who created the letter.';
COMMENT ON COLUMN public.letters.stamp_status IS
  'Company stamp approval state: none, pending, approved, or rejected. Changed only via stamp RPCs.';

CREATE INDEX IF NOT EXISTS letters_stamp_pending_idx
  ON public.letters (stamp_requested_to, stamp_requested_at DESC)
  WHERE stamp_status = 'pending' AND status = 'active';

-- ---------------------------------------------------------------------------
-- 2. Triggers: server-owned creator snapshot, restore-cancelled, stamp lock
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.assign_letter_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_year integer := extract(year FROM NEW.letter_date)::integer;
  v_seq integer;
  v_creator_name text;
BEGIN
  INSERT INTO public.letter_counters AS counter (year, last_value)
  VALUES (v_year, 1)
  ON CONFLICT (year) DO UPDATE SET last_value = counter.last_value + 1
  RETURNING counter.last_value INTO v_seq;

  IF auth.uid() IS NOT NULL THEN
    SELECT COALESCE(NULLIF(btrim(p.name), ''), NULLIF(btrim(p.email), ''))
      INTO v_creator_name
      FROM public.profiles AS p
     WHERE p.id = auth.uid();
  END IF;

  NEW.letter_year := v_year;
  NEW.letter_seq := v_seq;
  NEW.letter_number := v_year::text || '/' || lpad(v_seq::text, 4, '0');
  NEW.status := 'active';
  NEW.created_at := now();
  NEW.created_by := auth.uid();
  NEW.created_by_name := v_creator_name;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();

  -- Stamp approval is always initialized server-side and granted only via RPC.
  NEW.stamp_status := 'none';
  NEW.stamp_requested_to := NULL;
  NEW.stamp_requested_to_name := NULL;
  NEW.stamp_requested_at := NULL;
  NEW.stamp_request_note := NULL;
  NEW.stamp_approved_by := NULL;
  NEW.stamp_approved_by_name := NULL;
  NEW.stamp_approved_at := NULL;
  NEW.stamp_rejection_reason := NULL;

  IF NEW.printed_at IS NOT NULL THEN
    NEW.printed_at := now();
    NEW.printed_by := auth.uid();
  ELSE
    NEW.printed_by := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_letter_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_employee_cleared boolean := NEW.employee_id IS NULL AND OLD.employee_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.employees AS e WHERE e.id = OLD.employee_id);
  v_printer_cleared boolean := NEW.printed_by IS NULL AND OLD.printed_by IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = OLD.printed_by);
  v_creator_cleared boolean := NEW.created_by IS NULL AND OLD.created_by IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = OLD.created_by);
  v_source_cleared boolean := NEW.source_letter_id IS NULL AND OLD.source_letter_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.letters AS l WHERE l.id = OLD.source_letter_id);
  v_req_to_cleared boolean := NEW.stamp_requested_to IS NULL AND OLD.stamp_requested_to IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = OLD.stamp_requested_to);
  v_approver_cleared boolean := NEW.stamp_approved_by IS NULL AND OLD.stamp_approved_by IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = OLD.stamp_approved_by);
  v_in_stamp_rpc boolean := current_setting('app.letter_stamp_rpc', true) = '1';
  v_stamp_changed boolean :=
    NEW.stamp_status IS DISTINCT FROM OLD.stamp_status
    OR (NEW.stamp_requested_to IS DISTINCT FROM OLD.stamp_requested_to AND NOT v_req_to_cleared)
    OR NEW.stamp_requested_to_name IS DISTINCT FROM OLD.stamp_requested_to_name
    OR NEW.stamp_requested_at IS DISTINCT FROM OLD.stamp_requested_at
    OR NEW.stamp_request_note IS DISTINCT FROM OLD.stamp_request_note
    OR (NEW.stamp_approved_by IS DISTINCT FROM OLD.stamp_approved_by AND NOT v_approver_cleared)
    OR NEW.stamp_approved_by_name IS DISTINCT FROM OLD.stamp_approved_by_name
    OR NEW.stamp_approved_at IS DISTINCT FROM OLD.stamp_approved_at
    OR NEW.stamp_rejection_reason IS DISTINCT FROM OLD.stamp_rejection_reason;
  v_content_changed boolean :=
    NEW.template_key IS DISTINCT FROM OLD.template_key
    OR (NEW.employee_id IS DISTINCT FROM OLD.employee_id AND NOT v_employee_cleared)
    OR NEW.letter_date IS DISTINCT FROM OLD.letter_date
    OR NEW.recipient IS DISTINCT FROM OLD.recipient
    OR NEW.salutation IS DISTINCT FROM OLD.salutation
    OR NEW.subject IS DISTINCT FROM OLD.subject
    OR NEW.body IS DISTINCT FROM OLD.body
    OR NEW.fields IS DISTINCT FROM OLD.fields
    OR (NEW.letterhead IS DISTINCT FROM OLD.letterhead AND NOT v_in_stamp_rpc)
    OR (NEW.source_letter_id IS DISTINCT FROM OLD.source_letter_id AND NOT v_source_cleared);
BEGIN
  IF NEW.letter_number IS DISTINCT FROM OLD.letter_number
     OR NEW.letter_year IS DISTINCT FROM OLD.letter_year
     OR NEW.letter_seq IS DISTINCT FROM OLD.letter_seq THEN
    RAISE EXCEPTION 'letter_number_immutable';
  END IF;

  IF v_stamp_changed AND NOT v_in_stamp_rpc THEN
    RAISE EXCEPTION 'letter_stamp_rpc_required';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (
       (OLD.status = 'active' AND NEW.status = 'cancelled')
       OR (OLD.status = 'cancelled' AND NEW.status = 'active')
     ) THEN
    RAISE EXCEPTION 'letter_status_invalid';
  END IF;

  -- Content is locked once printed, cancelled, pending stamp approval, or stamp-approved.
  IF OLD.printed_at IS NOT NULL
     OR OLD.status = 'cancelled'
     OR OLD.stamp_status IN ('pending', 'approved') THEN
    IF v_content_changed THEN
      RAISE EXCEPTION 'letter_locked';
    END IF;
  END IF;

  -- printed_at may be set once while the letter is active (including after stamp approval).
  IF OLD.printed_at IS NOT NULL OR OLD.status = 'cancelled' THEN
    IF NEW.printed_at IS DISTINCT FROM OLD.printed_at
       OR (NEW.printed_by IS DISTINCT FROM OLD.printed_by AND NOT v_printer_cleared) THEN
      RAISE EXCEPTION 'letter_locked';
    END IF;
  ELSIF NEW.printed_at IS NOT NULL THEN
    NEW.printed_at := now();
    NEW.printed_by := auth.uid();
  ELSE
    NEW.printed_by := NULL;
  END IF;

  -- The year of an unprinted letter is fixed by its number.
  IF extract(year FROM NEW.letter_date)::integer <> OLD.letter_year THEN
    RAISE EXCEPTION 'letter_year_mismatch';
  END IF;

  NEW.created_at := OLD.created_at;
  NEW.created_by := CASE WHEN v_creator_cleared THEN NULL ELSE OLD.created_by END;
  NEW.created_by_name := OLD.created_by_name;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Activity log: include stamp workflow columns
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.log_letter_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_old_entry jsonb;
  v_new_entry jsonb;
  v_key text;
  v_changed text[] := ARRAY[]::text[];
  v_visible text[] := ARRAY[
    'letter_number', 'template_key', 'letter_date', 'status', 'printed_at',
    'stamp_status', 'stamp_requested_to', 'stamp_approved_by', 'stamp_approved_at'
  ];
  v_hidden text[] := ARRAY[
    'employee_id', 'recipient', 'salutation', 'subject', 'body', 'fields', 'letterhead',
    'manager_name', 'manager_title', 'stamp_path', 'signature_path',
    'stamp_request_note', 'stamp_rejection_reason'
  ];
  v_record_id uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW); END IF;

  SELECT jsonb_object_agg(key, value) INTO v_old_entry
    FROM jsonb_each(v_old) WHERE key = ANY(v_visible);
  SELECT jsonb_object_agg(key, value) INTO v_new_entry
    FROM jsonb_each(v_new) WHERE key = ANY(v_visible);

  IF TG_OP = 'UPDATE' THEN
    FOREACH v_key IN ARRAY v_visible || v_hidden LOOP
      IF v_old -> v_key IS DISTINCT FROM v_new -> v_key THEN
        v_changed := array_append(v_changed, v_key);
        IF v_key = ANY(v_hidden) THEN
          v_old_entry := COALESCE(v_old_entry, '{}'::jsonb) || jsonb_build_object(v_key, '[REDACTED]');
          v_new_entry := COALESCE(v_new_entry, '{}'::jsonb) || jsonb_build_object(v_key, '[REDACTED]');
        END IF;
      END IF;
    END LOOP;
    IF cardinality(v_changed) = 0 THEN RETURN NEW; END IF;
    v_new_entry := COALESCE(v_new_entry, '{}'::jsonb) || jsonb_build_object('__audit_changed_fields', v_changed);
  END IF;

  IF TG_TABLE_NAME = 'letters' THEN
    v_record_id := (COALESCE(v_new, v_old) ->> 'id')::uuid;
  END IF;
  INSERT INTO public.audit_log (user_id, table_name, action, record_id, old_value, new_value)
  VALUES (auth.uid(), TG_TABLE_NAME, TG_OP, v_record_id, v_old_entry, v_new_entry);
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Stamp approval RPCs (SECURITY DEFINER, strict permission & state checks)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_letter_approvers()
RETURNS TABLE (id uuid, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_active_user(auth.uid())
     OR NOT private.has_permission('letters', 'view') THEN
    RAISE EXCEPTION 'letter_access_denied';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    COALESCE(NULLIF(btrim(p.name), ''), NULLIF(btrim(p.email), ''), p.id::text) AS name
  FROM public.profiles AS p
  WHERE COALESCE(p.is_active, false) = true
    AND (
      COALESCE(p.is_super_admin, false) = true
      OR EXISTS (
        SELECT 1
        FROM public.user_permissions AS up
        WHERE up.user_id = p.id
          AND up.permission_key = 'letters'
          AND up.can_approve = true
      )
    )
  ORDER BY name ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_letter_stamp(
  p_letter_id uuid,
  p_approver_id uuid DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS public.letters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_letter public.letters;
  v_approver_name text;
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_active_user(auth.uid())
     OR NOT private.has_permission('letters', 'edit') THEN
    RAISE EXCEPTION 'letter_access_denied';
  END IF;

  SELECT * INTO v_letter FROM public.letters WHERE id = p_letter_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'letter_not_found';
  END IF;

  IF v_letter.status <> 'active' THEN
    RAISE EXCEPTION 'letter_cancelled';
  END IF;

  IF v_letter.stamp_status = 'approved' THEN
    RAISE EXCEPTION 'letter_stamp_already_approved';
  END IF;

  IF p_approver_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(btrim(p.name), ''), NULLIF(btrim(p.email), ''))
      INTO v_approver_name
      FROM public.profiles AS p
     WHERE p.id = p_approver_id
       AND COALESCE(p.is_active, false) = true
       AND (
         COALESCE(p.is_super_admin, false) = true
         OR EXISTS (
           SELECT 1
           FROM public.user_permissions AS up
           WHERE up.user_id = p.id
             AND up.permission_key = 'letters'
             AND up.can_approve = true
         )
       );
    IF NOT FOUND THEN
      RAISE EXCEPTION 'letter_approver_invalid';
    END IF;
  END IF;

  PERFORM set_config('app.letter_stamp_rpc', '1', true);
  UPDATE public.letters
     SET stamp_status = 'pending',
         stamp_requested_to = p_approver_id,
         stamp_requested_to_name = v_approver_name,
         stamp_requested_at = now(),
         stamp_request_note = v_note,
         stamp_rejection_reason = NULL
   WHERE id = p_letter_id
  RETURNING * INTO v_letter;
  PERFORM set_config('app.letter_stamp_rpc', '', true);

  RETURN v_letter;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_letter_stamp_request(
  p_letter_id uuid
)
RETURNS public.letters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_letter public.letters;
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_active_user(auth.uid())
     OR NOT private.has_permission('letters', 'edit') THEN
    RAISE EXCEPTION 'letter_access_denied';
  END IF;

  SELECT * INTO v_letter FROM public.letters WHERE id = p_letter_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'letter_not_found';
  END IF;

  IF v_letter.stamp_status <> 'pending' THEN
    RAISE EXCEPTION 'letter_stamp_not_pending';
  END IF;

  PERFORM set_config('app.letter_stamp_rpc', '1', true);
  UPDATE public.letters
     SET stamp_status = 'none',
         stamp_requested_to = NULL,
         stamp_requested_to_name = NULL,
         stamp_requested_at = NULL,
         stamp_request_note = NULL
   WHERE id = p_letter_id
  RETURNING * INTO v_letter;
  PERFORM set_config('app.letter_stamp_rpc', '', true);

  RETURN v_letter;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_letter_stamp(
  p_letter_id uuid
)
RETURNS public.letters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_letter public.letters;
  v_approver_name text;
  v_letterhead jsonb;
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_active_user(auth.uid())
     OR NOT private.has_permission('letters', 'approve') THEN
    RAISE EXCEPTION 'letter_stamp_approve_denied';
  END IF;

  SELECT * INTO v_letter FROM public.letters WHERE id = p_letter_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'letter_not_found';
  END IF;

  IF v_letter.status <> 'active' THEN
    RAISE EXCEPTION 'letter_cancelled';
  END IF;

  IF v_letter.stamp_status = 'approved' THEN
    RETURN v_letter;
  END IF;

  IF v_letter.stamp_status = 'pending'
     AND v_letter.stamp_requested_to IS NOT NULL
     AND v_letter.stamp_requested_to <> auth.uid()
     AND NOT private.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'letter_stamp_wrong_approver';
  END IF;

  SELECT COALESCE(NULLIF(btrim(p.name), ''), NULLIF(btrim(p.email), ''))
    INTO v_approver_name
    FROM public.profiles AS p
   WHERE p.id = auth.uid();

  -- Freeze the live company letterhead onto unprinted drafts at approval time.
  v_letterhead := v_letter.letterhead;
  IF v_letter.printed_at IS NULL THEN
    SELECT jsonb_build_object(
      'managerName', COALESCE(lh.manager_name, ''),
      'managerTitle', COALESCE(lh.manager_title, ''),
      'stampPath', lh.stamp_path,
      'signaturePath', lh.signature_path
    )
      INTO v_letterhead
      FROM public.company_letterhead AS lh
     WHERE lh.id = true;
    v_letterhead := COALESCE(v_letterhead, v_letter.letterhead);
  END IF;

  PERFORM set_config('app.letter_stamp_rpc', '1', true);
  UPDATE public.letters
     SET stamp_status = 'approved',
         stamp_approved_by = auth.uid(),
         stamp_approved_by_name = v_approver_name,
         stamp_approved_at = now(),
         stamp_rejection_reason = NULL,
         letterhead = v_letterhead
   WHERE id = p_letter_id
  RETURNING * INTO v_letter;
  PERFORM set_config('app.letter_stamp_rpc', '', true);

  RETURN v_letter;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_letter_stamp(
  p_letter_id uuid,
  p_reason text
)
RETURNS public.letters
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_letter public.letters;
  v_approver_name text;
  v_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.is_active_user(auth.uid())
     OR NOT private.has_permission('letters', 'approve') THEN
    RAISE EXCEPTION 'letter_stamp_approve_denied';
  END IF;

  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'letter_rejection_reason_required';
  END IF;

  SELECT * INTO v_letter FROM public.letters WHERE id = p_letter_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'letter_not_found';
  END IF;

  IF v_letter.status <> 'active' THEN
    RAISE EXCEPTION 'letter_cancelled';
  END IF;

  IF v_letter.stamp_status <> 'pending' THEN
    RAISE EXCEPTION 'letter_stamp_not_pending';
  END IF;

  IF v_letter.stamp_requested_to IS NOT NULL
     AND v_letter.stamp_requested_to <> auth.uid()
     AND NOT private.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'letter_stamp_wrong_approver';
  END IF;

  SELECT COALESCE(NULLIF(btrim(p.name), ''), NULLIF(btrim(p.email), ''))
    INTO v_approver_name
    FROM public.profiles AS p
   WHERE p.id = auth.uid();

  PERFORM set_config('app.letter_stamp_rpc', '1', true);
  UPDATE public.letters
     SET stamp_status = 'rejected',
         stamp_approved_by = auth.uid(),
         stamp_approved_by_name = v_approver_name,
         stamp_approved_at = now(),
         stamp_rejection_reason = v_reason
   WHERE id = p_letter_id
  RETURNING * INTO v_letter;
  PERFORM set_config('app.letter_stamp_rpc', '', true);

  RETURN v_letter;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Privileges
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION private.assign_letter_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_letter_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.log_letter_activity() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.list_letter_approvers() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_letter_approvers() TO authenticated;

REVOKE ALL ON FUNCTION public.request_letter_stamp(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_letter_stamp(uuid, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_letter_stamp_request(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_letter_stamp_request(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.approve_letter_stamp(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_letter_stamp(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.reject_letter_stamp(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reject_letter_stamp(uuid, text) TO authenticated;

COMMIT;
