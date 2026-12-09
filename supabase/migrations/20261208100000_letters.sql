-- نماذج الخطابات (letter templates).
--
-- * public.letters: every saved or printed letter, as a frozen snapshot of what
--   was printed. Numbers are allocated here, never by the client: YEAR/SEQ per
--   letter_date year, via public.letter_counters (no client access).
-- * A letter is locked once printed (printed_at set): only status may change,
--   and only active -> cancelled. Letters are never deleted, so every number
--   stays accounted for.
-- * public.company_letterhead: single row with the manager name/title and the
--   stamp/signature object paths in the private company-letterhead bucket.
--   Kept apart from trade_registers, whose columns are individually granted
--   (B7) and read through dedicated RPCs.
-- * Access: has_permission('letters', ...). Existing users get a letters row
--   copied from their leaves row, because has_permission no longer falls back
--   to role templates (20261104120000).

BEGIN;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.letter_counters (
  year integer PRIMARY KEY,
  last_value integer NOT NULL CHECK (last_value > 0)
);

COMMENT ON TABLE public.letter_counters IS
  'Last allocated letter sequence per year. Written only by private.assign_letter_number().';

CREATE TABLE public.letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  letter_number text NOT NULL UNIQUE,
  letter_year integer NOT NULL,
  letter_seq integer NOT NULL,
  template_key text NOT NULL CHECK (template_key IN (
    'traffic_authorization',
    'dues_receipt',
    'leave_start',
    'return_to_work',
    'email_approval',
    'blank'
  )),
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  letter_date date NOT NULL,
  recipient text,
  salutation text,
  subject text NOT NULL,
  body text NOT NULL,
  fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  letterhead jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  printed_at timestamptz,
  printed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  source_letter_id uuid REFERENCES public.letters(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (letter_year, letter_seq)
);

COMMENT ON TABLE public.letters IS
  'Official letters (نماذج الخطابات). Snapshot of what was printed; locked after first print; never deleted.';
COMMENT ON COLUMN public.letters.fields IS
  'Template field values plus the employee data used, so re-prints match the original.';
COMMENT ON COLUMN public.letters.letterhead IS
  'Manager name/title and stamp/signature paths frozen at first save (LetterheadSnapshot).';

CREATE INDEX letters_created_at_idx ON public.letters (created_at DESC);
CREATE INDEX letters_letter_date_idx ON public.letters (letter_date DESC);
CREATE INDEX letters_employee_id_idx ON public.letters (employee_id);
CREATE INDEX letters_source_letter_id_idx ON public.letters (source_letter_id);

CREATE TABLE public.company_letterhead (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  manager_name text NOT NULL DEFAULT '',
  manager_title text NOT NULL DEFAULT '',
  stamp_path text,
  signature_path text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL
);

COMMENT ON TABLE public.company_letterhead IS
  'Single-row official-letter letterhead: manager and stamp/signature paths in the company-letterhead bucket.';

-- ---------------------------------------------------------------------------
-- Numbering and lock triggers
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
BEGIN
  INSERT INTO public.letter_counters AS counter (year, last_value)
  VALUES (v_year, 1)
  ON CONFLICT (year) DO UPDATE SET last_value = counter.last_value + 1
  RETURNING counter.last_value INTO v_seq;

  NEW.letter_year := v_year;
  NEW.letter_seq := v_seq;
  NEW.letter_number := v_year::text || '/' || lpad(v_seq::text, 4, '0');
  NEW.status := 'active';
  NEW.created_at := now();
  NEW.created_by := auth.uid();
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();

  IF NEW.printed_at IS NOT NULL THEN
    NEW.printed_at := now();
    NEW.printed_by := auth.uid();
  ELSE
    NEW.printed_by := NULL;
  END IF;

  RETURN NEW;
END;
$$;

-- SECURITY DEFINER so the "referenced row is gone" checks below see employees
-- and auth.users regardless of the caller's RLS / grants. ON DELETE SET NULL
-- actions arrive here as UPDATEs; a link may only be cleared once the row it
-- pointed at no longer exists, so clients still cannot unlink a locked letter.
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
       OR NEW.source_letter_id IS DISTINCT FROM OLD.source_letter_id THEN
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

