-- Profiles contain private fields such as email. Do not expose the full
-- directory to every active account merely because some screens need names.
-- User-management delegates retain directory access through the same
-- settings.can_edit rule that authorizes their role/permission operations.

DROP POLICY IF EXISTS "unified_select_policy" ON public.profiles;
CREATE POLICY "unified_select_policy"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  auth.uid() = id
  OR (
    public.is_active_user(auth.uid())
    AND public.has_settings_management_access()
  )
);
