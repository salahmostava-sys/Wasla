-- Letters can be deleted for good (نماذج الخطابات).
--
-- 20261208100000 kept every letter so each number stayed accounted for; the
-- business now wants a wrong or unwanted letter removed from the system, not
-- only marked cancelled.
--
-- * DELETE is granted to authenticated and gated by has_permission('letters',
--   'delete') for active users. Any letter may be deleted: draft, printed or
--   cancelled.
-- * Numbers are never reused: letter_counters keeps its value, so a deleted
--   letter leaves a gap in its year's sequence.
-- * A letter duplicated from the deleted one keeps its own content; its
--   source_letter_id is cleared by ON DELETE SET NULL. guard_letter_update
--   blocked that UPDATE on a printed or cancelled copy, so it now allows
--   clearing the link once the source row no longer exists, as it already
--   does for the employee, printer and creator links.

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
BEGIN
  IF NEW.letter_number IS DISTINCT FROM OLD.letter_number
     OR NEW.letter_year IS DISTINCT FROM OLD.letter_year
     OR NEW.letter_seq IS DISTINCT FROM OLD.letter_seq THEN
    RAISE EXCEPTION 'letter_number_immutable';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (OLD.status = 'active' AND NEW.status = 'cancelled') THEN
    RAISE EXCEPTION 'letter_status_invalid';
  END IF;

  IF OLD.printed_at IS NOT NULL OR OLD.status = 'cancelled' THEN
    IF NEW.printed_at IS DISTINCT FROM OLD.printed_at
       OR (NEW.printed_by IS DISTINCT FROM OLD.printed_by AND NOT v_printer_cleared)
       OR NEW.template_key IS DISTINCT FROM OLD.template_key
       OR (NEW.employee_id IS DISTINCT FROM OLD.employee_id AND NOT v_employee_cleared)
       OR NEW.letter_date IS DISTINCT FROM OLD.letter_date
       OR NEW.recipient IS DISTINCT FROM OLD.recipient
       OR NEW.salutation IS DISTINCT FROM OLD.salutation
       OR NEW.subject IS DISTINCT FROM OLD.subject
       OR NEW.body IS DISTINCT FROM OLD.body
       OR NEW.fields IS DISTINCT FROM OLD.fields
       OR NEW.letterhead IS DISTINCT FROM OLD.letterhead
       OR (NEW.source_letter_id IS DISTINCT FROM OLD.source_letter_id AND NOT v_source_cleared) THEN
      RAISE EXCEPTION 'letter_locked';
    END IF;
  ELSIF NEW.printed_at IS NOT NULL THEN
    -- First print: the server decides when and by whom.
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
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_letter_update() FROM PUBLIC, anon, authenticated;

GRANT DELETE ON TABLE public.letters TO authenticated;

DROP POLICY IF EXISTS letters_delete ON public.letters;
CREATE POLICY letters_delete ON public.letters FOR DELETE TO authenticated
  USING ((SELECT public.is_active_user(auth.uid())) AND (SELECT public.has_permission('letters', 'delete')));

COMMENT ON POLICY letters_delete ON public.letters IS
  'Letters may be deleted by active users with letters.delete; numbers are not reused.';

COMMIT;