CREATE OR REPLACE FUNCTION private.touch_company_letterhead()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.assign_letter_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_letter_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.touch_company_letterhead() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER letters_assign_number
  BEFORE INSERT ON public.letters
  FOR EACH ROW EXECUTE FUNCTION private.assign_letter_number();

CREATE TRIGGER letters_guard_update
  BEFORE UPDATE ON public.letters
  FOR EACH ROW EXECUTE FUNCTION private.guard_letter_update();

CREATE TRIGGER company_letterhead_touch
  BEFORE INSERT OR UPDATE ON public.company_letterhead
  FOR EACH ROW EXECUTE FUNCTION private.touch_company_letterhead();

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.letter_counters FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.letter_counters TO service_role;
ALTER TABLE public.letter_counters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.letters FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.letters TO authenticated;
GRANT ALL ON TABLE public.letters TO service_role;
ALTER TABLE public.letters ENABLE ROW LEVEL SECURITY;

CREATE POLICY letters_select ON public.letters FOR SELECT TO authenticated
  USING ((SELECT public.is_active_user(auth.uid())) AND (SELECT public.has_permission('letters', 'view')));

CREATE POLICY letters_insert ON public.letters FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_user(auth.uid())) AND (SELECT public.has_permission('letters', 'edit')));

CREATE POLICY letters_update ON public.letters FOR UPDATE TO authenticated
  USING ((SELECT public.is_active_user(auth.uid())) AND (SELECT public.has_permission('letters', 'edit')))
  WITH CHECK ((SELECT public.is_active_user(auth.uid())) AND (SELECT public.has_permission('letters', 'edit')));

-- No DELETE policy: letters are cancelled, never deleted.

REVOKE ALL ON TABLE public.company_letterhead FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.company_letterhead TO authenticated;
GRANT ALL ON TABLE public.company_letterhead TO service_role;
ALTER TABLE public.company_letterhead ENABLE ROW LEVEL SECURITY;

CREATE POLICY company_letterhead_select ON public.company_letterhead FOR SELECT TO authenticated
  USING (
    (SELECT public.is_active_user(auth.uid()))
    AND ((SELECT public.has_permission('letters', 'view')) OR (SELECT public.has_permission('settings', 'view')))
  );

CREATE POLICY company_letterhead_insert ON public.company_letterhead FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_user(auth.uid())) AND (SELECT public.has_permission('settings', 'edit')));

CREATE POLICY company_letterhead_update ON public.company_letterhead FOR UPDATE TO authenticated
  USING ((SELECT public.is_active_user(auth.uid())) AND (SELECT public.has_permission('settings', 'edit')))
  WITH CHECK ((SELECT public.is_active_user(auth.uid())) AND (SELECT public.has_permission('settings', 'edit')));

-- ---------------------------------------------------------------------------
-- Private bucket for stamp and signature images
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'company-letterhead',
  'company-letterhead',
  false,
  1048576,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS company_letterhead_objects_select ON storage.objects;
CREATE POLICY company_letterhead_objects_select ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'company-letterhead'
    AND (SELECT public.is_active_user(auth.uid()))
    AND ((SELECT public.has_permission('letters', 'view')) OR (SELECT public.has_permission('settings', 'view')))
  );

DROP POLICY IF EXISTS company_letterhead_objects_insert ON storage.objects;
CREATE POLICY company_letterhead_objects_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'company-letterhead'
    AND (SELECT public.is_active_user(auth.uid()))
    AND (SELECT public.has_permission('settings', 'edit'))
  );

-- No UPDATE/DELETE policies: uploads use new versioned paths and old images
-- stay readable for letters that reference them.

-- ---------------------------------------------------------------------------
-- Deploy-day access: mirror each user's leaves permission onto letters.
-- ---------------------------------------------------------------------------

INSERT INTO public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay)
SELECT permission.user_id, 'letters', permission.can_view, permission.can_edit, permission.can_delete, false, false
FROM public.user_permissions AS permission
WHERE permission.permission_key = 'leaves'
ON CONFLICT (user_id, permission_key) DO NOTHING;

COMMIT;
