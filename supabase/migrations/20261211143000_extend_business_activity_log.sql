BEGIN;

CREATE VIEW public.activity_log_entries
WITH (security_invoker = true) AS
SELECT id, created_at, user_id, action, table_name, record_id::text, old_value, new_value
FROM public.audit_log
UNION ALL
SELECT id, created_at, user_id, action, COALESCE(table_name, 'system'), record_id,
       NULL::jsonb, jsonb_build_object('meta', meta)
FROM public.admin_action_log;

REVOKE ALL ON public.activity_log_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.activity_log_entries TO authenticated, service_role;

CREATE FUNCTION private.log_letter_activity()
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
  v_visible text[] := ARRAY['letter_number', 'template_key', 'letter_date', 'status', 'printed_at'];
  v_hidden text[] := ARRAY['employee_id', 'recipient', 'salutation', 'subject', 'body', 'fields', 'letterhead',
                          'manager_name', 'manager_title', 'stamp_path', 'signature_path'];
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

REVOKE ALL ON FUNCTION private.log_letter_activity() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER audit_letters
AFTER INSERT OR UPDATE OR DELETE ON public.letters
FOR EACH ROW EXECUTE FUNCTION private.log_letter_activity();

CREATE TRIGGER audit_company_letterhead
AFTER INSERT OR UPDATE OR DELETE ON public.company_letterhead
FOR EACH ROW EXECUTE FUNCTION private.log_letter_activity();

COMMIT;
