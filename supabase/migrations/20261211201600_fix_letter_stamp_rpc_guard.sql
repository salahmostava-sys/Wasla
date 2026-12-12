-- Fix NULL-safe evaluation of app.letter_stamp_rpc in private.guard_letter_update().
-- When current_setting('app.letter_stamp_rpc', true) is unset, Postgres returns NULL;
-- without COALESCE, `NOT v_in_stamp_rpc` evaluated to NULL (falsy) and bypassed
-- the `letter_stamp_rpc_required` guard on direct client updates.

BEGIN;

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
  v_in_stamp_rpc boolean := COALESCE(current_setting('app.letter_stamp_rpc', true), '') = '1';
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

REVOKE ALL ON FUNCTION private.guard_letter_update() FROM PUBLIC, anon, authenticated;

COMMIT;
