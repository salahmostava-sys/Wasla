BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS sessions_revoked_at timestamptz;
COMMENT ON COLUMN public.profiles.sessions_revoked_at IS
  'Server-managed cutoff. Sessions created before this instant cannot regain application authority by refreshing their JWT.';

CREATE OR REPLACE FUNCTION private.is_active_user(_user_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_active boolean;
  v_cutoff timestamptz;
  v_session_id uuid;
BEGIN
  SELECT p.is_active, p.sessions_revoked_at INTO v_active, v_cutoff
  FROM public.profiles p WHERE p.id = _user_id;
  IF NOT COALESCE(v_active, false) THEN RETURN false; END IF;
  IF v_cutoff IS NULL OR auth.uid() IS DISTINCT FROM _user_id THEN RETURN true; END IF;
  BEGIN
    v_session_id := NULLIF(auth.jwt()->>'session_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN false;
  END;
  RETURN EXISTS (
    SELECT 1 FROM auth.sessions s
    WHERE s.id = v_session_id AND s.user_id = _user_id AND s.created_at > v_cutoff
  );
END;
$$;

-- Shared authority helpers must not bypass the revoked-session check.
CREATE OR REPLACE FUNCTION private.is_super_admin(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id AND p.is_super_admin IS TRUE
      AND private.is_active_user(p_user_id)
  );
$$;

CREATE OR REPLACE FUNCTION private.is_internal_user()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
  SELECT auth.uid() IS NOT NULL AND private.is_active_user(auth.uid())
    AND EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION private.guard_profile_account_state()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_trusted boolean := current_setting('role', true) = 'service_role'
    OR (session_user IN ('postgres','supabase_admin') AND auth.uid() IS NULL);
BEGIN
  IF NEW.sessions_revoked_at IS DISTINCT FROM OLD.sessions_revoked_at AND NOT v_trusted THEN
    RAISE EXCEPTION 'Session revocation is managed by the server' USING ERRCODE = '42501';
  END IF;
  IF NEW.is_active IS DISTINCT FROM OLD.is_active AND NOT v_trusted THEN
    IF NOT private.is_active_user(auth.uid()) THEN
      RAISE EXCEPTION 'Inactive users cannot change account status' USING ERRCODE = '42501';
    END IF;
    IF NOT private.is_super_admin(auth.uid()) AND (
      NEW.id = auth.uid() OR OLD.is_super_admin IS TRUE
      OR NOT private.has_settings_management_access()
    ) THEN
      RAISE EXCEPTION 'Account status requires management access to another regular user' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_profile_account_state() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_profile_account_state_trigger
  BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.guard_profile_account_state();

DROP POLICY IF EXISTS unified_update_policy ON public.profiles;
CREATE POLICY unified_update_policy ON public.profiles FOR UPDATE TO authenticated
  USING (private.is_active_user(auth.uid()) AND (id = auth.uid() OR private.has_settings_management_access()))
  WITH CHECK (private.is_active_user(auth.uid()) AND (id = auth.uid() OR private.has_settings_management_access()));

DROP POLICY IF EXISTS unified_delete_policy ON public.user_permissions;
CREATE POLICY unified_delete_policy ON public.user_permissions FOR DELETE TO authenticated
  USING (
    private.is_active_user(auth.uid()) AND (
      private.is_super_admin(auth.uid()) OR (
        private.has_settings_management_access() AND user_id <> auth.uid()
        AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = user_permissions.user_id AND p.is_super_admin IS TRUE)
      )
    )
  );

CREATE OR REPLACE FUNCTION public.admin_revoke_user_sessions(p_user_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE v_count integer;
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles SET sessions_revoked_at = clock_timestamp() WHERE id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid user_id'; END IF;
  DELETE FROM auth.sessions WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  DELETE FROM auth.refresh_tokens WHERE user_id::text = p_user_id::text;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_revoke_user_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_user_sessions(uuid) TO service_role;

-- Serialize changes to the lock state with writes to the same order month.
-- Sorting also prevents inverted lock acquisition when moving between months.
CREATE OR REPLACE FUNCTION private.guard_daily_order_month()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE v_months text[]; v_month text;
BEGIN
  IF TG_OP = 'INSERT' THEN v_months := ARRAY[to_char(NEW.date,'YYYY-MM')];
  ELSIF TG_OP = 'DELETE' THEN v_months := ARRAY[to_char(OLD.date,'YYYY-MM')];
  ELSE v_months := ARRAY[to_char(OLD.date,'YYYY-MM'),to_char(NEW.date,'YYYY-MM')]; END IF;
  FOR v_month IN SELECT DISTINCT m FROM unnest(v_months) m WHERE m IS NOT NULL ORDER BY m LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('wasla-order-month:'||v_month,0));
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.locked_months WHERE month_year = ANY(v_months)) THEN
    RAISE EXCEPTION 'This order month is locked. Unlock it before editing.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_daily_order_month() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_daily_order_month_trigger BEFORE INSERT OR UPDATE OR DELETE ON public.daily_orders
  FOR EACH ROW EXECUTE FUNCTION private.guard_daily_order_month();

CREATE OR REPLACE FUNCTION private.serialize_order_month_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE v_months text[]; v_month text;
BEGIN
  IF TG_OP = 'INSERT' THEN v_months := ARRAY[NEW.month_year];
  ELSIF TG_OP = 'DELETE' THEN v_months := ARRAY[OLD.month_year];
  ELSE v_months := ARRAY[OLD.month_year,NEW.month_year]; END IF;
  FOR v_month IN SELECT DISTINCT m FROM unnest(v_months) m WHERE m IS NOT NULL ORDER BY m LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('wasla-order-month:'||v_month,0));
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.serialize_order_month_lock() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER serialize_order_month_lock_trigger BEFORE INSERT OR UPDATE OR DELETE ON public.locked_months
  FOR EACH ROW EXECUTE FUNCTION private.serialize_order_month_lock();

DROP POLICY IF EXISTS unified_select_policy ON public.locked_months;
CREATE POLICY unified_select_policy ON public.locked_months FOR SELECT TO authenticated
  USING (private.is_active_user(auth.uid()) AND (private.has_permission('finance','view') OR private.has_permission('orders','view')));

COMMIT;
